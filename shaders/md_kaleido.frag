#version 460 core
#include <flutter/runtime_effect.glsl>
// このファイルは tools/split_shaders.py が mandelbrot.frag から作ったもの（手で直さない）

precision highp float;

// 並び順は Dart 側の setFloat の番号と一致させること
uniform vec2 uRes;      // 0,1   描画する画像の大きさ（ピクセル）
uniform vec2 uCenter;   // 2,3   画面中央の複素数
uniform vec2 uJ;        // 4,5   ジュリア集合の c
uniform float uScale;   // 6     画面の高さの半分が複素平面でどれだけか
uniform float uRot;     // 7     回転角
uniform float uShift;   // 8     色の流れ
uniform float uIter;    // 9     最大反復回数
uniform float uMode;    // 10    0=マンデルブロ 1=ジュリア
uniform vec3 uA;        // 11-13 配色（コサインパレット）
uniform vec3 uB;        // 14-16
uniform vec3 uC;        // 17-19
uniform vec3 uD;        // 20-22
uniform float uTime;    // 23    経過時間（波・ボロノイ・ニュートン法の動き）
uniform float uVar;     // 24    万華鏡（0〜17）・宝石の城（0〜5）・没入の旅（0〜9）の種類
uniform vec2 uLook;     // 25,26 スマホの傾きで見回す向き
uniform vec4 uP1;       // 27-30 極彩色の渦の設定（色相・色の速さ・渦の数・大きな渦の割合）
uniform vec4 uP2;       // 31-34 極彩色の渦の設定（ねじれ・縞・鏡の数・塗り方）

out vec4 fragColor;

const int MAXI = 1100;

vec3 pal(float t) {
  return uA + uB * cos(6.2831853 * (uC * t + uD));
}

vec2 cmul(vec2 a, vec2 b) { return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }
vec2 cdiv(vec2 a, vec2 b) { return vec2(a.x * b.x + a.y * b.y, a.y * b.x - a.x * b.y) / dot(b, b); }
float hash(float n) { return fract(sin(n * 127.1 + 3.7) * 43758.5453); }

// ── ニュートン法フラクタル：z^3 = 1 の3つの解のどれにたどり着くかで色分け ──

// ── 波の干渉：動く5つの波源から広がる波を足し合わせる ──

// ── ボロノイ図：いちばん近い種で領域を分け、境目を鉛の枠のように暗くする ──

// ═══════ 万華鏡 10種類 ═══════
// uJ.x = 鏡で分ける数（双曲の鏡では多角形の角の数）、uJ.y = 明るさ、uVar = 種類（0〜17）

vec2 kfold(vec2 p, float n) {
  float r = length(p);
  float a = atan(p.y, p.x);
  float seg = 6.2831853 / n;
  a = mod(a, seg);
  a = abs(a - 0.5 * seg);
  return r * vec2(cos(a), sin(a));
}

vec2 rot2(vec2 p, float a) {
  float c = cos(a);
  float s = sin(a);
  return vec2(c * p.x - s * p.y, s * p.x + c * p.y);
}

vec2 hash2(vec2 p) {
  p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return fract(sin(p) * 43758.5453);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash2(i).x;
  float b = hash2(i + vec2(1.0, 0.0)).x;
  float c = hash2(i + vec2(0.0, 1.0)).x;
  float d = hash2(i + vec2(1.0, 1.0)).x;
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p) {
  float s = 0.0;
  float w = 0.5;
  for (int i = 0; i < 4; i++) {
    s += w * vnoise(p);
    p = rot2(p, 0.6) * 2.03 + vec2(1.7, 9.2);
    w *= 0.5;
  }
  return s;
}

// 緑と青の宝石の色（エメラルド・サファイア・アクアマリン）
vec3 gemColor(float h) {
  if (h < 0.42) return vec3(0.02, 0.62, 0.30);
  if (h < 0.84) return vec3(0.06, 0.22, 0.85);
  return vec3(0.10, 0.70, 0.80);
}

