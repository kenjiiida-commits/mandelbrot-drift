import 'dart:ui' as ui;

/// 模様のグループごとに分けた小さなGPUプログラムをまとめて持つ。
/// スマホのGPUは大きすぎるプログラムを準備しきれず真っ黒になることがあるので、
/// いま見ている模様のグループだけを読み込んで使う。
class ShaderSet {
  ShaderSet(this.onLoaded);

  /// 読み込みが終わったときに呼ぶ（画面を描き直すため）
  final void Function() onLoaded;

  final Map<String, ui.FragmentShader> _ready = {};
  final Map<String, Future<ui.FragmentShader>> _loading = {};
  Object? lastError;

  static String groupOf(int mode) {
    if (mode == 5) return 'md_kaleido';
    if (mode >= 10 && mode <= 14) return 'md_immersive';
    if (mode == 15) return 'md_psy';
    if (mode == 16) return 'md_calm';
    if (mode == 17 || mode == 18) return 'md_strange';
    if (mode >= 19 && mode <= 21) return 'md_satis';
    if (mode == 22) return 'md_bubble';
    return 'md_basic';
  }

  /// すぐ使えるならそのプログラムを返す。まだなら読み込みを始めて null を返す
  ui.FragmentShader? get(int mode) {
    final g = groupOf(mode);
    final s = _ready[g];
    if (s == null) ensure(mode);
    return s;
  }

  /// 読み込みが終わるまで待ってから返す（録画や静止画保存で使う）
  Future<ui.FragmentShader> ensure(int mode) {
    final g = groupOf(mode);
    final s = _ready[g];
    if (s != null) return Future.value(s);
    return _loading.putIfAbsent(g, () async {
      try {
        final p = await ui.FragmentProgram.fromAsset('shaders/$g.frag');
        final sh = p.fragmentShader();
        _ready[g] = sh;
        onLoaded();
        return sh;
      } catch (e) {
        lastError = e;
        _loading.remove(g);
        onLoaded();
        rethrow;
      }
    });
  }

  void dispose() {
    for (final s in _ready.values) {
      s.dispose();
    }
    _ready.clear();
  }
}
