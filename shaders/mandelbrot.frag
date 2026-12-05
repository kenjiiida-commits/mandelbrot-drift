#version 460 core
#include <flutter/runtime_effect.glsl>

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
vec3 newton(vec2 z) {
  vec2 a = vec2(1.0 + 0.45 * sin(uTime * 0.11), 0.35 * sin(uTime * 0.07));
  vec2 r1 = vec2(1.0, 0.0);
  vec2 r2 = vec2(-0.5, 0.8660254);
  vec2 r3 = vec2(-0.5, -0.8660254);
  float mPrev = 1.0;
  float it = -1.0;
  float root = 0.0;
  for (int i = 0; i < 80; i++) {
    vec2 z2 = cmul(z, z);
    vec2 f = cmul(z2, z) - vec2(1.0, 0.0);
    vec2 fp = 3.0 * z2;
    if (dot(fp, fp) < 1e-10) break;
    z -= cmul(a, cdiv(f, fp));
    float d1 = dot(z - r1, z - r1);
    float d2 = dot(z - r2, z - r2);
    float d3 = dot(z - r3, z - r3);
    float m = min(d1, min(d2, d3));
    if (m < 1e-6) {
      root = (m == d1) ? 0.0 : ((m == d2) ? 1.0 : 2.0);
      float fr = clamp((log(1e-6) - log(mPrev)) / (log(m) - log(mPrev)), 0.0, 1.0);
      it = float(i) + fr;
      break;
    }
    mPrev = m;
  }
  if (it < 0.0) return vec3(0.02);
  vec3 col = pal(root / 3.0 + it * 0.045 + uShift);
  return col * (0.3 + 0.7 * exp(-it * 0.07));
}

// ── 波の干渉：動く5つの波源から広がる波を足し合わせる ──
vec3 waves(vec2 p) {
  float s = 0.0;
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float ang = fi * 2.0944 + uTime * 0.04 * (1.0 + 0.4 * fi);
    float rad = 0.35 + 0.2 * sin(uTime * 0.06 + fi * 1.7);
    vec2 src = vec2(cos(ang), sin(ang)) * rad;
    float d = length(p - src);
    s += cos(d * 70.0 - uTime * 2.0);
  }
  // s は -3〜3：波が強め合う所は明るく、打ち消し合う所は暗くなる
  float bright = s * s / 9.0;
  vec3 col = pal(0.45 * bright + uShift + 0.3 * length(p));
  return col * (0.05 + 0.95 * sqrt(bright));
}

// ── ボロノイ図：いちばん近い種で領域を分け、境目を鉛の枠のように暗くする ──
vec3 voronoi(vec2 p) {
  float ax = max(uRes.x / uRes.y, 1.0);
  float d1 = 1e9;
  float d2 = 1e9;
  float id = 0.0;
  for (int i = 0; i < 40; i++) {
    float fi = float(i);
    vec2 b = vec2(hash(fi) * 2.0 - 1.0, hash(fi + 31.7) * 2.0 - 1.0) * vec2(ax * 1.15, 1.15);
    vec2 sp = b + 0.2 * vec2(sin(uTime * (0.15 + 0.3 * hash(fi + 3.0)) + fi),
                             cos(uTime * (0.15 + 0.3 * hash(fi + 7.0)) + fi * 1.3));
    float d = length(p - sp);
    if (d < d1) { d2 = d1; d1 = d; id = fi; }
    else if (d < d2) { d2 = d; }
  }
  vec3 col = pal(hash(id + 11.0) * 0.8 + uShift);
  col *= 0.6 + 0.5 * (1.0 - smoothstep(0.0, 0.45, d1));
  return mix(vec3(0.02), col, smoothstep(0.010, 0.020, d2 - d1));
}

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

vec3 hsv2rgb(vec3 c) {
  vec3 k = clamp(abs(mod(c.x * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
  return c.z * mix(vec3(1.0), k, c.y);
}

vec3 psy(vec2 p) {
  vec2 q = uP2.z > 0.5 ? kfold(p, uP2.z) : p;
  q *= 1.4;
  float t = uTime;
  // 大小の渦が、ばらばらの時間と場所で生まれては消える
  for (int i = 0; i < 8; i++) {
    float fi = float(i);
    if (fi >= uP1.z) break;
    float period = 6.0 + 9.0 * hash(fi * 3.7 + 1.0);
    float ph = t / period + hash(fi * 5.1);
    float cyc = floor(ph);
    float life = sin(3.14159265 * fract(ph));
    vec2 hc = hash2(vec2(fi, cyc) * 1.37 + 0.5);
    vec2 c = (hc - 0.5) * vec2(2.4, 3.2);
    float big = step(hash(fi * 7.3 + cyc * 1.9), uP1.w);
    float r = mix(0.12 + 0.12 * hc.x, 0.5 + 0.45 * hc.y, big);
    float dir = hash(fi * 11.0 + cyc) < 0.5 ? -1.0 : 1.0;
    vec2 d = q - c;
    float fall = exp(-dot(d, d) / (r * r));
    float ang = dir * uP2.x * life * fall * (1.0 + 2.0 * (1.0 - big));   // 小さな渦ほど速く回る
    q = c + rot2(d, ang);
  }
  // 流れるガラス：領域を2重にゆがめる
  float tt = t * 0.12;
  vec2 a = vec2(fbm(q + vec2(0.0, tt)), fbm(q + vec2(5.2, 1.3 - tt)));
  vec2 b = vec2(fbm(q + 3.0 * a + vec2(1.7, 9.2) + tt), fbm(q + 3.0 * a + vec2(8.3, 2.8) - tt));
  float v = fbm(q + 2.5 * b);
  float hue = uP1.x + uP1.y * t;
  float band = v * uP2.y + length(b) * 1.5 - t * 0.15;
  float s = 0.5 + 0.5 * cos(6.2831853 * band);
  float sharp = smoothstep(0.35, 0.65, s);
  float edge = 1.0 - abs(s - 0.5) * 2.0;
  float m = uP2.w;
  vec3 col;
  if (m < 0.5) {
    vec3 A = hsv2rgb(vec3(hue, 0.95, 1.0));
    vec3 B = hsv2rgb(vec3(hue + 0.5, 0.95, 1.0));
    col = mix(A, B, sharp) * (0.55 + 0.6 * v) + vec3(1.0) * pow(edge, 12.0) * 0.6;
  } else if (m < 1.5) {
    float k = fract(band);
    float h = hue + floor(k * 3.0) / 3.0;
    col = hsv2rgb(vec3(h, 0.95, 0.6 + 0.6 * v));
    col += hsv2rgb(vec3(h + 0.5, 1.0, 1.0)) * pow(abs(fract(k * 3.0) - 0.5) * 2.0, 16.0) * 0.8;
  } else if (m < 2.5) {
    float line = pow(edge, 6.0);
    vec3 A = hsv2rgb(vec3(hue, 1.0, 1.0));
    vec3 B = hsv2rgb(vec3(hue + 0.5, 1.0, 1.0));
    col = mix(A, B, step(0.5, fract(band * 0.5))) * line * 1.5 + vec3(1.0) * pow(edge, 40.0) * 0.6
        + mix(A, B, v) * 0.1 * v;
  } else if (m < 3.5) {
    vec3 A = hsv2rgb(vec3(hue + v * 0.6, 1.0, 1.0));
    col = abs(sin(A * 3.14159265 * (1.0 + 2.0 * s)));
    col = mix(col, 1.0 - col, sharp);
  } else {
    float h = hue + band * 0.25;
    col = hsv2rgb(vec3(h, 1.0, 0.55 + 0.6 * v));
    col = mix(col, hsv2rgb(vec3(h + 0.5, 1.0, 1.0)), pow(edge, 10.0) * 0.8);
  }
  return col * uJ.y;
}

// ═══════ 没入感のある3つの景色（uLook = スマホの傾きで見回す向き） ═══════

float hs2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

float vn2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hs2(i), hs2(i + vec2(1.0, 0.0)), u.x), mix(hs2(i + vec2(0.0, 1.0)), hs2(i + vec2(1.0, 1.0)), u.x), u.y);
}

float fbmN(vec2 p, float oct) {
  float s = 0.0;
  float w = 0.5;
  for (int i = 0; i < 6; i++) {
    if (float(i) >= oct) break;
    s += w * vn2(p);
    p = mat2(1.6, 1.2, -1.2, 1.6) * p;
    w *= 0.5;
  }
  return s;
}

vec3 lookAround(vec3 rd) {
  rd.xz = rot2(rd.xz, -uLook.x);
  rd.yz = rot2(rd.yz, uLook.y);
  return rd;
}

// ── 光る洞窟を飛ぶ：曲がりくねった洞窟を、体を傾けながら進む ──
vec3 imPath(float z) {
  return vec3(sin(z * 0.23) * 2.2 + sin(z * 0.11), cos(z * 0.17) * 1.4, z);
}

float imCaveDE(vec3 p) {
  float g = abs(dot(sin(p * 1.3), cos(p.yzx * 1.3))) / 1.3 - 0.16;
  float tun = 1.25 - length(p.xy - imPath(p.z).xy);
  return max(g, tun);
}

vec3 imCave(vec2 p) {
  vec2 uv = p * 0.5;
  float t = uTime * 2.2;
  vec3 ro = imPath(t);
  vec3 fw = normalize(imPath(t + 2.0) - ro);
  vec3 rt = normalize(cross(vec3(0.0, 1.0, 0.0), fw));
  vec3 up = cross(fw, rt);
  uv = rot2(uv, (imPath(t + 3.0).x - ro.x) * 0.25);   // カーブで体が傾く
  vec3 rd = normalize(fw * 1.3 + rt * uv.x + up * uv.y);
  rd = lookAround(rd);
  float d = 0.0;
  float glow = 0.0;
  vec3 pos = ro;
  bool hit = false;
  for (int i = 0; i < 90; i++) {
    pos = ro + rd * d;
    float s = imCaveDE(pos);
    glow += 0.012 / (1.0 + s * s * 400.0);
    if (s < 0.002) { hit = true; break; }
    if (d > 25.0) break;
    d += s * 0.8;
  }
  vec3 bg = vec3(0.0, 0.01, 0.03);
  vec3 glw = vec3(0.2, 0.5, 1.0) * glow;
  if (!hit) return bg + glw;
  vec2 e = vec2(0.002, 0.0);
  vec3 n = normalize(vec3(imCaveDE(pos + e.xyy) - imCaveDE(pos - e.xyy),
                          imCaveDE(pos + e.yxy) - imCaveDE(pos - e.yxy),
                          imCaveDE(pos + e.yyx) - imCaveDE(pos - e.yyx)));
  float dif = max(dot(n, -rd), 0.0);
  vec3 base = 0.5 + 0.5 * cos(6.2831853 * (pos.z * 0.03 + uShift * 0.2 + vec3(0.55, 0.4, 0.25)));
  float vein = pow(abs(sin(pos.x * 3.0 + pos.y * 2.0 + pos.z * 2.5 + uTime)), 20.0);
  vec3 c = base * (0.08 + 0.9 * dif * dif) + vec3(0.3, 1.0, 0.9) * vein * 0.8;
  return mix(bg, c, exp(-d * 0.12)) + glw;
}

// ── 夕暮れの大地を飛ぶ：夕日に向かって、山と湖の上を低空で飛ぶ ──
float imHeight(vec2 x, float oct) { return fbmN(x * 0.18, oct) * 6.0 - 2.2; }

vec3 imSky(vec3 rd, vec3 sd) {
  float s = max(dot(rd, sd), 0.0);
  vec3 c = mix(vec3(0.95, 0.45, 0.25), vec3(0.1, 0.15, 0.4), clamp(rd.y * 2.5, 0.0, 1.0));
  return c + vec3(1.0, 0.7, 0.4) * pow(s, 40.0) * 1.5 + vec3(1.0, 0.5, 0.2) * pow(s, 6.0) * 0.3;
}

vec3 imLand(vec2 p) {
  vec2 uv = p * 0.5;
  float t = uTime * 5.0;
  vec3 ro = vec3(sin(uTime * 0.15) * 6.0, 0.0, t);
  ro.y = max(imHeight(ro.xz, 4.0), 0.0) + 2.5 + sin(uTime * 0.3) * 0.5;
  vec3 rd = normalize(vec3(rot2(uv, 0.15 * sin(uTime * 0.15)), 1.5));   // 旋回で機体が傾く
  rd.yz = rot2(rd.yz, 0.22);    // 少し下を向いて、地面が画面の下半分に来るように
  rd = lookAround(rd);
  vec3 sd = normalize(vec3(-0.3, 0.12, 1.0));
  float d = 0.5;
  bool hit = false;
  vec3 pos = ro;
  for (int i = 0; i < 100; i++) {
    pos = ro + rd * d;
    float dy = pos.y - max(imHeight(pos.xz, 4.0), 0.0);
    if (dy < 0.01 * d) { hit = true; break; }
    d += max(dy * 0.45, 0.02 * d);
    if (d > 80.0) break;
  }
  vec3 sk = imSky(rd, sd);
  if (!hit) return sk;
  float hh = imHeight(pos.xz, 6.0);
  vec3 c;
  if (hh < 0.0) {
    c = imSky(reflect(rd, vec3(0.0, 1.0, 0.0)), sd) * 0.6 + vec3(0.0, 0.05, 0.1);   // 湖が空を映す
  } else {
    vec2 e = vec2(0.05, 0.0);
    vec3 n = normalize(vec3(imHeight(pos.xz - e.xy, 6.0) - imHeight(pos.xz + e.xy, 6.0), 0.1,
                            imHeight(pos.xz - e.yx, 6.0) - imHeight(pos.xz + e.yx, 6.0)));
    vec3 m = mix(vec3(0.12, 0.25, 0.08), vec3(0.35, 0.28, 0.2), smoothstep(0.5, 2.0, hh));
    m = mix(m, vec3(1.0), smoothstep(2.6, 3.2, hh + n.y));
    c = m * (0.25 + 1.1 * max(dot(n, sd), 0.0)) * vec3(1.0, 0.8, 0.6);
  }
  return mix(c, sk * 0.9, 1.0 - exp(-d * 0.035));
}

// ── ワープ航行：星が光の筋になって、中心から外へ流れ去る ──
vec3 imWarp(vec2 p) {
  vec2 uv = p * 0.5 - uLook * vec2(0.35, -0.35);
  float r = length(uv);
  float a = atan(uv.y, uv.x);
  vec3 c = vec3(0.0, 0.005, 0.02) + vec3(0.3, 0.5, 1.0) * 0.04 / (r + 0.05);
  for (int l = 0; l < 4; l++) {
    float fl = float(l);
    float n = 50.0 + fl * 30.0;
    float k = a / 6.2832 * n;
    float cell = floor(k);
    float h = fract(sin((cell + fl * 97.0) * 127.1) * 43758.5);
    float dep = fract(h * 7.0 + uTime * (0.35 + 0.4 * h) * (1.0 + 0.3 * sin(uTime * 0.2)));
    float rr = dep * dep * 1.6;
    float len = 0.03 + dep * dep * 0.5;
    float da = abs(fract(k) - 0.5) / n * 6.2832 * r;
    float s = exp(-da * da * 6e4) * smoothstep(rr - len, rr, r) * step(r, rr) * dep;
    c += mix(vec3(0.4, 0.6, 1.0), vec3(1.0), h) * s * 1.6;
  }
  return c;
}

// ═══════ 没入の旅 10種類（uVar = 種類 0〜9、uLook = 見回す向き） ═══════

vec3 jRay(vec2 p, vec3 fw, float roll) {
  vec2 uv = rot2(p * 0.5, roll);
  vec3 rt = normalize(cross(vec3(0.0, 1.0, 0.0), fw));
  vec3 up = cross(fw, rt);
  return lookAround(normalize(fw * 1.3 + rt * uv.x + up * uv.y));
}

// 0. 雲海の上を飛ぶ：朝日に染まる雲の海
float jCloudH(vec2 x, float oct) { return fbmN(x * 0.12 + vec2(uTime * 0.01, 0.0), oct) * 2.6; }

vec3 j0Clouds(vec2 p) {
  float t = uTime * 4.0;
  vec3 ro = vec3(sin(uTime * 0.07) * 8.0, 3.4 + 0.4 * sin(uTime * 0.21), t);
  vec3 rd = jRay(p, normalize(vec3(0.0, -0.12, 1.0)), 0.18 * sin(uTime * 0.07));
  vec3 sd = normalize(vec3(0.25, 0.1, 1.0));
  float s = max(dot(rd, sd), 0.0);
  vec3 sky = mix(vec3(1.0, 0.62, 0.42), vec3(0.25, 0.4, 0.75), clamp(rd.y * 3.0 + 0.1, 0.0, 1.0));
  sky += vec3(1.0, 0.85, 0.6) * pow(s, 200.0) * 2.0 + vec3(1.0, 0.6, 0.3) * pow(s, 12.0) * 0.25;
  if (rd.y > 0.02) return sky;
  float d = 0.3;
  bool hit = false;
  vec3 pos = ro;
  for (int i = 0; i < 70; i++) {
    pos = ro + rd * d;
    float dy = pos.y - jCloudH(pos.xz, 4.0);
    if (dy < 0.02 * d) { hit = true; break; }
    d += max(dy * 0.5, 0.03 * d);
    if (d > 70.0) break;
  }
  if (!hit) return sky;
  vec2 e = vec2(0.15, 0.0);
  vec3 n = normalize(vec3(jCloudH(pos.xz - e.xy, 5.0) - jCloudH(pos.xz + e.xy, 5.0), 0.3,
                          jCloudH(pos.xz - e.yx, 5.0) - jCloudH(pos.xz + e.yx, 5.0)));
  float lit = max(dot(n, sd), 0.0);
  float hh = jCloudH(pos.xz, 5.0) / 2.6;
  vec3 c = mix(vec3(0.45, 0.5, 0.7), vec3(1.0, 0.92, 0.85), lit * 0.8 + hh * 0.4);
  c += vec3(1.0, 0.55, 0.35) * pow(1.0 - abs(dot(n, rd)), 3.0) * 0.5;   // 縁が朝日で光る
  return mix(c, sky, 1.0 - exp(-d * 0.03));
}

// 1. 深海へ潜る：光が届かなくなる深さへ、光る生き物の中を降りていく
vec3 j1Deep(vec2 p) {
  float depth = fract(uTime / 60.0);                  // 60秒で潜りきって、また水面近くから
  vec2 uv = rot2(p * 0.5, 0.05 * sin(uTime * 0.2)) + uLook * vec2(-0.3, 0.3);
  vec3 col = mix(vec3(0.0, 0.25, 0.35), vec3(0.0, 0.01, 0.03), smoothstep(0.0, 0.7, depth));
  col *= 0.6 + 0.4 * smoothstep(-0.5, 0.5, uv.y);
  // 上から差し込む光の筋（深くなると消える）
  float ray = 0.0;
  for (int i = 0; i < 5; i++) {
    float fi = float(i);
    ray += pow(0.5 + 0.5 * sin(uv.x * (6.0 + fi * 3.0) / (1.2 - uv.y) + uTime * 0.2 * (1.0 + fi * 0.3) + fi), 6.0);
  }
  col += vec3(0.2, 0.6, 0.6) * ray * 0.12 * (1.0 - smoothstep(0.0, 0.5, depth)) * smoothstep(-0.4, 0.5, uv.y);
  // 手前へ流れる小さな光の粒（マリンスノーと夜光虫）
  for (int l = 0; l < 4; l++) {
    float fl = float(l);
    float z = fract(fl / 4.0 + uTime * 0.12);
    vec2 q = uv * mix(9.0, 1.0, z) + vec2(fl * 13.0, uTime * 0.6);
    vec2 h = hash2(floor(q) + fl * 7.0);
    float d = length(fract(q) - 0.5 - (h - 0.5) * 0.7);
    float a = smoothstep(0.0, 0.25, z) * (1.0 - smoothstep(0.8, 1.0, z)) * step(0.45, h.x);
    float glowOn = mix(0.5, 1.6, smoothstep(0.2, 0.7, depth)) * (0.5 + 0.5 * sin(uTime * 3.0 + h.y * 30.0));
    vec3 pc = mix(vec3(0.7, 0.85, 0.9), vec3(0.2, 1.0, 0.8), smoothstep(0.3, 0.8, depth));
    col += pc * (exp(-d * d * 300.0) + 0.006 / (d + 0.02)) * a * glowOn;
  }
  // 光るクラゲ
  for (int k = 0; k < 3; k++) {
    float fk = float(k);
    float z = fract(fk / 3.0 + uTime * 0.035);
    vec2 c = vec2(sin(fk * 2.7 + floor(uTime * 0.035 + fk / 3.0) * 1.9) * 0.6, 0.15 * sin(fk * 4.1)) * (0.2 + z * 1.6);
    float sz = 0.02 + z * z * 0.35;
    vec2 d = (uv - c) / sz;
    float pulse = 1.0 + 0.12 * sin(uTime * 2.5 + fk);
    float bell = smoothstep(1.0, 0.6, length(d * vec2(1.0, 1.5 * pulse))) * step(-0.1, d.y);
    float tent = exp(-abs(sin(d.x * 6.0 + d.y * 2.0 + uTime * 2.0)) * 4.0) * step(d.y, 0.0) * smoothstep(-2.2, 0.0, d.y) * step(abs(d.x), 0.8);
    float a = smoothstep(0.0, 0.2, z) * (1.0 - smoothstep(0.85, 1.0, z)) * smoothstep(0.12, 0.4, depth) * 1.4;
    vec3 jc = mix(vec3(0.4, 0.5, 1.0), vec3(1.0, 0.4, 0.9), hash(fk + 3.0));
    col += jc * (bell * 0.9 + tent * 0.35 + exp(-length(d) * 1.5) * 0.25) * a;
  }
  return col;
}