// 緑と青の宝石らしい色の流れ（深い青→エメラルド→アクア→金のきらめき）
vec3 jewel(float t) {
  t = fract(t);
  vec3 navy = vec3(0.01, 0.03, 0.14);
  vec3 sapphire = vec3(0.05, 0.25, 0.85);
  vec3 emerald = vec3(0.02, 0.62, 0.32);
  vec3 aqua = vec3(0.35, 0.9, 0.9);
  if (t < 0.25) return mix(navy, sapphire, t / 0.25);
  if (t < 0.5) return mix(sapphire, emerald, (t - 0.25) / 0.25);
  if (t < 0.75) return mix(emerald, aqua, (t - 0.5) / 0.25);
  return mix(aqua, navy, (t - 0.75) / 0.25);
}

// 0. 宝石のレース：折り返しと反転を繰り返す
vec3 k0Lace(vec2 p) {
  vec2 z = kfold(p, uJ.x);
  z = z * (1.2 + 0.25 * sin(uTime * 0.05)) + vec2(0.15 * sin(uTime * 0.03), 0.0);
  vec2 k = vec2(0.82 + 0.12 * sin(uTime * 0.071), 0.55 + 0.12 * cos(uTime * 0.053));
  float tr = 1e9;
  float tl = 1e9;
  for (int i = 0; i < 9; i++) {
    z = abs(z) / max(dot(z, z), 1e-4) - k;
    float m = length(z);
    tr = min(tr, abs(m - 0.5));
    tl = min(tl, abs(z.y));
  }
  return pal(tl * 1.5 + tr + uShift) * (1.0 - smoothstep(0.0, 0.35, tr)) * 1.1
       + pal(tl * 3.0 + uShift + 0.5) * exp(-tl * 12.0) * 0.6;
}

// 1. エメラルドとサファイア：多面カットの宝石を金の枠に散りばめる
vec3 k1Gems(vec2 p) {
  vec2 q = kfold(p, uJ.x);
  q = rot2(q, uTime * 0.04) * 4.5 + vec2(uTime * 0.12, uTime * 0.05);
  vec2 g = floor(q);
  vec2 f = fract(q);
  float d1 = 9.0;
  float d2 = 9.0;
  vec2 cid = vec2(0.0);
  vec2 cv = vec2(0.0);
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 o = vec2(float(i), float(j));
      vec2 h = hash2(g + o);
      vec2 r = o + 0.5 + 0.3 * sin(uTime * 0.25 + 6.2831 * h) - f;
      float d = dot(r, r);
      if (d < d1) { d2 = d1; d1 = d; cid = g + o; cv = r; }
      else if (d < d2) { d2 = d; }
    }
  }
  d1 = sqrt(d1);
  d2 = sqrt(d2);
  vec2 h = hash2(cid + 7.0);
  vec3 base = gemColor(h.x);
  float fa = atan(cv.y, cv.x);
  float facet = floor((fa + 3.1416) / 0.7854);
  float shade = 0.45 + 0.55 * hash(facet + h.y * 17.0);
  float table = 1.0 - smoothstep(0.12, 0.18, d1);
  float spark = pow(max(0.0, cos(fa - uTime * 0.8 - h.y * 6.28)), 20.0) * (1.0 - smoothstep(0.0, 0.45, d1));
  vec3 col = base * (shade * (1.0 - table) + 1.35 * table) * (0.6 + 0.8 * (1.0 - smoothstep(0.0, 0.5, d1)));
  col += vec3(0.85, 1.0, 1.0) * spark * 1.4;
  float edge = smoothstep(0.03, 0.09, d2 - d1);
  return mix(vec3(0.55, 0.42, 0.15) * (0.5 + 0.5 * sin(uTime + d1 * 20.0)), col, edge);
}

