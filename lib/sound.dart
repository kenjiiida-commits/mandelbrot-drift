// 環境音：その場で計算して作り、つなぎ目なくループさせて鳴らす
import 'dart:async';
import 'dart:math' as math;
import 'dart:typed_data';

import 'package:audioplayers/audioplayers.dart';
import 'package:flutter/foundation.dart';

/// 音の種類：0=静かな和音 1=風 2=洞窟 3=ワープ 4=たき火 5=雨 6=シャボンの泡
const int scapePad = 0, scapeWind = 1, scapeCave = 2, scapeWarp = 3, scapeFire = 4, scapeRain = 5, scapeBubble = 6;

const int _sr = 22050; // 1秒あたりの音の数
const double _len = 24.0; // 24秒でひと回りする
const int _n = 529200; // _sr * _len

/// ループの長さでちょうど割り切れる周波数に丸める（つなぎ目で音が途切れないように）
double _q(double f) => (f * _len).roundToDouble() / _len;

class _Rng {
  _Rng(this._x);
  int _x;
  double next() {
    _x = (_x * 1103515245 + 12345) & 0x7fffffff;
    return _x / 0x7fffffff;
  }
}

void _normalize(Float64List x, double peak) {
  var m = 1e-9;
  for (final v in x) {
    if (v.abs() > m) m = v.abs();
  }
  for (var i = 0; i < x.length; i++) {
    x[i] = x[i] / m * peak;
  }
}

/// 雑音をなめらかにして（風のような音）、始めと終わりを重ねてつなぎ目をなくす
Float64List _noiseLoop(int seed, double Function(double t) cutoff) {
  const f = _sr; // 1秒分を重ねる
  const m = _n + f;
  final rnd = _Rng(seed);
  final y = Float64List(m);
  var s = 0.0;
  for (var i = 0; i < m; i++) {
    final a = 1 - math.exp(-2 * math.pi * math.max(20.0, cutoff(i / _sr)) / _sr); // 明るさがマイナスだと計算が発散するので下限を付ける
    s += a * (rnd.next() * 2 - 1 - s);
    y[i] = s;
  }
  final out = Float64List(_n);
  for (var i = 0; i < _n; i++) {
    out[i] = y[i];
  }
  for (var i = 0; i < f; i++) {
    final k = i / f;
    out[i] = y[_n + i] * math.sqrt(1 - k) + y[i] * math.sqrt(k);
  }
  return out;
}

double _sin(double f, double t) => math.sin(2 * math.pi * f * t);

Float64List _pad() {
  const notes = [110.0, 164.81, 220.0, 261.63, 329.63, 392.0];
  final x = Float64List(_n);
  for (var k = 0; k < notes.length; k++) {
    final f1 = _q(notes[k]), f2 = _q(notes[k] * 1.004);
    final m = 1 + k % 3;
    for (var i = 0; i < _n; i++) {
      final t = i / _sr;
      final env = 0.5 + 0.5 * math.sin(2 * math.pi * m * t / _len + k * 1.3);
      x[i] += (_sin(f1, t) + 0.6 * _sin(f2, t)) * env / (1 + k * 0.35);
    }
  }
  _normalize(x, 0.5);
  return x;
}

Float64List _wind() {
  final n = _noiseLoop(7, (t) => 420 + 220 * math.sin(2 * math.pi * 2 * t / _len) + 120 * math.sin(2 * math.pi * 5 * t / _len));
  _normalize(n, 1);
  final x = Float64List(_n);
  final a = _q(55), b = _q(82.4);
  for (var i = 0; i < _n; i++) {
    final t = i / _sr;
    final gust = 0.55 + 0.45 * math.sin(2 * math.pi * 3 * t / _len) * math.sin(2 * math.pi * t / _len + 0.7);
    x[i] = n[i] * gust + (0.25 * _sin(a, t) + 0.18 * _sin(b, t)) * 0.5;
  }
  _normalize(x, 0.6);
  return x;
}

