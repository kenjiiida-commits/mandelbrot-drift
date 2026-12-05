import 'dart:async';
import 'dart:math' as math;
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/scheduler.dart';
import 'package:flutter/services.dart';

import 'package:sensors_plus/sensors_plus.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'drift.dart';
import 'recorder.dart';
import 'sound.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  // ステータスバーとナビゲーションバーを隠して全画面にする
  SystemChrome.setEnabledSystemUIMode(SystemUiMode.immersiveSticky);
  runApp(const MyApp());
}

class MyApp extends StatelessWidget {
  const MyApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'マンデルブロ・ドリフト',
      debugShowCheckedModeBanner: false,
      theme: ThemeData.dark(useMaterial3: true),
      home: const DriftPage(),
    );
  }
}

class DriftPage extends StatefulWidget {
  const DriftPage({super.key});

  @override
  State<DriftPage> createState() => _DriftPageState();
}

class _DriftPageState extends State<DriftPage> with SingleTickerProviderStateMixin, WidgetsBindingObserver {
  final Drift drift = Drift();
  final SoundEngine sound = SoundEngine();
  StreamSubscription<AccelerometerEvent>? accel;
  int lastScape = -1;

  // 覚えておくこと（お気に入り・前回の続き・隅の文字）
  SharedPreferences? prefs;
  List<String> favs = [];
  final Set<int> openCats = {};
  String _lastSaved = '';
  double _saveTimer = 0;

  // おやすみタイマー
  static const timers = [0, 15, 30, 60];
  int timerIdx = 0;
  DateTime? sleepAt;
  double _syncTimer = 0;
  ui.FragmentShader? shader;
  String? error;
  late final Ticker ticker;
  Duration last = Duration.zero;
  bool uiVisible = true;
  Timer? hideTimer;
  double lastPinch = 1;

  // 録画
  final RecordSettings recSettings = RecordSettings();
  bool recording = false;
  bool recCancel = false;
  double recProgress = 0;
  String recStage = '';

  static const speeds = [1.0, 2.0, 4.0, 0.5];
  int speedIdx = 0;