// 2. 星屑：青と緑のきらめきが流れる
vec3 k2Stars(vec2 p) {
  vec2 q = kfold(p, uJ.x);
  float neb = fbm(q * 2.5 + vec2(uTime * 0.04, 0.0));
  vec3 col = vec3(0.0, 0.015, 0.04) + mix(vec3(0.0, 0.12, 0.10), vec3(0.02, 0.06, 0.22), neb) * neb * 1.6;
  for (int l = 0; l < 4; l++) {
    float fl = float(l);
    float sc = 3.0 + fl * 2.5;
    vec2 z = rot2(q, uTime * 0.02 * (fl + 1.0)) * sc + vec2(0.0, uTime * 0.25 * (fl + 1.0));
    vec2 g = floor(z);
    vec2 f = fract(z) - 0.5;
    vec2 h = hash2(g + fl * 13.0);
    vec2 r = f - (h - 0.5) * 0.7;
    float d = length(r);
    float tw = 0.4 + 0.6 * sin(uTime * 2.5 + h.x * 40.0);
    float glow = exp(-d * d * 60.0) * 1.6 + 0.02 / (d + 0.03);
    float flare = exp(-abs(r.x) * 50.0) * exp(-abs(r.y) * 6.0) + exp(-abs(r.y) * 50.0) * exp(-abs(r.x) * 6.0);
    vec3 c = h.y < 0.5 ? vec3(0.2, 1.0, 0.55) : vec3(0.3, 0.55, 1.0);
    col += c * (glow + flare * 0.7) * tw * (h.x > 0.2 ? 1.0 : 0.0) / (1.0 + 0.5 * fl);
  }
  return col;
}

// 3. 無限トンネル：どこまでも奥へ続く鏡
// mode 0=基本 1=らせん 2=宝石の回廊 3=光の輪 4=二つの渦
vec3 k3Tunnel(vec2 p, float mode) {
  vec2 w = p;
  float fadeR = 0.0;
  if (mode > 3.5) {
    // 2つの点を両端にする変換で、一方の渦から湧いてもう一方へ吸い込まれる
    vec2 A = rot2(vec2(0.55, 0.0), uTime * 0.06);
    w = cdiv(p - A, p + A);
    fadeR = min(length(p - A), length(p + A)) * 2.5;
  }
  float r = length(w) + 1e-4;
  float ang = atan(w.y, w.x);
  float depth = log(r) * (mode > 3.5 ? 0.9 : 1.4);
  vec2 lp = vec2(depth - uTime * 0.35, ang * uJ.x / 6.2831853);
  if (mode > 0.5 && mode < 1.5) lp.y += depth * 1.2;
  if (mode < 3.5) fadeR = r;
  vec2 c = abs(fract(lp) - 0.5) * 2.0;
  vec2 z = c * 1.3;
  vec2 k = vec2(0.75 + 0.1 * sin(uTime * 0.09), 0.6 + 0.1 * cos(uTime * 0.07));
  float tr = 1e9;
  float tl = 1e9;
  for (int i = 0; i < 6; i++) {
    z = abs(z) / max(dot(z, z), 1e-4) - k;
    tr = min(tr, abs(length(z) - 0.45));
    tl = min(tl, abs(z.y));
  }
  float ring = floor(lp.x);
  vec3 col;
  if (mode > 0.5 && mode < 1.5) {
    col = pal(tr * 1.0 + ring * 0.07 + mod(floor(lp.y), uJ.x) * 0.05 + uShift) * exp(-tr * 8.0)
        + vec3(1.0, 0.95, 0.9) * exp(-tr * 60.0) * 0.4;
  } else if (mode > 1.5 && mode < 2.5) {
    col = jewel(tr * 1.5 + ring * 0.13 + uShift * 0.3) * exp(-tr * 6.0) * 1.3
        + vec3(0.8, 1.0, 1.0) * exp(-tr * 80.0) * 0.8;
  } else if (mode > 2.5 && mode < 3.5) {
    col = pal(ring * 0.1 + uShift) * (0.03 / (tl + 0.015)) * 0.9
        + pal(ring * 0.1 + uShift + 0.5) * (0.02 / (tr + 0.01)) * 0.8;
  } else {
    col = pal(tr * 1.2 + ring * 0.11 + uShift) * exp(-tr * 9.0) * 0.9
        + vec3(1.0, 0.95, 0.85) * exp(-tr * 60.0) * 0.5;
  }
  return col * smoothstep(0.0, 0.35, fadeR);
}

