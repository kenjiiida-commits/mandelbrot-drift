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

float boxD(vec2 p, vec2 b) {
  vec2 d = abs(p) - b;
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
}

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
  if (m == 19) col = satis(pos) * uJ.y;
  if (m == 20) col = lure(pos) * uJ.y;
  if (m == 21) col = combo(pos) * uJ.y;
  fragColor = vec4(pow(clamp(col, 0.0, 1.0), vec3(0.95)), 1.0);
}
