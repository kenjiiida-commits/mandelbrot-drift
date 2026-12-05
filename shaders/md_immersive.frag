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

// 緑と青の宝石の色（エメラルド・サファイア・アクアマリン）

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

// ── 星雲の中を飛ぶ：色とりどりのガスの層が、手前へ流れ去っていく ──

// ── 雪の結晶が育つ：6方向に伸びる枝から、さらに枝が育つ（約24秒ごとに新しい結晶） ──

// ── シャボン玉：薄い膜に光が干渉して虹色が流れる ──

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
  if (m == 10) col = crystal(pos, uVar) * uJ.y;
  if (m == 11) col = imCave(pos);
  if (m == 12) col = imLand(pos);
  if (m == 13) col = imWarp(pos);
  if (m == 14) col = journey(pos);
  fragColor = vec4(pow(clamp(col, 0.0, 1.0), vec3(0.95)), 1.0);
}
