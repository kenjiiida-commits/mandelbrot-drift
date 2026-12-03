// 録画：いま流れている模様を、1コマずつ描き直して高画質の動画ファイルにする
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

/// 録画の設定
class RecordSettings {
  bool shorts = false; // true=YouTubeショート（縦1080×1920）、false=そのままの画面
  int seconds = 30;
  int fps = 30;
  bool audio = true;
  String mark = ''; // 動画の隅に入れる文字（チャンネル名など）
}

/// Android 側（Kotlin の VideoRecorder）とのやりとり
class RecorderChannel {
  static const _ch = MethodChannel('mandelbrot_drift/recorder');

  static Future<void> start({
    required int width,
    required int height,
    required int fps,
    required int bitrate,
    required String name,
    required double seconds,
    Uint8List? pcm,
  }) =>
      _ch.invokeMethod('start', {
        'width': width,
        'height': height,
        'fps': fps,
        'bitrate': bitrate,
        'pcm': pcm,
        'sampleRate': 44100,
        'audioSeconds': seconds,
        'name': name,
      });

  /// この機種で書き出せる大きさを聞く
  static Future<(int, int)> fitSize(int w, int h) async {
    final r = await _ch.invokeListMethod<int>('fitSize', {'width': w, 'height': h});
    if (r == null || r.length < 2) return (w, h);
    return (r[0], r[1]);
  }

  static Future<void> frame(Uint8List rgba) => _ch.invokeMethod('frame', rgba);

  static Future<String?> finish({required bool cancel}) =>
      _ch.invokeMethod<String>('finish', {'cancel': cancel});

  static Future<bool> share() async => (await _ch.invokeMethod<bool>('share')) ?? false;

  /// PNG の画像をギャラリー（Pictures/MandelbrotDrift）に保存する。保存した場所を返す
  static Future<String?> saveImage(Uint8List png, String name) =>
      _ch.invokeMethod<String>('saveImage', {'png': png, 'name': name});
}

/// 録画の設定を選ぶ画面（下から出てくるシート）
class RecordSheet extends StatefulWidget {
  const RecordSheet({super.key, required this.settings, required this.onStart, required this.onShorts, required this.onSnapshot, required this.onMark});
  final RecordSettings settings;
  final VoidCallback onStart;
  final VoidCallback onShorts; // ショート用おまかせ
  final VoidCallback onSnapshot; // 静止画を保存
  final ValueChanged<String> onMark; // 隅の文字が変わった

  @override
  State<RecordSheet> createState() => _RecordSheetState();
}

class _RecordSheetState extends State<RecordSheet> {
  Widget _choices<T>(String label, List<(String, T)> items, T value, void Function(T) onSel,
      {bool Function(T)? enabled}) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 6),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label, style: const TextStyle(fontSize: 13, color: Colors.white70)),
          const SizedBox(height: 6),
          Wrap(
            spacing: 8,
            runSpacing: 6,
            children: [
              for (final it in items)
                ChoiceChip(
                  label: Text(it.$1),
                  selected: it.$2 == value,
                  onSelected: (enabled == null || enabled(it.$2)) ? (_) => setState(() => onSel(it.$2)) : null,
                ),
            ],
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final s = widget.settings;
    return SafeArea(
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const Padding(
              padding: EdgeInsets.fromLTRB(20, 16, 20, 4),
              child: Text('録画して動画ファイルにする', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w600)),
            ),
            _choices<bool>('形式', [('そのままの画面', false), ('YouTubeショート（縦1080×1920・3分まで）', true)], s.shorts, (v) {
              s.shorts = v;
              if (v && s.seconds > 180) s.seconds = 180; // ショートは3分まで
            }),
            _choices<int>(
              '長さ',
              [('15秒', 15), ('30秒', 30), ('1分', 60), ('3分', 180), ('5分', 300), ('10分', 600), ('30分', 1800), ('1時間', 3600)],
              s.seconds,
              (v) => s.seconds = v,
              enabled: (v) => !s.shorts || v <= 180,
            ),
            _choices<int>('なめらかさ', [('30コマ/秒', 30), ('60コマ/秒（書き出しに時間がかかる）', 60)], s.fps, (v) => s.fps = v),
            SwitchListTile(
              title: const Text('環境音を入れる'),
              value: s.audio,
              onChanged: (v) => setState(() => s.audio = v),
            ),
            const Padding(
              padding: EdgeInsets.fromLTRB(20, 0, 20, 8),
              child: Text(
                '1コマずつ描き直して書き出すので、スマホが重くてもカクつかない高画質になります。'
                'そのぶん、書き出しには動画の長さの2〜3倍以上かかります。ボタンなどの表示は映りません。\n'
                '長い動画は、充電しながら、このアプリを開いたままにしておいてください。'
                '10分を超える動画は、ファイルが大きくなりすぎないよう画質を少し下げます（1時間で約3GB）。',
                style: TextStyle(fontSize: 12, color: Colors.white60),
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 4, 20, 8),
              child: TextFormField(
                initialValue: s.mark,
                maxLength: 40,
                decoration: const InputDecoration(
                  labelText: '動画の隅に入れる文字（チャンネル名など。空なら入れません）',
                  hintText: '例：いいだけんじ',
                ),
                onChanged: (v) {
                  s.mark = v;
                  widget.onMark(v);
                },
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 0, 20, 6),
              child: FilledButton.tonalIcon(
                icon: const Icon(Icons.auto_awesome),
                label: const Text('ショート用おまかせ（ずっと見る・縦・30秒・音あり）'),
                onPressed: () {
                  s.shorts = true;
                  s.seconds = 30;
                  s.audio = true;
                  Navigator.pop(context);
                  widget.onShorts();
                },
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 0, 20, 6),
              child: FilledButton.icon(
                icon: const Icon(Icons.fiber_manual_record, color: Colors.redAccent),
                label: const Text('録画を始める'),
                onPressed: () {
                  Navigator.pop(context);
                  widget.onStart();
                },
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 0, 20, 16),
              child: OutlinedButton.icon(
                icon: const Icon(Icons.image_outlined),
                label: const Text('いまの画面を静止画（PNG）で保存'),
                onPressed: () {
                  Navigator.pop(context);
                  widget.onSnapshot();
                },
              ),
            ),
          ],
        ),
      ),
    );
  }
}