Float64List _cave() {
  final x = Float64List(_n);
  final a = _q(55), b = _q(82.4), c = _q(110.3);
  for (var i = 0; i < _n; i++) {
    final t = i / _sr;
    x[i] = _sin(a, t) + 0.7 * _sin(b, t) * (0.6 + 0.4 * math.sin(2 * math.pi * 2 * t / _len)) + 0.3 * _sin(c, t);
  }
  _normalize(x, 0.35);
  final rumble = _noiseLoop(11, (t) => 120.0);
  _normalize(rumble, 0.12);
  for (var i = 0; i < _n; i++) {
    x[i] += rumble[i];
  }
  // 水滴の音と、洞窟の壁から返ってくる響き
  final rnd = _Rng(5);
  final dl = (_sr * 0.6).round();
  for (var k = 0; k < 18; k++) {
    final st = (rnd.next() * _n).floor();
    final f = 1300 + rnd.next() * 1300;
    final amp = (0.5 + 0.5 * rnd.next()) * 0.35;
    for (final echo in const [
      [0.0, 1.0],
      [0.13, 0.4],
      [0.27, 0.2],
      [0.41, 0.1]
    ]) {
      final off = st + (echo[0] * _sr).round();
      for (var j = 0; j < dl; j++) {
        final tt = j / _sr;
        x[(off + j) % _n] += math.sin(2 * math.pi * (f * tt - 300 * tt * tt)) * math.exp(-tt * 14) * amp * echo[1];
      }
    }
  }
  _normalize(x, 0.6);
  return x;
}

Float64List _warp() {
  final x = Float64List(_n);
  final hs = [for (var h = 1; h <= 8; h++) _q(55.0 * h)];
  final s1 = _q(880), s2 = _q(1320);
  for (var i = 0; i < _n; i++) {
    final t = i / _sr;
    final b = 0.5 + 0.5 * math.sin(2 * math.pi * 2 * t / _len);
    var v = 0.0;
    for (var h = 1; h <= 8; h++) {
      v += _sin(hs[h - 1], t) / h * math.exp(-h * (1.5 - b) * 0.6);
    }
    x[i] = v;
  }
  _normalize(x, 0.5);
  final whoosh = _noiseLoop(3, (t) => 900 + 700 * math.sin(2 * math.pi * 3 * t / _len));
  _normalize(whoosh, 0.25);
  for (var i = 0; i < _n; i++) {
    final t = i / _sr;
    final shimmer = (0.3 * _sin(s1, t) + 0.2 * _sin(s2, t)) * (0.5 + 0.5 * math.sin(2 * math.pi * 12 * t / _len));
    x[i] += whoosh[i] * (0.6 + 0.4 * math.sin(2 * math.pi * 3 * t / _len)) + shimmer * 0.15;
  }
  _normalize(x, 0.6);
  return x;
}

Float64List _make(int kind) {
  switch (kind) {
    case scapeWind:
      return _wind();
    case scapeCave:
      return _cave();
    case scapeWarp:
      return _warp();
    case scapeFire:
      return _fire();
    case scapeRain:
      return _rain();
    case scapeBubble:
      return _bubble();
    default:
      return _pad();
  }
}