// 2. 夜の光の森：木々の間を、蛍の光をぬって抜ける
vec2 jForestPath(float z) { return vec2(sin(z * 0.11) * 4.0 + sin(z * 0.05) * 3.0, 1.3 + 0.3 * sin(z * 0.13)); }

float jForestDE(vec3 p, out float glow) {
  vec2 cell = floor(p.xz / 3.0);
  float d = p.y + 0.15 * vn2(p.xz * 0.8);   // 地面
  glow = 1e9;
  for (int j = 0; j <= 1; j++) {
    for (int i = 0; i <= 1; i++) {
      vec2 c = floor((p.xz - 1.5) / 3.0) + vec2(float(i), float(j));
      vec2 h = hash2(c);
      vec2 cp = (c + 0.5 + (h - 0.5) * 0.6) * 3.0;
      float clear = abs(cp.x - jForestPath(cp.y).x);
      float r = clear < 1.8 ? -1.0 : 0.18 + 0.15 * h.y;
      if (r > 0.0) d = min(d, length(p.xz - cp) - r);
      vec3 fly = vec3(cp.x + 0.9 * sin(uTime * 0.7 + h.x * 9.0), 0.8 + 0.6 * sin(uTime * 0.9 + h.y * 7.0), cp.y + 0.9 * cos(uTime * 0.6 + h.y * 5.0));
      glow = min(glow, length(p - fly));
    }
  }
  return d;
}

vec3 j2Forest(vec2 p) {
  float t = uTime * 2.2;
  vec3 ro = vec3(jForestPath(t).x, jForestPath(t).y, t);
  vec3 ta = vec3(jForestPath(t + 3.0).x, 1.2, t + 3.0);
  vec3 rd = jRay(p, normalize(ta - ro), (jForestPath(t + 4.0).x - ro.x) * 0.06);
  float d = 0.0;
  float fl = 0.0;
  bool hit = false;
  vec3 pos = ro;
  for (int i = 0; i < 80; i++) {
    pos = ro + rd * d;
    float g;
    float s = jForestDE(pos, g);
    fl += 0.0025 / (g * g + 0.002) * (0.6 + 0.4 * sin(uTime * 4.0 + pos.z));
    if (s < 0.003) { hit = true; break; }
    d += s * 0.8;
    if (d > 30.0) break;
  }
  vec3 fog = vec3(0.05, 0.11, 0.16);
  vec3 col = fog;
  if (hit) {
    vec3 c = pos.y < 0.05 ? vec3(0.04, 0.08, 0.04) : vec3(0.08, 0.06, 0.05) * (0.6 + 0.4 * vn2(vec2(pos.y * 4.0, atan(pos.x, pos.z) * 8.0)));
    float moon = 0.4 + 0.6 * max(0.0, dot(normalize(vec3(pos.x - ro.x, 0.0, pos.z - ro.z)), vec3(0.0, 0.0, -1.0)));
    col = mix(fog, c * moon * 4.0 + vec3(0.1, 0.2, 0.25) * 0.15, exp(-d * 0.08));
  }
  col += vec3(0.75, 1.0, 0.35) * fl * 0.5;
  col += vec3(0.25, 0.4, 0.45) * pow(max(0.0, sin(p.x * 2.0 + p.y * 1.2 + 0.5)), 30.0) * 0.08;   // 木々の間から差す月の光
  col += vec3(0.1, 0.2, 0.25) * smoothstep(0.0, 0.6, rd.y) * 0.4;   // 木々の上の月明かり
  return col;
}

// 3. ネオンの摩天楼：夜の高層ビルの谷間を飛ぶ
float jCityDE(vec3 p, out vec3 cid) {
  vec2 c = floor(p.xz / 4.0);
  cid = vec3(c, 0.0);
  vec2 q = mod(p.xz, 4.0) - 2.0;
  float h = 3.0 + 12.0 * hs2(c) * hs2(c + 3.1);
  cid.z = h;
  vec3 b = vec3(1.3, h, 1.3);
  vec3 d3 = abs(vec3(q.x, p.y - h * 0.5, q.y)) - vec3(b.x, h * 0.5, b.z);
  float box = length(max(d3, 0.0)) + min(max(d3.x, max(d3.y, d3.z)), 0.0);
  return min(box, p.y);
}

vec3 j3City(vec2 p) {
  float t = uTime * 6.0;
  vec3 ro = vec3(4.0 + 0.25 * sin(uTime * 0.4), 3.0 + 1.5 * sin(uTime * 0.13), t);
  vec3 rd = jRay(p, normalize(vec3(0.15 * sin(uTime * 0.2), -0.05 + 0.08 * sin(uTime * 0.17), 1.0)), 0.12 * sin(uTime * 0.4));
  float d = 0.0;
  vec3 cid;
  bool hit = false;
  vec3 pos = ro;
  for (int i = 0; i < 90; i++) {
    pos = ro + rd * d;
    float s = jCityDE(pos, cid);
    if (s < 0.002 * d + 0.001) { hit = true; break; }
    d += s * 0.9;
    if (d > 60.0) break;
  }
  vec3 sky = mix(vec3(0.15, 0.05, 0.2), vec3(0.01, 0.01, 0.05), clamp(rd.y * 2.0, 0.0, 1.0));
  vec3 col = sky;
  if (hit) {
    if (pos.y < 0.01) {
      // 道路：明かりが映り込む濡れた路面
      float lane = smoothstep(0.08, 0.0, abs(mod(pos.x, 4.0) - 2.0)) * step(0.5, fract(pos.z * 0.3));
      col = vec3(0.02, 0.02, 0.04) + vec3(1.0, 0.8, 0.4) * lane * 0.6 + vec3(0.5, 0.2, 0.8) * 0.15 * vn2(pos.xz);
    } else {
      vec2 w = vec2(abs(mod(pos.x, 4.0) - 2.0) > 1.28 ? pos.z : pos.x, pos.y);
      vec2 wi = floor(w * vec2(3.0, 2.2));
      vec2 wf = fract(w * vec2(3.0, 2.2));
      float win = step(0.2, wf.x) * step(wf.x, 0.8) * step(0.25, wf.y) * step(wf.y, 0.75);
      float lit = step(0.55, hs2(wi + cid.xy * 17.0));
      vec3 wc = mix(vec3(1.0, 0.8, 0.5), vec3(0.6, 0.85, 1.0), hs2(wi * 1.3 + cid.xy));
      col = vec3(0.02, 0.02, 0.05) + wc * win * lit * 0.9;
      float sign_ = smoothstep(0.15, 0.0, abs(pos.y - cid.z * 0.7)) * step(0.6, hs2(cid.xy + 9.0));
      col += mix(vec3(1.0, 0.1, 0.6), vec3(0.1, 0.9, 1.0), hs2(cid.xy + 5.0)) * sign_ * 2.0;
    }
    col = mix(sky * 1.5, col, exp(-d * 0.045));
  }
  return col;
}

// 4. 小惑星帯を抜ける：宇宙に浮かぶ岩の間をすり抜ける
float jRockDE(vec3 p) {
  vec3 c = floor(p / 5.0);
  vec3 q = mod(p, 5.0) - 2.5;
  float h = hash(dot(c, vec3(1.0, 57.0, 113.0)));
  if (h < 0.35 || length(c.xy) < 0.6) return length(max(abs(q) - 2.4, 0.0)) + 0.5;   // 進路はあけておく
  vec3 o = (vec3(hash(h * 7.1), hash(h * 3.3), hash(h * 9.7)) - 0.5) * 2.0;
  float r = 0.5 + 0.9 * hash(h * 5.5);
  vec3 lq = q - o;
  float bump = 0.18 * sin(lq.x * 3.0 + h * 10.0) * sin(lq.y * 3.3) * sin(lq.z * 2.7 + uTime * 0.0);
  return (length(lq) - r + bump * r) * 0.7;
}

vec3 j4Asteroids(vec2 p) {
  float t = uTime * 5.0;
  vec3 ro = vec3(0.6 * sin(uTime * 0.3), 0.6 * cos(uTime * 0.23), t);
  vec3 rd = jRay(p, normalize(vec3(0.1 * sin(uTime * 0.17), 0.08 * cos(uTime * 0.13), 1.0)), uTime * 0.08);
  vec3 sd = normalize(vec3(0.6, 0.4, 0.3));
  vec3 col = vec3(0.0, 0.0, 0.01);
  vec2 sp = rd.xy / (rd.z + 1.2) * 40.0;
  vec2 h = hash2(floor(sp));
  col += vec3(0.9, 0.95, 1.0) * exp(-dot(fract(sp) - 0.5 - (h - 0.5) * 0.6, fract(sp) - 0.5 - (h - 0.5) * 0.6) * 300.0) * step(0.85, h.x);
  col += vec3(1.0, 0.8, 0.5) * pow(max(dot(rd, sd), 0.0), 200.0) * 3.0;
  float d = 0.0;
  bool hit = false;
  vec3 pos = ro;
  for (int i = 0; i < 80; i++) {
    pos = ro + rd * d;
    float s = jRockDE(pos);
    if (s < 0.003) { hit = true; break; }
    d += s;
    if (d > 45.0) break;
  }
  if (hit) {
    vec2 e = vec2(0.01, 0.0);
    vec3 n = normalize(vec3(jRockDE(pos + e.xyy) - jRockDE(pos - e.xyy), jRockDE(pos + e.yxy) - jRockDE(pos - e.yxy), jRockDE(pos + e.yyx) - jRockDE(pos - e.yyx)));
    float dif = max(dot(n, sd), 0.0);
    vec3 rock = mix(vec3(0.35, 0.3, 0.28), vec3(0.5, 0.42, 0.35), vn2(pos.xy * 3.0));
    vec3 c = rock * vec3(1.0, 0.9, 0.75) * (0.12 + 2.4 * dif) + vec3(0.3, 0.45, 0.8) * 0.45 * pow(1.0 - abs(dot(n, rd)), 3.0);
    col = mix(col, c, exp(-d * 0.04));
  }
  return col;
}

// 5. シンセウェイヴの道：レトロな夕日と光の格子の道を疾走する
vec3 j5Synth(vec2 p) {
  vec2 uv = rot2(p * 0.5, 0.06 * sin(uTime * 0.3)) + uLook * vec2(-0.4, 0.4);
  vec3 col;
  float hz = -0.02;
  if (uv.y > hz) {
    float y = uv.y - hz;
    col = mix(vec3(0.9, 0.2, 0.5), vec3(0.08, 0.02, 0.2), smoothstep(0.0, 0.45, y));
    vec2 sc = uv - vec2(0.0, 0.16);
    float r = length(sc);
    float stripe = step(0.0, sin((sc.y + 0.2) * 70.0 - uTime * 2.0) + (sc.y + 0.05) * 18.0);
    float sun = smoothstep(0.205, 0.2, r) * (sc.y > -0.02 ? 1.0 : stripe);
    col = mix(col, mix(vec3(1.0, 0.3, 0.55), vec3(1.0, 0.9, 0.3), clamp(sc.y * 4.0 + 0.6, 0.0, 1.0)), sun);
    col += vec3(1.0, 0.3, 0.6) * exp(-r * 6.0) * 0.4;
    float mtn = 0.05 + 0.06 * fbmN(vec2(uv.x * 4.0 + 10.0, 1.0), 4.0) + 0.02 * abs(sin(uv.x * 9.0));
    if (y < mtn) col = mix(vec3(0.05, 0.0, 0.12), vec3(0.6, 0.1, 0.9), smoothstep(mtn - 0.004, mtn, y) * 0.8);
    vec2 st = uv * 60.0;
    vec2 h = hash2(floor(st));
    col += vec3(1.0) * step(0.97, h.x) * step(0.2, y) * exp(-length(fract(st) - 0.5) * 8.0);
  } else {
    float y = hz - uv.y;
    float z = 0.12 / y;
    float x = uv.x * z;
    float zz = z + uTime * 2.5;
    float gx = abs(fract(x) - 0.5);
    float gz = abs(fract(zz) - 0.5);
    float w = 0.02 * z;
    float grid = smoothstep(w + 0.02, 0.0, 0.5 - gx) + smoothstep(w + 0.02, 0.0, 0.5 - gz);
    float road = step(abs(x), 1.2);
    col = mix(vec3(0.03, 0.0, 0.07), vec3(0.08, 0.0, 0.12), road);
    col += mix(vec3(1.0, 0.2, 0.8), vec3(0.2, 0.9, 1.0), road) * grid * 1.2;
    col += vec3(1.0, 0.9, 0.3) * smoothstep(0.06, 0.0, abs(abs(x) - 1.2)) * 0.8;
    col = mix(col, vec3(0.9, 0.2, 0.5), smoothstep(8.0, 30.0, z) * 0.85);
  }
  return col;
}

// 6. 夕暮れの海：波の上すれすれを、夕日に向かって飛ぶ
float jWave(vec2 x, float oct) {
  float h = 0.0;
  float a = 0.35;
  vec2 d = vec2(1.0, 0.3);
  for (int i = 0; i < 6; i++) {
    if (float(i) >= oct) break;
    h += a * sin(dot(x, d) * (0.6 + 0.55 * float(i)) + uTime * (1.2 + 0.3 * float(i)));
    d = rot2(d, 1.1);
    a *= 0.6;
  }
  return h + 0.25 * vn2(x * 0.7 + uTime * 0.2);
}

vec3 j6Ocean(vec2 p) {
  float t = uTime * 6.0;
  vec3 ro = vec3(0.0, 1.6 + 0.2 * sin(uTime * 0.5), t);
  vec3 rd = jRay(p, normalize(vec3(0.0, -0.08, 1.0)), 0.08 * sin(uTime * 0.25));
  vec3 sd = normalize(vec3(0.0, 0.07, 1.0));
  float s = max(dot(rd, sd), 0.0);
  vec3 sky = mix(vec3(1.0, 0.5, 0.25), vec3(0.2, 0.15, 0.4), clamp(rd.y * 4.0, 0.0, 1.0));
  sky += vec3(1.0, 0.75, 0.4) * pow(s, 300.0) * 3.0 + vec3(1.0, 0.5, 0.2) * pow(s, 10.0) * 0.5;
  if (rd.y > 0.0) return sky;
  float d = (ro.y - 0.5) / max(-rd.y, 1e-3);
  for (int i = 0; i < 40; i++) {
    vec3 pos = ro + rd * d;
    float dy = pos.y - jWave(pos.xz, 4.0);
    if (abs(dy) < 0.005 * d) break;
    d += dy * 0.6;
    if (d > 100.0) break;
  }
  vec3 pos = ro + rd * d;
  vec2 e = vec2(0.05, 0.0);
  vec3 n = normalize(vec3(jWave(pos.xz - e.xy, 6.0) - jWave(pos.xz + e.xy, 6.0), 0.1, jWave(pos.xz - e.yx, 6.0) - jWave(pos.xz + e.yx, 6.0)));
  vec3 rr = reflect(rd, n);
  float fres = pow(1.0 - max(dot(n, -rd), 0.0), 4.0);
  vec3 refl = mix(vec3(1.0, 0.5, 0.25), vec3(0.2, 0.15, 0.4), clamp(rr.y * 4.0, 0.0, 1.0)) + vec3(1.0, 0.75, 0.4) * pow(max(dot(rr, sd), 0.0), 120.0) * 4.0;
  vec3 c = mix(vec3(0.02, 0.06, 0.12), refl, 0.15 + 0.85 * fres);
  return mix(c, sky, 1.0 - exp(-d * 0.02));
}

// 7. 氷の峡谷：青い氷の崖の間を縫って進む
float jCanyonX(float z) { return sin(z * 0.08) * 6.0 + sin(z * 0.031) * 9.0; }

float jCanyonH(vec2 x, float oct) {
  float w = abs(x.x - jCanyonX(x.y));
  float wall = smoothstep(1.8, 3.6, w) * 12.0;
  return wall * (0.55 + 0.9 * fbmN(x * vec2(0.35, 0.12), oct)) + fbmN(x * 0.6, 3.0) * 0.5;
}

vec3 j7Canyon(vec2 p) {
  float t = uTime * 4.0;
  vec3 ro = vec3(jCanyonX(t), 2.2 + 0.4 * sin(uTime * 0.3), t);
  vec3 ta = vec3(jCanyonX(t + 6.0), 1.8, t + 6.0);
  vec3 rd = jRay(p, normalize(ta - ro), (jCanyonX(t + 8.0) - ro.x) * 0.05);
  vec3 sky = mix(vec3(0.8, 0.9, 1.0), vec3(0.15, 0.35, 0.8), clamp(rd.y * 2.0, 0.0, 1.0));
  float d = 0.2;
  bool hit = false;
  vec3 pos = ro;
  for (int i = 0; i < 90; i++) {
    pos = ro + rd * d;
    float dy = pos.y - jCanyonH(pos.xz, 4.0);
    if (dy < 0.01 * d) { hit = true; break; }
    d += max(dy * 0.35, 0.02 * d);
    if (d > 60.0) break;
  }
  if (!hit) return sky;
  vec2 e = vec2(0.08, 0.0);
  vec3 n = normalize(vec3(jCanyonH(pos.xz - e.xy, 5.0) - jCanyonH(pos.xz + e.xy, 5.0), 0.16, jCanyonH(pos.xz - e.yx, 5.0) - jCanyonH(pos.xz + e.yx, 5.0)));
  vec3 sd = normalize(vec3(-0.4, 0.8, 0.3));
  float dif = max(dot(n, sd), 0.0);
  vec3 ice = mix(vec3(0.05, 0.25, 0.55), vec3(0.85, 0.95, 1.0), smoothstep(0.4, 0.95, n.y) * 0.7 + dif * 0.25);
  ice += vec3(0.2, 0.7, 0.9) * pow(1.0 - abs(dot(n, rd)), 3.0) * 0.4;   // 氷の縁が透けて光る
  ice *= 0.55 + 0.6 * dif;
  // 崖の面の模様：氷の層と、ひび割れ
  float layer = fbmN(vec2(pos.z * 0.15 + pos.x * 0.15, pos.y * 1.6), 4.0);
  ice *= 0.65 + 0.7 * layer;
  float crack = smoothstep(0.03, 0.0, abs(fbmN(vec2(pos.z * 0.6 + pos.x * 0.6, pos.y * 0.5), 3.0) - 0.5));
  ice = mix(ice, vec3(0.02, 0.15, 0.35), crack * 0.7 * (1.0 - smoothstep(0.6, 0.9, n.y)));
  return mix(ice, sky, 1.0 - exp(-d * 0.03));
}

// 8. 溶岩の洞窟：赤く光る裂け目の間を進む
vec3 j8Lava(vec2 p) {
  float t = uTime * 1.8 + 40.0;
  vec3 ro = imPath(t);
  vec3 fw = normalize(imPath(t + 2.0) - ro);
  vec3 rd = jRay(p, fw, (imPath(t + 3.0).x - ro.x) * 0.25);
  float d = 0.0;
  float heat = 0.0;
  bool hit = false;
  vec3 pos = ro;
  for (int i = 0; i < 90; i++) {
    pos = ro + rd * d;
    float s = imCaveDE(pos);
    heat += 0.01 / (1.0 + s * s * 300.0);
    if (s < 0.002) { hit = true; break; }
    if (d > 22.0) break;
    d += s * 0.8;
  }
  vec3 bg = vec3(0.05, 0.005, 0.0);
  vec3 col = bg;
  if (hit) {
    vec2 e = vec2(0.002, 0.0);
    vec3 n = normalize(vec3(imCaveDE(pos + e.xyy) - imCaveDE(pos - e.xyy), imCaveDE(pos + e.yxy) - imCaveDE(pos - e.yxy), imCaveDE(pos + e.yyx) - imCaveDE(pos - e.yyx)));
    float crack = pow(1.0 - abs(sin(pos.x * 2.3 + vn2(pos.yz * 2.0) * 4.0 + pos.z * 1.1)), 12.0);
    float lavaFlow = 0.6 + 0.4 * sin(pos.z * 3.0 - uTime * 2.0);
    vec3 rock = vec3(0.07, 0.04, 0.035) * (0.3 + 0.7 * max(dot(n, -rd), 0.0));
    vec3 lava = mix(vec3(1.0, 0.25, 0.02), vec3(1.0, 0.85, 0.3), crack) * crack * lavaFlow * 2.0;
    col = mix(bg, rock + lava + vec3(0.6, 0.12, 0.0) * max(-n.y, 0.0) * 0.25, exp(-d * 0.1));
  }
  col += vec3(1.0, 0.35, 0.05) * heat * 0.8;
  // 舞い上がる火の粉
  vec2 q = p * vec2(6.0, 3.0) + vec2(0.0, -uTime * 1.5);
  vec2 h = hash2(floor(q));
  float ed = length(fract(q) - 0.5 - (h - 0.5) * 0.6);
  col += vec3(1.0, 0.5, 0.1) * exp(-ed * ed * 500.0) * step(0.8, h.x) * (0.5 + 0.5 * sin(uTime * 6.0 + h.y * 20.0));
  return col;
}