  @override
  void initState() {
    super.initState();
    ticker = createTicker((elapsed) {
      final dt = (elapsed - last).inMicroseconds / 1e6;
      last = elapsed;
      drift.tick(dt);
      // 模様が替わったら、合う環境音に切り替える
      if (drift.scape != lastScape) {
        lastScape = drift.scape;
        sound.setScape(lastScape);
      }
      _saveTimer += dt;
      if (_saveTimer > 1.5) {
        _saveTimer = 0;
        _remember();
      }
      _sleepTick();
      // 気持ちいい世界の音は、2秒ごとに映像とのずれを直す
      _syncTimer += dt;
      if (_syncTimer > 2 && drift.playing) {
        _syncTimer = 0;
        sound.resync();
      }
    });
    _load();
    showUi();
    sound.init();
    sound.clock = () => drift.ptime;
    _loadPrefs();
    WidgetsBinding.instance.addObserver(this);
    // スマホの傾き（加速度センサー）を受け取る
    try {
      accel = accelerometerEventStream(samplingPeriod: SensorInterval.gameInterval).listen(
        (e) => drift.onAccel(e.x, e.y, e.z),
        onError: (_) {},
      );
    } catch (_) {}
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      sound.resumeFromBackground();
    } else if (state == AppLifecycleState.paused) {
      sound.pauseForBackground();
    }
  }

  Future<void> _load() async {
    try {
      final program = await ui.FragmentProgram.fromAsset('shaders/mandelbrot.frag');
      if (!mounted) return;
      setState(() => shader = program.fragmentShader());
      ticker.start();
    } catch (e) {
      if (mounted) setState(() => error = '$e');
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    accel?.cancel();
    sound.dispose();
    ticker.dispose();
    hideTimer?.cancel();
    shader?.dispose();
    drift.dispose();
    super.dispose();
  }

  void showUi() {
    // おやすみ中に画面をさわったら、また動き出す
    if (drift.sleeping) {
      drift.sleeping = false;
      drift.playing = true;
    }
    hideTimer?.cancel();
    if (!uiVisible) setState(() => uiVisible = true);
    hideTimer = Timer(const Duration(seconds: 4), () {
      if (mounted) setState(() => uiVisible = false);
    });
  }

  void press(VoidCallback action) {
    setState(action);
    showUi();
  }

  // ───────────── 覚えておく：お気に入り・前回の続き ─────────────

  Future<void> _loadPrefs() async {
    try {
      final p = await SharedPreferences.getInstance();
      prefs = p;
      favs = p.getStringList('favs') ?? [];
      recSettings.mark = p.getString('mark') ?? '';
      final pat = p.getInt('pattern') ?? 0;
      final v = p.getInt('variant') ?? -1;
      final pal = p.getInt('palette') ?? 0;
      final sp = p.getInt('speed') ?? 0;
      drift.autoCycle = p.getBool('autoCycle') ?? drift.autoCycle;
      if (pal > 0 && pal < palettes.length) {
        drift.palIdx = pal;
        drift.palFrom = palettes[pal];
      }
      if (sp > 0 && sp < speeds.length) {
        speedIdx = sp;
        drift.speed = speeds[sp];
      }
      if (pat > 0 && pat < patternList.length) {
        if (v >= 0 && v < Drift.namesFor(pat).length && _hasVar(pat)) {
          drift.requestVariant(pat, v);
        } else {
          drift.requestPattern(pat);
        }
        drift.kHold = p.getBool('hold') ?? false;
      }
      if (mounted) setState(() {});
    } catch (e) {
      debugPrint('設定を読めませんでした: $e');
    }
  }

  void _remember() {
    final p = prefs;
    if (p == null) return;
    final pat = drift.targetPattern;
    final v = drift.targetVariant;
    final key = '$pat/$v/${drift.kHold}/${drift.palIdx}/$speedIdx/${drift.autoCycle}';
    if (key == _lastSaved) return;
    _lastSaved = key;
    p.setInt('pattern', pat);
    p.setInt('variant', v);
    p.setBool('hold', drift.kHold);
    p.setInt('palette', drift.palIdx);
    p.setInt('speed', speedIdx);
    p.setBool('autoCycle', drift.autoCycle);
  }

  void _toggleFav(String k) {
    favs = favs.contains(k) ? (favs.where((x) => x != k).toList()) : [...favs, k];
    prefs?.setStringList('favs', favs);
  }

  // ───────────── おやすみタイマー ─────────────

  void _sleepTick() {
    final at = sleepAt;
    if (at == null || DateTime.now().isBefore(at)) return;
    sleepAt = null;
    timerIdx = 0;
    drift.sleeping = true;
    drift.playing = false;
    if (sound.enabled) sound.toggle();
    if (mounted) setState(() {});
  }

  String get _timerLabel {
    final at = sleepAt;
    if (at == null) return drift.sleeping ? 'おやすみ中' : 'タイマー';
    final left = at.difference(DateTime.now()).inSeconds;
    return 'タイマー 残り${math.max(1, (left / 60).ceil())}分';
  }

  void _nextTimer() {
    timerIdx = (timerIdx + 1) % timers.length;
    final m = timers[timerIdx];
    sleepAt = m == 0 ? null : DateTime.now().add(Duration(minutes: m));
    if (m > 0) {
      ScaffoldMessenger.maybeOf(context)?.showSnackBar(
        SnackBar(content: Text('$m分後に、ゆっくり暗くなって止まります'), duration: const Duration(seconds: 2)),
      );
    }
  }

  // ───────────── メニュー：分類・お気に入り ─────────────

  static const cats = <(String, List<int>)>[
    ('数学の模様', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 17, 18]),
    ('万華鏡と極彩色', [11, 16, 23]),
    ('自然とやすらぎ', [12, 13, 14, 15, 24, 30]),
    ('没入の旅', [19, 20, 21, 22]),
    ('不思議な世界', [25, 26]),
    ('気持ちいい・引き込まれる', [27, 28, 29]),
  ];

  static bool _hasVar(int i) => const [11, 16, 22, 23, 24, 25, 26, 27, 28, 29, 30].contains(i);

  String _patLabel(int i) {
    if (!_hasVar(i)) return patternList[i].name;
    final n = Drift.namesFor(i).length;
    final base = const {
      11: '万華鏡',
      16: '宝石の城',
      22: '没入の旅',
      23: '極彩色の渦',
      24: 'やすらぎの景色',
      25: '目が回る世界',
      26: '気持ち悪い世界',
      27: '気持ちいい世界',
      28: '引き込まれる世界',
      29: '引き込まれて気持ちいい',
      30: '無限のシャボン膜',
    }[i];
    return '$base（$n種類を順番に）';
  }

  /// メニューの1行（右に ✓ と ☆）
  Widget _menuRow(BuildContext ctx, StateSetter setSheet, String label, bool checked, String favKey,
      {bool indent = false, required VoidCallback onTap}) {
    final fav = favs.contains(favKey);
    return ListTile(
      dense: indent,
      contentPadding: EdgeInsets.only(left: indent ? 40 : 16, right: 4),
      title: Text(label),
      trailing: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (checked) Icon(Icons.check, size: indent ? 18.0 : 22.0),
          IconButton(
            icon: Icon(fav ? Icons.star : Icons.star_border, color: fav ? const Color(0xFFFFCF3F) : Colors.white38),
            onPressed: () => setSheet(() => _toggleFav(favKey)),
          ),
        ],
      ),
      onTap: () {
        onTap();
        Navigator.pop(ctx);
      },
    );
  }

  List<Widget> _patRows(BuildContext ctx, StateSetter setSheet, int i) {
    return [
      _menuRow(ctx, setSheet, _patLabel(i), i == drift.targetPattern, '$i', onTap: () => drift.requestPattern(i)),
      if (_hasVar(i))
        for (var v = 0; v < Drift.namesFor(i).length; v++)
          _menuRow(ctx, setSheet, '・${Drift.namesFor(i)[v]}', drift.pattern == i && drift.variant == v, '$i:$v',
              indent: true, onTap: () => drift.requestVariant(i, v)),
    ];
  }

  List<Widget> _favRows(BuildContext ctx, StateSetter setSheet) {
    final out = <Widget>[];
    for (final k in favs) {
      final parts = k.split(':');
      final i = int.tryParse(parts[0]) ?? -1;
      if (i < 0 || i >= patternList.length) continue;
      if (parts.length == 1) {
        out.add(_menuRow(ctx, setSheet, patternList[i].name, i == drift.targetPattern, k, onTap: () => drift.requestPattern(i)));
      } else {
        final v = int.tryParse(parts[1]) ?? -1;
        if (v < 0 || v >= Drift.namesFor(i).length) continue;
        out.add(_menuRow(ctx, setSheet, '${patternList[i].name}：${Drift.namesFor(i)[v]}',
            drift.pattern == i && drift.variant == v, k, onTap: () {
          drift.requestVariant(i, v);
          drift.kHold = true; // お気に入りの種類は、そのまま見続ける
        }));
      }
    }
    return out;
  }

  /// 模様を選ぶメニュー
  void _openMenu() {
    hideTimer?.cancel();
    // いまの模様が入っている分類を開いておく
    if (openCats.isEmpty) {
      for (var ci = 0; ci < cats.length; ci++) {
        if (cats[ci].$2.contains(drift.pattern)) openCats.add(ci);
      }
    }
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: const Color(0xF0141418),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheet) => SafeArea(
          child: ConstrainedBox(
            constraints: BoxConstraints(maxHeight: MediaQuery.of(ctx).size.height * 0.8),
            child: ListView(
              shrinkWrap: true,
              children: [
                SwitchListTile(
                  title: const Text('おまかせで次々と切り替える'),
                  subtitle: const Text('約45秒ごとに次の模様へ'),
                  value: drift.autoCycle,
                  onChanged: (v) => setSheet(() => drift.autoCycle = v),
                ),
                const Divider(height: 1),
                if (favs.isNotEmpty) ...[
                  const ListTile(dense: true, title: Text('★ お気に入り', style: TextStyle(fontWeight: FontWeight.w600))),
                  ..._favRows(ctx, setSheet),
                  const Divider(height: 1),
                ],
                for (var ci = 0; ci < cats.length; ci++) ...[
                  ListTile(
                    title: Text('${openCats.contains(ci) ? '▼' : '▶'} ${cats[ci].$1}',
                        style: const TextStyle(fontWeight: FontWeight.w600, color: Color(0xFFCFD8FF))),
                    trailing: Text('${cats[ci].$2.length}種類', style: const TextStyle(color: Colors.white54)),
                    onTap: () => setSheet(() => openCats.contains(ci) ? openCats.remove(ci) : openCats.add(ci)),
                  ),
                  if (openCats.contains(ci))
                    for (final i in cats[ci].$2) ..._patRows(ctx, setSheet, i),
                ],
                const Padding(
                  padding: EdgeInsets.fromLTRB(16, 8, 16, 12),
                  child: Text('☆を押すとお気に入りに入ります。お気に入りの種類を選ぶと「ずっと見る」になります。',
                      style: TextStyle(fontSize: 12, color: Colors.white54)),
                ),
              ],
            ),
          ),
        ),
      ),
    ).whenComplete(showUi);
  }

  @override
  Widget build(BuildContext context) {
    if (error != null) {
      return Scaffold(body: Center(child: Text('描画の準備に失敗しました\n$error')));
    }
    final sh = shader;
    return Scaffold(
      backgroundColor: Colors.black,
      body: Stack(
        fit: StackFit.expand,
        children: [
          if (sh != null)
            GestureDetector(
              behavior: HitTestBehavior.opaque,
              onTap: showUi,
              onScaleStart: (_) => lastPinch = 1,
              onScaleUpdate: (d) {
                final h = MediaQuery.of(context).size.height;
                if (d.focalPointDelta != Offset.zero) drift.pan(d.focalPointDelta, h);
                if (d.pointerCount >= 2 && d.scale != lastPinch) {
                  drift.zoom(d.scale / lastPinch);
                  lastPinch = d.scale;
                }
                showUi();
              },
              child: CustomPaint(
                painter: FractalPainter(
                  shader: sh,
                  drift: drift,
                  dpr: MediaQuery.of(context).devicePixelRatio,
                ),
              ),
            ),
          IgnorePointer(
            ignoring: !uiVisible,
            child: AnimatedOpacity(
              opacity: uiVisible ? 1 : 0,
              duration: const Duration(milliseconds: 500),
              child: SafeArea(
                child: ListenableBuilder(listenable: drift, builder: (context, _) => _overlay()),
              ),
            ),
          ),
          if (recording) _recordingOverlay(),
        ],
      ),
    );
  }

  Widget _overlay() {
    const shadow = [Shadow(blurRadius: 4, color: Colors.black)];
    return Stack(
      children: [
        Positioned(
          left: 16,
          top: 12,
          right: 16,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(drift.placeLabel,
                  style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w600, shadows: shadow)),
              Text(drift.detailLabel, style: const TextStyle(fontSize: 13, shadows: shadow)),
            ],
          ),
        ),
        Positioned(
          left: 12,
          right: 12,
          bottom: 16,
          child: Center(
            child: Container(
                padding: const EdgeInsets.all(6),
                decoration: BoxDecoration(
                  color: const Color(0x99141418),
                  borderRadius: BorderRadius.circular(24),
                ),
                child: Wrap(
                  alignment: WrapAlignment.center,
                  runSpacing: 6,
                  children: [
                    _btn(drift.autoCycle ? '模様（おまかせ）' : '模様', _openMenu, direct: true),
                    _btn('色', () => drift.nextColor()),
                    _btn('速さ ${_speedText(speeds[speedIdx])}×', () {
                      speedIdx = (speedIdx + 1) % speeds.length;
                      drift.speed = speeds[speedIdx];
                    }),
                    _btn(!drift.auto ? '自動再開' : (drift.playing ? '一時停止' : '再生'),
                        () => drift.playButton()),
                    if (drift.hasVariants)
                      _btn(drift.kHold ? 'ずっと見る：オン' : 'ずっと見る', () => drift.toggleHold()),
                    if (drift.usesTilt)
                      _btn(drift.tiltOn ? '見回す：オン' : '見回す：オフ', () => drift.toggleTilt()),
                    _btn(sound.enabled ? '音：オン' : '音：オフ', () => sound.toggle()),
                    _btn(_timerLabel, _nextTimer),
                    _btn('● 録画', _openRecord, direct: true),
                  ],
                ),
            ),
          ),
        ),
      ],
    );
  }

  // ───────────── 録画 ─────────────

  void _openRecord() {
    hideTimer?.cancel();
    showModalBottomSheet(
      context: context,
      backgroundColor: const Color(0xF0141418),
      isScrollControlled: true,
      builder: (_) => RecordSheet(
        settings: recSettings,
        onStart: _record,
        onShorts: () {
          if (drift.hasVariants) drift.kHold = true;
          _record();
        },
        onSnapshot: _snapshot,
        onMark: (v) => prefs?.setString('mark', v),
      ),
    ).whenComplete(showUi);
  }

  Widget _recordingOverlay() {
    return Container(
      color: const Color(0x99000000),
      alignment: Alignment.center,
      child: Container(
        width: 280,
        padding: const EdgeInsets.all(20),
        decoration: BoxDecoration(color: const Color(0xF0141418), borderRadius: BorderRadius.circular(16)),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Icon(Icons.fiber_manual_record, color: Colors.redAccent),
            const SizedBox(height: 8),
            Text(recStage, style: const TextStyle(fontSize: 16)),
            const SizedBox(height: 12),
            LinearProgressIndicator(value: recProgress),
            const SizedBox(height: 8),
            Text('${(recProgress * 100).floor()}%'),
            const SizedBox(height: 12),
            TextButton(
              onPressed: recCancel ? null : () => setState(() => recCancel = true),
              child: Text(recCancel ? '取り消しています…' : '取り消す'),
            ),
          ],
        ),
      ),
    );
  }

  String _two(int v) => v.toString().padLeft(2, '0');

  /// 動画の隅に文字（チャンネル名など）を入れる。ショートは下にボタンが重なるので右上、ふつうは右下
  void _drawMark(Canvas canvas, Size size, bool shorts, String text) {
    final t = text.trim();
    if (t.isEmpty) return;
    final fs = size.height * 0.024;
    final tp = TextPainter(
      text: TextSpan(
        text: t,
        style: TextStyle(
          fontSize: fs,
          fontWeight: FontWeight.w600,
          color: const Color(0xC8FFFFFF),
          shadows: [Shadow(color: const Color(0x99000000), blurRadius: fs * 0.3)],
        ),
      ),
      textDirection: TextDirection.ltr,
    )..layout();
    final pad = fs * 0.9;
    final y = shorts ? pad * 1.4 : size.height - pad - tp.height;
    tp.paint(canvas, Offset(size.width - pad - tp.width, y));
  }

  /// いまの画面を、いちばん高い画質で1枚描いて PNG で保存する
  Future<void> _snapshot() async {
    final sh = shader;
    if (sh == null) return;
    final mq = MediaQuery.of(context);
    final screen = mq.size;
    final dpr = mq.devicePixelRatio;
    final longSide = math.max(screen.width, screen.height) * dpr;
    final f = longSide > 2560 ? 2560 / longSide : 1.0;
    final w = (screen.width * dpr * f).round(), h = (screen.height * dpr * f).round();
    final savedScale = drift.renderScale;
    drift.renderScale = 1;
    String? path;
    Object? failure;
    try {
      final pr = ui.PictureRecorder();
      final canvas = Canvas(pr);
      canvas.scale(w / screen.width, h / screen.height);
      FractalPainter(shader: sh, drift: drift, dpr: w / screen.width).paint(canvas, screen);
      final pic = pr.endRecording();
      final img = await pic.toImage(w, h);
      pic.dispose();
      final png = await img.toByteData(format: ui.ImageByteFormat.png);
      img.dispose();
      final t = DateTime.now();
      final name = 'mandelbrot_drift_${t.year}${_two(t.month)}${_two(t.day)}_'
          '${_two(t.hour)}${_two(t.minute)}${_two(t.second)}.png';
      path = await RecorderChannel.saveImage(png!.buffer.asUint8List(), name);
    } catch (e) {
      failure = e;
    } finally {
      drift.renderScale = savedScale;
    }
    if (!mounted) return;
    if (failure != null || path == null) {
      _recordDone('静止画を保存できませんでした', '${failure ?? ''}', false);
    } else {
      _recordDone('静止画を保存しました', '$path\n（$w×$h）\n\nギャラリー（フォト）アプリの「MandelbrotDrift」フォルダにあります。', true);
    }
  }

  /// 秒数を「1時間5分」「12分」「40秒」のように書く
  String _dur(double sec) {
    final s = sec.round();
    if (s >= 3600) return '${s ~/ 3600}時間${(s % 3600) ~/ 60}分';
    if (s >= 60) return '${(s / 60).ceil()}分';
    return '$s秒';
  }

  /// 1コマずつ正確な時間で描き直し、Android 側で動画ファイルにする
  Future<void> _record() async {
    final sh = shader;
    if (sh == null || recording) return;
    final mq = MediaQuery.of(context);
    final screen = mq.size;
    final dpr = mq.devicePixelRatio;
    final s = recSettings;

    // 書き出す大きさ（縦横とも偶数にする）
    late final Size logical;
    int w, h;
    if (s.shorts) {
      logical = Size(screen.width, screen.width * 16 / 9);
      w = 1080;
      h = 1920;
    } else {
      final pw = screen.width * dpr, ph = screen.height * dpr;
      final longSide = math.max(pw, ph);
      final f = longSide > 1920 ? 1920 / longSide : 1.0;
      logical = screen;
      w = math.max(2, (pw * f / 2).round() * 2);
      h = math.max(2, (ph * f / 2).round() * 2);
    }
    try {
      (w, h) = await RecorderChannel.fitSize(w, h);
    } catch (_) {}
    if (!mounted) return;
    final kx = w / logical.width, ky = h / logical.height;
    // 長い動画ほど画質を少し下げ、ファイルが大きくなりすぎないようにする（1時間で約3GB）
    final int bitrate;
    if (s.seconds <= 180) {
      bitrate = (w * h * s.fps * 0.15).clamp(12e6, 40e6).round();
    } else if (s.seconds <= 600) {
      bitrate = (w * h * s.fps * 0.10).clamp(8e6, 20e6).round();
    } else {
      bitrate = (w * h * s.fps * 0.06).clamp(5e6, 7e6).round();
    }
    final total = s.seconds * s.fps;

    hideTimer?.cancel();
    setState(() {
      recording = true;
      recCancel = false;
      recProgress = 0;
      recStage = '準備中…';
      uiVisible = false;
    });

    ticker.stop();
    final savedScale = drift.renderScale;
    final savedScreen = drift.screen;
    drift.recording = true;
    drift.renderScale = 1;
    drift.screen = logical;

    String? path;
    Object? failure;
    try {
      Uint8List? pcm;
      if (s.audio) {
        // 気持ちいい世界の音は、種類を「ずっと見る」で固定しているときだけ映像に合わせる
        final kind = drift.scape >= 100 && !drift.kHold ? 0 : drift.scape;
        pcm = await compute(makeScapeLoopPcm, <Object>[kind, drift.ptime + 1 / s.fps]);
      }
      final t = DateTime.now();
      final name = 'mandelbrot_drift_${t.year}${_two(t.month)}${_two(t.day)}_'
          '${_two(t.hour)}${_two(t.minute)}${_two(t.second)}${s.shorts ? '_short' : ''}.mp4';
      await RecorderChannel.start(
          width: w, height: h, fps: s.fps, bitrate: bitrate, name: name, seconds: s.seconds.toDouble(), pcm: pcm);
      final watch = Stopwatch()..start();
      if (mounted) setState(() => recStage = '書き出し中');
      final painter = FractalPainter(shader: sh, drift: drift, dpr: kx);
      for (var i = 0; i < total && !recCancel; i++) {
        drift.tick(1 / s.fps);
        await drift.cpu[drift.pattern]?.settle();
        final pr = ui.PictureRecorder();
        final canvas = Canvas(pr);
        canvas.scale(kx, ky);
        painter.paint(canvas, logical);
        _drawMark(canvas, logical, s.shorts, s.mark);
        final pic = pr.endRecording();
        final img = await pic.toImage(w, h);
        pic.dispose();
        final bytes = await img.toByteData(format: ui.ImageByteFormat.rawRgba);
        img.dispose();
        await RecorderChannel.frame(bytes!.buffer.asUint8List());
        if (mounted && (i % 3 == 0 || i == total - 1)) {
          // 残り時間の目安
          final left = watch.elapsedMilliseconds / (i + 1) * (total - i - 1) / 1000;
          setState(() {
            recProgress = (i + 1) / total;
            if (i > 30) recStage = '書き出し中（残り約${_dur(left)}）';
          });
        }
      }
      if (mounted) setState(() => recStage = recCancel ? '取り消しています…' : '保存しています…');
      path = await RecorderChannel.finish(cancel: recCancel);
    } catch (e) {
      failure = e;
      try {
        await RecorderChannel.finish(cancel: true);
      } catch (_) {}
    } finally {
      drift.recording = false;
      drift.renderScale = savedScale;
      drift.screen = savedScreen;
      last = Duration.zero;
      if (mounted) {
        ticker.start();
        setState(() => recording = false);
      }
    }
    if (!mounted) return;
    if (failure != null) {
      _recordDone('録画できませんでした', '$failure', false);
    } else if (path != null) {
      _recordDone(
        '動画を保存しました',
        '$path\n\nギャラリー（フォト）アプリの「MandelbrotDrift」フォルダにあります。'
            '${s.shorts ? '\n\n「共有する」から YouTube を選ぶと、ショートとして投稿できます。' : ''}',
        true,
      );
    } else {
      showUi();
    }
  }

  void _recordDone(String title, String body, bool canShare) {
    showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(title),
        content: Text(body),
        actions: [
          if (canShare)
            TextButton(
              onPressed: () {
                Navigator.pop(ctx);
                RecorderChannel.share();
              },
              child: const Text('共有する'),
            ),
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('閉じる')),
        ],
      ),
    ).whenComplete(showUi);
  }

  String _speedText(double s) => s == s.roundToDouble() ? s.toInt().toString() : s.toString();

  Widget _btn(String label, VoidCallback action, {bool direct = false}) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 3),
      child: TextButton(
        style: TextButton.styleFrom(
          backgroundColor: const Color(0x1AFFFFFF),
          foregroundColor: Colors.white,
          shape: const StadiumBorder(),
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
        ),
        onPressed: direct ? action : () => press(action),
        child: Text(label, style: const TextStyle(fontSize: 14)),
      ),
    );
  }
}