/// たき火：低い炎のゴーという音に、パチパチとはぜる音をばらばらに重ねる
Float64List _fire() {
  final x = _noiseLoop(21, (t) => 240 + 90 * math.sin(2 * math.pi * 3 * t / _len));
  _normalize(x, 0.22);
  final rnd = _Rng(29);
  final grit = _Rng(31);
  for (var k = 0; k < 420; k++) {
    final st = (rnd.next() * _n).floor();
    final burst = rnd.next() < 0.25 ? 3 + (rnd.next() * 4).floor() : 1; // ときどき連続してはぜる
    for (var b = 0; b < burst; b++) {
      final off = st + (rnd.next() * 0.12 * _sr).round();
      final r = rnd.next();
      final amp = 0.05 + 0.7 * r * r * r;
      final decay = 120 + 400 * rnd.next();
      final len = (_sr * 0.05).round();
      final thump = amp > 0.4 ? _q(120 + 80 * rnd.next()) : 0.0;
      for (var j = 0; j < len; j++) {
        final tt = j / _sr;
        var v = (grit.next() * 2 - 1) * math.exp(-tt * decay) * amp;
        if (thump > 0) v += math.sin(2 * math.pi * thump * tt) * math.exp(-tt * 60) * amp * 0.5;
        x[(off + j) % _n] += v;
      }
    }
  }
  // 大きなはぜ音をやわらげる
  _normalize(x, 1);
  for (var i = 0; i < _n; i++) {
    final e = math.exp(2 * x[i] * 3);
    x[i] = (e - 1) / (e + 1);
  }
  _normalize(x, 0.6);
  return x;
}

/// シャボンの泡：やわらかい高めの和音に、「ぽわん」と泡がはじける音をときどき重ねる
Float64List _bubble() {
  final x = Float64List(_n);
  const notes = [261.63, 329.63, 392.0, 523.25, 659.25];
  for (var k = 0; k < notes.length; k++) {
    final f = _q(notes[k]);
    for (var i = 0; i < _n; i++) {
      final t = i / _sr;
      final env = 0.5 + 0.5 * math.sin(2 * math.pi * (1 + k % 2) * t / _len + k * 1.7);
      x[i] += math.sin(2 * math.pi * f * t) * env / (1.5 + k * 0.5);
    }
  }
  _normalize(x, 0.18);
  final water = _noiseLoop(53, (t) => 350.0);
  _normalize(water, 0.06);
  for (var i = 0; i < _n; i++) {
    x[i] += water[i];
  }
  final rnd = _Rng(59);
  final len = (_sr * 0.35).round();
  for (var k = 0; k < 46; k++) {
    final st = (rnd.next() * _n).floor();
    final f0 = 320 + 650 * rnd.next();
    final amp = 0.06 + 0.16 * rnd.next() * rnd.next();
    var ph = 0.0;
    for (var j = 0; j < len; j++) {
      final tt = j / _sr;
      ph += 2 * math.pi * f0 * (1 + 0.9 * (1 - math.exp(-tt * 28))) / _sr; // ぽわん：高さがすっと上がる
      x[(st + j) % _n] += math.sin(ph) * math.exp(-tt * 14) * math.min(1.0, tt * 600) * amp;
    }
  }
  _normalize(x, 0.6);
  return x;
}

/// 雨：さあっという雨音に、窓に当たる小さな粒の音を重ねる
Float64List _rain() {
  final hiss = _noiseLoop(41, (t) => 2600 + 500 * math.sin(2 * math.pi * 2 * t / _len));
  _normalize(hiss, 0.45);
  final low = _noiseLoop(43, (t) => 380.0);
  _normalize(low, 0.25);
  final x = Float64List(_n);
  for (var i = 0; i < _n; i++) {
    final t = i / _sr;
    final swell = 0.8 + 0.2 * math.sin(2 * math.pi * 3 * t / _len) * math.sin(2 * math.pi * t / _len + 1.1);
    x[i] = (hiss[i] + low[i]) * swell;
  }
  final rnd = _Rng(47);
  final len = (_sr * 0.03).round();
  for (var k = 0; k < 1600; k++) {
    final st = (rnd.next() * _n).floor();
    final f = 1800 + 3500 * rnd.next();
    final amp = 0.03 + 0.12 * rnd.next() * rnd.next();
    for (var j = 0; j < len; j++) {
      final tt = j / _sr;
      x[(st + j) % _n] += math.sin(2 * math.pi * f * tt) * math.exp(-tt * 160) * amp;
    }
  }
  _normalize(x, 0.6);
  return x;
}