// 4. 双曲の鏡：円の縁へ向かって無限に細かくなる敷き詰め（ポアンカレ円板）
vec3 k4Hyper(vec2 p) {
  vec2 z = p * 1.02;
  float rr = dot(z, z);
  float hd = log((1.0 + sqrt(rr)) / max(1.0 - sqrt(rr), 1e-4));
  if (rr >= 1.0) return vec3(0.0, 0.02, 0.04) + vec3(0.1, 0.3, 0.5) * exp(-(sqrt(rr) - 1.0) * 30.0);
  // 円板の中をゆっくり流す（双曲平面の平行移動）
  vec2 c = 0.35 * vec2(cos(uTime * 0.1), sin(uTime * 0.13));
  z = cdiv(z + c, vec2(1.0, 0.0) + cmul(vec2(c.x, -c.y), z));
  float P = uJ.x;
  float A = 3.14159265 / P;
  float B = 3.14159265 / 3.0;
  float den = sqrt(cos(B) * cos(B) - sin(A) * sin(A));
  float cd = cos(B) / den;
  float cr = sin(A) / den;
  vec2 n = vec2(-sin(A), cos(A));
  float flips = 0.0;
  for (int i = 0; i < 40; i++) {
    bool moved = false;
    if (z.y < 0.0) { z.y = -z.y; flips += 1.0; moved = true; }
    float t = dot(z, n);
    if (t > 0.0) { z -= 2.0 * t * n; flips += 1.0; moved = true; }
    vec2 w = z - vec2(cd, 0.0);
    float l2 = dot(w, w);
    if (l2 < cr * cr) { z = vec2(cd, 0.0) + w * (cr * cr / l2); flips += 1.0; moved = true; }
    if (!moved) break;
  }
  float e1 = z.y;
  float e2 = abs(dot(z, n));
  float e3 = length(z - vec2(cd, 0.0)) - cr;
  float e = min(e1, min(e2, e3));
  float par = mod(flips, 2.0);
  vec3 col = pal(par * 0.35 + hd * 0.12 + length(z) * 0.6 + uShift) * (0.45 + 0.55 * par);
  col = mix(vec3(1.0, 0.97, 0.85), col, smoothstep(0.0, 0.01 + 0.01 * (1.0 - rr), e));
  return col * (0.3 + 0.7 * (1.0 - rr));
}

// 5. アポロニウスのレース：円の中に円が無限に詰まる
vec3 k5Apollo(vec2 p) {
  vec2 z = kfold(p, uJ.x) * 3.2 + vec2(0.3 * sin(uTime * 0.07), 0.2 * cos(uTime * 0.05));
  float s = 1.15 + 0.12 * sin(uTime * 0.11);
  float scale = 1.0;
  float orb = 1e4;
  for (int i = 0; i < 8; i++) {
    z = -1.0 + 2.0 * fract(0.5 * z + 0.5);
    float r2 = max(dot(z, z), 1e-5);
    orb = min(orb, r2);
    float k = s / r2;
    z *= k;
    scale *= k;
  }
  float d = 0.25 * abs(z.y) / scale;
  vec3 col = pal(sqrt(orb) * 1.3 + uShift) * (0.35 + 0.65 * sqrt(orb));
  col = mix(vec3(0.85, 0.95, 1.0), col, smoothstep(0.0, 0.006, d));
  return col;
}

// 6. 流れるガラス：溶けたガラスのように色が流れる
// mode 0=宝石色 1=夕焼け 2=オーロラ 3=大理石 4=オパール
vec3 sunset(float t) {
  t = fract(t);
  vec3 c0 = vec3(0.12, 0.02, 0.18);
  vec3 c1 = vec3(0.75, 0.15, 0.35);
  vec3 c2 = vec3(1.0, 0.55, 0.15);
  vec3 c3 = vec3(1.0, 0.88, 0.5);
  if (t < 0.25) return mix(c0, c1, t / 0.25);
  if (t < 0.5) return mix(c1, c2, (t - 0.25) / 0.25);
  if (t < 0.75) return mix(c2, c3, (t - 0.5) / 0.25);
  return mix(c3, c0, (t - 0.75) / 0.25);
}