// 9. オーロラの雪原：夜空いっぱいに揺れるオーロラの下を進む
vec3 j9Aurora(vec2 p) {
  float t = uTime * 3.0;
  vec3 ro = vec3(0.0, 1.0, t);
  vec3 rd = jRay(p, normalize(vec3(0.0, 0.18, 1.0)), 0.05 * sin(uTime * 0.2));
  vec3 col = mix(vec3(0.02, 0.04, 0.1), vec3(0.0, 0.0, 0.02), clamp(rd.y * 2.0, 0.0, 1.0));
  if (rd.y > 0.0) {
    vec2 sp = rd.xy / (rd.z + 1.5) * 70.0;
    vec2 h = hash2(floor(sp));
    col += vec3(1.0) * step(0.9, h.x) * exp(-length(fract(sp) - 0.5) * 10.0) * (0.6 + 0.4 * sin(uTime * 2.0 + h.y * 40.0));
    // オーロラの幕：高さを変えて何枚も重ねる
    vec3 au = vec3(0.0);
    for (int i = 0; i < 8; i++) {
      float hgt = 6.0 + float(i) * 0.9;
      vec2 a = ro.xz + rd.xz * (hgt - ro.y) / rd.y;
      float band = fbmN(vec2(a.x * 0.06 + uTime * 0.03, a.y * 0.015), 4.0);
      float curtain = smoothstep(0.35, 0.65, band) * pow(abs(sin(a.x * 0.15 + band * 6.0 + uTime * 0.2)), 2.0);
      float fade = 1.0 - float(i) / 8.0;
      au += mix(vec3(0.1, 1.0, 0.45), vec3(0.6, 0.2, 0.9), float(i) / 8.0) * curtain * fade;
    }
    col += au * 0.9 * smoothstep(0.0, 0.12, rd.y);
    return col;
  }
  float d = (ro.y - 0.0) / max(-rd.y, 1e-3);
  vec3 pos = ro + rd * d;
  float snow = 0.75 + 0.25 * vn2(pos.xz * 0.6) + 0.15 * fbmN(pos.xz * 3.0, 3.0);
  float glint = step(0.985, hs2(floor(pos.xz * 40.0))) * (0.5 + 0.5 * sin(uTime * 3.0 + pos.x * 10.0));
  vec3 c = vec3(0.2, 0.32, 0.4) * snow + vec3(0.1, 0.5, 0.3) * 0.18 + vec3(0.8, 1.0, 1.0) * glint * 0.6;
  return mix(c, vec3(0.05, 0.12, 0.15), 1.0 - exp(-d * 0.04));
}

vec3 journey(vec2 p) {
  float v = uVar;
  vec3 c;
  if (v < 0.5) c = j0Clouds(p);
  else if (v < 1.5) c = j1Deep(p);
  else if (v < 2.5) c = j2Forest(p);
  else if (v < 3.5) c = j3City(p);
  else if (v < 4.5) c = j4Asteroids(p);
  else if (v < 5.5) c = j5Synth(p);
  else if (v < 6.5) c = j6Ocean(p);
  else if (v < 7.5) c = j7Canyon(p);
  else if (v < 8.5) c = j8Lava(p);
  else c = j9Aurora(p);
  return c * uJ.y;
}

// ═══════ 自然の光と立体の模様（万華鏡の部品 kfold・rot2・hash2・fbm・jewel を使う） ═══════

// ── 水の底でゆらめく光：水面で曲がった光が、底に網目の模様を作る ──
float causticLayer(vec2 p, float t) {
  p += 0.35 * vec2(sin(p.y * 1.3 + t * 0.7), cos(p.x * 1.1 - t * 0.6));
  vec2 g = floor(p);
  vec2 f = fract(p);
  float d1 = 9.0;
  float d2 = 9.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 o = vec2(float(i), float(j));
      vec2 h = hash2(g + o);
      vec2 r = o + 0.5 + 0.4 * sin(t * 0.8 + 6.2831 * h) - f;
      float d = dot(r, r);
      if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; }
    }
  }
  return sqrt(d2) - sqrt(d1);
}

vec3 water(vec2 p) {
  float t = uTime * 0.6;
  vec2 q = p * 2.6;
  float e1 = causticLayer(q, t);
  float e2 = causticLayer(q * 1.37 + vec2(3.1, 7.7), -t * 0.83);
  float light = exp(-e1 * 9.0) * 0.8 + exp(-e2 * 11.0) * 0.6 + exp(-min(e1, e2) * 30.0) * 0.8;
  float depth = 0.5 + 0.5 * p.y;
  vec3 deep = mix(vec3(0.0, 0.12, 0.28), vec3(0.0, 0.35, 0.42), depth);
  vec3 col = deep + vec3(0.45, 0.95, 0.9) * light * (0.55 + 0.45 * depth);
  // 斜めに差し込む光の筋
  float ray = 0.0;
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    ray += pow(0.5 + 0.5 * sin((p.x + p.y * 0.35) * (3.0 + fi * 1.7) + uTime * (0.2 + 0.07 * fi) + fi * 2.0), 8.0);
  }
  col += vec3(0.3, 0.6, 0.6) * ray * 0.12 * (0.3 + depth);
  // 漂う小さな粒
  vec2 z = p * 6.0 + vec2(0.0, uTime * 0.15);
  vec2 h = hash2(floor(z));
  float dot_ = length(fract(z) - 0.5 - (h - 0.5) * 0.6);
  col += vec3(0.6, 1.0, 0.95) * exp(-dot_ * dot_ * 900.0) * step(0.75, h.x) * 0.8;
  return col;
}

// ── 星雲の中を飛ぶ：色とりどりのガスの層が、手前へ流れ去っていく ──
vec3 nebula(vec2 p) {
  vec3 col = vec3(0.0, 0.0, 0.015);
  for (int i = 0; i < 5; i++) {
    float fi = float(i);
    float ph = fi * 0.2 + uTime * 0.035;
    float z = fract(ph);
    float cyc = floor(ph);
    float fade = smoothstep(0.0, 0.3, z) * (1.0 - smoothstep(0.75, 1.0, z));
    float sc = mix(3.5, 0.35, z);
    vec2 q = rot2(p, fi * 1.7 + cyc * 2.3) * sc + vec2(fi * 7.3 + cyc * 3.1, cyc * 5.7);
    float n = fbm(q + 1.6 * vec2(fbm(q * 0.6 + fi), fbm(q * 0.6 - fi)));
    float hsel = hash(fi * 3.7 + cyc * 11.3);
    vec3 c = hsel < 0.25 ? vec3(0.15, 0.4, 1.0) : (hsel < 0.5 ? vec3(0.1, 0.9, 0.6) : (hsel < 0.75 ? vec3(0.75, 0.25, 0.95) : vec3(1.0, 0.45, 0.35)));
    col += c * pow(n, 3.0) * 2.2 * fade;
  }
  // 手前へ飛んでくる星
  for (int l = 0; l < 3; l++) {
    float fl = float(l);
    float z = fract(fl / 3.0 + uTime * 0.08);
    vec2 q = p * mix(10.0, 1.2, z) + fl * 17.0;
    vec2 h = hash2(floor(q) + fl * 5.0);
    float d = length(fract(q) - 0.5 - (h - 0.5) * 0.7);
    float a = smoothstep(0.0, 0.2, z) * (1.0 - smoothstep(0.85, 1.0, z));
    col += vec3(0.85, 0.92, 1.0) * (exp(-d * d * 400.0) * 1.5 + 0.004 / (d + 0.01)) * a * step(0.55, h.x);
  }
  return col;
}

// ── 雪の結晶が育つ：6方向に伸びる枝から、さらに枝が育つ（約24秒ごとに新しい結晶） ──
float segDist(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h);
}

vec3 snowflake(vec2 p) {
  p /= min(1.0, uRes.x / uRes.y);   // 縦長の画面でも結晶が横幅に収まるように
  float period = 24.0;
  float cyc = floor(uTime / period);
  float age = uTime / period - cyc;
  float R = 0.92 * smoothstep(0.0, 0.8, age);
  float fadeOut = 1.0 - smoothstep(0.9, 1.0, age);
  float seed = cyc * 7.31;
  vec2 q = kfold(rot2(p, cyc * 0.4), 6.0);  // 12枚の鏡で6回対称
  float d = abs(q.y) + max(q.x - R, 0.0);          // 中心から伸びる主軸
  float hexR = 0.08 + 0.05 * hash(seed);
  d = min(d, max(q.x * 0.866 + q.y * 0.5, q.x) - hexR);  // 中心の六角板
  for (int k = 1; k <= 9; k++) {
    float fk = float(k);
    float x0 = fk * (0.075 + 0.025 * hash(seed + 1.0));
    float grow = max(R - x0, 0.0);
    float len = min(grow * (0.45 + 0.35 * hash(seed + fk * 3.1)), 0.32 * (1.0 - fk / 11.0));
    vec2 a = vec2(x0, 0.0);
    if (len < 0.002) continue;   // まだ伸びていない枝は描かない
    vec2 b = a + len * vec2(0.5, 0.866);
    d = min(d, segDist(q, a, b));
    // 枝の枝
    for (int m = 1; m <= 2; m++) {
      float fm = float(m);
      vec2 c = a + (b - a) * (0.35 * fm);
      float l2 = len * (0.55 - 0.18 * fm) * (0.6 + 0.6 * hash(seed + fk + fm * 9.0));
      if (l2 > 0.002) d = min(d, segDist(q, c, c + l2 * vec2(1.0, 0.0)));
    }
  }
  float w = 0.006 + 0.004 * hash(seed + 5.0);
  float ice = 1.0 - smoothstep(w, w + 0.006, d);
  float glow = exp(-d * 35.0);
  vec3 bg = mix(vec3(0.01, 0.03, 0.12), vec3(0.02, 0.1, 0.25), 0.5 + 0.5 * p.y);
  vec3 col = bg + vec3(0.35, 0.65, 1.0) * glow * 0.5 * fadeOut;
  vec3 iceCol = mix(vec3(0.75, 0.9, 1.0), vec3(1.0), 0.5 + 0.5 * sin(d * 300.0 + uTime));
  col = mix(col, iceCol, ice * fadeOut);
  float spark = pow(max(0.0, sin(q.x * 40.0 - uTime * 3.0)), 30.0) * ice;
  return col + vec3(1.0) * spark * fadeOut;
}

// ── シャボン玉：薄い膜に光が干渉して虹色が流れる ──
vec4 bubble(vec2 p, vec2 c, float R, float seed) {
  vec2 q = (p - c) / R;
  float r2 = dot(q, q);
  if (r2 > 1.0) return vec4(0.0);
  float zz = sqrt(1.0 - r2);
  vec2 w = rot2(q, uTime * 0.07 + seed) * 1.8;
  float th = fbm(w * 1.3 + 1.8 * vec2(fbm(w + uTime * 0.06 + seed), fbm(w * 1.2 - uTime * 0.05)))
           + (q.y + 1.0) * 0.35;
  vec3 film = 0.5 + 0.5 * cos(6.2831853 * (th * 2.6 + vec3(0.0, 0.33, 0.67)));
  float fres = pow(1.0 - zz, 1.6);
  vec3 col = film * (0.32 + 0.8 * fres);
  float spec = pow(max(0.0, dot(normalize(vec3(q, zz)), normalize(vec3(-0.5, 0.6, 0.6)))), 60.0);
  col += vec3(1.0) * spec * 0.9;
  float edge = smoothstep(0.92, 1.0, sqrt(r2));
  return vec4(col + film * edge * 0.5, 0.25 + 0.6 * fres);
}

vec3 soap(vec2 p) {
  p /= min(1.0, uRes.x / uRes.y);   // 縦長の画面でも大きな泡が横幅に収まるように
  vec3 col = mix(vec3(0.0, 0.01, 0.04), vec3(0.02, 0.04, 0.1), 0.5 + 0.5 * p.y);
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float R = i == 0 ? 0.62 : 0.14 + 0.1 * hash(fi * 3.3);
    vec2 c = i == 0 ? vec2(0.03 * sin(uTime * 0.2), 0.04 * cos(uTime * 0.17))
                    : vec2(0.75 * sin(uTime * 0.05 * (1.0 + fi) + fi * 2.1), mod(uTime * 0.04 * (1.0 + 0.3 * fi) + fi * 0.7, 2.6) - 1.3);
    vec4 b = bubble(p, c, R, fi * 4.1);
    col = col * (1.0 - b.a * 0.35) + b.rgb * b.a;
  }
  return col;
}

// ── 宝石の城：立体フラクタル（メンガーのスポンジ）の間を飛ぶ ──
float boxDist(vec3 p, vec3 b) {
  vec3 q = abs(p) - b;
  return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0);
}

float sponge(vec3 p) {
  float d = boxDist(p, vec3(1.0));
  float s = 1.0;
  for (int m = 0; m < 4; m++) {
    vec3 a = mod(p * s, 2.0) - 1.0;
    s *= 3.0;
    vec3 r = abs(1.0 - 3.0 * abs(a));
    float c = (min(max(r.x, r.y), min(max(r.y, r.z), max(r.z, r.x))) - 1.0) / s;
    d = max(d, c);
  }
  return d;
}

float cityDE(vec3 p) {
  vec3 q = mod(p + 1.0, 2.0) - 1.0;     // 2ごとに並べる
  return sponge(q / 0.62) * 0.62;
}

// mode 0=宝石の城 1=キリモミ飛行 2=色の波 3=ネオンの街 4=黄金の城 5=水晶の城
vec3 cityNormal(vec3 pos) {
  vec2 e = vec2(0.0015, 0.0);
  return normalize(vec3(cityDE(pos + e.xyy) - cityDE(pos - e.xyy),
                        cityDE(pos + e.yxy) - cityDE(pos - e.yxy),
                        cityDE(pos + e.yyx) - cityDE(pos - e.yyx)));
}

vec3 rainbow(float h) {
  return 0.5 + 0.5 * cos(6.2831853 * (h + vec3(0.0, 0.33, 0.67)));
}

vec3 crystal(vec2 p, float mode) {
  bool roll = mode > 0.5 && mode < 1.5;
  float t = uTime * (roll ? 0.8 : 0.5);
  vec3 ro = vec3(1.0 + 0.18 * sin(t * 0.37), 1.0 + 0.18 * cos(t * 0.29), t);
  if (roll) ro.xy = vec2(1.0) + 0.28 * vec2(cos(t * 0.9), sin(t * 0.9));   // らせんを描いて進む
  vec3 rd = normalize(vec3(p, 1.5));
  rd.xy = rot2(rd.xy, roll ? t * 1.1 + 0.6 * sin(t * 0.3) : t * 0.1);     // キリモミでは機体ごと回る
  rd.xz = rot2(rd.xz, 0.25 * sin(t * 0.21));
  rd.yz = rot2(rd.yz, 0.2 * sin(t * 0.17));
  rd = lookAround(rd);   // スマホの傾きで見回す

  vec3 fogCol = mode > 3.5 && mode < 4.5 ? vec3(0.06, 0.03, 0.01)
              : (mode > 2.5 && mode < 3.5 ? vec3(0.0, 0.0, 0.02) : vec3(0.01, 0.03, 0.09));
  float L = 14.0;

  // 水晶の城：当たっても止まらず、立方体を通り抜けながら色を重ねる
  if (mode > 4.5) {
    float dist = 0.0;
    float trans = 1.0;
    vec3 acc = vec3(0.0);
    bool inside = false;
    for (int i = 0; i < 140; i++) {
      vec3 pos = ro + rd * dist;
      float d = cityDE(pos);
      if (!inside) {
        if (d < 0.0015 * dist + 0.0005) {
          vec3 n = cityNormal(pos);
          vec3 cell = floor((pos + 1.0) / 2.0);
          vec3 c = jewel(hash(dot(cell, vec3(1.7, 3.1, 5.3))) * 0.6 + 0.2 + uShift * 0.2);
          float fres = pow(1.0 - abs(dot(n, rd)), 2.0);
          float spec = pow(max(dot(reflect(rd, n), normalize(vec3(0.4, 0.7, -0.5))), 0.0), 30.0);
          acc += trans * exp(-dist * 0.12) * (c * (0.12 + 0.6 * fres) + vec3(0.9, 1.0, 1.0) * spec * 0.6);
          trans *= 0.68;
          inside = true;
          dist += 0.004;
        } else {
          dist += d * 0.9;
        }
      } else {
        if (d > 0.0) { inside = false; dist += 0.004; }
        else dist += max(-d * 0.9, 0.004);
      }
      if (dist > L || trans < 0.04) break;
    }
    return acc + trans * fogCol;
  }

  float dist = 0.0;
  float steps = 0.0;
  float glow = 0.0;
  bool hit = false;
  for (int i = 0; i < 90; i++) {
    float d = cityDE(ro + rd * dist);
    glow += 1.0 / (1.0 + d * d * 6000.0);
    if (d < 0.0012 * dist) { hit = true; break; }
    dist += d * 0.9;
    steps += 1.0;
    if (dist > L) break;
  }
  vec3 col = fogCol;
  if (hit) {
    vec3 pos = ro + rd * dist;
    vec3 n = cityNormal(pos);
    vec3 cell = floor((pos + 1.0) / 2.0);
    float h = hash(dot(cell, vec3(1.7, 3.1, 5.3)));
    vec3 base;
    if (mode > 1.5 && mode < 2.5) base = rainbow(h * 0.25 + uTime * 0.12 + dot(cell, vec3(0.13, 0.07, 0.21)));  // 色の波
    else if (mode > 3.5) base = mix(vec3(1.0, 0.72, 0.28), vec3(1.0, 0.85, 0.55), h);                     // 黄金
    else base = jewel(h + uShift * 0.2);
    vec3 Ld = normalize(vec3(0.4, 0.7, -0.5));
    float dif = max(dot(n, Ld), 0.0);
    float spec = pow(max(dot(reflect(rd, n), Ld), 0.0), mode > 3.5 ? 18.0 : 40.0);
    float ao = 1.0 - steps / 90.0;
    float fres = pow(1.0 - abs(dot(n, rd)), 3.0);
    if (mode > 2.5 && mode < 3.5) {
      col = base * (0.05 + 0.1 * dif) * ao;                                          // ネオン：面は暗く
    } else if (mode > 3.5) {
      vec3 env = mix(vec3(0.15, 0.08, 0.02), vec3(1.0, 0.9, 0.7), clamp(reflect(rd, n).y * 0.5 + 0.5, 0.0, 1.0));
      col = base * (0.3 + 0.95 * dif) * ao * 1.25 + env * base * fres * 1.5 + vec3(1.0, 0.97, 0.85) * spec * 1.6;
    } else {
      col = base * (0.15 + 0.85 * dif) * ao * 1.4 + vec3(0.9, 1.0, 1.0) * spec * 0.8 + base * fres * 0.6;
    }
    col = mix(fogCol, col, exp(-dist * 0.18));
  }
  if (mode > 2.5 && mode < 3.5) {
    col += rainbow(dist * 0.08 + uTime * 0.05 + uShift) * glow * 0.045;            // 縁をかすめた光がネオンになる
  } else {
    col += vec3(0.1, 0.35, 0.6) * (steps / 90.0) * 0.35;
  }
  return col;
}

// ═══════ やすらぎの景色 6種類（uVar：0=たき火 1=深海 2=雨の窓 3=オーロラ 4=雲海 5=溶岩ランプ） ═══════
// どれも「ゆっくり・止まらない・同じことは二度と起きない」ように、ゆらぎを重ねて作る

float sat01(float x) { return clamp(x, 0.0, 1.0); }

// ── たき火と火の粉 ──
vec3 fireRamp(float t) {
  t = sat01(t);
  return vec3(1.6 * t, 1.25 * t * t, 0.9 * t * t * t * t);
}

float boxD(vec2 p, vec2 b) {
  vec2 d = abs(p) - b;
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
}