// ───────── 気持ちいい世界：映像の動きとぴったり合った音（1周ぶん、つなぎ目なくループする） ─────────
// 音の種類番号 100〜107 が、気持ちいい世界の 0〜7 番（振り子・色の棒・歯車・砂・ぷるぷる・玉・ドミノ・点の波）

const List<double> sceneLens = [60, 12, 8 * 2 * math.pi / (20 * 0.35), 4, 3.2, 11.7, 11, 4];

Float64List sceneSound(int v, int sr) {
  final P = sceneLens[v];
  final n = (P * sr).round();
  final x = Float64List(n);
  const tau = 2 * math.pi;
  final rnd = _Rng(7 + v * 31);
  void put(int i, double val) {
    x[((i % n) + n) % n] += val;
  }

  double qf(double f) => math.max(1, (f * P).round()) / P; // ループの長さにぴったり合う高さ
  // はじく音（ポーン）
  void pluck(double t, double f, double amp, double dec) {
    final i0 = (t * sr).round(), len = (sr * dec * 5).round();
    for (var j = 0; j < len; j++) {
      final tt = j / sr;
      put(i0 + j, amp * math.min(1.0, tt * 400) * math.exp(-tt / dec) *
          (math.sin(tau * f * tt) + 0.3 * math.sin(tau * 2 * f * tt) + 0.12 * math.sin(tau * 3 * f * tt)));
    }
  }

  // カチッ・カタッ（短い雑音）
  void click(double t, double amp, double bright, [double dec = 160]) {
    final i0 = (t * sr).round(), len = (sr * 0.06).round();
    var s = 0.0;
    final a = 1 - math.exp(-tau * bright / sr);
    for (var j = 0; j < len; j++) {
      final tt = j / sr;
      s += a * (rnd.next() * 2 - 1 - s);
      put(i0 + j, amp * s * math.exp(-tt * dec) * 3);
    }
  }

  // ざあっ・しゃっ（ふくらんでしぼむ雑音）。grain>0 でざくざくした手ざわり
  void swell(double t0, double t1, double amp, double bright, double grain) {
    final i0 = (t0 * sr).round(), len = ((t1 - t0) * sr).round();
    var s = 0.0, g = 1.0;
    final a = 1 - math.exp(-tau * bright / sr);
    final gstep = (sr * 0.012).round();
    for (var j = 0; j < len; j++) {
      s += a * (rnd.next() * 2 - 1 - s);
      if (grain > 0 && j % gstep == 0) {
        final r = rnd.next();
        g = 0.3 + 0.7 * r * r * (1 + grain);
      }
      put(i0 + j, amp * s * math.sin(math.pi * j / len) * (grain > 0 ? g : 1) * 2);
    }
  }

  // ぽふっ・ことっ（低い音）
  void thud(double t, double f, double amp) {
    final i0 = (t * sr).round(), len = (sr * 0.35).round();
    for (var j = 0; j < len; j++) {
      final tt = j / sr;
      put(i0 + j, amp * math.sin(tau * f * tt) * math.exp(-tt * 14) * math.min(1.0, tt * 800));
    }
  }

  // ぷるん（高さが揺れながら消える）
  void boing(double t, double f, double amp) {
    final i0 = (t * sr).round(), len = (sr * 0.9).round();
    var ph = 0.0;
    for (var j = 0; j < len; j++) {
      final tt = j / sr;
      ph += tau * f * (1 + 0.18 * math.exp(-tt * 5) * math.sin(tau * 9 * tt)) / sr;
      put(i0 + j, amp * math.sin(ph) * math.exp(-tt * 4.5) * math.min(1.0, tt * 300));
    }
  }

  // 静かな下じき（ループに合わせた高さ）
  void bed(List<double> fs, double amp) {
    final qs = fs.map(qf).toList();
    for (var i = 0; i < n; i++) {
      final t = i / sr;
      var s = 0.0;
      for (var k = 0; k < qs.length; k++) {
        s += math.sin(tau * qs[k] * t + k) * (0.6 + 0.4 * math.sin(tau * t / P + k * 2));
      }
      x[i] += amp * s / qs.length;
    }
  }

  const penta = [0, 2, 4, 7, 9];
  double note(int k, double base) => base * math.pow(2, (penta[k % 5] + 12 * (k ~/ 5)) / 12).toDouble();

  switch (v) {
    case 0: { // 振り子：そろう瞬間にチャイム、2列に分かれる瞬間に小さな音
      bed([110, 164.8, 220], 0.05);
      final f0 = [880.0, 1318.5, 1760.0, 2637.0];
      for (var i = 0; i < 4; i++) {
        pluck(0.0, f0[i], 0.22 / (i + 1), 2.5);
      }
      pluck(30.0, 660, 0.1, 1.5);
      pluck(30.0, 990, 0.05, 1.5);
      break;
    }
    case 1: { // 色の棒：着いたらカチッ（低い棒から高い音へ）、そろったらきらり、ばらけるときに しゃっ
      bed([146.8, 220], 0.03);
      for (var i = 0; i < 24; i++) {
        final t = (0.24 + i / 24 * 0.55) * 12;
        click(t, 0.18, 3500);
        pluck(t, note(i, 392), 0.12, 0.25);
      }
      final f1 = [1568.0, 2093.0, 2637.0];
      for (var i = 0; i < 3; i++) {
        pluck(0.8 * 12, f1[i], 0.12, 1.2 - i * 0.2);
      }
      swell(0.88 * 12, 12.0, 0.12, 2500, 0);
      break;
    }
    case 2: { // 歯車：カチ・コチと規則正しく
      final d = P / 8;
      bed([73.4, 110], 0.04);
      for (var k = 0; k < 8; k++) {
        click(k * d, k.isOdd ? 0.16 : 0.22, k.isOdd ? 2500 : 4200, 220);
        thud(k * d, k.isOdd ? 190 : 240, 0.05);
      }
      for (var k = 0; k < 16; k++) {
        click(k * d / 2 + d / 4, 0.05, 6000, 300);
      }
      break;
    }
    case 3: { // 砂を切る：ざくっ → ぽふっ → さらさら
      bed([98, 147], 0.03);
      swell(0.5, 1.2, 0.35, 3800, 1.5);
      click(1.2, 0.15, 1500, 90);
      thud(2.64, 90, 0.35);
      swell(2.6, 3.0, 0.1, 1800, 1.0);
      swell(3.12, 4.0, 0.05, 1200, 0.5);
      break;
    }
    case 4: { // ぷるぷるの玉：むにゅ…（つぶれる）→ ぷるん（戻る）
      bed([130.8, 196], 0.03);
      final len = (1.28 * sr).round();
      var ph = 0.0;
      for (var j = 0; j < len; j++) {
        final tt = j / sr, u = tt / 1.28;
        ph += tau * (170 - 60 * u) / sr;
        put(j, 0.16 * math.sin(ph + 0.5 * math.sin(ph * 0.5)) * math.sin(math.pi * math.min(1.0, u * 1.1) * 0.5) * (1 - math.pow(u, 8).toDouble()));
      }
      swell(0.1, 1.28, 0.05, 600, 0);
      boing(1.28, 300, 0.32);
      break;
    }
    case 5: { // 転がる玉：レールに着くとコトン、転がる間はごろごろ
      bed([110, 165], 0.03);
      for (var m = 0; m < 3; m++) {
        for (var k = 0; k < 6; k++) {
          final t = k * 1.95 + 0.35 - m * 11.7 / 3;
          thud(t, 260.0 + 40 * k + 30 * m, 0.22);
          click(t, 0.12, 2500, 200);
          swell(t, t + 1.6, 0.025, 300.0 + 40 * k, 0);
        }
      }
      break;
    }
    case 6: { // ドミノ：カタカタカタ…、最後にぱたん、起き上がるときに しゃらっ
      bed([123.5, 185], 0.03);
      for (var g = 0; g < 36; g++) {
        final t = (g + 2) / 37 * 0.62 * 11;
        click(t, 0.25, 3000 + 1500 * rnd.next(), 260);
        thud(t, 400.0 + 80 * (g % 3), 0.04);
      }
      thud(0.62 * 11 + 0.15, 120, 0.2);
      swell(0.86 * 11, 0.98 * 11, 0.08, 3000, 0.8);
      break;
    }
    default: { // 点の波：4秒でひと呼吸する和音
      final a1 = qf(220), a2 = qf(277.2), a3 = qf(329.6);
      for (var i = 0; i < n; i++) {
        final t = i / sr, br = 0.5 - 0.5 * math.cos(tau * t / P);
        x[i] += 0.12 * br * (math.sin(tau * a1 * t) + 0.7 * math.sin(tau * a2 * t) + 0.5 * math.sin(tau * a3 * t)) / 2.2;
      }
      pluck(0.0, 880, 0.05, 1.2);
    }
  }
  // 大きすぎる音をやわらげて、全体の音量をそろえる
  _normalize(x, 1);
  for (var i = 0; i < n; i++) {
    final e = math.exp(2 * x[i] * 2.5);
    x[i] = (e - 1) / (e + 1);
  }
  _normalize(x, 0.6);
  return x;
}