vec3 k6Liquid(vec2 p, float mode) {
  vec2 q = kfold(p, uJ.x) * 2.2;
  float t = uTime * 0.12;
  vec2 a = vec2(fbm(q + vec2(0.0, t)), fbm(q + vec2(5.2, 1.3 - t)));
  vec2 b = vec2(fbm(q + 3.5 * a + vec2(1.7, 9.2) + t), fbm(q + 3.5 * a + vec2(8.3, 2.8) - t));
  float v = fbm(q + 3.0 * b);
  vec3 col;
  if (mode < 0.5) {
    col = jewel(v * 1.8 + length(b) * 0.4 + uShift * 0.3) * (0.4 + 1.4 * v);
    col += vec3(0.95, 0.85, 0.45) * pow(max(0.0, v - 0.6), 2.0) * 5.0;
  } else if (mode < 1.5) {
    col = sunset(v * 1.6 + length(b) * 0.4 + uShift * 0.3) * (0.35 + 1.5 * v);
    col += vec3(1.0, 0.9, 0.6) * pow(max(0.0, v - 0.62), 2.0) * 6.0;
  } else if (mode < 2.5) {
    float curtain = pow(abs(sin(q.y * 1.3 + 7.0 * v + t * 3.0)), 3.0);
    float sky = 0.5 + 0.5 * sin(length(q) * 0.8 - t);
    col = vec3(0.0, 0.02, 0.06) + vec3(0.02, 0.03, 0.1) * sky;
    col += mix(vec3(0.1, 1.0, 0.45), vec3(0.6, 0.25, 1.0), clamp(b.x * 1.6 - 0.3, 0.0, 1.0)) * curtain * (0.5 + 2.2 * v * v);
  } else if (mode < 3.5) {
    float vein = abs(sin(q.x * 3.0 + q.y * 1.7 + 12.0 * v));
    float cloud = fbm(q * 3.0 + b * 2.0);
    col = mix(vec3(0.95, 0.96, 0.98), vec3(0.62, 0.68, 0.8), cloud * cloud);
    col = mix(vec3(0.04, 0.14, 0.5), col, smoothstep(0.0, 0.25, vein));
    col = mix(vec3(0.95, 0.75, 0.3), col, smoothstep(0.0, 0.04, abs(vein - 0.6)));
  } else {
    vec3 iri = 0.6 + 0.4 * cos(6.2831853 * (v * 2.5 + length(b) * 1.2 + vec3(0.0, 0.33, 0.67) + uShift));
    col = iri * (0.55 + 0.6 * v) + vec3(1.0) * pow(max(0.0, v - 0.55), 2.0) * 3.0;
  }
  return col;
}

// 7. 光の糸：鏡と鏡の間を、光る糸が波打ちながら行き交う
vec3 k7Threads(vec2 p) {
  vec2 q = kfold(p, uJ.x);
  float half_ = 3.14159265 / uJ.x;
  float rad = length(q);
  float u = atan(q.y, q.x) / half_;          // 鏡の扇形の中での位置（0〜1）
  float span = rad * half_;                  // 扇形のその場所での幅
  vec3 col = vec3(0.0, 0.0, 0.02);
  for (int i = 0; i < 7; i++) {
    float fi = float(i);
    float target = 0.5 + 0.45 * sin(rad * (5.0 + fi * 1.7) - uTime * (0.5 + 0.12 * fi) + fi * 1.9);
    float d = abs(u - target) * span;
    col += pal(fi * 0.13 + rad * 0.3 + uShift) * (0.006 / (d + 0.004));
  }
  return col * 0.5 * smoothstep(0.0, 0.15, rad);
}

// 8. ガラスの破片：色ガラスのかけらが重なって転がる
vec3 k8Shards(vec2 p) {
  vec2 q = kfold(p, uJ.x);
  vec3 col = vec3(1.0);
  float seam = 1.0;
  for (int l = 0; l < 2; l++) {
    float fl = float(l);
    vec2 z = rot2(q, uTime * (0.04 + 0.03 * fl) + fl * 1.3) * (3.0 + fl * 1.7) + vec2(uTime * 0.2 * (1.0 + fl), fl * 3.0);
    vec2 s = vec2(z.x - z.y * 0.57735, z.y * 1.1547);
    vec2 id = floor(s);
    vec2 f = fract(s);
    float up = step(1.0, f.x + f.y);
    vec2 h = hash2(id * 2.0 + up + fl * 31.0);
    float e = up > 0.5 ? min(1.0 - f.x, min(1.0 - f.y, f.x + f.y - 1.0)) : min(f.x, min(f.y, 1.0 - f.x - f.y));
    vec3 glass = h.x < 0.3 ? vec3(1.0) : pal(h.y + uShift + fl * 0.3) * 0.9 + 0.1;
    col *= glass;
    seam = min(seam, smoothstep(0.0, 0.05, e));
  }
  return col * (0.25 + 0.85 * seam) * 1.1;
}