vec3 campfire(vec2 p) {
  float t = uTime;
  vec2 q = p - vec2(0.0, -0.5);
  // 夜の背景：上は深い藍色、火の近くは赤く照らされる
  vec3 col = mix(vec3(0.010, 0.012, 0.030), vec3(0.03, 0.025, 0.06), sat01(p.y * 0.5 + 0.5));
  float flick = 0.85 + 0.1 * sin(t * 7.3) + 0.06 * sin(t * 13.1 + 1.0) + 0.08 * (vnoise(vec2(t * 3.0, 1.7)) - 0.5);
  col += vec3(0.55, 0.18, 0.04) * exp(-length(q * vec2(0.8, 1.1)) * 2.2) * 0.55 * flick;
  // 星
  vec2 sc = floor(p * 40.0);
  float sh = hash2(sc).x;
  float sdot = smoothstep(0.12, 0.0, length(fract(p * 40.0) - 0.5));
  float star = step(0.985, sh) * sdot * smoothstep(0.1, 0.6, p.y) * (0.5 + 0.5 * sin(t * (1.0 + 2.0 * hash2(sc + 3.1).y) + sh * 40.0));
  col += vec3(0.7, 0.75, 0.9) * star * 0.6;
  // 地面
  float ground = smoothstep(-0.56, -0.6, p.y + 0.02 * sin(p.x * 3.0));
  col = mix(col, vec3(0.02, 0.012, 0.01) + vec3(0.35, 0.10, 0.02) * exp(-length(q * vec2(1.0, 3.0)) * 3.0) * flick, ground);

  // 炎：しずく形を、上へ流れるゆらぎで揺らす
  float h = q.y + 0.04;
  float wob = fbm(vec2(q.x * 3.5, h * 2.5 - t * 1.6)) - 0.5;
  float wob2 = fbm(vec2(q.x * 7.0 + 3.0, h * 5.0 - t * 3.1)) - 0.5;
  float x = q.x + wob * 0.45 * max(h, 0.0) + wob2 * 0.06;
  float width = 0.26 * sqrt(sat01(1.0 - h / (0.75 + 0.12 * flick))) * smoothstep(-0.10, 0.02, h);
  float body = sat01(1.0 - abs(x) / max(width, 1e-3)) * smoothstep(0.0, 0.02, width);
  float tex = fbm(vec2(q.x * 6.0, h * 4.0 - t * 2.8));
  float fl = pow(body, 1.2) * (0.55 + 0.9 * tex) * (1.15 - 0.7 * sat01(h));
  // 炎の先から離れていく小さな炎
  float tongue = smoothstep(0.62, 0.95, tex + 0.35 * (1.0 - abs(x) * 3.0)) * smoothstep(0.1, 0.5, h) * smoothstep(1.1, 0.6, h);
  fl = max(fl, tongue * 0.7);
  col += fireRamp(fl * 1.15 * flick) * (1.0 - ground * 0.3);

  // 薪：交差する2本の丸太と、赤く光るおき火
  vec2 l1 = rot2(q - vec2(0.0, -0.07), 0.32);
  vec2 l2 = rot2(q - vec2(0.0, -0.07), -0.32);
  float d1 = boxD(l1, vec2(0.30, 0.035)) - 0.015;
  float d2 = boxD(l2, vec2(0.30, 0.035)) - 0.015;
  float logs = smoothstep(0.006, -0.004, min(d1, d2));
  float ember = vnoise(q * 28.0 + vec2(0.0, t * 0.4)) * vnoise(q * 9.0 - t * 0.3);
  vec3 logCol = vec3(0.05, 0.025, 0.015) + vec3(1.3, 0.35, 0.05) * smoothstep(0.25, 0.55, ember) * flick * smoothstep(0.18, 0.0, abs(q.x));
  col = mix(col, logCol + fireRamp(fl * 0.6) * 0.5, logs);

  // 火の粉：ばらばらの時間に生まれ、揺れながら上って消える
  for (int i = 0; i < 28; i++) {
    float fi = float(i);
    float period = 2.5 + 3.0 * hash(fi * 3.1);
    float ph = t / period + hash(fi * 7.7);
    float cyc = floor(ph);
    float life = fract(ph);
    vec2 r = hash2(vec2(fi, cyc) + 0.37);
    vec2 sp = vec2((r.x - 0.5) * 0.3, -0.45);
    sp.y += life * (0.9 + 0.7 * r.y);
    sp.x += (r.y - 0.5) * 0.5 * life + 0.06 * sin(t * (1.5 + r.x * 2.0) + fi) * life;
    float s = 0.004 + 0.004 * r.y;
    float b = (1.0 - life) * smoothstep(0.0, 0.08, life);
    vec2 dd = p - sp;
    col += vec3(1.0, 0.55, 0.15) * b * exp(-dot(dd, dd) / (s * s)) * 1.4;
  }
  return col;
}

// ── 深海の発光生物 ──
vec3 deepSea(vec2 p) {
  float t = uTime;
  vec3 col = mix(vec3(0.0, 0.005, 0.02), vec3(0.0, 0.05, 0.11), sat01(p.y * 0.4 + 0.55));
  // 上から差す、かすかな光の筋
  float ray = fbm(vec2(p.x * 2.0 + p.y * 0.6, t * 0.05));
  col += vec3(0.0, 0.05, 0.08) * smoothstep(0.45, 0.8, ray) * sat01(p.y * 0.6 + 0.6);
  // マリンスノー（3つの奥行き）
  for (int k = 0; k < 3; k++) {
    float fk = float(k);
    float sc = 14.0 + fk * 10.0;
    vec2 g = p * sc + vec2(sin(t * 0.1 + fk) * 2.0, t * (0.25 + fk * 0.15));
    vec2 id = floor(g);
    vec2 f = fract(g) - 0.5;
    vec2 o = (hash2(id + fk * 17.0) - 0.5) * 0.7;
    float d = length(f - o);
    col += vec3(0.25, 0.4, 0.45) * smoothstep(0.08, 0.0, d) * step(0.6, hash2(id + 5.0).x) * (0.2 + 0.15 * fk);
  }
  // クラゲ：ふわりと縮んでは進み、ゆっくり漂う
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    float sz = 0.10 + 0.12 * hash(fi * 2.3);
    float period = 40.0 + 25.0 * hash(fi * 4.1);
    float ph = t / period + hash(fi * 9.2);
    vec2 c = vec2((hash(fi * 5.3 + floor(ph)) - 0.5) * 1.1 + 0.15 * sin(t * 0.07 + fi * 2.0),
                  -1.4 + 2.8 * fract(ph));
    float pulse = 0.5 + 0.5 * sin(t * (1.1 + 0.4 * hash(fi)) + fi * 3.0);
    vec2 l = rot2(p - c, 0.25 * sin(t * 0.13 + fi)) / sz;
    vec3 tint = hsv2rgb(vec3(fract(0.48 + 0.35 * hash(fi * 6.1) + 0.03 * sin(t * 0.05 + fi)), 0.75, 1.0));
    // かさ
    vec2 bl = l * vec2(1.0 - 0.12 * pulse, 1.15 + 0.2 * pulse);
    float bd = length(bl);
    float bell = smoothstep(1.0, 0.92, bd) * smoothstep(-0.25, 0.05, l.y);
    float rim = exp(-pow((bd - 0.95) * 9.0, 2.0)) * smoothstep(-0.3, 0.1, l.y);
    float inner = vnoise(l * 4.0 + t * 0.2) * bell;
    col += tint * (bell * 0.18 + rim * 0.75 + inner * 0.25);
    // 触手
    float tent = 0.0;
    for (int j = 0; j < 5; j++) {
      float fj = float(j);
      float xo = (fj - 2.0) * 0.32;
      float yy = -l.y;
      float sway = 0.12 * sin(yy * 3.0 - t * 1.6 + fj * 1.3 + fi) * yy;
      float d = abs(l.x - xo * (1.0 - 0.1 * yy) - sway);
      tent += smoothstep(0.06, 0.0, d) * smoothstep(-0.1, 0.1, yy) * smoothstep(3.2 + fj * 0.2, 0.5, yy);
    }
    col += tint * tent * 0.35;
    col += tint * 0.06 * exp(-dot(l, l) * 0.5);
  }
  // ときどき光るプランクトン
  vec2 g = p * 9.0 + vec2(t * 0.05, -t * 0.08);
  vec2 id = floor(g);
  float tw = sin(t * (0.5 + hash2(id).y) + hash2(id).x * 50.0);
  vec2 f = fract(g) - hash2(id + 9.0);
  col += vec3(0.2, 0.9, 1.0) * smoothstep(0.05, 0.0, length(f)) * smoothstep(0.85, 1.0, tw) * 0.8;
  return col;
}

// ── 雨の窓と街の灯り ──
vec3 cityBokeh(vec2 p, float blur) {
  float t = uTime;
  vec3 col = mix(vec3(0.02, 0.025, 0.05), vec3(0.06, 0.05, 0.09), sat01(0.5 - p.y * 0.5));
  for (int i = 0; i < 34; i++) {
    float fi = float(i);
    vec2 r = hash2(vec2(fi * 1.7, 4.2));
    vec2 c = vec2((r.x - 0.5) * 2.4, -0.95 + 1.6 * r.y);
    c.x += 0.02 * sin(t * 0.1 + fi);
    float rad = (0.05 + 0.09 * hash(fi * 3.3)) * blur;
    float d = length(p - c);
    vec3 lc = hash(fi * 8.1) < 0.6 ? vec3(1.0, 0.62, 0.25) : (hash(fi * 2.9) < 0.5 ? vec3(0.95, 0.85, 0.6) : vec3(0.4, 0.7, 1.0));
    if (hash(fi * 5.5) < 0.12) lc = vec3(1.0, 0.25, 0.2);
    float on = 0.75 + 0.25 * sin(t * (0.2 + 0.5 * hash(fi)) + fi);
    col += lc * smoothstep(rad, rad * 0.8, d) * 0.22 * on + lc * exp(-d * d / (rad * rad * 4.0)) * 0.08 * on;
  }
  return col;
}

vec3 rainWindow(vec2 p) {
  float t = uTime;
  vec2 offs = vec2(0.0);
  float wet = 0.0;
  float spec = 0.0;
  // 止まっている小さな水滴
  vec2 g = p * vec2(22.0, 22.0);
  vec2 id = floor(g);
  vec2 f = fract(g) - 0.5;
  vec2 rr = hash2(id);
  vec2 dp = f - (rr - 0.5) * 0.6;
  float life = fract(t * 0.05 + rr.x * 7.0);
  float sr = max(0.18 * rr.y * smoothstep(1.0, 0.7, life), 0.01);
  float dm = smoothstep(sr, sr * 0.6, length(dp)) * step(0.45, rr.x);
  offs += dp * dm * 0.09;
  wet += dm;
  spec += smoothstep(sr * 0.45, 0.0, length(dp - vec2(-0.35, 0.35) * sr)) * dm;
  // 流れ落ちる大きな水滴と、その後ろに残る筋
  for (int k = 0; k < 2; k++) {
    float fk = float(k);
    float cols = 7.0 + fk * 4.0;
    vec2 q = p * vec2(cols * 0.5, 1.0);
    float cid = floor(q.x);
    float fx = fract(q.x) - 0.5;
    float h1 = hash(cid * 3.7 + fk * 11.0);
    float spd = 0.10 + 0.12 * h1;
    float yph = t * spd + h1 * 9.0;
    float cyc = floor(yph);
    // ゆっくり→急にすべる、の不規則な動き
    float fy = fract(yph);
    float slide = fy + 0.07 * sin(fy * 18.0 + h1 * 5.0);
    float y = 1.3 - 2.8 * slide;
    float wig = 0.18 * sin(p.y * 6.0 + h1 * 10.0) + 0.1 * sin(p.y * 13.0 + cid);
    float xd = fx - wig * 0.35 - (hash(cid + cyc) - 0.5) * 0.3;
    float exists = step(0.3, hash(cid * 1.9 + cyc * 3.3 + fk));
    float dy = (p.y - y) * cols * 0.5;
    vec2 dv = vec2(xd, dy * 0.75);
    float big = smoothstep(0.30, 0.22, length(dv)) * exists;
    offs += dv * big * 0.16;
    wet += big;
    spec += smoothstep(0.1, 0.0, length(dv - vec2(-0.09, 0.1))) * big;
    // 筋と、筋に残る粒
    float trail = smoothstep(0.08, 0.02, abs(xd)) * smoothstep(0.0, 0.3, p.y - y) * smoothstep(1.4, 0.0, p.y - y) * exists;
    float beads = smoothstep(0.12, 0.04, length(vec2(xd, fract((p.y - y) * cols * 0.9) - 0.5) * vec2(1.0, 0.8))) * trail;
    offs += vec2(xd, 0.0) * beads * 0.08;
    wet += trail * 0.5 + beads;
  }
  wet = sat01(wet);
  // ガラス越しの街：くもったところはぼやけ、水滴の中はくっきり逆さに映る
  vec3 fog = cityBokeh(p, 1.6);
  vec3 clear = cityBokeh(p - offs * 9.0, 0.6);
  vec3 col = mix(fog * 0.7 + vec3(0.025, 0.03, 0.04), clear * 1.25 + vec3(0.02, 0.025, 0.03), wet);
  col += vec3(0.75, 0.8, 0.9) * sat01(spec) * 0.45;
  return col;
}

// ── オーロラ ──
vec3 aurora(vec2 p) {
  float t = uTime;
  float horizon = -0.58;
  bool lake = p.y < horizon - 0.12;
  vec2 sp = p;
  if (lake) sp.y = 2.0 * (horizon - 0.12) - p.y + 0.01 * sin(p.y * 80.0 + t * 1.5);
  vec3 col = mix(vec3(0.005, 0.01, 0.03), vec3(0.01, 0.03, 0.06), sat01(1.0 - (sp.y + 0.5)));
  // 星
  vec2 sc = floor(sp * 80.0);
  float sh = hash2(sc).x;
  col += vec3(0.8) * step(0.993, sh) * (0.5 + 0.5 * sin(t * 2.0 + sh * 60.0)) * 0.7;
  // 光のカーテン（3枚）
  for (int k = 0; k < 3; k++) {
    float fk = float(k);
    float x = sp.x * (0.9 + fk * 0.25) + fk * 3.1;
    float base = -0.38 + fk * 0.13 + 0.35 * (fbm(vec2(x * 0.7 + t * 0.025, fk * 4.0 + t * 0.01)) - 0.5) + 0.1 * sin(x * 1.3 + t * 0.07);
    float yy = sp.y - base;
    float rays = fbm(vec2(x * 9.0 + 0.6 * sin(t * 0.05 + fk), t * 0.15 + fk)) ;
    rays = 0.35 + 0.9 * smoothstep(0.3, 0.75, rays);
    float curtain = smoothstep(-0.10, 0.02, yy) * exp(-max(yy, 0.0) * (3.0 + fk)) * rays;
    vec3 c1 = vec3(0.1, 1.0, 0.45);
    vec3 c2 = mix(vec3(0.55, 0.2, 0.9), vec3(0.2, 0.5, 1.0), 0.5 + 0.5 * sin(t * 0.03 + fk * 2.0));
    vec3 ac = mix(c1, c2, smoothstep(0.05, 0.45, yy));
    float breathe = 0.6 + 0.4 * sin(t * 0.11 + fk * 2.1) * sin(t * 0.07 + fk);
    col += ac * curtain * (0.6 - fk * 0.1) * breathe;
  }
  // 山並みと湖
  float mtn = horizon + 0.10 * fbm(vec2(p.x * 1.6, 2.0)) + 0.06 * sin(p.x * 2.3 + 1.0);
  float isM = smoothstep(0.004, -0.004, sp.y - mtn) * step(horizon - 0.12, sp.y);
  col = mix(col, vec3(0.004, 0.006, 0.012), isM);
  if (lake) col = col * 0.6 * (0.85 + 0.15 * sin(p.y * 120.0 + p.x * 4.0 + t * 0.8)) + vec3(0.0, 0.006, 0.012);
  return col;
}

// ── 雲海と夜明け（空の色は約10分かけて夜→夜明け→昼→夕暮れと移り変わる） ──
vec3 cloudSea(vec2 p) {
  float t = uTime;
  float day = 0.5 - 0.5 * cos((t + 110.0) * 6.2831853 / 600.0);        // 0=夜 1=昼
  float dusk = exp(-pow((day - 0.35) * 5.0, 2.0));            // 夜明け・夕暮れの赤み
  float horizon = 0.05;
  vec3 zenith = mix(vec3(0.01, 0.015, 0.05), vec3(0.15, 0.35, 0.75), day);
  vec3 low = mix(vec3(0.04, 0.05, 0.12), vec3(0.6, 0.75, 0.95), day);
  low = mix(low, vec3(1.0, 0.45, 0.25), dusk * 0.8);
  float sy = p.y - horizon;
  vec3 sky = mix(low, zenith, sat01(sy * 1.4));
  // 太陽（月）
  vec2 sunP = vec2(0.25, horizon - 0.15 + 0.9 * day);
  float sd = length(p - sunP);
  vec3 sunC = mix(vec3(1.0, 0.5, 0.25), vec3(1.0, 0.95, 0.85), day);
  sky += sunC * (smoothstep(0.06, 0.05, sd) * 1.2 + exp(-sd * 4.0) * 0.35 * (0.3 + day));
  // 星（夜だけ）
  float st = step(0.994, hash2(floor(p * 90.0)).x) * (1.0 - smoothstep(0.0, 0.3, day));
  sky += vec3(0.8) * st * smoothstep(0.0, 0.2, sy);
  vec3 col = sky;
  if (p.y < horizon) {
    // 雲の海を、上から見下ろしてゆっくり進む
    float z = 0.35 / (horizon - p.y + 0.02);
    vec2 uv = vec2(p.x * z, z + t * 0.04);
    float d = fbm(uv * 1.2 + vec2(t * 0.01, 0.0));
    d += 0.5 * fbm(uv * 3.1 - vec2(0.0, t * 0.02));
    float top = smoothstep(0.55, 1.05, d);
    vec3 lit = mix(low * 0.9, vec3(1.0), 0.35 * day) + sunC * dusk * 0.4;
    vec3 shade = mix(vec3(0.02, 0.025, 0.06), low * 0.45 + zenith * 0.3, 0.5 + 0.5 * day);
    vec3 cc = mix(shade, lit, top);
    // 太陽の側が明るい
    cc += sunC * exp(-abs(p.x - sunP.x) * 2.0) * 0.25 * (dusk + 0.3 * day) * top;
    // 遠くはかすむ
    col = mix(cc, low, smoothstep(2.0, 12.0, z) * 0.85);
  }
  return col;
}

// ── 溶岩ランプ ──
vec3 lavaLamp(vec2 p) {
  float t = uTime;
  float field = 0.0;
  for (int i = 0; i < 9; i++) {
    float fi = float(i);
    float per = 35.0 + 30.0 * hash(fi * 1.3);
    float ph = t * 6.2831853 / per + hash(fi * 4.4) * 6.28;
    vec2 c = vec2(0.42 * sin(t * 0.03 + fi * 1.7) * (0.5 + 0.5 * hash(fi * 2.2)),
                  0.95 * sin(ph) + 0.1 * sin(ph * 2.3 + fi));
    float r = 0.07 + 0.06 * hash(fi * 6.6);
    vec2 d = (p - c) * vec2(1.0, 0.85 + 0.25 * cos(ph));   // 上り下りで少し縦に伸びる
    field += r * r / (dot(d, d) + 1e-4);
  }
  // 下と上にたまる溶岩
  field += 0.035 / max(p.y + 1.08, 0.01) + 0.02 / max(1.08 - p.y, 0.01);
  float hue = 0.5 + 0.5 * sin(t * 0.015);
  vec3 liquid = mix(vec3(0.25, 0.02, 0.18), vec3(0.03, 0.05, 0.25), hue);
  vec3 wax1 = mix(vec3(0.95, 0.28, 0.02), vec3(0.9, 0.08, 0.35), hue);
  vec3 wax2 = mix(vec3(1.0, 0.7, 0.15), vec3(1.0, 0.45, 0.6), hue);
  float m = smoothstep(0.95, 1.1, field);
  float core = smoothstep(1.3, 5.0, field);
  vec3 col = liquid * (0.6 + 0.4 * sat01(1.0 - abs(p.x) * 0.8)) + liquid * smoothstep(0.4, 0.9, field) * 0.6;
  col = mix(col, mix(wax1, wax2, core), m);
  // 縁のほのかな光と、ガラスの反射
  col += wax1 * smoothstep(0.65, 0.95, field) * (1.0 - m) * 0.25;
  col += vec3(0.9) * smoothstep(0.03, 0.0, abs(p.x + 0.38 - 0.03 * p.y)) * 0.06;
  return col;
}

vec3 calm(vec2 p) {
  if (uVar < 0.5) return campfire(p);
  if (uVar < 1.5) return deepSea(p);
  if (uVar < 2.5) return rainWindow(p);
  if (uVar < 3.5) return aurora(p);
  if (uVar < 4.5) return cloudSea(p);
  return lavaLamp(p);
}

// ═══════ 目が回る世界 8種類（uVar：0=蛇の回転 1=浮き上がる円 2=催眠スパイラル 3=落ちていく渦
//                              4=回る市松の部屋 5=ねじれるトンネル 6=ドロステのらせん 7=無限らせん階段） ═══════
// 点滅はさせない。明暗の入れ替わりは1秒に3回より遅くなるよう、動く速さをおさえている。

const float DZ_PI = 3.14159265;

// やわらかい縞（0〜1）：縞の境目を少しぼかして、ちらつきを防ぐ
float dzStripe(float x, float soft) {
  return smoothstep(0.5 - soft, 0.5 + soft, abs(fract(x) - 0.5) * 2.0);
}

float dzCheck(vec2 q, float soft) {
  vec2 s = vec2(dzStripe(q.x * 0.5 + 0.25, soft), dzStripe(q.y * 0.5 + 0.25, soft));
  return s.x * s.y + (1.0 - s.x) * (1.0 - s.y);
}