/// 音を作ってWAV形式のデータにする（別の処理の流れで計算するため、トップレベルの関数にしている）
Uint8List makeScapeWav(int kind) {
  final x = kind >= 100 ? sceneSound(kind - 100, _sr) : _make(kind);
  final d = ByteData(44 + x.length * 2);
  void tag(int o, String s) {
    for (var i = 0; i < 4; i++) {
      d.setUint8(o + i, s.codeUnitAt(i));
    }
  }

  tag(0, 'RIFF');
  d.setUint32(4, 36 + x.length * 2, Endian.little);
  tag(8, 'WAVE');
  tag(12, 'fmt ');
  d.setUint32(16, 16, Endian.little);
  d.setUint16(20, 1, Endian.little);
  d.setUint16(22, 1, Endian.little);
  d.setUint32(24, _sr, Endian.little);
  d.setUint32(28, _sr * 2, Endian.little);
  d.setUint16(32, 2, Endian.little);
  d.setUint16(34, 16, Endian.little);
  tag(36, 'data');
  d.setUint32(40, x.length * 2, Endian.little);
  for (var i = 0; i < x.length; i++) {
    var v = x[i];
    if (v > 1) v = 1;
    if (v < -1) v = -1;
    d.setInt16(44 + i * 2, (v * 32767).round(), Endian.little);
  }
  return d.buffer.asUint8List();
}

