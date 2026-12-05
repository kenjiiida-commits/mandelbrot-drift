// 映像を選ぶ画面：見本の絵のタイル・名前で探す・気分で選ぶ・最近見たもの・お気に入り・分類
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'drift.dart';

/// 分類（メニューの見出し）と、その中の模様の番号
const List<(String, List<int>)> pickerCats = [
  ('数学の模様', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 17, 18]),
  ('万華鏡と極彩色', [11, 16, 23]),
  ('自然とやすらぎ', [12, 13, 14, 15, 24, 30]),
  ('没入の旅', [19, 20, 21, 22]),
  ('不思議な世界', [25, 26]),
  ('気持ちいい・引き込まれる', [27, 28, 29]),
];

/// 画面をなぞって切り替えるときの順番（分類の順）
final List<int> pickerOrder = [for (final c in pickerCats) ...c.$2];

/// 種類のある模様と、その種類の数（見本の絵の並び順に使う）
const Map<int, int> variantCounts = {11: 18, 16: 6, 22: 10, 23: 20, 24: 6, 25: 8, 26: 8, 27: 8, 28: 7, 29: 6, 30: 8};

bool hasVariantsOf(int p) => variantCounts.containsKey(p);

const Map<int, String> _baseNames = {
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
};

String patternName(int p) => _baseNames[p] ?? patternList[p].name;

/// 気分で選ぶ：その気分に合う映像（"模様" または "模様:種類"）
const List<(String, List<String>)> moods = [
  ('くつろぎたい', ['24:0', '24:1', '24:2', '24:3', '24:4', '24:5', '30:0', '30:1', '30:4', '30:5', '30:6', '30:7', '12', '13', '14', '15']),
  ('ぼーっとしたい', ['27:0', '27:1', '27:2', '27:3', '27:4', '27:5', '27:6', '27:7', '30:2', '30:3', '11', '10', '7', '18', '3']),
  ('目を覚ましたい', ['25:0', '25:1', '25:2', '25:3', '25:4', '25:5', '25:6', '25:7', '21', '23', '22']),
  ('わくわくしたい', ['28:0', '28:1', '28:2', '28:3', '28:4', '28:5', '28:6', '29:0', '29:1', '29:2', '29:3', '29:4', '29:5', '19', '20', '16', '0']),
];

// ───────── 見本の絵：1枚の画像（12列）に、全部の模様と種類が並んでいる ─────────

const int _thumbCols = 12;
final List<int> _thumbOffset = () {
  final out = <int>[];
  var o = 0;
  for (var p = 0; p < patternList.length; p++) {
    out.add(o);
    o += variantCounts[p] ?? 1;
  }
  return out;
}();

ui.Image? _sprite;
Future<ui.Image?>? _loading;

Future<ui.Image?> loadThumbSprite() {
  return _loading ??= () async {
    try {
      final data = await rootBundle.load('assets/thumbs.jpg');
      final codec = await ui.instantiateImageCodec(data.buffer.asUint8List());
      final frame = await codec.getNextFrame();
      _sprite = frame.image;
    } catch (e) {
      debugPrint('見本の絵を読めませんでした: $e');
    }
    return _sprite;
  }();
}

class _ThumbPainter extends CustomPainter {
  _ThumbPainter(this.p, this.v);
  final int p, v;

  @override
  void paint(Canvas canvas, Size size) {
    final img = _sprite;
    if (img == null || p >= _thumbOffset.length) {
      canvas.drawRect(Offset.zero & size, Paint()..color = const Color(0xFF1A1A22));
      return;
    }
    final n = variantCounts[p] ?? 1;
    final i = _thumbOffset[p] + v.clamp(0, n - 1);
    final tw = img.width / _thumbCols;
    final th = tw * 16 / 9;
    final src = Rect.fromLTWH((i % _thumbCols) * tw, (i ~/ _thumbCols) * th, tw, th);
    canvas.drawImageRect(img, src, Offset.zero & size, Paint()..filterQuality = FilterQuality.medium);
  }

  @override
  bool shouldRepaint(_ThumbPainter old) => old.p != p || old.v != v;
}

/// 映像を選ぶ画面（下から全面に出てくる）
class PickerSheet extends StatefulWidget {
  const PickerSheet({
    super.key,
    required this.drift,
    required this.favs,
    required this.recent,
    required this.currentMood,
    required this.onPlay,
    required this.onToggleFav,
    required this.onMood,
    required this.onAuto,
  });