// 9. 花びらの曼荼羅：幾重もの花びらが呼吸する
vec3 k9Mandala(vec2 p) {
  float r = length(p);
  float a = atan(p.y, p.x) + uTime * 0.05;
  vec3 col = vec3(0.01, 0.01, 0.03);
  for (int i = 0; i < 8; i++) {
    float fi = float(i);
    float petals = uJ.x * (1.0 + floor(fi * 0.5));
    float base = 0.1 + fi * 0.12 + 0.02 * sin(uTime * 0.4 + fi);
    float edge = base + 0.07 * pow(abs(cos(a * petals * 0.5 + fi * 0.7 + uTime * 0.1 * (mod(fi, 2.0) * 2.0 - 1.0))), 0.6);
    float inside = 1.0 - smoothstep(edge - 0.004, edge + 0.004, r);
    float band = inside * smoothstep(base - 0.13, base - 0.02, r);
    vec3 c = pal(fi * 0.09 + uShift + r * 0.3) * (0.5 + 0.5 * (r - base + 0.13) / 0.2);
    col = mix(col, c, band);
    col += pal(fi * 0.09 + uShift + 0.5) * 0.0015 / (abs(r - edge) + 0.0015);
  }
  return col;
}

vec3 kaleido(vec2 p) {
  float v = uVar;
  vec3 c;
  if (v < 0.5) c = k0Lace(p);
  else if (v < 1.5) c = k1Gems(p);
  else if (v < 2.5) c = k2Stars(p);
  else if (v < 7.5) c = k3Tunnel(p, v - 3.0);
  else if (v < 8.5) c = k4Hyper(p);
  else if (v < 9.5) c = k5Apollo(p);
  else if (v < 14.5) c = k6Liquid(p, v - 10.0);
  else if (v < 15.5) c = k7Threads(p);
  else if (v < 16.5) c = k8Shards(p);
  else c = k9Mandala(p);
  return c * uJ.y;
}

// ═══════ 極彩色の渦（20種類の違いは uP1・uP2 の8つの数で決める） ═══════
// uP1 = (色相, 色相の移り変わる速さ, 渦の数, 大きな渦の割合)
// uP2 = (渦のねじれの強さ, 縞の細かさ, 鏡で折り返す数（0=なし）, 塗り方)
// 塗り方：0=補色 1=三原色 2=黒地にネオン 3=反転 4=虹

// ═══════ 没入感のある3つの景色（uLook = スマホの傾きで見回す向き） ═══════

// ── 光る洞窟を飛ぶ：曲がりくねった洞窟を、体を傾けながら進む ──

// ── 夕暮れの大地を飛ぶ：夕日に向かって、山と湖の上を低空で飛ぶ ──

// ── ワープ航行：星が光の筋になって、中心から外へ流れ去る ──

// ═══════ 没入の旅 10種類（uVar = 種類 0〜9、uLook = 見回す向き） ═══════

// 0. 雲海の上を飛ぶ：朝日に染まる雲の海

// 1. 深海へ潜る：光が届かなくなる深さへ、光る生き物の中を降りていく

// 2. 夜の光の森：木々の間を、蛍の光をぬって抜ける

// 3. ネオンの摩天楼：夜の高層ビルの谷間を飛ぶ

// 4. 小惑星帯を抜ける：宇宙に浮かぶ岩の間をすり抜ける

// 5. シンセウェイヴの道：レトロな夕日と光の格子の道を疾走する

// 6. 夕暮れの海：波の上すれすれを、夕日に向かって飛ぶ

// 7. 氷の峡谷：青い氷の崖の間を縫って進む

// 8. 溶岩の洞窟：赤く光る裂け目の間を進む

// 9. オーロラの雪原：夜空いっぱいに揺れるオーロラの下を進む

// ═══════ 自然の光と立体の模様（万華鏡の部品 kfold・rot2・hash2・fbm・jewel を使う） ═══════

// ── 水の底でゆらめく光：水面で曲がった光が、底に網目の模様を作る ──

// ── 星雲の中を飛ぶ：色とりどりのガスの層が、手前へ流れ去っていく ──

