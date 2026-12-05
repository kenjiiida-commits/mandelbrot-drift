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

vec2 cmul(vec2 a, vec2 b) { return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }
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
  if (m == 17) col = dizzy(pos) * uJ.y;
  if (m == 18) col = gross(pos) * uJ.y;
  fragColor = vec4(pow(clamp(col, 0.0, 1.0), vec3(0.95)), 1.0);
}