// ── 0：蛇の回転（北岡明佳さんの錯視の仕組み：黒→青→白→黄の並びが、目の端で回って見える） ──
vec3 dzSnakes(vec2 p) {
  float t = uTime;
  vec2 q = p * 1.15 + vec2(t * 0.015, t * 0.01);
  vec2 cell = floor(q);
  vec2 f = fract(q) - 0.5;
  float r = length(f);
  vec3 col = vec3(0.45, 0.55, 0.35);
  if (r < 0.48) {
    float ring = floor(r / 0.48 * 5.0);
    float dir = mod(cell.x + cell.y + ring, 2.0) < 0.5 ? 1.0 : -1.0;
    float n = 6.0 + ring * 4.0;
    float a = atan(f.y, f.x) / (2.0 * DZ_PI) * n * dir;
    float s = fract(a);
    vec3 c = s < 0.3 ? vec3(0.0) : (s < 0.5 ? vec3(0.1, 0.25, 0.85) : (s < 0.8 ? vec3(1.0) : vec3(0.95, 0.85, 0.1)));
    float ringEdge = smoothstep(0.0, 0.012, abs(fract(r / 0.48 * 5.0) - 0.5) * 0.48 / 5.0 * 2.0 - 0.004);
    col = mix(vec3(0.35, 0.42, 0.28), c, ringEdge);
  }
  return col;
}

// ── 1：浮き上がる円（大内錯視：縦と横の市松の違いで、円が浮いて揺れて見える） ──
vec3 dzOuchi(vec2 p) {
  float t = uTime;
  vec2 c = 0.25 * vec2(sin(t * 0.21), cos(t * 0.17));
  float inner = smoothstep(0.43, 0.45, length(p - c));
  vec2 qa = p * vec2(5.0, 20.0);              // 外：横長の長方形
  vec2 qb = (p - c) * vec2(20.0, 5.0);        // 内：縦長の長方形
  float a = dzCheck(qa, 0.04);
  float b = dzCheck(qb, 0.04);
  float v = mix(b, a, inner);
  return mix(vec3(0.05, 0.05, 0.08), vec3(0.95, 0.93, 0.85), v);
}

// ── 2：催眠スパイラル（内と外で逆向きに回る） ──
vec3 dzHypno(vec2 p) {
  float t = uTime;
  float r = length(p) + 1e-4;
  float a = atan(p.y, p.x) / (2.0 * DZ_PI);
  float dir = r < 0.45 ? -1.0 : 1.0;
  float s = 2.0 * a + 1.6 * log(r) * dir - t * 0.35 * dir;
  float v = 0.5 + 0.5 * cos(s * 2.0 * DZ_PI);
  vec3 c1 = hsv2rgb(vec3(fract(0.75 + t * 0.01), 0.7, 0.35));
  vec3 c2 = hsv2rgb(vec3(fract(0.15 + t * 0.01), 0.25, 1.0));
  vec3 col = mix(c1, c2, smoothstep(0.25, 0.75, v));
  col *= smoothstep(0.0, 0.08, abs(r - 0.45)) * 0.3 + 0.7;
  return col * smoothstep(0.0, 0.05, r);
}

// ── 3：落ちていく渦 ──
vec3 dzVortex(vec2 p) {
  float t = uTime;
  float r = length(p) + 1e-3;
  float a = atan(p.y, p.x);
  float depth = 0.6 / r + t * 0.9;
  float twist = a + depth * 0.9 + t * 0.25;
  float band = smoothstep(0.35, 0.65, 0.5 + 0.5 * cos(twist * 3.0));
  float ring = smoothstep(0.0, 0.08, abs(fract(depth * 0.5) - 0.5) - 0.02);
  vec3 c1 = hsv2rgb(vec3(fract(depth * 0.05 + 0.55), 0.7, 1.0));
  vec3 c2 = hsv2rgb(vec3(fract(depth * 0.05 + 0.05), 0.8, 0.45));
  vec3 col = mix(c2, c1, band) * (0.35 + 0.65 * ring);
  col *= smoothstep(0.02, 0.35, r);                 // 奥は暗く
  col += vec3(0.6, 0.8, 1.0) * exp(-r * 18.0) * 0.4; // 渦の底の光
  return col;
}

// ── 4：回る市松の部屋（体ごと部屋が転がる感じ） ──
vec3 dzRoom(vec2 p) {
  float t = uTime;
  vec3 d = normalize(vec3(p, 1.3));
  float roll = t * 0.18 + 0.6 * sin(t * 0.13);
  float yaw = t * 0.11;
  float pitch = 0.45 * sin(t * 0.09);
  d.xy = rot2(d.xy, roll);
  d.yz = rot2(d.yz, pitch);
  d.xz = rot2(d.xz, yaw);
  vec3 o = vec3(0.3 * sin(t * 0.23), 0.25 * sin(t * 0.17), 0.3 * cos(t * 0.19));
  vec3 tt = (sign(d) - o) / d;
  float tm = min(tt.x, min(tt.y, tt.z));
  vec3 h = o + d * tm;
  vec2 uv = vec2(0.0);
  float face = 0.0;
  if (tm == tt.x) { uv = h.yz; face = d.x > 0.0 ? 0.0 : 1.0; }
  else if (tm == tt.y) { uv = h.xz; face = d.y > 0.0 ? 2.0 : 3.0; }
  else { uv = h.xy; face = d.z > 0.0 ? 4.0 : 5.0; }
  float ch = dzCheck(uv * 3.0, 0.06 * tm);
  vec3 fc = hsv2rgb(vec3(fract(face / 6.0 + t * 0.005), 0.55, 1.0));
  vec3 col = mix(fc * 0.15, fc, ch);
  return col * (1.1 / (0.6 + tm * 0.5));
}

// ── 5：ねじれるトンネル ──
vec3 dzTunnel(vec2 p) {
  float t = uTime;
  vec3 d = normalize(vec3(p, 1.2));
  d.xy = rot2(d.xy, 1.2 * sin(t * 0.15) + t * 0.1);
  float k = 1.0 / max(length(d.xy), 1e-3);
  float z = t * 1.1 + k * d.z;
  float a = atan(d.y, d.x) + 0.35 * z + 0.8 * sin(z * 0.3 + t * 0.2);
  float ch = dzCheck(vec2(z * 1.0, a * 8.0 / (2.0 * DZ_PI) * 2.0), 0.05 + 0.02 * k);
  vec3 c1 = hsv2rgb(vec3(fract(z * 0.02 + 0.08), 0.7, 1.0));
  vec3 c2 = hsv2rgb(vec3(fract(z * 0.02 + 0.58), 0.7, 0.35));
  vec3 col = mix(c2, c1, ch);
  return col * exp(-k * d.z * 0.12) * 1.1;
}

// ── 6：ドロステのらせん（絵の中に同じ絵がらせん状に続く） ──
vec3 dzPicture(vec2 z) {
  // 額縁の付いた絵：外枠・内枠・その間の市松の床
  float q = max(abs(z.x), abs(z.y));
  vec3 floorC = mix(vec3(0.12, 0.2, 0.45), vec3(0.95, 0.9, 0.75), dzCheck(z * 9.0, 0.06));
  float a = atan(z.y, z.x);
  floorC *= 0.8 + 0.2 * cos(a * 4.0);
  vec3 wood = vec3(0.55, 0.32, 0.12) * (0.8 + 0.2 * sin(q * 120.0));
  vec3 gold = vec3(0.95, 0.75, 0.3);
  vec3 col = floorC;
  col = mix(col, wood, smoothstep(0.86, 0.87, q) * smoothstep(1.01, 1.0, q));
  col = mix(col, gold, smoothstep(0.003, 0.0, abs(q - 0.865)));
  col = mix(col, wood, smoothstep(0.215, 0.225, q) * smoothstep(0.26, 0.25, q));
  col = mix(col, gold, smoothstep(0.003, 0.0, abs(q - 0.252)));
  return col;
}

vec3 dzDroste(vec2 p) {
  float t = uTime;
  float r1 = 0.25, r2 = 1.0;
  float L = log(r2 / r1);
  vec2 w = vec2(log(length(p) + 1e-5), atan(p.y, p.x));
  float ang = atan(L / (2.0 * DZ_PI));
  w = cmul(w, vec2(cos(ang), sin(ang)) * cos(ang));
  w.x = mod(w.x - t * 0.12, L);
  vec2 z = exp(w.x) * vec2(cos(w.y), sin(w.y)) * r1;
  return dzPicture(z);
}

// ── 7：無限らせん階段（下りても下りても終わらない） ──
vec3 dzStairs(vec2 p) {
  float t = uTime;
  float r = length(p) + 1e-4;
  float u = log(r) + t * 0.10;                 // 奥へ下りていく
  float a = atan(p.y, p.x) / (2.0 * DZ_PI) + 0.5;
  float N = 16.0;                              // 1周の段数
  float D = 1.1;                               // 1周で下りる深さ（見た目の大きさの変化）
  float j = floor(a * N);                      // 何段目か（角度）
  float g = fract(a * N);                      // 段の中の位置
  float v = (u + j * D / N) / D;               // 段ごとに少しずつ深くなる
  float m = floor(v);
  float fv = fract(v);
  float idx = m * N - j;                       // 通し番号
  vec3 c = hsv2rgb(vec3(fract(idx * 0.011 + 0.08), 0.35, 0.95));
  // 踏み面
  vec3 tread = c * (0.55 + 0.45 * smoothstep(0.0, 0.5, fv));
  tread = mix(tread, c * 0.3, smoothstep(0.10, 0.03, g));          // 次の段との段差の影
  tread = mix(tread, vec3(0.95, 0.9, 0.8), smoothstep(0.012, 0.0, abs(fv - 0.52)) * 0.6);   // 段の縁
  // 吹き抜けの壁と手すりの柱
  vec3 wall = vec3(0.12, 0.1, 0.16) * (0.6 + 0.4 * fv);
  wall += vec3(0.5, 0.4, 0.3) * smoothstep(0.1, 0.0, abs(fract(a * N * 2.0) - 0.5) - 0.38) * smoothstep(0.55, 0.75, fv) * 0.5;
  vec3 col = mix(tread, wall, smoothstep(0.53, 0.56, fv));
  col *= smoothstep(0.0, 0.3, r);              // 奥は暗い
  return col;
}

vec3 dizzy(vec2 p) {
  if (uVar < 0.5) return dzSnakes(p);
  if (uVar < 1.5) return dzOuchi(p);
  if (uVar < 2.5) return dzHypno(p);
  if (uVar < 3.5) return dzVortex(p);
  if (uVar < 4.5) return dzRoom(p);
  if (uVar < 5.5) return dzTunnel(p);
  if (uVar < 6.5) return dzDroste(p);
  return dzStairs(p);
}

// ═══════ 気持ち悪い世界 8種類（uVar：0=ハスの実の穴 1=びっしり並んだ粒 2=脈打つ血管 3=うねるミミズ
//                                4=広がる粘菌 5=こちらを見る目 6=溶ける壁紙 7=ずれる映像） ═══════
// 点滅はさせない。動きはゆっくり、じわじわ。

// 細胞の距離：x=いちばん近い点まで y=2番目 z=いちばん近い点の番号
vec3 grCell(vec2 q, float wob) {
  vec2 i = floor(q);
  vec2 f = fract(q);
  float d1 = 9.0, d2 = 9.0, id = 0.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y));
      vec2 h = hash2(i + g);
      vec2 o = g + 0.5 + 0.35 * sin(6.2831 * h + wob * (0.5 + h)) - f;
      float d = length(o);
      if (d < d1) { d2 = d1; d1 = d; id = dot(i + g, vec2(7.13, 157.7)); }
      else if (d < d2) { d2 = d; }
    }
  }
  return vec3(d1, d2, id);
}

vec3 grFlesh(vec2 p, float t) {
  float n = fbm(p * 3.0 + vec2(t * 0.02, 0.0));
  float m = fbm(p * 11.0 - vec2(0.0, t * 0.03));
  vec3 c = mix(vec3(0.55, 0.28, 0.22), vec3(0.85, 0.55, 0.45), n);
  c = mix(c, vec3(0.6, 0.18, 0.2), smoothstep(0.55, 0.8, m) * 0.5);
  return c;
}

// ── 0：ハスの実の穴（息をするように、穴がゆっくり広がり縮む） ──
vec3 grLotus(vec2 p) {
  float t = uTime;
  vec2 q = p * 4.5 + vec2(t * 0.02, 0.0);
  vec3 c = grCell(q, t * 0.3);
  float h1 = hash(c.z);
  float rad = (0.16 + 0.16 * h1) * (0.9 + 0.12 * sin(t * 0.6 + h1 * 20.0));
  vec3 col = grFlesh(p, t);
  // 穴のふちの盛り上がり
  float rim = smoothstep(rad + 0.12, rad, c.x) * smoothstep(rad - 0.02, rad + 0.02, c.x);
  col = mix(col, col * 1.25 + vec3(0.08, 0.04, 0.02), rim);
  // 穴の中（奥ほど暗く、ときどき中に何かが光る）
  float hole = smoothstep(rad, rad - 0.03, c.x);
  float depth = c.x / rad;
  vec3 inner = mix(vec3(0.02, 0.0, 0.0), vec3(0.25, 0.08, 0.06), depth * depth);
  float seed = step(0.62, h1) * smoothstep(0.55, 0.25, depth);
  inner = mix(inner, vec3(0.65, 0.6, 0.35) * (0.6 + 0.4 * depth), seed * (0.5 + 0.5 * sin(t * 0.4 + h1 * 30.0)));
  col = mix(col, inner, hole);
  // 細胞のすき間の溝
  col *= 0.75 + 0.25 * smoothstep(0.0, 0.12, c.y - c.x);
  return col;
}

// ── 1：びっしり並んだ粒（つやのある粒が、てんでばらばらに震える） ──
vec3 grEggs(vec2 p) {
  float t = uTime;
  vec3 col = vec3(0.18, 0.1, 0.08);
  for (int k = 0; k < 2; k++) {
    float fk = float(k);
    vec2 q = p * (6.0 + fk * 4.0) + fk * 13.7;
    vec3 c = grCell(q, t * (0.6 + fk * 0.3));
    float h1 = hash(c.z + fk);
    float rad = 0.30 + 0.12 * h1 + 0.03 * sin(t * (1.0 + h1 * 2.0) + h1 * 40.0);
    float d = c.x / rad;
    float egg = smoothstep(1.0, 0.92, d);
    // 粒の丸みとつや
    vec3 base = mix(vec3(0.85, 0.78, 0.55), vec3(0.75, 0.55, 0.6), h1);
    vec3 e = base * (0.45 + 0.55 * sqrt(sat01(1.0 - d * d)));
    e += vec3(0.9) * smoothstep(0.12, 0.0, abs(d - 0.42)) * 0.35;   // つやの輪
    // 中の黒い点
    e = mix(e, vec3(0.05, 0.03, 0.03), smoothstep(0.22, 0.15, d) * step(0.4, h1));
    col = mix(col, e, egg * (1.0 - fk * 0.35));
  }
  return col;
}

// ── 2：脈打つ血管 ──
vec3 grVeins(vec2 p) {
  float t = uTime;
  float beat = pow(0.5 + 0.5 * sin(t * 2.3), 6.0) + 0.6 * pow(0.5 + 0.5 * sin(t * 2.3 - 0.9), 10.0);
  vec2 q = p * 2.4;
  q += 0.15 * vec2(fbm(q * 1.5 + t * 0.05), fbm(q * 1.5 - t * 0.04 + 3.0));
  q *= 1.0 + 0.015 * beat;
  vec3 col = mix(vec3(0.55, 0.22, 0.22), vec3(0.8, 0.45, 0.4), fbm(p * 4.0));
  float vein = 0.0;
  float amp = 1.0;
  for (int k = 0; k < 4; k++) {
    float fk = float(k);
    vec2 qq = q * (1.0 + fk * 1.3) + fk * 5.1;
    float n = abs(fbm(qq) - 0.5);
    float w = 0.06 / (1.0 + fk * 0.6) * (1.0 + 0.4 * beat);
    vein = max(vein, smoothstep(w, 0.0, n) * amp);
    amp *= 0.75;
  }
  vec3 vc = mix(vec3(0.25, 0.02, 0.06), vec3(0.6, 0.0, 0.08), beat);
  col = mix(col, vc, vein);
  col *= 0.9 + 0.1 * beat;
  return col;
}

// ── 3：うねるミミズ ──
vec3 grWorms(vec2 p) {
  float t = uTime;
  vec2 q = p * 1.3;
  vec2 w = vec2(fbm(q * 1.2 + vec2(0.0, t * 0.08)), fbm(q * 1.2 + vec2(5.2, -t * 0.07)));
  vec2 r = q + 1.6 * (w - 0.5);
  float s = fbm(r * 2.0 + t * 0.03) * 12.0;
  float body = 1.0 - abs(fract(s) - 0.5) * 2.0;          // 0=すき間 1=体の真ん中
  float worm = smoothstep(0.25, 0.55, body);
  // 体の節（体に沿ってゆっくり流れる）
  float seg = 0.5 + 0.5 * sin(dot(r, vec2(23.0, 17.0)) + fbm(r * 3.0) * 20.0 - t * 1.2);
  vec3 c = mix(vec3(0.75, 0.42, 0.42), vec3(0.95, 0.65, 0.6), seg * 0.6);
  c *= 0.45 + 0.55 * body;
  c += vec3(0.9, 0.8, 0.8) * smoothstep(0.85, 1.0, body) * 0.25;   // ぬめりのつや
  vec3 col = mix(vec3(0.12, 0.07, 0.05), c, worm);
  return col;
}

// ── 4：広がる粘菌（黄色い網が、じわじわ伸びて枝分かれする） ──
vec3 grSlime(vec2 p) {
  float t = uTime;
  float grow = 0.5 + 0.5 * sin(t * 0.05);
  vec3 col = mix(vec3(0.16, 0.12, 0.08), vec3(0.25, 0.2, 0.12), fbm(p * 6.0));
  float net = 0.0;
  vec2 q = p * 2.2;
  for (int k = 0; k < 3; k++) {
    float fk = float(k);
    vec2 qq = q * (1.0 + fk * 1.7) + vec2(t * 0.01 * (fk + 1.0), fk * 3.3);
    vec3 c = grCell(qq, t * 0.08 + fk);
    float edge = c.y - c.x;                               // 細胞の境目に網ができる
    float reach = smoothstep(0.2 + 0.6 * grow, 0.0, length(p) * (0.4 + 0.3 * fk) + hash(c.z) * 0.3 - 0.2);
    net = max(net, smoothstep(0.08 / (1.0 + fk), 0.0, edge) * reach * (1.0 - fk * 0.2));
  }
  float blob = smoothstep(0.55, 0.85, fbm(p * 3.0 + t * 0.02)) * grow;
  float m = max(net, blob * 0.8);
  vec3 slime = mix(vec3(0.85, 0.65, 0.05), vec3(1.0, 0.9, 0.35), fbm(p * 9.0 - t * 0.05));
  col = mix(col, slime, m);
  col += vec3(1.0, 0.95, 0.6) * pow(m, 4.0) * 0.2;
  return col;
}

// ── 5：こちらを見る目 ──
vec3 grEyes(vec2 p) {
  float t = uTime;
  vec3 col = grFlesh(p, t) * 0.8;
  vec2 look = vec2(0.6 * sin(t * 0.21), 0.5 * sin(t * 0.17 + 1.0));   // みんなが見る点
  vec2 q = p * 2.4;
  vec3 c = grCell(q, 0.0);
  vec2 i = floor(q);
  // いちばん近い目の中心を探す
  vec2 best = vec2(0.0);
  float bd = 9.0;
  float bid = 0.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 g = i + vec2(float(x), float(y));
      vec2 h = hash2(g);
      vec2 ctr = g + 0.5 + 0.3 * (h - 0.5);
      float d = length(q - ctr);
      if (d < bd) { bd = d; best = ctr; bid = dot(g, vec2(3.1, 71.7)); }
    }
  }
  float h1 = hash(bid);
  float size = 0.22 + 0.14 * h1;
  vec2 e = (q - best) / size;
  // まばたき（ときどき、ゆっくり閉じる）
  float bl = fract(t * (0.06 + 0.04 * h1) + h1);
  float open = 1.0 - smoothstep(0.0, 0.03, bl) * smoothstep(0.08, 0.05, bl);
  open *= smoothstep(0.0, 0.5, sin(t * 0.03 + h1 * 6.28) + 0.8);       // 開いたり閉じたり
  float lid = 0.62 * open;
  float eyeShape = abs(e.y) - lid * (1.0 - e.x * e.x);
  float inEye = smoothstep(0.05, -0.05, eyeShape) * step(abs(e.x), 1.0);
  // 視線
  vec2 dir = look * 2.4 - best;
  vec2 pupilC = 0.38 * dir / (length(dir) + 1.0);
  vec2 pe = e - pupilC;
  vec3 eye = vec3(0.92, 0.88, 0.82) - vec3(0.0, 0.25, 0.25) * smoothstep(0.4, 1.0, length(e)) ;
  float iris = smoothstep(0.36, 0.33, length(pe));
  vec3 irisC = hsv2rgb(vec3(fract(0.05 + h1 * 0.6), 0.6, 0.55)) * (0.6 + 0.4 * fbm(pe * 9.0));
  eye = mix(eye, irisC, iris);
  eye = mix(eye, vec3(0.02), smoothstep(0.16, 0.13, length(pe)));
  eye += vec3(1.0) * smoothstep(0.06, 0.0, length(pe - vec2(-0.1, 0.1))) * 0.8;
  // まぶたのしわ
  float lidLine = smoothstep(0.08, 0.0, abs(eyeShape)) * step(abs(e.x), 1.05);
  col = mix(col, col * 0.55, smoothstep(1.3, 0.8, length(e * vec2(0.8, 1.4))) * 0.5);
  col = mix(col, eye, inEye);
  col = mix(col, vec3(0.25, 0.1, 0.08), lidLine * 0.8);
  return col;
}