// ── 雪の結晶が育つ：6方向に伸びる枝から、さらに枝が育つ（約24秒ごとに新しい結晶） ──

// ── シャボン玉：薄い膜に光が干渉して虹色が流れる ──

// ── 宝石の城：立体フラクタル（メンガーのスポンジ）の間を飛ぶ ──

// mode 0=宝石の城 1=キリモミ飛行 2=色の波 3=ネオンの街 4=黄金の城 5=水晶の城

// ═══════ やすらぎの景色 6種類（uVar：0=たき火 1=深海 2=雨の窓 3=オーロラ 4=雲海 5=溶岩ランプ） ═══════
// どれも「ゆっくり・止まらない・同じことは二度と起きない」ように、ゆらぎを重ねて作る

// ── たき火と火の粉 ──

// ── 深海の発光生物 ──

// ── 雨の窓と街の灯り ──

// ── オーロラ ──

// ── 雲海と夜明け（空の色は約10分かけて夜→夜明け→昼→夕暮れと移り変わる） ──

// ── 溶岩ランプ ──

// ═══════ 目が回る世界 8種類（uVar：0=蛇の回転 1=浮き上がる円 2=催眠スパイラル 3=落ちていく渦
//                              4=回る市松の部屋 5=ねじれるトンネル 6=ドロステのらせん 7=無限らせん階段） ═══════
// 点滅はさせない。明暗の入れ替わりは1秒に3回より遅くなるよう、動く速さをおさえている。

const float DZ_PI = 3.14159265;

// やわらかい縞（0〜1）：縞の境目を少しぼかして、ちらつきを防ぐ

// ── 0：蛇の回転（北岡明佳さんの錯視の仕組み：黒→青→白→黄の並びが、目の端で回って見える） ──

// ── 1：浮き上がる円（大内錯視：縦と横の市松の違いで、円が浮いて揺れて見える） ──

// ── 2：催眠スパイラル（内と外で逆向きに回る） ──

// ── 3：落ちていく渦 ──

// ── 4：回る市松の部屋（体ごと部屋が転がる感じ） ──

// ── 5：ねじれるトンネル ──

// ── 6：ドロステのらせん（絵の中に同じ絵がらせん状に続く） ──

// ── 7：無限らせん階段（下りても下りても終わらない） ──

// ═══════ 気持ち悪い世界 8種類（uVar：0=ハスの実の穴 1=びっしり並んだ粒 2=脈打つ血管 3=うねるミミズ
//                                4=広がる粘菌 5=こちらを見る目 6=溶ける壁紙 7=ずれる映像） ═══════
// 点滅はさせない。動きはゆっくり、じわじわ。

// 細胞の距離：x=いちばん近い点まで y=2番目 z=いちばん近い点の番号

// ── 0：ハスの実の穴（息をするように、穴がゆっくり広がり縮む） ──

// ── 1：びっしり並んだ粒（つやのある粒が、てんでばらばらに震える） ──

// ── 2：脈打つ血管 ──

// ── 3：うねるミミズ ──

// ── 4：広がる粘菌（黄色い網が、じわじわ伸びて枝分かれする） ──

// ── 5：こちらを見る目 ──

// ── 6：溶ける壁紙（花柄の壁紙が、下へ下へと垂れていく） ──

// ── 7：ずれる映像（横にずれ、色がにじみ、じわじわ乱れる。明るさは急に変えない） ──

// ═══════ 気持ちいい世界 8種類（uVar：0=振り子の波 1=色の棒の並び替え 2=歯車のかみ合い 3=砂を切る
//                                4=ぷるぷるの玉 5=転がる玉 6=ドミノ倒し 7=点の波） ═══════
// どれも、始めに戻ったことが分からないループになるように作っている。

const float ST_PI = 3.14159265;

// 光沢のある玉

// ── 0：振り子の波（60秒ごとに、全部が一列にそろう） ──

// ── 1：色の棒の並び替え（小さい順に、1本ずつ自分の場所へ） ──

// ── 2：歯車のかみ合い ──
// 歯車の形：x=歯車の中なら1 y=明るさ

// ── 3：砂を切る（色の層になった砂のかたまりを、ナイフがさくっと切る） ──

