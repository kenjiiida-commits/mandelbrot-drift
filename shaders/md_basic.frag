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

// 緑と青の宝石らしい色の流れ（深い青→エメラルド→アクア→金のきらめき）

// 0. 宝石のレース：折り返しと反転を繰り返す

// 1. エメラルドとサファイア：多面カットの宝石を金の枠に散りばめる

// 2. 星屑：青と緑のきらめきが流れる

// 3. 無限トンネル：どこまでも奥へ続く鏡
// mode 0=基本 1=らせん 2=宝石の回廊 3=光の輪 4=二つの渦

// 4. 双曲の鏡：円の縁へ向かって無限に細かくなる敷き詰め（ポアンカレ円板）

// 5. アポロニウスのレース：円の中に円が無限に詰まる

// 6. 流れるガラス：溶けたガラスのように色が流れる
// mode 0=宝石色 1=夕焼け 2=オーロラ 3=大理石 4=オパール

// 7. 光の糸：鏡と鏡の間を、光る糸が波打ちながら行き交う

// 8. ガラスの破片：色ガラスのかけらが重なって転がる

// 9. 花びらの曼荼羅：幾重もの花びらが呼吸する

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
  // 古い描画方式（Skia）でも読めるように、「そうでなければ」をつなげず、1つずつ独立に選ぶ
  int m = int(uMode + 0.5);
  vec3 col = vec3(0.0);
  if (m == 0) col = escapeTime(pos);
  if (m == 1) col = escapeTime(pos);
  if (m == 2) col = newton(pos);
  if (m == 3) col = waves(pos);
  if (m == 4) col = voronoi(pos);
  if (m == 6) col = water(pos);
  if (m == 7) col = nebula(pos);
  if (m == 8) col = snowflake(pos);
  if (m == 9) col = soap(pos);
  fragColor = vec4(pow(clamp(col, 0.0, 1.0), vec3(0.95)), 1.0);
}