// ── 6：溶ける壁紙（花柄の壁紙が、下へ下へと垂れていく） ──
vec3 grMelt(vec2 p) {
  float t = uTime;
  vec2 q = p;
  float col1 = floor(q.x * 9.0);
  float drip = hash(col1) * 0.6 + 0.4;
  float n = fbm(vec2(q.x * 4.0, t * 0.05));
  float sag = (t * 0.04 * drip + n * 0.5) * smoothstep(1.2, -1.0, q.y);
  q.y += sag;
  q.x += 0.05 * sin(q.y * 3.0 + t * 0.2) * smoothstep(0.5, -1.0, p.y);
  // 壁紙の柄：ひし形の格子と小さな花
  vec2 g = q * 3.0;
  vec2 cell = fract(g) - 0.5;
  float dia = abs(cell.x) + abs(cell.y);
  float a = atan(cell.y, cell.x);
  float petal = length(cell) - (0.18 + 0.06 * cos(a * 5.0));
  vec3 paper = vec3(0.78, 0.74, 0.6);
  vec3 c = paper;
  c = mix(c, vec3(0.35, 0.45, 0.3), smoothstep(0.03, 0.0, abs(dia - 0.5)));
  c = mix(c, vec3(0.6, 0.22, 0.25), smoothstep(0.02, -0.02, petal));
  c = mix(c, vec3(0.9, 0.75, 0.3), smoothstep(0.06, 0.03, length(cell)));
  // 垂れたところの筋とよごれ
  float streak = smoothstep(0.0, 0.6, sag) * (0.5 + 0.5 * fbm(vec2(p.x * 30.0, p.y * 2.0)));
  c = mix(c, c * vec3(0.7, 0.62, 0.5), streak * 0.6);
  c *= 0.85 + 0.15 * fbm(p * 8.0);
  return c;
}

// ── 7：ずれる映像（横にずれ、色がにじみ、じわじわ乱れる。明るさは急に変えない） ──
vec3 grGlitchSrc(vec2 q) {
  float t = uTime;
  vec2 g = q * 2.0;
  float r = length(q);
  float rings = 0.5 + 0.5 * cos(r * 18.0 - t * 0.5);
  vec3 c = hsv2rgb(vec3(fract(0.55 + 0.25 * sin(q.x * 1.5 + q.y + t * 0.05)), 0.75, 0.85));
  c = mix(c * 0.25, c, rings);
  c = mix(c, vec3(0.95, 0.9, 0.8), smoothstep(0.31, 0.3, length(q - vec2(0.1 * sin(t * 0.2), 0.0))) * 0.8);
  c = mix(c, vec3(0.9), smoothstep(0.02, 0.0, abs(fract(g.x) - 0.5) - 0.47) * 0.4);
  c = mix(c, vec3(0.9), smoothstep(0.02, 0.0, abs(fract(g.y) - 0.5) - 0.47) * 0.4);
  return c;
}

vec3 grGlitch(vec2 p) {
  float t = uTime;
  float band = floor(p.y * 14.0 + floor(t * 0.7) * 3.0);
  float k = smoothstep(0.55, 0.95, vnoise(vec2(band * 0.37, t * 0.6)));
  float shift = (hash(band + floor(t * 0.7)) - 0.5) * 0.5 * k;
  vec2 q = p + vec2(shift + 0.02 * sin(p.y * 40.0 + t) * k, 0.0);
  float ab = 0.012 + 0.04 * k;
  vec3 col = vec3(grGlitchSrc(q + vec2(ab, 0.0)).r, grGlitchSrc(q).g, grGlitchSrc(q - vec2(ab, 0.0)).b);
  col *= 0.92 + 0.08 * sin(p.y * 300.0);          // 走査線
  col += (hash2(floor(p * 140.0) + floor(t * 2.0)).x - 0.5) * 0.06 * (0.3 + k);   // かすかなざらつき
  return col;
}

vec3 gross(vec2 p) {
  if (uVar < 0.5) return grLotus(p);
  if (uVar < 1.5) return grEggs(p);
  if (uVar < 2.5) return grVeins(p);
  if (uVar < 3.5) return grWorms(p);
  if (uVar < 4.5) return grSlime(p);
  if (uVar < 5.5) return grEyes(p);
  if (uVar < 6.5) return grMelt(p);
  return grGlitch(p);
}

// ═══════ 気持ちいい世界 8種類（uVar：0=振り子の波 1=色の棒の並び替え 2=歯車のかみ合い 3=砂を切る
//                                4=ぷるぷるの玉 5=転がる玉 6=ドミノ倒し 7=点の波） ═══════
// どれも、始めに戻ったことが分からないループになるように作っている。

const float ST_PI = 3.14159265;

float stEase(float x) { x = sat01(x); return x * x * (3.0 - 2.0 * x); }

float stSeg(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  float h = sat01(dot(pa, ba) / dot(ba, ba));
  return length(pa - ba * h);
}

vec3 stBg(vec2 p) {
  return mix(vec3(0.05, 0.06, 0.09), vec3(0.13, 0.14, 0.19), sat01(p.y * 0.5 + 0.5));
}

// 光沢のある玉
vec3 stBall(vec2 d, float r, vec3 c) {
  float z = sqrt(sat01(1.0 - dot(d, d) / (r * r)));
  vec3 n = vec3(d / r, z);
  float dif = sat01(dot(n, normalize(vec3(-0.4, 0.6, 0.7))));
  float spec = pow(sat01(dot(reflect(-normalize(vec3(-0.4, 0.6, 0.7)), n), vec3(0.0, 0.0, 1.0))), 30.0);
  return c * (0.25 + 0.85 * dif) + vec3(1.0) * spec * 0.8;
}

// ── 0：振り子の波（60秒ごとに、全部が一列にそろう） ──
vec3 stPendulum(vec2 p) {
  float t = uTime;
  vec3 col = stBg(p);
  float N = 18.0;
  float k0 = floor((p.y + 0.9) / 1.8 * N);
  col += vec3(0.04) * smoothstep(0.004, 0.0, abs(p.x));          // 真ん中の線
  for (int j = -1; j <= 1; j++) {
    float k = clamp(k0 + float(j), 0.0, N - 1.0);
    float y = -0.9 + (k + 0.5) * 1.8 / N;
    float f = (30.0 + k) / 60.0;                                  // 1秒あたりの往復
    float x = 0.42 * cos(2.0 * ST_PI * f * t);
    vec3 c = hsv2rgb(vec3(fract(k / N * 0.8 + 0.55), 0.6, 1.0));
    col += c * 0.05 * smoothstep(0.012, 0.0, abs(p.y - y)) * step(abs(p.x), 0.45);   // 通り道
    float d = length(p - vec2(x, y));
    float r = 0.04;
    if (d < r) col = stBall(p - vec2(x, y), r, c);
    else col += c * exp(-d * 30.0) * 0.25;
  }
  return col;
}

// ── 1：色の棒の並び替え（小さい順に、1本ずつ自分の場所へ） ──
float stPerm(float i, float cyc) {
  float k = mod(cyc, 6.0);
  float a = k < 0.5 ? 5.0 : (k < 1.5 ? 7.0 : (k < 2.5 ? 11.0 : (k < 3.5 ? 13.0 : (k < 4.5 ? 17.0 : 19.0))));
  return mod(a * i + mod(cyc * 7.0, 24.0), 24.0);
}

vec3 stSort(vec2 p) {
  float t = uTime;
  float T = 12.0;
  float cyc = floor(t / T);
  float ph = fract(t / T);
  vec3 col = stBg(p);
  float N = 24.0;
  float W = 1.0 / N;
  for (int ii = 0; ii < 24; ii++) {
    float i = float(ii);
    float from = stPerm(i, cyc);
    float to = i;
    float pr = stEase((ph - 0.12 - i / N * 0.55) / 0.12);         // 1本ずつ動く
    float x = mix(from, to, pr);
    float lift = 0.08 * sin(ST_PI * pr);
    if (ph > 0.88) {                                               // 次のばらばらへ戻る
      float q = stEase((ph - 0.88) / 0.12);
      x = mix(to, stPerm(i, cyc + 1.0), q);
      lift = 0.05 * sin(ST_PI * q);
    }
    float cx = -0.5 + (x + 0.5) * W;
    float h = 0.12 + 1.2 * (i + 1.0) / N;
    vec2 q = p - vec2(cx, -0.7 + lift + h * 0.5);
    float d = boxD(q, vec2(W * 0.4, h * 0.5)) - 0.004;
    if (d < 0.0) {
      vec3 c = hsv2rgb(vec3(fract(i / N * 0.85), 0.65, 0.95));
      float glow = ph > 0.75 && ph < 0.88 ? 0.25 * sin(ST_PI * (ph - 0.75) / 0.13) : 0.0;   // そろった瞬間に光る
      col = c * (0.75 + 0.25 * (q.x / (W * 0.4))) + glow;
    }
  }
  col = mix(col, vec3(0.2, 0.21, 0.26), smoothstep(0.003, 0.0, abs(p.y + 0.705)) * step(abs(p.x), 0.52));
  return col;
}

// ── 2：歯車のかみ合い ──
// 歯車の形：x=歯車の中なら1 y=明るさ
vec2 stGear(vec2 p, vec2 c, float rp, float n, float ang) {
  vec2 q = p - c;
  float r = length(q);
  float a = atan(q.y, q.x);
  float tooth = smoothstep(-0.35, 0.35, cos(n * (a - ang)));
  float rOut = rp - 0.028 + 0.056 * tooth;
  float inside = smoothstep(0.004, -0.004, r - rOut);
  float hole = smoothstep(-0.004, 0.004, r - rp * 0.22);
  float spokes = smoothstep(0.35, 0.45, abs(cos(3.0 * (a - ang)))) * step(r, rp * 0.7) * step(rp * 0.3, r);
  float shade = 0.75 + 0.25 * cos(a * 2.0 - 0.8) + 0.15 * smoothstep(rp * 0.7, rp * 0.75, r);
  return vec2(inside * hole * (1.0 - spokes * 0.85), shade);
}

float stGearR(float k) { return k < 0.5 ? 0.36 : (k < 1.5 ? 0.22 : (k < 2.5 ? 0.30 : (k < 3.5 ? 0.16 : 0.26))); }
float stGearDir(float k) { return k < 1.5 ? -1.9 : (k < 2.5 ? -0.9 : (k < 3.5 ? -2.4 : -1.3)); }

vec3 stGears(vec2 p) {
  float t = uTime;
  vec3 col = stBg(p);
  float w = 0.35;
  vec2 c = vec2(-0.15, 0.62);
  float rp = stGearR(0.0);
  float n = floor(rp * 55.0 + 0.5);
  float ang = w * t;
  for (int k = 0; k < 5; k++) {
    float fk = float(k);
    if (k > 0) {
      float nr = stGearR(fk);
      float nk = floor(nr * 55.0 + 0.5);
      float beta = stGearDir(fk);
      c = c + (rp + nr) * vec2(cos(beta), sin(beta));
      // かみ合う位置で、相手の歯が自分の歯のすき間に入るように角度を合わせる
      float c0 = ang - w * t;
      float wk = -w * n / nk;
      float ck = (nk * (beta + ST_PI) + n * beta - ST_PI - n * c0) / nk;
      ang = wk * t + ck;
      w = wk;
      rp = nr;
      n = nk;
    }
    vec2 g = stGear(p, c, rp, n, ang);
    vec3 metal = mix(vec3(0.55, 0.58, 0.62), vec3(0.85, 0.68, 0.35), mod(fk, 2.0));
    col = mix(col, metal * g.y, g.x);
    col = mix(col, vec3(0.2, 0.2, 0.22), smoothstep(0.035, 0.03, length(p - c)));
  }
  return col;
}

// ── 3：砂を切る（色の層になった砂のかたまりを、ナイフがさくっと切る） ──
vec3 stSandTex(vec2 q) {
  float band = q.y * 7.0 + 0.4 * sin(q.x * 3.0) + 0.3 * fbm(q * 2.0);
  float bi = floor(band);
  vec3 c = hsv2rgb(vec3(fract(bi * 0.13 + 0.55), 0.45, 0.95));
  float grain = hash2(floor(q * 260.0)).x;
  c *= 0.85 + 0.2 * grain;
  return c;
}

vec3 stSand(vec2 p) {
  float t = uTime;
  float T = 4.0;
  float cyc = floor(t / T);
  float ph = fract(t / T);
  float sw = 0.16;           // 切る厚さ
  float cutX = 0.18;
  float bot = -0.35, top = 0.25;
  vec3 col = stBg(p);
  // 台
  col = mix(col, vec3(0.32, 0.26, 0.22), step(p.y, bot) * step(-0.55, p.y));
  float feed = stEase((ph - 0.78) / 0.22);
  float edge = cutX + sw * (ph < 0.38 ? 1.0 : feed);     // かたまりの右のはし
  float texOff = (cyc + (ph < 0.78 ? 0.0 : feed)) * sw;  // 送られた分だけ柄も動く
  // かたまり
  if (p.x < edge && p.y > bot && p.y < top && p.x > -1.5) {
    vec3 c = stSandTex(vec2(p.x - texOff, p.y));
    float cutFace = smoothstep(0.02, 0.0, edge - p.x) * (ph > 0.38 && ph < 0.78 ? 1.0 : 0.0);
    col = c * (1.0 + 0.15 * cutFace);
    col *= 0.9 + 0.1 * smoothstep(top, top - 0.03, p.y);
  }
  // 切れた一切れ：右下を支点に倒れ、下へ落ちていく
  if (ph >= 0.3 && ph < 0.95) {
    float fall = stEase((ph - 0.38) / 0.28);
    float ang = -fall * ST_PI * 0.5;
    float drop = max(0.0, (ph - 0.62) / 0.33);
    vec2 piv = vec2(cutX + sw, bot);
    vec2 q = p - piv - vec2(0.0, -drop * drop * 2.5);
    q = rot2(q, ang) + piv;
    if (q.x > cutX && q.x < cutX + sw && q.y > bot && q.y < top) {
      col = stSandTex(vec2(q.x - cyc * sw, q.y)) * (0.92 + 0.12 * smoothstep(cutX + 0.02, cutX, q.x));
    }
  }
  // ナイフ
  float kd = ph < 0.38 ? stEase(ph / 0.3) : 1.0 - stEase((ph - 0.42) / 0.2);
  float ky = mix(top + 0.35, bot - 0.005, kd);
  float blade = step(abs(p.x - cutX), 0.006) * step(ky, p.y) * step(p.y, ky + 0.42);
  vec3 steel = mix(vec3(0.6, 0.63, 0.68), vec3(0.95), smoothstep(0.006, -0.006, p.x - cutX));
  col = mix(col, steel, blade);
  float handle = step(abs(p.x - cutX), 0.025) * step(ky + 0.42, p.y) * step(p.y, ky + 0.62);
  col = mix(col, vec3(0.25, 0.15, 0.1), handle);
  return col;
}

// ── 4：ぷるぷるの玉（板でむにゅっとつぶして、ぷるんと戻る） ──
vec3 stSquish(vec2 p) {
  float t = uTime;
  float T = 3.2;
  float cyc = floor(t / T);
  float ph = fract(t / T);
  float s;
  if (ph < 0.4) s = 0.5 * stEase(ph / 0.4);
  else s = 0.5 * exp(-(ph - 0.4) * 9.0) * cos((ph - 0.4) * 30.0);   // ぷるんと揺れて戻る
  float R = 0.3;
  float floorY = -0.45;
  float a = R * (1.0 + s * 0.85);
  float b = R * (1.0 - s);
  vec2 c = vec2(0.0, floorY + b);
  vec3 col = stBg(p);
  col = mix(col, vec3(0.2, 0.2, 0.25), step(p.y, floorY));
  vec2 q = (p - c) / vec2(a, b);
  float d = length(q);
  vec3 jc = hsv2rgb(vec3(fract(cyc * 0.17 + 0.9), 0.6, 1.0));
  // 影
  col *= 1.0 - 0.5 * smoothstep(a * 1.1, 0.0, abs(p.x)) * smoothstep(0.05, 0.0, abs(p.y - floorY - 0.0)) ;
  if (d < 1.0) {
    vec3 j = stBall(q * R, R, jc);
    j = mix(j, jc * 1.2, 0.25 * (1.0 - d));                        // 中から透ける光
    col = j;
  }
  // 板
  float plateY = c.y + b + 0.015;
  float plate = step(abs(p.x), 0.5) * step(plateY, p.y) * step(p.y, plateY + 0.05);
  if (ph > 0.55) plate *= 0.0;
  float up = ph > 0.4 ? stEase((ph - 0.4) / 0.25) : 0.0;
  float py = mix(plateY, 0.95, up);
  plate = step(abs(p.x), 0.5) * step(py, p.y) * step(p.y, py + 0.05);
  col = mix(col, vec3(0.75, 0.78, 0.82) * (0.8 + 0.2 * smoothstep(py, py + 0.05, p.y)), plate);
  return col;
}

// ── 5：レールを転がる玉 ──
vec3 stMarble(vec2 p) {
  float t = uTime;
  vec3 col = stBg(p);
  float K = 6.0;
  float gap = 0.28;
  float slope = 0.1;
  float r = 0.045;
  // レール
  for (int k = 0; k < 6; k++) {
    float fk = float(k);
    float y0 = 0.72 - fk * gap;
    float dir = mod(fk, 2.0) < 0.5 ? 1.0 : -1.0;
    vec2 a = vec2(-0.42 * dir, y0);
    vec2 b = vec2(0.42 * dir, y0 - slope);
    float d = stSeg(p, a, b);
    col = mix(col, vec3(0.55, 0.45, 0.35), smoothstep(0.012, 0.008, d));
  }
  // 玉（3個）
  float segT = 1.6;                 // 1本のレールを転がる時間
  float dropT = 0.35;               // 次のレールへ落ちる時間
  float loopT = K * (segT + dropT);
  for (int m = 0; m < 3; m++) {
    float fm = float(m);
    float u = mod(t + fm * loopT / 3.0, loopT);
    float k = floor(u / (segT + dropT));
    float w = u - k * (segT + dropT);
    float y0 = 0.72 - k * gap;
    float dir = mod(k, 2.0) < 0.5 ? 1.0 : -1.0;
    vec2 a = vec2(-0.42 * dir, y0);
    vec2 b = vec2(0.42 * dir, y0 - slope);
    vec2 nrm = normalize(vec2(slope * dir, 0.84)) ;
    vec2 pos;
    float roll;
    if (w < dropT) {
      // 上から落ちてくる
      float f = w / dropT;
      vec2 from = k < 0.5 ? vec2(a.x, 1.25) : vec2(a.x, y0 + gap - slope + 0.0);
      pos = mix(from, a + nrm * (r + 0.01), f * f);
      roll = 0.0;
    } else {
      float f = (w - dropT) / segT;
      f = f * f * 0.35 + f * 0.65;                                  // だんだん速く
      pos = mix(a, b, f) + nrm * (r + 0.01);
      roll = f * 0.84 / r * dir;
    }
    if (k > K - 1.5 && w > dropT) {
      // いちばん下のレールの先から、画面の外へ落ちる
      float f = (w - dropT) / segT;
      if (f > 0.85) pos.y -= (f - 0.85) * (f - 0.85) * 40.0;
    }
    vec2 d = p - pos;
    if (length(d) < r) {
      vec3 c = hsv2rgb(vec3(fract(fm / 3.0 + 0.1), 0.7, 1.0));
      vec2 rd = rot2(d, -roll);
      float stripe = smoothstep(0.008, 0.0, abs(rd.x)) * 0.5;
      col = stBall(d, r, mix(c, vec3(1.0), stripe));
    }
  }
  return col;
}