/// 模様に合わせて環境音を切り替えて鳴らす
class SoundEngine {
  final AudioPlayer _player = AudioPlayer();
  final Map<int, Uint8List> _cache = {};
  bool enabled = false;
  bool _paused = false;
  int _current = -1;
  int _want = scapePad;
  bool _busy = false;
  double _vol = 0;

  /// 気持ちいい世界の音を、映像の時刻に合わせるための「いまの映像の時刻（秒）」
  double Function()? clock;

  Future<void> init() async {
    await _player.setReleaseMode(ReleaseMode.loop);
  }

  void dispose() {
    _player.dispose();
  }

  void setScape(int kind) {
    _want = kind;
    _apply();
  }

  void toggle() {
    enabled = !enabled;
    _apply();
  }

  /// アプリが裏に回ったら止め、戻ったら続きを鳴らす
  void pauseForBackground() {
    _paused = true;
    if (_current >= 0) _player.pause();
  }

  void resumeFromBackground() {
    _paused = false;
    if (enabled && _current >= 0) _player.resume();
  }

  /// 気持ちいい世界の音を、映像の時刻にそろえる
  Future<void> _syncTo(int k) async {
    final c = clock;
    if (c == null) return;
    final len = sceneLens[k - 100];
    final want = c() % len;
    await _player.seek(Duration(milliseconds: (want * 1000).round()));
  }