  final Drift drift;
  final List<String> favs;
  final List<String> recent;
  final int currentMood;
  final void Function(String key) onPlay;
  final void Function(String key) onToggleFav;
  final void Function(int mood) onMood;
  final VoidCallback onAuto;

  @override
  State<PickerSheet> createState() => _PickerSheetState();
}

class _PickerSheetState extends State<PickerSheet> {
  String query = '';
  final Set<int> openCats = {};
  final Set<int> openVars = {};

  @override
  void initState() {
    super.initState();
    for (var ci = 0; ci < pickerCats.length; ci++) {
      if (pickerCats[ci].$2.contains(widget.drift.pattern)) openCats.add(ci);
    }
    if (_sprite == null) loadThumbSprite().then((_) => mounted ? setState(() {}) : null);
  }

  void _play(String key) {
    widget.onPlay(key);
    Navigator.pop(context);
  }

  Widget _tile(int p, int v, String label) {
    final key = v < 0 ? '$p' : '$p:$v';
    final d = widget.drift;
    final current = v < 0 ? d.pattern == p && (!hasVariantsOf(p) || !d.kHold) : d.pattern == p && d.variant == v;
    final fav = widget.favs.contains(key);
    return GestureDetector(
      onTap: () => _play(key),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(10),
        child: Container(
          decoration: BoxDecoration(
            border: Border.all(color: current ? const Color(0xFF4C8DFF) : Colors.transparent, width: 2),
            borderRadius: BorderRadius.circular(10),
          ),
          child: AspectRatio(
            aspectRatio: 9 / 16,
            child: Stack(
              fit: StackFit.expand,
              children: [
                CustomPaint(painter: _ThumbPainter(p, v < 0 ? 0 : v)),
                Positioned(
                  left: 0,
                  right: 0,
                  bottom: 0,
                  child: Container(
                    padding: const EdgeInsets.fromLTRB(6, 16, 6, 5),
                    decoration: const BoxDecoration(
                      gradient: LinearGradient(
                        begin: Alignment.topCenter,
                        end: Alignment.bottomCenter,
                        colors: [Color(0x00000000), Color(0xD9000000)],
                      ),
                    ),
                    child: Text(label, style: const TextStyle(fontSize: 12, height: 1.3, color: Colors.white)),
                  ),
                ),
                Positioned(
                  right: 0,
                  top: 0,
                  child: GestureDetector(
                    onTap: () => setState(() => widget.onToggleFav(key)),
                    child: Padding(
                      padding: const EdgeInsets.all(4),
                      child: Icon(fav ? Icons.star : Icons.star_border,
                          color: fav ? const Color(0xFFFFCF3F) : Colors.white70, size: 24),
                    ),
                  ),
                ),
                if (v < 0 && hasVariantsOf(p))
                  Positioned(
                    left: 4,
                    top: 4,
                    child: GestureDetector(
                      onTap: () => setState(() => openVars.contains(p) ? openVars.remove(p) : openVars.add(p)),
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 4),
                        decoration: BoxDecoration(color: const Color(0xA6000000), borderRadius: BorderRadius.circular(6)),
                        child: Text('${variantCounts[p]}種類 ${openVars.contains(p) ? '▾' : '▸'}',
                            style: const TextStyle(fontSize: 11, color: Color(0xFFCCEEEE))),
                      ),
                    ),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget? _keyTile(String k) {
    final parts = k.split(':');
    final p = int.tryParse(parts[0]) ?? -1;
    if (p < 0 || p >= patternList.length) return null;
    if (parts.length == 1) return _tile(p, -1, patternName(p));
    final v = int.tryParse(parts[1]) ?? -1;
    final names = Drift.namesFor(p);
    if (v < 0 || v >= names.length) return null;
    return _tile(p, v, names[v]);
  }

  Widget _grid(List<Widget> tiles) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(12, 4, 12, 8),
      child: GridView.count(
        crossAxisCount: 3,
        shrinkWrap: true,
        physics: const NeverScrollableScrollPhysics(),
        mainAxisSpacing: 8,
        crossAxisSpacing: 8,
        childAspectRatio: 9 / 16,
        children: tiles,
      ),
    );
  }

  Widget _row(List<Widget> tiles) {
    return SizedBox(
      height: 170,
      child: ListView.separated(
        padding: const EdgeInsets.symmetric(horizontal: 12),
        scrollDirection: Axis.horizontal,
        itemCount: tiles.length,
        separatorBuilder: (_, __) => const SizedBox(width: 8),
        itemBuilder: (_, i) => SizedBox(width: 96, child: tiles[i]),
      ),
    );
  }

  Widget _section(String title, {String sub = '', VoidCallback? onTap}) {
    return InkWell(
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 14, 16, 6),
        child: Row(
          children: [
            Expanded(
              child: Text(title, style: const TextStyle(fontWeight: FontWeight.w600, color: Color(0xFFCFD8FF), fontSize: 15)),
            ),
            Text(sub, style: const TextStyle(color: Colors.white54, fontSize: 12)),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final q = query.trim();
    final children = <Widget>[];
    if (q.isNotEmpty) {
      // 名前で探す
      final tiles = <Widget>[];
      for (var p = 0; p < patternList.length; p++) {
        if (patternName(p).contains(q)) tiles.add(_tile(p, -1, patternName(p)));
        if (hasVariantsOf(p)) {
          final names = Drift.namesFor(p);
          for (var v = 0; v < names.length; v++) {
            if (names[v].contains(q) || patternName(p).contains(q)) tiles.add(_tile(p, v, names[v]));
          }
        }
      }
      children.add(_section('「$q」の映像', sub: '${tiles.length}件'));
      children.add(_grid(tiles));
    } else {
      final recent = [for (final k in widget.recent) _keyTile(k)].whereType<Widget>().toList();
      if (recent.isNotEmpty) {
        children.add(_section('最近見たもの'));
        children.add(_row(recent));
      }
      final favs = [for (final k in widget.favs) _keyTile(k)].whereType<Widget>().toList();
      if (favs.isNotEmpty) {
        children.add(_section('★ お気に入り', sub: '${favs.length}'));
        children.add(_grid(favs));
      }
      for (var ci = 0; ci < pickerCats.length; ci++) {
        final open = openCats.contains(ci);
        final cat = pickerCats[ci];
        children.add(_section('${open ? '▼' : '▶'} ${cat.$1}', sub: '${cat.$2.length}種類', onTap: () {
          setState(() => open ? openCats.remove(ci) : openCats.add(ci));
        }));
        if (!open) continue;
        children.add(_grid([for (final p in cat.$2) _tile(p, -1, patternName(p))]));
        for (final p in cat.$2) {
          if (!hasVariantsOf(p) || !openVars.contains(p)) continue;
          final names = Drift.namesFor(p);
          children.add(Container(
            margin: const EdgeInsets.fromLTRB(10, 0, 10, 8),
            decoration: BoxDecoration(color: const Color(0x0AFFFFFF), borderRadius: BorderRadius.circular(12)),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                _section('${patternName(p)}の種類', sub: '選ぶと、その種類をずっと見ます'),
                _grid([for (var v = 0; v < names.length; v++) _tile(p, v, names[v])]),
              ],
            ),
          ));
        }
      }
      children.add(const Padding(
        padding: EdgeInsets.fromLTRB(16, 8, 16, 20),
        child: Text(
          '☆でお気に入り。「○種類」で種類の一覧が開きます。画面を左右にさっとなぞると次の模様、上下になぞると次の種類に切り替わります。',
          style: TextStyle(fontSize: 12, color: Colors.white54, height: 1.6),
        ),
      ));
    }
    return SafeArea(
      child: SizedBox(
        height: MediaQuery.of(context).size.height * 0.9,
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(14, 12, 14, 4),
              child: TextField(
                decoration: const InputDecoration(
                  prefixIcon: Icon(Icons.search),
                  hintText: '名前で探す（例：シャボン、オーロラ、万華鏡）',
                  isDense: true,
                  border: OutlineInputBorder(),
                ),
                onChanged: (v) => setState(() => query = v),
              ),
            ),
            SizedBox(
              height: 44,
              child: ListView(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
                children: [
                  for (var mi = 0; mi < moods.length; mi++)
                    Padding(
                      padding: const EdgeInsets.only(right: 6),
                      child: ChoiceChip(
                        label: Text(moods[mi].$1),
                        selected: widget.currentMood == mi,
                        onSelected: (_) {
                          widget.onMood(mi);
                          Navigator.pop(context);
                        },
                      ),
                    ),
                  ChoiceChip(
                    label: const Text('おまかせ（全部）'),
                    selected: widget.currentMood < 0 && widget.drift.autoCycle,
                    onSelected: (_) {
                      widget.onAuto();
                      Navigator.pop(context);
                    },
                  ),
                ],
              ),
            ),
            Expanded(child: ListView(children: children)),
          ],
        ),
      ),
    );
  }
}