// ── 6：ドミノ倒し（3列を折り返しながら倒れ、最後にすっと起き上がる） ──
vec3 stDomino(vec2 p) {
  float t = uTime;
  float T = 11.0;
  float ph = fract(t / T);
  float wave = ph < 0.72 ? ph / 0.62 * 37.0 - 1.0 : 99.0;
  float stand = ph > 0.86 ? stEase((ph - 0.86) / 0.12) : 0.0;
  vec3 col = stBg(p);
  float H = 0.17, Wd = 0.028, sp = 0.068;
  for (int r = 0; r < 3; r++) {
    float fr = float(r);
    float yb = 0.42 - fr * 0.5;
    col = mix(col, vec3(0.22, 0.2, 0.24), step(p.y, yb) * step(yb - 0.02, p.y) * step(abs(p.x), 0.48));
    float dir = mod(fr, 2.0) < 0.5 ? 1.0 : -1.0;
    for (int i = 0; i < 12; i++) {
      float fi = float(i);
      float g = fr * 12.0 + fi;
      float x = (-0.38 + fi * sp) * dir;
      float maxA = (i == 11) ? ST_PI * 0.5 : 1.05;
      float a = maxA * stEase((wave - g) / 1.0) * (1.0 - stand);
      // 倒れる向きの下の角を支点に回す
      vec2 piv = vec2(x + Wd * 0.5 * dir, yb);
      vec2 q = rot2(p - piv, a * dir) + piv;
      vec2 qc = q - vec2(x, yb + H * 0.5);
      float d = boxD(qc, vec2(Wd * 0.5, H * 0.5)) - 0.003;
      if (d < 0.0) {
        vec3 c = hsv2rgb(vec3(fract(g / 36.0 * 0.9 + 0.6), 0.55, 0.95));
        col = c * (0.8 + 0.2 * qc.y / H * 2.0);
        col = mix(col, vec3(1.0), smoothstep(0.006, 0.0, abs(qc.y)) * 0.4);
      }
    }
  }
  return col;
}

// ── 7：点の波（4秒でぴったり1周する、つなぎ目のないループ） ──
vec3 stDots(vec2 p) {
  float t = uTime;
  float S = 0.085;
  vec2 g = floor(p / S);
  vec3 col = vec3(0.06, 0.06, 0.09);
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 cell = g + vec2(float(x), float(y));
      vec2 c = (cell + 0.5) * S;
      float ph = 2.0 * ST_PI * (t / 4.0) - length(c) * 7.0;
      vec2 pos = c + 0.032 * vec2(cos(ph), sin(ph));
      float d = length(p - pos);
      float rr = 0.016 + 0.006 * sin(ph);
      vec3 dc = hsv2rgb(vec3(fract(0.55 + 0.15 * sin(ph)), 0.55, 1.0));
      col = mix(col, dc, smoothstep(rr, rr - 0.004, d));
    }
  }
  return col;
}

vec3 satisV(vec2 p, float v) {
  if (v < 0.5) return stPendulum(p);
  if (v < 1.5) return stSort(p);
  if (v < 2.5) return stGears(p);
  if (v < 3.5) return stSand(p);
  if (v < 4.5) return stSquish(p);
  if (v < 5.5) return stMarble(p);
  if (v < 6.5) return stDomino(p);
  return stDots(p);
}

vec3 satis(vec2 p) { return satisV(p, uVar); }

// ═══════ 引き込まれる世界 7種類（uVar：0=迫る光の玉 1=無限ズーム 2=見つめる大きな目 3=闇に光る目
//                                  4=ひびが走るガラス玉 5=あふれる直前のコップ 6=ふくらむ風船） ═══════
// 点滅はさせない。最初の1秒から、画面の真ん中に目が行くように作る。

const float LU_PI = 3.14159265;

float luEase(float x) { x = sat01(x); return x * x * (3.0 - 2.0 * x); }

vec3 luStars(vec2 p, float dens) {
  vec2 g = floor(p * 50.0);
  vec2 h = hash2(g);
  float s = step(1.0 - dens, h.x) * smoothstep(0.15, 0.0, length(fract(p * 50.0) - 0.5 - (h - 0.5) * 0.5));
  return vec3(0.8, 0.85, 1.0) * s * (0.4 + 0.6 * h.y);
}

// ── 0：奥から迫る光の玉（大きくなりきったら、玉の中の景色に溶けこんで、次の玉が来る） ──
vec3 luOrbScene(vec2 p, float k, float z) {
  // z：0=遠い 1=目の前
  float sc = exp(mix(-3.2, 1.4, z));
  vec3 hue = hsv2rgb(vec3(fract(k * 0.23 + 0.55), 0.6, 1.0));
  vec2 q = p / sc;
  float r = length(q);
  vec3 col = luStars(p * (1.0 + z), 0.012) * (1.0 - z);
  // 迫ってくるときに、まわりの星が後ろへ流れる
  float a = atan(p.y, p.x);
  float streak = smoothstep(0.985, 1.0, hash(floor(a * 60.0) + k)) * smoothstep(0.1, 1.0, length(p)) * z * z;
  col += hue * streak * 0.5;
  // 玉：中に渦巻く模様
  float body = smoothstep(1.0, 0.97, r);
  float sw = fbm(rot2(q, uTime * 0.3) * 2.5 + k);
  vec3 inner = mix(hue * 0.4, vec3(1.0, 0.95, 0.9), smoothstep(0.4, 0.9, sw) * (1.0 - r * 0.6));
  inner *= 0.7 + 0.3 * sqrt(sat01(1.0 - r * r));
  col = mix(col, inner, body);
  col += hue * exp(-max(r - 1.0, 0.0) * 4.0) * 0.35 * (1.0 - body);   // まわりの光
  return col;
}

vec3 luOrb(vec2 p) {
  float t = uTime - uLook.x;
  float T = 7.0;
  float k = floor(t / T);
  float z = luEase(fract(t / T));
  z = z * z;
  vec3 col = luOrbScene(p, k, z);
  // 終わりの1割で、目の前の玉の中身から次の場面へなめらかに移る
  float x = smoothstep(0.88, 1.0, fract(t / T));
  if (x > 0.0) col = mix(col, luOrbScene(p, k + 1.0, 0.0), x);
  return col;
}

// ── 1：無限ズーム（銀河→惑星→森の葉→細胞→原子→また銀河…） ──
vec3 luGalaxy(vec2 q) {
  float r = length(q);
  float a = atan(q.y, q.x);
  float arm = 0.5 + 0.5 * cos(2.0 * a - log(r + 1e-3) * 4.0 + uTime * 0.05);
  float d = exp(-r * 2.2) * (0.35 + 0.65 * arm) * (0.6 + 0.4 * fbm(q * 6.0));
  vec3 c = mix(vec3(0.3, 0.4, 1.0), vec3(1.0, 0.85, 0.6), exp(-r * 4.0));
  return c * d * 1.6 + luStars(q * 0.4, 0.02) * 0.6;
}
vec3 luPlanet(vec2 q) {
  float r = length(q);
  vec3 col = luStars(q * 0.3, 0.015);
  if (r < 1.0) {
    float z = sqrt(1.0 - r * r);
    vec2 uv = q / (z + 0.6) + vec2(uTime * 0.02, 0.0);
    float land = smoothstep(0.5, 0.55, fbm(uv * 2.0));
    vec3 c = mix(vec3(0.05, 0.2, 0.55), vec3(0.2, 0.5, 0.2), land);
    c = mix(c, vec3(1.0), smoothstep(0.55, 0.75, fbm(uv * 3.0 + 5.0)) * 0.8);
    col = c * (0.2 + 0.9 * sat01(dot(vec3(q, z), normalize(vec3(-0.5, 0.4, 0.8)))));
  }
  col += vec3(0.3, 0.5, 1.0) * exp(-abs(r - 1.0) * 25.0) * 0.4;
  return col;
}
vec3 luLeaf(vec2 q) {
  float n = fbm(q * 2.0);
  vec3 col = mix(vec3(0.05, 0.25, 0.08), vec3(0.3, 0.6, 0.15), n);
  float vein = smoothstep(0.03, 0.0, abs(fbm(q * 3.0 + 1.0) - 0.5)) + smoothstep(0.02, 0.0, abs(q.y + 0.1 * sin(q.x * 2.0)));
  col = mix(col, vec3(0.6, 0.8, 0.3), sat01(vein) * 0.6);
  return col;
}
vec3 luCell(vec2 q) {
  vec3 col = vec3(0.15, 0.35, 0.2);
  float r = length(q * vec2(1.0, 1.25));
  float wall = smoothstep(0.06, 0.0, abs(r - 1.0));
  if (r < 1.0) col = mix(vec3(0.35, 0.65, 0.35), vec3(0.5, 0.8, 0.45), fbm(q * 4.0));
  col = mix(col, vec3(0.1, 0.3, 0.1), wall);
  float nuc = length(q);
  col = mix(col, vec3(0.45, 0.3, 0.6), smoothstep(0.26, 0.24, nuc));
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    vec2 c = 0.6 * vec2(cos(fi * 1.1 + uTime * 0.05), sin(fi * 1.7)) * 0.9;
    col = mix(col, vec3(0.1, 0.55, 0.15), smoothstep(0.09, 0.08, length((q - c) * vec2(1.0, 1.8))));
  }
  return col;
}
vec3 luAtom(vec2 q) {
  vec3 col = vec3(0.02, 0.02, 0.06);
  float r = length(q);
  col += vec3(1.0, 0.5, 0.3) * exp(-r * 18.0) * 2.0;                  // 原子核
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    vec2 e = rot2(q, fi * LU_PI / 3.0) * vec2(1.0, 3.0);
    float orbit = smoothstep(0.03, 0.0, abs(length(e) - 0.8));
    col += vec3(0.3, 0.6, 1.0) * orbit * 0.5;
    float a = uTime * (0.8 + fi * 0.3) + fi * 2.0;
    vec2 ep = rot2(vec2(cos(a) * 0.8, sin(a) * 0.8 / 3.0), -fi * LU_PI / 3.0);
    col += vec3(0.6, 0.85, 1.0) * exp(-length(q - ep) * 40.0) * 1.5;
  }
  return col;
}
vec3 luLayer(float k, vec2 q) {
  float m = mod(k, 5.0);
  if (m < 0.5) return luGalaxy(q);
  if (m < 1.5) return luPlanet(q);
  if (m < 2.5) return luLeaf(q);
  if (m < 3.5) return luCell(q);
  return luAtom(q);
}

vec3 luZoom(vec2 p) {
  float z = uTime / 6.0;                 // 6秒で1段ずつ小さな世界へ
  float k = floor(z);
  float f = fract(z);
  float F = 30.0;                        // 1段で30倍に拡大
  vec3 a = luLayer(k, p / pow(F, f) * 1.2);
  vec3 b = luLayer(k + 1.0, p / pow(F, f - 1.0) * 1.2);
  float m = smoothstep(0.55, 0.95, f);
  // 次の世界は、真ん中から広がるように見せる
  float reveal = smoothstep(pow(F, f - 1.0) * 1.6, pow(F, f - 1.0) * 0.6, length(p));
  return mix(a, b, max(m, reveal * smoothstep(0.3, 0.6, f)));
}

// ── 2：見つめる大きな目 ──
vec3 luBigEye(vec2 p) {
  float t = uTime - uLook.x;
  vec3 col = vec3(0.02, 0.015, 0.02);
  vec2 look = 0.08 * vec2(sin(t * 0.37) + 0.4 * sin(t * 1.3), 0.6 * sin(t * 0.29));
  look *= smoothstep(0.4, 0.6, fract(t / 9.0)) * (1.0 - smoothstep(0.85, 0.95, fract(t / 9.0)));  // ときどき正面を見る
  float bl = fract(t / 6.5);
  float open = 1.0 - smoothstep(0.0, 0.04, bl) * smoothstep(0.1, 0.06, bl);
  open *= smoothstep(0.0, 2.0, t);                                     // 始めにゆっくり開く
  vec2 e = p / vec2(0.85, 0.85);
  float lid = 0.55 * open;
  float shape = abs(e.y) - lid * (1.0 - e.x * e.x);
  float inEye = smoothstep(0.02, -0.02, shape) * step(abs(e.x), 1.0);
  vec2 ip = e - look;
  float ir = length(ip);
  float pupil = 0.13 + 0.03 * sin(t * 0.5);                             // 瞳が広がったり縮んだり
  float ang = atan(ip.y, ip.x);
  float fib = fbm(vec2(ang * 6.0, ir * 8.0));
  vec3 iris = mix(vec3(0.05, 0.3, 0.35), vec3(0.6, 0.75, 0.3), smoothstep(pupil, 0.42, ir) * fib);
  iris *= 0.6 + 0.5 * fib;
  iris = mix(iris, vec3(0.02), smoothstep(0.4, 0.44, ir));             // 黒い縁
  vec3 white = vec3(0.9, 0.86, 0.82) - vec3(0.0, 0.3, 0.3) * smoothstep(0.5, 1.0, length(e)) * 0.6;
  white -= vec3(0.0, 0.25, 0.25) * smoothstep(0.02, 0.0, abs(fbm(e * 6.0) - 0.5)) * smoothstep(0.5, 0.9, length(e));
  vec3 eye = mix(white, iris, smoothstep(0.45, 0.43, ir));
  eye = mix(eye, vec3(0.0), smoothstep(pupil + 0.01, pupil - 0.01, ir));
  eye += vec3(1.0) * smoothstep(0.05, 0.0, length(ip - vec2(-0.12, 0.12))) * 0.9;   // 光の映りこみ
  eye *= 0.55 + 0.45 * smoothstep(-lid, lid * 0.3, e.y);              // 上まぶたの影
  col = mix(col, eye, inEye);
  // まぶたの縁
  col += vec3(0.25, 0.15, 0.12) * smoothstep(0.05, 0.0, abs(shape)) * step(abs(e.x), 1.02) * 0.6;
  return col;
}

// ── 3：闇に光る目（暗闇のあちこちで、光る目がひらいてはとじる） ──
vec3 luDarkEyes(vec2 p) {
  float t = uTime - uLook.x;
  vec3 col = vec3(0.01, 0.012, 0.02) + vec3(0.02, 0.03, 0.05) * fbm(p * 2.0 + t * 0.02);
  for (int i = 0; i < 9; i++) {
    float fi = float(i);
    float T = 7.0 + 4.0 * hash(fi * 3.3);
    float ph = t / T + hash(fi * 7.1);
    float cyc = floor(ph);
    float f = fract(ph);
    vec2 r = hash2(vec2(fi, cyc));
    vec2 c = vec2((r.x - 0.5) * 1.0, (r.y - 0.5) * 1.7);
    float sz = 0.05 + 0.05 * hash(fi + cyc * 1.3);
    float open = smoothstep(0.1, 0.25, f) * smoothstep(0.8, 0.65, f);
    vec3 ec = mix(vec3(1.0, 0.75, 0.15), vec3(0.5, 1.0, 0.5), hash(fi * 2.2));
    for (int s = 0; s < 2; s++) {
      float side = float(s) * 2.0 - 1.0;
      vec2 e = (p - c - vec2(side * sz * 1.5, 0.0)) / sz;
      float shape = abs(e.y) - 0.5 * open * (1.0 - e.x * e.x);
      float inEye = smoothstep(0.08, -0.08, shape) * step(abs(e.x), 1.0) * smoothstep(0.02, 0.15, open);
      float slit = smoothstep(0.18, 0.1, abs(e.x - 0.15 * sin(t * 0.4 + fi)));   // 縦長のひとみ
      vec3 eye = ec * (0.7 + 0.5 * (1.0 - length(e))) * (1.0 - slit * 0.9);
      col = mix(col, eye, inEye);
      col += ec * 0.15 * open * exp(-length(e) * 1.2);                // ぼんやりした光
    }
  }
  return col;
}

// ── 4：ひびが走るガラス玉（ひびが広がり、ゆっくり砕けて、また元に戻る） ──
vec3 luGlass(vec2 p) {
  float t = uTime - uLook.x;
  float T = 10.0;
  float ph = fract(t / T);
  float crack = luEase(ph / 0.5);                                    // ひびが広がる
  float burst = ph < 0.55 ? 0.0 : (ph < 0.8 ? luEase((ph - 0.55) / 0.25) : 1.0 - luEase((ph - 0.82) / 0.16));
  vec3 col = vec3(0.03, 0.03, 0.05) + vec3(0.05, 0.04, 0.08) * (1.0 - length(p) * 0.5);
  float R = 0.42;
  // 砕けたかけらは、外へ散って、また集まる
  vec3 cc = grCell(p * 7.0, 0.0);
  vec2 cellC = p;   // 近似：かけらごとに外向きへずらす
  vec2 dir = normalize(p + 1e-3);
  vec2 q = p - dir * burst * (0.15 + 0.25 * hash(cc.z));
  q = rot2(q, burst * (hash(cc.z * 1.7) - 0.5) * 0.6);
  vec3 c2 = grCell(q * 7.0, 0.0);
  float r = length(q);
  if (r < R) {
    float z = sqrt(1.0 - (r / R) * (r / R));
    vec3 inner = mix(vec3(0.15, 0.5, 0.9), vec3(0.9, 0.6, 1.0), fbm(q * 4.0 + t * 0.1));
    vec3 g = inner * (0.3 + 0.5 * z) + vec3(1.0) * pow(sat01(dot(normalize(vec3(q / R, z)), normalize(vec3(-0.4, 0.5, 0.8)))), 40.0);
    // ひび：衝撃点から広がる細い線
    vec2 hit = vec2(0.12, 0.18);
    float reach = crack * 0.9;
    float edge = c2.y - c2.x;
    float line = smoothstep(0.05, 0.0, edge) * smoothstep(reach, reach - 0.15, length(q - hit));
    float glow = crack * (0.5 + 0.5 * sin(t * 2.0)) * 0.3;
    g += vec3(1.0, 0.95, 0.9) * line * (0.6 + glow);
    g += inner * line * crack * 0.6;
    col = mix(col, g, smoothstep(R, R - 0.005, r));
  }
  col += vec3(0.5, 0.6, 1.0) * exp(-abs(length(p) - R) * 30.0) * 0.15 * (1.0 - burst);
  return col;
}

// ── 5：あふれる直前のコップ（水がふくらんで盛り上がり、やがて一滴こぼれる） ──
vec3 luCup(vec2 p) {
  float t = uTime - uLook.x;
  float T = 12.0;
  float ph = fract(t / T);
  vec3 col = mix(vec3(0.85, 0.83, 0.8), vec3(0.6, 0.62, 0.66), sat01(0.5 - p.y * 0.4));
  float rim = 0.25, bot = -0.55, hw = 0.26;
  // 水位と、ふちより上に盛り上がる量
  float level = mix(-0.3, rim, luEase(ph / 0.55));
  float dome = 0.06 * luEase((ph - 0.5) / 0.3) * (1.0 - luEase((ph - 0.9) / 0.1));
  float wob = 0.004 * sin(t * 9.0) * step(0.55, ph);
  float surf = level + dome * (1.0 - pow(abs(p.x) / hw, 2.0)) + wob;
  // ガラス
  float inCup = step(abs(p.x), hw) * step(bot, p.y) * step(p.y, rim);
  float glassEdge = smoothstep(0.012, 0.0, abs(abs(p.x) - hw)) * step(bot, p.y) * step(p.y, rim + 0.005);
  glassEdge += smoothstep(0.012, 0.0, abs(p.y - bot)) * step(abs(p.x), hw);
  // 水
  float water = step(abs(p.x), hw - 0.004) * step(bot, p.y) * smoothstep(0.004, -0.004, p.y - surf);
  vec3 wc = mix(vec3(0.25, 0.55, 0.85), vec3(0.6, 0.85, 1.0), sat01((p.y - bot) / 0.8));
  col = mix(col, col * 0.9 + vec3(0.02, 0.03, 0.05), inCup * 0.4);
  col = mix(col, wc, water * 0.85);
  col += vec3(1.0) * smoothstep(0.006, 0.0, abs(p.y - surf)) * step(abs(p.x), hw) * 0.5;   // 水面の光
  col = mix(col, vec3(0.4, 0.45, 0.5), sat01(glassEdge) * 0.7);
  // こぼれる一滴：ふちから外側をつたって落ちる
  if (ph > 0.8) {
    float f = (ph - 0.8) / 0.2;
    vec2 dp = vec2(hw + 0.012, rim - f * f * 0.9);
    float d = length((p - dp) * vec2(1.0, 0.75));
    col = mix(col, vec3(0.45, 0.7, 0.95), smoothstep(0.018, 0.012, d));
    col = mix(col, vec3(0.5, 0.72, 0.95), smoothstep(0.006, 0.0, abs(p.x - hw - 0.012)) * step(dp.y, p.y) * step(p.y, rim) * 0.7);
  }
  return col;
}

// ── 6：ふくらむ風船（ふくらんで、ふるえて、ひもが外れて飛んでいく） ──
vec3 luBalloon(vec2 p) {
  float t = uTime - uLook.x;
  float T = 9.0;
  float cyc = floor(t / T);
  float ph = fract(t / T);
  vec3 col = mix(vec3(0.55, 0.75, 0.95), vec3(0.85, 0.92, 1.0), sat01(0.5 - p.y * 0.5));
  float grow = luEase(ph / 0.6);
  float shake = step(0.55, ph) * step(ph, 0.72) * 0.006 * sin(t * 40.0);
  float fly = ph > 0.72 ? pow((ph - 0.72) / 0.28, 2.0) * 2.6 : 0.0;
  float R = mix(0.1, 0.42, grow);
  vec2 c = vec2(shake + 0.15 * fly * sin(fly * 3.0), -0.2 + R * 0.2 + fly);
  vec3 hue = hsv2rgb(vec3(fract(cyc * 0.29), 0.75, 0.95));
  vec2 q = (p - c) / vec2(R, R * 1.18);
  float d = length(q);
  // ひも
  vec2 knot = c - vec2(0.0, R * 1.18);
  float strY = clamp(p.y, -1.0, knot.y);
  float sx = knot.x + 0.02 * sin((p.y - knot.y) * 12.0 + t * 2.0);
  col = mix(col, vec3(0.3), smoothstep(0.004, 0.0, abs(p.x - sx)) * step(p.y, knot.y) * step(-1.0, p.y) * step(p.y, knot.y));
  if (d < 1.0) {
    float z = sqrt(1.0 - d * d);
    vec3 n = vec3(q, z);
    float dif = sat01(dot(n, normalize(vec3(-0.5, 0.5, 0.7))));
    vec3 b = hue * (0.35 + 0.75 * dif);
    b += vec3(1.0) * pow(sat01(dot(reflect(-normalize(vec3(-0.5, 0.5, 0.7)), n), vec3(0.0, 0.0, 1.0))), 25.0) * (0.5 + 0.5 * grow);
    b = mix(b, hue * 1.25, (1.0 - z) * 0.3 * grow);                    // 張りつめて薄くなった皮
    col = b;
  }
  col = mix(col, hue * 0.7, smoothstep(0.02, 0.0, length((p - knot) * vec2(1.0, 1.6))));
  return col;
}

