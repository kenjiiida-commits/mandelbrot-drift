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

float hash(float n) { return fract(sin(n * 127.1 + 3.7) * 43758.5453); }

// ── ニュートン法フラクタル：z^3 = 1 の3つの解のどれにたどり着くかで色分け ──

// ── 波の干渉：動く5つの波源から広がる波を足し合わせる ──

// ── ボロノイ図：いちばん近い種で領域を分け、境目を鉛の枠のように暗くする ──

// ═══════ 万華鏡 10種類 ═══════
// uJ.x = 鏡で分ける数（双曲の鏡では多角形の角の数）、uJ.y = 明るさ、uVar = 種類（0〜17）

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

vec3 hsv2rgb(vec3 c) {
  vec3 k = clamp(abs(mod(c.x * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
  return c.z * mix(vec3(1.0), k, c.y);
}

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
  if (m == 16) col = calm(pos) * uJ.y;
  fragColor = vec4(pow(clamp(col, 0.0, 1.0), vec3(0.95)), 1.0);
}