// ── 4：ぷるぷるの玉（板でむにゅっとつぶして、ぷるんと戻る） ──

// ── 5：レールを転がる玉 ──

// ── 6：ドミノ倒し（3列を折り返しながら倒れ、最後にすっと起き上がる） ──

// ── 7：点の波（4秒でぴったり1周する、つなぎ目のないループ） ──

// ═══════ 引き込まれる世界 7種類（uVar：0=迫る光の玉 1=無限ズーム 2=見つめる大きな目 3=闇に光る目
//                                  4=ひびが走るガラス玉 5=あふれる直前のコップ 6=ふくらむ風船） ═══════
// 点滅はさせない。最初の1秒から、画面の真ん中に目が行くように作る。

const float LU_PI = 3.14159265;

// ── 0：奥から迫る光の玉（大きくなりきったら、玉の中の景色に溶けこんで、次の玉が来る） ──

// ── 1：無限ズーム（銀河→惑星→森の葉→細胞→原子→また銀河…） ──

// ── 2：見つめる大きな目 ──

// ── 3：闇に光る目（暗闇のあちこちで、光る目がひらいてはとじる） ──

// ── 4：ひびが走るガラス玉（ひびが広がり、ゆっくり砕けて、また元に戻る） ──

// ── 5：あふれる直前のコップ（水がふくらんで盛り上がり、やがて一滴こぼれる） ──

// ── 6：ふくらむ風船（ふくらんで、ふるえて、ひもが外れて飛んでいく） ──

// ═══════ 引き込まれて気持ちいい 6種類：引き込まれる映像の「入口」の中に気持ちいい映像があり、そこへ吸い込まれる
// uVar：0=光の玉→点の波 1=見つめる目→歯車 2=ガラス玉→色の棒 3=こぼれる一滴→転がる玉 4=風船→ぷるぷるの玉 5=無限ズーム→振り子の波

// 入口の円（中心 c・半径 R）の中に、気持ちいい映像 sv を描く。R が 1.3 になると画面いっぱいで、ちょうど元の大きさになる

// 入口が「もの」の大きさから画面いっぱいへ広がる。x：0〜1

// ═══════ 無限のシャボン膜 8種類（uVar：0=虹色の膜のトンネル 1=光の中の膜 2=ねじれる膜 3=大きな穴の膜
//                              4=油膜の層 5=オーロラのカーテン 6=雲の切れ間 7=夕焼けの雲） ═══════
// 奥へ奥へと並んだシャボンの膜。膜には不規則な穴があき、近づくほど広がる。穴を抜けると、また次の膜がある。

// 薄膜干渉：膜の厚さ（ナノメートル）から、本物のシャボン玉と同じ虹色を出す

// 膜が通る「道」：奥に行くほど、ゆっくり左右上下にうねる

// ── 層を抜ける旅（uVar 4〜7）：m 0=油膜の層 1=オーロラのカーテン 2=雲の切れ間 3=夕焼けの雲 ──

void main() {
  vec2 fc = FlutterFragCoord().xy;
  vec2 p = (fc - 0.5 * uRes) / uRes.y * 2.0;
  p.y = -p.y;  // 上を虚軸のプラス方向にする
  float cs = cos(uRot);
  float sn = sin(uRot);
  p = vec2(cs * p.x - sn * p.y, sn * p.x + cs * p.y);
  vec2 pos = uCenter + p * uScale;

  // 0,1=マンデルブロ・ジュリア 2=ニュートン法 3=波の干渉 4=ボロノイ図 5=万華鏡
  // 6=水の底の光 7=星雲 8=雪の結晶 9=シャボン玉 10=宝石の城 11=洞窟 12=大地 13=ワープ 14=没入の旅 15=極彩色の渦 16=やすらぎの景色 17=目が回る世界 18=気持ち悪い世界 19=気持ちいい世界 20=引き込まれる世界 21=引き込まれて気持ちいい 22=無限のシャボン膜
  // 古い描画方式（Skia）でも読めるように、「そうでなければ」をつなげず、1つずつ独立に選ぶ
  int m = int(uMode + 0.5);
  vec3 col = vec3(0.0);
  if (m == 5) col = kaleido(pos);
  fragColor = vec4(pow(clamp(col, 0.0, 1.0), vec3(0.95)), 1.0);
}