vec3 lureV(vec2 p, float v) {
  if (v < 0.5) return luOrb(p);
  if (v < 1.5) return luZoom(p);
  if (v < 2.5) return luBigEye(p);
  if (v < 3.5) return luDarkEyes(p);
  if (v < 4.5) return luGlass(p);
  if (v < 5.5) return luCup(p);
  return luBalloon(p);
}

vec3 lure(vec2 p) { return lureV(p, uVar); }

// ═══════ 引き込まれて気持ちいい 6種類：引き込まれる映像の「入口」の中に気持ちいい映像があり、そこへ吸い込まれる
// uVar：0=光の玉→点の波 1=見つめる目→歯車 2=ガラス玉→色の棒 3=こぼれる一滴→転がる玉 4=風船→ぷるぷるの玉 5=無限ズーム→振り子の波

// 入口の円（中心 c・半径 R）の中に、気持ちいい映像 sv を描く。R が 1.3 になると画面いっぱいで、ちょうど元の大きさになる
vec3 cbPortal(vec2 p, vec3 outside, vec2 c, float R, float sv, float show) {
  float d = length(p - c);
  vec2 q = (p - c) * (1.3 / max(R, 1e-3));
  vec3 inside = satisV(q, sv);
  float m = smoothstep(R, R * 0.96, d) * show;
  vec3 col = mix(outside, inside, m);
  col += vec3(1.0, 0.95, 0.85) * exp(-abs(d - R) * 45.0) * 0.35 * show * (1.0 - smoothstep(0.9, 1.3, R));   // 入口のふちの光
  return col;
}

// 入口が「もの」の大きさから画面いっぱいへ広がる。x：0〜1
float cbGrow(float r0, float x) { return r0 * pow(1.3 / max(r0, 1e-3), luEase(x)); }

vec3 combo(vec2 p) {
  float v = uVar;
  float t = uTime - uLook.x;   // この種類が始まってからの時間
  // 種類ごとの1回の長さ（引き込まれる映像の周期にそろえる）
  float T = v < 0.5 ? 21.0 : (v < 1.5 ? 20.0 : (v < 2.5 ? 20.0 : (v < 3.5 ? 24.0 : (v < 4.5 ? 18.0 : 24.0))));
  float tc = mod(t, T);
  float tA = v < 0.5 ? 3.6 : (v < 1.5 ? 4.0 : (v < 2.5 ? 4.0 : (v < 3.5 ? 10.4 : (v < 4.5 ? 4.6 : 4.0))));
  float show = smoothstep(tA, tA + 1.2, tc);          // 入口の中に、気持ちいい映像が見えてくる
  float grow = (tc - tA - 1.2) / 1.6;                 // 入口が画面いっぱいに広がる
  vec3 outside = vec3(0.0);
  vec2 c = vec2(0.0);
  float r0 = 0.1;
  float sv = 0.0;
  if (v < 0.5) {
    // 光の玉（7秒周期）→ 点の波
    float z = luEase(fract(t / 7.0)); z = z * z;
    r0 = exp(mix(-3.2, 1.4, z));
    outside = tc < tA + 3.0 ? lureV(p, 0.0) : vec3(0.0);
    float zA = luEase(fract((t - tc + tA + 1.2) / 7.0)); zA = zA * zA;
    if (grow > 0.0) r0 = exp(mix(-3.2, 1.4, zA));
    sv = 7.0;
  } else if (v < 1.5) {
    // 見つめる目 → 瞳の奥の歯車
    vec2 look = 0.08 * vec2(sin(t * 0.37) + 0.4 * sin(t * 1.3), 0.6 * sin(t * 0.29));
    look *= smoothstep(0.4, 0.6, fract(t / 9.0)) * (1.0 - smoothstep(0.85, 0.95, fract(t / 9.0)));
    c = look * 0.85 * (1.0 - sat01(grow));
    r0 = (0.13 + 0.03 * sin(t * 0.5)) * 0.85;
    outside = lureV(p, 2.0);
    sv = 2.0;
  } else if (v < 2.5) {
    // ひびが走るガラス玉 → 中で並び替わる色の棒
    r0 = 0.42;
    outside = lureV(p, 4.0);
    sv = 1.0;
  } else if (v < 3.5) {
    // こぼれる一滴（12秒周期）→ 転がる玉
    float f = sat01((fract(t / 12.0) - 0.8) / 0.2);
    if (tc > tA) f = sat01((tA / 12.0 - 0.8) / 0.2 + 0.0);
    f = clamp(f, 0.0, 1.0);
    c = vec2(0.26 + 0.012, 0.25 - f * f * 0.9);
    r0 = 0.02;
    outside = lureV(p, 5.0);
    sv = 5.0;
  } else if (v < 4.5) {
    // ふくらむ風船（9秒周期）→ ぷるぷるの玉
    float ph = min(fract(t / 9.0), tA / 9.0);
    if (tc > 9.0) ph = tA / 9.0;
    float Rb = mix(0.1, 0.42, luEase(min(ph, tA / 9.0) / 0.6));
    c = vec2(0.0, -0.2 + Rb * 0.2);
    r0 = Rb;
    outside = tc < 9.0 ? lureV(p, 6.0) : vec3(0.0);
    sv = 4.0;
  } else {
    // 無限ズーム → 振り子の波
    r0 = 0.04;
    outside = lureV(p, 1.0);
    sv = 0.0;
  }
  float R = grow > 0.0 ? cbGrow(r0, grow) : r0;
  c *= 1.0 - luEase(grow);                            // 入口が真ん中へ寄りながら広がる
  vec3 col = grow >= 1.0 ? satisV(p, sv) : cbPortal(p, outside, c, R, sv, show);
  // 1回の終わりと始めは、ゆっくり暗くして、また明るく（点滅はしない）
  col *= smoothstep(0.0, 0.8, tc) * smoothstep(T, T - 1.0, tc);
  return col;
}

// ═══════ 無限のシャボン膜 8種類（uVar：0=虹色の膜のトンネル 1=光の中の膜 2=ねじれる膜 3=大きな穴の膜
//                              4=油膜の層 5=オーロラのカーテン 6=雲の切れ間 7=夕焼けの雲） ═══════
// 奥へ奥へと並んだシャボンの膜。膜には不規則な穴があき、近づくほど広がる。穴を抜けると、また次の膜がある。

// 薄膜干渉：膜の厚さ（ナノメートル）から、本物のシャボン玉と同じ虹色を出す
vec3 bbFilm(float d) {
  vec3 lam = vec3(650.0, 532.0, 450.0);          // 赤・緑・青の光の波長
  vec3 ph = 6.2831853 * 2.0 * 1.33 * d / lam;     // 膜の中を往復するあいだの位相のずれ
  vec3 c = 0.5 - 0.5 * cos(ph);
  c = pow(c, vec3(0.7));
  return mix(vec3(dot(c, vec3(0.333))), c, 1.35);   // 色を少し濃くする
}

// 膜が通る「道」：奥に行くほど、ゆっくり左右上下にうねる
vec2 bbPath(float z) {
  return vec2(0.35 * sin(z * 0.31) + 0.15 * sin(z * 0.73 + 1.0), 0.3 * cos(z * 0.27) + 0.12 * sin(z * 0.61 + 2.0));
}


// ── 層を抜ける旅（uVar 4〜7）：m 0=油膜の層 1=オーロラのカーテン 2=雲の切れ間 3=夕焼けの雲 ──
vec3 layerTrip(vec2 p, float m) {
  float t = uTime;
  float speed = m < 0.5 ? 0.45 : (m < 1.5 ? 0.5 : 0.6);
  float camZ = t * speed;
  vec2 cam = bbPath(camZ);
  vec3 bg;
  if (m < 0.5) bg = mix(vec3(0.0, 0.01, 0.02), vec3(0.02, 0.04, 0.06), sat01(p.y * 0.5 + 0.5));
  else if (m < 1.5) {
    bg = mix(vec3(0.0, 0.005, 0.02), vec3(0.01, 0.03, 0.07), sat01(p.y * 0.5 + 0.5));
    vec2 sc = floor(p * 70.0);
    bg += vec3(0.8) * step(0.993, hash2(sc).x) * smoothstep(0.15, 0.0, length(fract(p * 70.0) - 0.5)) * (0.5 + 0.5 * sin(t * 2.0 + hash2(sc).y * 40.0));
  } else if (m < 2.5) bg = mix(vec3(0.55, 0.75, 0.98), vec3(0.2, 0.45, 0.9), sat01(p.y * 0.5 + 0.5));
  else bg = mix(vec3(1.0, 0.55, 0.25), vec3(0.25, 0.2, 0.45), sat01(p.y * 0.6 + 0.55)) + vec3(1.0, 0.7, 0.3) * exp(-length(p - vec2(0.0, -0.05)) * 3.0) * 0.6;
  vec3 acc = vec3(0.0);
  float trans = 1.0;
  float first = floor(camZ) + 1.0;
  for (int k = 0; k < 8; k++) {
    float zi = first + float(k);
    float dz = zi - camZ;
    if (trans < 0.02) break;
    vec2 q = p * dz * 0.9 + cam - bbPath(zi);
    float seed = zi * 7.31;
    float fog = exp(-dz * 0.4);
    float near = smoothstep(0.12, 0.7, dz);
    float a = 0.0;
    vec3 lit = vec3(0.0);
    if (m < 0.5) {
      // 油膜：こってりした虹色が、マーブル模様に流れる。黒い水の穴があく
      float n = fbm(q * 0.8 + seed) + 0.25 * smoothstep(1.3, 0.0, length(q)) + 0.45 * smoothstep(0.7, 0.0, length(q));
      float edge = 0.8 - 0.4 * sat01(1.0 - dz / 5.0);
      float film = 1.0 - smoothstep(edge - 0.02, edge + 0.02, n);
      vec2 w = q + 1.2 * vec2(fbm(q * 0.7 + t * 0.03 + seed), fbm(q * 0.7 - t * 0.025 + seed + 5.0));
      float d = 250.0 + 900.0 * fbm(w * 0.9 + vec2(t * 0.02, 0.0));
      vec3 c = bbFilm(d);
      c *= 0.65 + 0.35 * smoothstep(0.3, 0.7, fbm(w * 1.5 + seed));   // 濃いところと薄いところ
      lit = c * 1.7 * fog;
      a = film * (0.55 + 0.25 * smoothstep(edge - 0.08, edge, n)) * (0.25 + 0.75 * fog) * near;
    } else if (m < 1.5) {
      // オーロラ：波打つ光のカーテン。下の縁がいちばん明るく、上へ行くほど淡く紫に。カーテンのすき間を抜ける
      float x = q.x + 0.5 * (fbm(vec2(q.y * 0.3 + seed, t * 0.04)) - 0.5) + 0.3 * sin(q.y * 0.6 + seed + t * 0.08);
      float band = abs(fract(x * 0.35 + hash(zi)) - 0.5) * 2.0;           // 0=カーテンの真ん中
      float curtain = exp(-band * band * 18.0);
      curtain *= 1.0 - smoothstep(0.7, 0.0, length(q));                   // 道の上はあいている
      float lower = -0.9 + 0.3 * sin(x * 1.3 + seed);                      // カーテンの下の縁
      float hgt = q.y - lower;
      float vert = smoothstep(-0.05, 0.08, hgt) * exp(-max(hgt, 0.0) * 0.9);
      float rays = 0.4 + 0.9 * smoothstep(0.3, 0.8, fbm(vec2(x * 7.0, t * 0.15 + seed)));
      vec3 c = mix(vec3(0.15, 1.0, 0.5), vec3(0.65, 0.3, 1.0), smoothstep(0.3, 1.6, hgt));
      c = mix(c, vec3(1.0, 0.35, 0.55), smoothstep(-0.05, 0.0, -hgt + 0.05) * 0.3);
      acc += trans * c * curtain * vert * rays * 1.4 * fog * near;    // 光なので足し合わせる
      a = curtain * vert * 0.1 * near;
      lit = vec3(0.0);
    } else {
      // 雲：もこもこの雲の層。切れ間（穴）を抜けていく
      float n = fbm(q * 0.9 + seed + vec2(t * 0.02, 0.0));
      n += 0.25 * fbm(q * 2.5 - seed);
      n -= 0.3 * smoothstep(1.3, 0.0, length(q)) + 0.4 * smoothstep(0.65, 0.0, length(q));
      float edge = 0.62 + 0.15 * sat01(1.0 - dz / 5.0);
      float dens = smoothstep(edge - 0.1, edge + 0.12, n);
      float light = sat01(0.5 + (fbm(q * 0.9 + seed + vec2(0.05, 0.08)) - n) * 4.0);   // 上側が明るい
      vec3 c;
      if (m < 2.5) c = mix(vec3(0.5, 0.56, 0.7), vec3(1.05), light * light);
      else c = mix(vec3(0.35, 0.18, 0.35), vec3(1.0, 0.7, 0.4), light);
      vec3 farC = m < 2.5 ? vec3(0.7, 0.82, 0.98) : vec3(1.0, 0.6, 0.4);
      lit = mix(farC, c, fog);
      a = dens * (0.6 + 0.3 * fog) * near;
    }
    acc += trans * a * lit;
    trans *= 1.0 - a;
  }
  return acc + trans * bg;
}

vec3 bubbleTunnel(vec2 p) {
  if (uVar > 3.5) return layerTrip(p, uVar - 4.0);
  float t = uTime;
  float v = uVar;
  float speed = v < 2.5 ? 0.55 : 0.8;
  float twist = v > 1.5 && v < 2.5 ? 0.25 : 0.0;
  float holeBias = v > 2.5 ? 0.12 : 0.0;
  bool bright = v > 0.5 && v < 1.5;
  float camZ = t * speed;
  vec2 cam = bbPath(camZ);
  vec3 bg = bright ? mix(vec3(0.75, 0.82, 0.92), vec3(0.95, 0.96, 1.0), sat01(p.y * 0.5 + 0.5)) : vec3(0.01, 0.012, 0.03);
  vec3 acc = vec3(0.0);
  float trans = 1.0;                               // まだ光が通り抜けられる割合
  float first = floor(camZ) + 1.0;
  for (int k = 0; k < 8; k++) {
    float zi = first + float(k);                   // 膜の番号（奥ほど大きい）
    float dz = zi - camZ;                          // カメラから膜までの距離
    if (trans < 0.02) break;
    // 画面の点 p が、その膜のどこに当たるか（遠いほど広い範囲が見える）
    vec2 q = p * dz * 0.9 + cam;
    q = rot2(q - bbPath(zi), twist * zi + 0.08 * sin(zi * 1.7)) ;   // 膜の座標（道の中心からの位置）
    float seed = zi * 7.31;
    // 不規則な穴：大きくゆらぐ雑音で縁を決める。道の近くほど穴になりやすく、近づくほど穴が広がる
    float open = 0.10 + 0.30 * sat01(1.0 - dz / 5.0) + holeBias;
    vec2 wob = 0.12 * vec2(sin(t * 0.3 + seed), cos(t * 0.25 + seed));
    float n = fbm(q * 0.75 + vec2(seed, seed * 0.7) + wob);
    n += 0.25 * smoothstep(1.3, 0.0, length(q)) + 0.45 * smoothstep(0.7, 0.0, length(q));   // 道の上には必ず穴（縁はでこぼこ）
    float edge = 0.78 - open * 0.5;
    float hole = smoothstep(edge - 0.015, edge + 0.015, n);
    float film = 1.0 - hole;
    float rim = smoothstep(edge - 0.07, edge, n) * film;           // 穴の縁（膜が厚くなる）
    if (film > 0.001) {
      // 膜の厚さ：大きな渦を巻いてゆっくり流れ、下ほど厚い（重力で垂れる）
      vec2 w = q * 0.6 + 0.8 * vec2(fbm(q * 0.5 + t * 0.03 + seed), fbm(q * 0.5 - t * 0.025 + seed + 3.0));
      float d = 170.0 + 880.0 * fbm(w * 1.4 + vec2(0.0, t * 0.04)) - 110.0 * q.y;
      d += rim * 350.0;
      vec3 c = bbFilm(d);
      c = mix(c, vec3(1.0), rim * 0.45);
      float fog = exp(-dz * 0.42);                    // 遠い膜はかすむ
      // 正面は透けて、縁や斜めは色が濃く見える（フレネル）
      float alpha = (bright ? 0.36 : 0.38) + 0.2 * sat01(length(p) * 0.8) + rim * 0.5;
      vec3 lit = c * fog * (bright ? 1.05 : 1.55);
      lit += vec3(1.0) * pow(sat01(1.0 - length(q - vec2(0.5, 0.6)) * 0.8), 8.0) * 0.35 * fog;   // 窓のような映りこみ
      float a = sat01(alpha * film) * (0.2 + 0.8 * fog) * smoothstep(0.12, 0.7, dz);   // 目の前を通り過ぎる膜は、すっと消える
      acc += trans * a * lit;
      trans *= 1.0 - a;
    }
  }
  vec3 col = acc + trans * bg;
  // いちばん奥の穴の向こうに、かすかな光
  col += trans * (bright ? vec3(0.0) : vec3(0.25, 0.3, 0.45) * exp(-length(p) * 2.5) * 0.4);
  return col;
}

vec3 escapeTime(vec2 pos) {
  vec2 z;
  vec2 c;
  if (uMode < 0.5) {
    z = vec2(0.0);
    c = pos;
  } else {
    z = pos;
    c = uJ;
  }

  float n = -1.0;
  float trap = 1e9;
  bool inside = false;
  if (uMode < 0.5) {
    // 本体のハート形と左の円の内側は計算しなくても黒とわかる
    float xq = c.x - 0.25;
    float q = xq * xq + c.y * c.y;
    if (q * (q + xq) < 0.25 * c.y * c.y || (c.x + 1.0) * (c.x + 1.0) + c.y * c.y < 0.0625) {
      inside = true;
    }
  }

  if (!inside) {
    for (int i = 0; i < MAXI; i++) {
      if (float(i) >= uIter) break;
      z = vec2(z.x * z.x - z.y * z.y, 2.0 * z.x * z.y) + c;
      float m = dot(z, z);
      trap = min(trap, abs(z.x * z.y));
      if (m > 256.0) {
        // 色の境目が段々にならない「なめらかな反復回数」
        n = float(i) + 1.0 - log2(0.5 * log2(m));
        break;
      }
    }
  }

  vec3 col;
  if (n >= 0.0) {
    col = pal(sqrt(n) * 0.32 + uShift);
    col *= 0.75 + 0.25 * smoothstep(0.0, 6.0, n);
  } else if (uMode > 0.5) {
    col = pal(sqrt(trap) * 1.4 + uShift + 0.5) * 0.18;
  } else {
    col = vec3(0.0);
  }
  return col;
}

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
  vec3 col;
  if (uMode < 1.5) col = escapeTime(pos);
  else if (uMode < 2.5) col = newton(pos);
  else if (uMode < 3.5) col = waves(pos);
  else if (uMode < 4.5) col = voronoi(pos);
  else if (uMode < 5.5) col = kaleido(pos);
  else if (uMode < 6.5) col = water(pos);
  else if (uMode < 7.5) col = nebula(pos);
  else if (uMode < 8.5) col = snowflake(pos);
  else if (uMode < 9.5) col = soap(pos);
  else if (uMode < 10.5) col = crystal(pos, uVar) * uJ.y;
  else if (uMode < 11.5) col = imCave(pos);
  else if (uMode < 12.5) col = imLand(pos);
  else if (uMode < 13.5) col = imWarp(pos);
  else if (uMode < 14.5) col = journey(pos);
  else if (uMode < 15.5) col = psy(pos);
  else if (uMode < 16.5) col = calm(pos) * uJ.y;
  else if (uMode < 17.5) col = dizzy(pos) * uJ.y;
  else if (uMode < 18.5) col = gross(pos) * uJ.y;
  else if (uMode < 19.5) col = satis(pos) * uJ.y;
  else if (uMode < 20.5) col = lure(pos) * uJ.y;
  else if (uMode < 21.5) col = combo(pos) * uJ.y;
  else col = bubbleTunnel(pos) * uJ.y;
  fragColor = vec4(pow(clamp(col, 0.0, 1.0), vec3(0.95)), 1.0);
}