// ───────────── 描く ─────────────

class FractalPainter extends CustomPainter {
  FractalPainter({required this.shader, required this.drift, required this.dpr})
      : super(repaint: drift);

  final ui.FragmentShader shader;
  final Drift drift;
  final double dpr;

  @override
  void paint(Canvas canvas, Size size) {
    if (size.isEmpty) return;
    drift.screen = size;
    final pal = drift.palette;
    final cpu = drift.cpu[drift.pattern];
    if (cpu != null) {
      cpu.paint(canvas, size, pal, drift.shift, drift.ptime);
    } else {
      _paintShader(canvas, size, pal);
    }
    if (drift.fade > 0) {
      canvas.drawRect(
        Offset.zero & size,
        Paint()..color = Color.fromARGB((drift.fade * 255).round(), 0, 0, 0),
      );
    }
  }

  /// GPUで描く（画面より小さい画像に描いてから引き伸ばし、重い端末でも滑らかにする）
  void _paintShader(Canvas canvas, Size size, Palette pal) {
    final px = dpr * drift.renderScale;
    final w = math.max(1, (size.width * px).round());
    final h = math.max(1, (size.height * px).round());

    var i = 0;
    void f(double v) => shader.setFloat(i++, v);
    f(w.toDouble());
    f(h.toDouble());
    f(drift.cx);
    f(drift.cy);
    if (drift.hasVariants) {
      f(drift.kaleidoSegs); // 万華鏡では「鏡の数」と「明るさ」を渡す
      f(drift.kaleidoDim);
    } else {
      f(kJuliaR * math.cos(drift.jAngle));
      f(kJuliaR * math.sin(drift.jAngle));
    }
    f(drift.scale);
    f((drift.pattern >= 19 && drift.pattern <= 22) || drift.pattern >= 24 ? 0.0 : drift.rot); // 3Dの景色は画面を回さない
    f(drift.shift);
    f(drift.iterations);
    f(drift.shaderMode.toDouble());
    for (final v in [...pal.a, ...pal.b, ...pal.c, ...pal.d]) {
      f(v);
    }
    f(drift.ptime);
    f(drift.kaleidoVar.toDouble());
    f(drift.lookUniformX);
    f(drift.lookY);
    for (final v in drift.psyUniforms) {
      f(v);
    }

    final recorder = ui.PictureRecorder();
    Canvas(recorder).drawRect(
      Rect.fromLTWH(0, 0, w.toDouble(), h.toDouble()),
      Paint()..shader = shader,
    );
    final picture = recorder.endRecording();
    final image = picture.toImageSync(w, h);
    picture.dispose();
    canvas.drawImageRect(
      image,
      Rect.fromLTWH(0, 0, w.toDouble(), h.toDouble()),
      Offset.zero & size,
      Paint()..filterQuality = FilterQuality.low,
    );
    image.dispose();
  }

  @override
  bool shouldRepaint(covariant FractalPainter old) => old.shader != shader || old.dpr != dpr;
}