  /// ときどき呼んで、音と映像が0.1秒以上ずれていたら直す
  Future<void> resync() async {
    final k = _current;
    final c = clock;
    if (k < 100 || c == null || _busy || !enabled || _paused) return;
    try {
      final pos = await _player.getCurrentPosition();
      if (pos == null) return;
      final len = sceneLens[k - 100];
      final want = c() % len;
      var diff = (pos.inMilliseconds / 1000 - want).abs();
      diff = math.min(diff, len - diff);
      if (diff > 0.1) await _player.seek(Duration(milliseconds: (want * 1000).round()));
    } catch (e) {
      debugPrint('音の位置を合わせられませんでした: $e');
    }
  }

  Future<void> _fadeTo(double v) async {
    final from = _vol;
    for (var i = 1; i <= 8; i++) {
      _vol = from + (v - from) * i / 8;
      await _player.setVolume(_vol);
      await Future<void>.delayed(const Duration(milliseconds: 60));
    }
  }

  Future<void> _apply() async {
    if (_busy) return;
    _busy = true;
    try {
      while (true) {
        if (!enabled || _paused) {
          if (_current >= 0) {
            await _fadeTo(0);
            await _player.stop();
            _current = -1;
          }
          break;
        }
        if (_want == _current) break;
        final k = _want;
        final bytes = _cache[k] ??= await compute(makeScapeWav, k);
        if (_current >= 0) await _fadeTo(0);
        _vol = 0;
        await _player.setVolume(0);
        await _player.play(BytesSource(bytes));
        _current = k;
        if (k >= 100) await _syncTo(k);
        await _fadeTo(0.8);
      }
    } catch (e) {
      debugPrint('音を鳴らせませんでした: $e');
    } finally {
      _busy = false;
    }
  }
}

/// 録画用の音：44100Hz でひと回り分だけ作る（環境音は24秒、気持ちいい世界の音は映像の1周ぶん）。
/// 気持ちいい世界の音は、録画を始める時刻 offset に合わせて、ループの始まりをずらしておく。
/// 動画の長さに合わせたつなぎ合わせと、始めと終わりの音量の変化は Android 側で行う。
/// args = [音の種類, 始める時刻（秒）]。別の処理の流れで計算するため、トップレベルの関数にしている。
Uint8List makeScapeLoopPcm(List<Object> args) {
  final kind = args[0] as int;
  final offset = (args[1] as num).toDouble();
  late final Float64List y;
  if (kind >= 100) {
    final x = sceneSound(kind - 100, 44100);
    final m = x.length;
    final sh = ((offset * 44100).round() % m + m) % m;
    y = Float64List(m);
    for (var i = 0; i < m; i++) {
      y[i] = x[(i + sh) % m];
    }
  } else {
    final x = _make(kind);
    const n = _n * 2; // 22050Hz の音を2倍の細かさに引き伸ばす
    y = Float64List(n);
    for (var i = 0; i < n; i++) {
      final i0 = (i ~/ 2) % _n;
      final i1 = (i0 + 1) % _n;
      y[i] = (i.isEven) ? x[i0] : (x[i0] + x[i1]) * 0.5;
    }
  }
  final d = ByteData(y.length * 2);
  for (var i = 0; i < y.length; i++) {
    var v = y[i];
    if (v > 1) v = 1;
    if (v < -1) v = -1;
    d.setInt16(i * 2, (v * 32767 * 0.9).round(), Endian.little);
  }
  return d.buffer.asUint8List();
}
