import { MODES, cloudAt, nearest, pageAt, revealAt, type Camera, type Layout } from "@/lib/camera";

/*
 * The map: a sea, three islands standing up out of it, and the cloud over
 * them. Each island is the view it leads to. The terminal is a lit city round
 * a prompt, the site is cut from sheets of paper with a page printed on the
 * top one, and the climb is the mountain itself.
 *
 * The land is worked out once into a texture; every frame then walks a ray
 * down to it, so the relief is real and sharp at any height.
 *
 * It is drawn over the pages. Close to the ground a bank of cloud rolls in and
 * then parts, and where it has parted the map is clear to the page below.
 */

const VERT = `#version 300 es
void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

const COMMON = `#version 300 es
precision highp float;
precision highp sampler2D;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
const mat2 TURN = mat2(0.8, 0.6, -0.6, 0.8);
float fbm(vec2 p, int n) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < n; i++) { v += a * noise(p); p = TURN * p * 2.03 + 7.1; a *= 0.5; }
  return v;
}
`;

// One island to a third of the texture: height, distance inland, and a mottle.
const BAKE = `${COMMON}
uniform vec2 uAspect;
uniform float uSize;
out vec4 o;
float ridge(vec2 p) {
  float v = 0.0, a = 0.55, w = 1.0;
  for (int i = 0; i < 7; i++) {
    float n = 1.0 - abs(noise(p) * 2.0 - 1.0);
    n *= n; v += a * n * w; w = clamp(n * 1.7, 0.0, 1.0);
    p = TURN * p * 2.07 + 3.7; a *= 0.5;
  }
  return v;
}
void main() {
  int k = int(gl_FragCoord.x / uSize);
  vec2 q = vec2(mod(gl_FragCoord.x, uSize), gl_FragCoord.y) / uSize * 2.0 - 1.0;
  q *= 1.4;
  vec2 u = q * uAspect;
  float l = 0.96 - length(q) + (fbm(u * 1.8 + float(k) * 19.0, 6) - 0.5) * 0.6;
  float h = 0.0;
  if (k == 1) h = clamp(l * 0.95, 0.0, 1.0) + 0.24 * (fbm(u * 1.5 + 40.0, 4) - 0.5) * smoothstep(0.0, 0.3, l) * smoothstep(0.75, 0.4, l);
  if (k == 2) {
    // A sharp summit with spurs running down from it, and two lesser peaks.
    vec2 bend = vec2(fbm(u * 3.1 + 21.0, 4), fbm(u * 3.1 + 57.0, 4)) - 0.5;
    vec2 d = u - vec2(0.03, 0.10) + bend * 0.20;
    float spur = abs(sin(atan(d.y, d.x) * 2.5 + 0.9 + bend.x * 2.2));
    float main_ = max(0.0, 1.0 - length(d) * (1.35 + 0.55 * spur));
    float west = max(0.0, 1.0 - length(u - vec2(-0.40, 0.20) + bend * 0.24) * 2.5);
    float east = max(0.0, 1.0 - length(u - vec2(0.38, 0.28) + bend * 0.24) * 2.9);
    float rise = max(pow(main_, 1.2) * 1.06, max(west * 0.52, east * 0.36));
    float r = ridge(TURN * u * 5.3 + bend + 4.0);
    h = smoothstep(0.0, 0.42, l) * (0.06 + 0.07 * r + rise + (r - 0.5) * 0.30 * min(rise, 0.4));
  }
  o = vec4(h, l, fbm(u * 9.0, 4), 1.0);
}`;

const FRAG = `${COMMON}
uniform sampler2D uMap;
uniform vec2 uRes;
uniform float uDpr;
uniform vec3 uCam;
uniform vec2 uIsle[3];
uniform vec2 uRad;
uniform vec4 uPage;
uniform float uTime, uNight, uCloud, uUnit, uReveal;
out vec4 outColor;

const float TOP = 0.86;
const float LEAN = 0.62;
const float CITY = 9.0;

vec4 tile(int k, vec2 p) {
  vec2 q = (p - uIsle[k]) / (uRad * 1.4) * 0.5 + 0.5;
  vec2 c = clamp(q, 0.004, 0.996);
  // Read at a set level: a plain read inside a loop has to work out its
  // slope, and on Windows that unrolls the whole march at compile time.
  vec4 t = textureLod(uMap, vec2((float(k) + c.x) / 3.0, c.y), 0.0);
  t.g -= length(q - c) * 4.0;
  return t;
}

// The city: which lot a point is on, how tall it is, and how far in from its
// edge. Nothing is built on the square in the middle.
vec3 lot(vec2 u) {
  vec2 g = u * CITY;
  vec2 cell = floor(g), f = fract(g);
  float split = step(0.55, hash(cell + 4.0));
  if (split > 0.5) { vec2 s = step(0.5, f); cell += s * 0.5 + 0.25; f = fract(f * 2.0); }
  vec2 mid = split > 0.5 ? (floor(cell * 2.0) * 0.5 + 0.25) : cell + 0.5;
  vec2 e = min(f, 1.0 - f);
  float inset = min(e.x, e.y) - (split > 0.5 ? 0.16 : 0.12);
  vec2 d = abs(mid / CITY) - vec2(0.44, 0.27);
  float plaza = step(0.0, max(d.x, d.y));
  // Low in front of the square, so nothing stands between it and the eye.
  float front = step(abs(mid.x / CITY), 0.5) * step(0.0, mid.y) * smoothstep(0.62, 0.3, mid.y / CITY);
  float inland = tile(0, mid / CITY * uUnit + uIsle[0]).g;
  float h = hash(cell * 1.7 + 11.0);
  float tall = (0.03 + 0.30 * h * h * h + 0.07 * h) * smoothstep(0.1, 0.5, inland) * (1.0 - 0.88 * front) + 0.015;
  return vec3(tall * plaza * step(0.2, inland) * step(0.12, h), inset, hash(cell + 2.0));
}

float height(int k, vec2 p) {
  vec4 t = tile(k, p);
  if (t.g < 0.0) return 0.0;
  if (k == 0) {
    float ground = 0.035 * smoothstep(0.0, 0.05, t.g);
    vec3 b = lot((p - uIsle[0]) / uUnit);
    return ground + (b.y > 0.0 ? b.x : 0.0);
  }
  if (k == 1) {
    float v = t.r * 8.0;
    // The top sheet lies flat over everything under it.
    vec2 d = abs((p - uIsle[1]) / uUnit - vec2(0.0, 0.02)) - vec2(0.42, 0.33);
    if (max(d.x, d.y) < 0.0) return 0.272;
    v = min(v, 4.95);
    return (floor(v) + smoothstep(0.94, 1.0, fract(v))) * 0.052 + 0.018 * smoothstep(0.0, 0.02, t.g);
  }
  return min(t.r * 0.66, TOP - 0.02) + 0.012 * smoothstep(0.0, 0.03, t.g);
}

float bar(vec2 p, vec2 at, vec2 size) { vec2 d = abs(p - at) - size; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
float seg(vec2 p, vec2 a, vec2 b) { vec2 q = p - a, d = b - a; return length(q - d * clamp(dot(q, d) / dot(d, d), 0.0, 1.0)); }

vec3 city(vec2 p, float z, vec4 t, float side, vec3 sun, float lit) {
  vec2 u = (p - uIsle[0]) / uUnit;
  vec3 b = lot(u);
  vec3 violet = vec3(0.62, 0.54, 1.0), mint = vec3(0.45, 1.0, 0.80);
  vec3 c;
  if (b.y > 0.0 && b.x > 0.001) {
    vec3 wall = mix(vec3(0.21, 0.205, 0.27), vec3(0.14, 0.135, 0.18), uNight) * (0.75 + 0.6 * b.z);
    c = wall * (side > 0.5 ? 0.55 : 0.75 + 0.75 * lit);
    if (side > 0.5) {
      // Lit windows up the face.
      vec2 w = vec2(u.x * 95.0, z * 70.0);
      float on = step(0.5, hash(floor(w) + floor(b.z * 60.0)));
      float pane = step(0.25, fract(w.x)) * step(0.35, fract(w.y));
      float far = smoothstep(1.6, 0.6, 95.0 / (uUnit * uCam.z));
      vec3 lamp = b.z > 0.72 ? mint : b.z > 0.34 ? violet : vec3(1.0, 0.80, 0.52);
      c += lamp * mix(0.16, on * pane, far) * (0.5 + 0.5 * uNight);
    } else {
      // A lit rim round each roof.
      float rim = 1.0 - smoothstep(0.0, 0.05, b.y);
      c += violet * rim * 0.3 * step(0.4, b.z);
    }
  } else {
    c = mix(vec3(0.145, 0.14, 0.19), vec3(0.075, 0.07, 0.10), uNight) * (0.6 + 0.6 * lit);
    vec2 g = u * CITY, f = abs(fract(g) - 0.5);
    float sx = smoothstep(0.035, 0.0, abs(0.5 - f.x)), sy = smoothstep(0.035, 0.0, abs(0.5 - f.y));
    float edge = smoothstep(0.05, 0.12, t.g);
    c += violet * max(sx, sy) * 0.3 * edge;
    float run = max(sx * smoothstep(0.82, 1.0, fract(g.y * 0.19 - uTime * 0.2 + hash(vec2(round(g.x), 1.0)))),
                    sy * smoothstep(0.82, 1.0, fract(g.x * 0.19 + uTime * 0.16 + hash(vec2(2.0, round(g.y))))));
    c += run * mix(violet, mint, step(0.5, hash(vec2(round(g.x), round(g.y))))) * 1.3 * edge;
    // The square, and the prompt on it.
    float sq = bar(u, vec2(0.0), vec2(0.43, 0.26));
    c = mix(c, vec3(0.055, 0.05, 0.085), smoothstep(0.006, -0.006, sq));
    c += violet * 0.55 * smoothstep(0.012, 0.0, abs(sq + 0.02));
    float a = min(seg(u, vec2(-0.25, -0.13), vec2(-0.10, 0.0)), seg(u, vec2(-0.10, 0.0), vec2(-0.25, 0.13)));
    float cur = bar(u, vec2(0.13, 0.125), vec2(0.13, 0.012));
    float g1 = min(a, mix(9.0, cur, step(0.0, sin(uTime * 4.4))));
    c += mint * (smoothstep(0.040, 0.026, g1) + 0.5 * exp(-max(g1, 0.0) * 15.0));
  }
  return c;
}

vec3 sheets(vec2 p, vec4 t, float side, float lit) {
  vec2 u = (p - uIsle[1]) / uUnit;
  float level = floor(t.r * 8.0);
  vec3 base = mix(vec3(0.965, 0.945, 0.90), vec3(0.27, 0.26, 0.315), uNight);
  vec3 tint = mix(vec3(0.89, 0.865, 0.94), vec3(0.19, 0.18, 0.26), uNight);
  vec3 c = mix(tint, base, clamp(level / 5.0, 0.0, 1.0));
  c *= 0.97 + 0.06 * noise(u * 90.0);
  c *= mix(vec3(0.66, 0.65, 0.76), vec3(1.0), lit);
  if (side > 0.5) return mix(c, vec3(0.93, 0.91, 0.97) * mix(1.0, 0.3, uNight), step(max(abs(u.x) - 0.43, abs(u.y - 0.02) - 0.34), 0.0)) * 0.8;
  // A pencil line just inside each cut.
  float v = fract(t.r * 8.0);
  c = mix(c, vec3(0.42, 0.35, 0.82), 0.2 * smoothstep(0.05, 0.02, abs(v - 0.14)));
  // The page on the top sheet: a picture, a headline with one word in
  // colour, and a few lines under it.
  u.y -= 0.02;
  vec3 ink = mix(vec3(0.15, 0.145, 0.18), vec3(0.95), uNight);
  vec3 accent = mix(vec3(0.36, 0.26, 0.86), vec3(0.72, 0.64, 1.0), uNight);
  float aa = 1.2 / (uUnit * uCam.z);
  float frame = bar(u, vec2(0.0), vec2(0.40, 0.31)) - 0.02;
  vec3 sheet = mix(vec3(1.0, 0.99, 0.965), vec3(0.135, 0.13, 0.16), uNight) * mix(0.8, 1.0, lit);
  c = mix(c, sheet, smoothstep(aa, -aa, frame));
  float peak = min(min(-0.21 + abs(u.x + 0.2) * 1.3, -0.26 + abs(u.x) * 1.1), -0.19 + abs(u.x - 0.22) * 1.4);
  float range = smoothstep(-aa, aa, u.y - peak) * smoothstep(aa, -aa, u.y - 0.0) * smoothstep(aa, -aa, abs(u.x) - 0.36);
  c = mix(c, mix(accent, sheet, 0.45 + 0.5 * smoothstep(-0.2, 0.02, u.y)), range);
  float head = min(bar(u, vec2(-0.21, 0.09), vec2(0.15, 0.024)), bar(u, vec2(0.24, 0.09), vec2(0.06, 0.024)));
  c = mix(c, ink, smoothstep(aa, -aa, head));
  c = mix(c, accent, smoothstep(aa, -aa, bar(u, vec2(0.06, 0.09), vec2(0.09, 0.024))));
  float lines = min(bar(u, vec2(-0.2, 0.18), vec2(0.16, 0.009)), bar(u, vec2(-0.24, 0.225), vec2(0.12, 0.009)));
  c = mix(c, mix(ink, sheet, 0.45), smoothstep(aa, -aa, lines));
  return c;
}

vec3 mountain(vec2 p, vec4 t, vec3 n, float lit) {
  vec2 u = (p - uIsle[2]) / uUnit;
  float h = t.r, m = t.b;
  float fine = fbm(u * 60.0, 3);
  // Forest, as crowns of trees.
  vec2 g = u * 62.0;
  vec2 cell = floor(g), f = fract(g) - 0.5 - (vec2(hash(cell), hash(cell + 7.0)) - 0.5) * 0.64;
  float crown = smoothstep(0.42, 0.05, length(f)) * step(0.3, hash(cell + 3.0));
  vec3 grass = mix(vec3(0.45, 0.50, 0.24), vec3(0.33, 0.41, 0.20), m);
  grass = mix(grass, mix(vec3(0.10, 0.20, 0.11), vec3(0.22, 0.36, 0.17), clamp(0.6 - f.y - f.x, 0.0, 1.0)), crown * smoothstep(0.42, 0.58, m + 0.04));
  vec3 rock = mix(vec3(0.46, 0.40, 0.36), vec3(0.30, 0.265, 0.26), fine);
  vec3 c = mix(grass, rock, smoothstep(0.20, 0.34, h + (fine - 0.5) * 0.16 + (1.0 - n.z) * 0.12));
  float snow = smoothstep(0.38, 0.5, h + (fine - 0.5) * 0.14 - (1.0 - n.z) * 0.2);
  c = mix(c, vec3(0.96, 0.97, 1.0), snow);
  vec3 warm = mix(vec3(1.18, 1.0, 0.78), vec3(0.48, 0.58, 0.95), uNight);
  vec3 shade = mix(vec3(0.36, 0.42, 0.58), vec3(0.11, 0.14, 0.27), uNight);
  return c * (shade + warm * lit);
}

void main() {
  vec2 pix = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uDpr;
  vec2 mid = uRes / uDpr * 0.5;
  vec2 p = uCam.xy + (pix - mid) / uCam.z;

  // The bank of cloud, and the hole in it. It opens from the middle, and its
  // billows spread outward past the camera as it comes down through them.
  float bank = 0.0, hole = 0.0, puff = 0.0;
  if (uReveal > 0.0) {
    vec2 v = (pix - mid) / mid.y;
    float near = 1.0 - uReveal;
    float n1 = fbm(v * mix(0.55, 2.1, near) + vec2(3.1, uTime * 0.03), 5);
    float n2 = fbm(v * mix(0.9, 5.2, near) + vec2(9.0 - uTime * 0.05, n1 * 1.4), 5);
    float n = n1 * 0.6 + n2 * 0.4;
    puff = n2;
    float out_ = length(v) / length(mid / mid.y);
    float field = n * 1.5 - 0.2 + (1.0 - out_) * 0.42;
    float th = mix(1.3, -0.62, uReveal);
    hole = smoothstep(th, th + 0.42, field);
    // Only ever onto the page itself, with a soft uneven edge to it.
    vec2 d = abs(pix - mid - uPage.xy) - uPage.zw;
    float edge = -(length(max(d, 0.0)) + min(max(d.x, d.y), 0.0));
    float soft = 190.0 * smoothstep(0.0, 0.3, near);
    hole *= smoothstep(0.0, soft + 1.0, edge + 1.0 - (n - 0.2) * soft * 0.9 * near);
    if (uReveal > 0.999) hole = 1.0;
    bank = smoothstep(th - 0.62, th - 0.02, field) * smoothstep(0.0, 0.16, uReveal);
    bank = max(bank, smoothstep(0.02, 0.5, uReveal) * 0.9);
    if (hole > 0.997) { outColor = vec4(0.0); return; }
  }

  // Which island could be under this pixel, and where the ray meets it: the
  // land leans up the screen by its height.
  int k = 0;
  float best = 1e9;
  for (int i = 0; i < 3; i++) {
    vec2 q = (p + vec2(0.0, TOP * LEAN * 0.3 * uUnit) - uIsle[i]) / uRad;
    float d = dot(q, q);
    if (d < best) { best = d; k = i; }
  }
  vec4 sea = tile(k, p);
  // Shallows run on from one island to the next.
  for (int i = 0; i < 3; i++) if (i != k) sea.g = max(sea.g, min(tile(i, p).g, 0.0));
  bool hit = false;
  float z = 0.0, side = 0.0;
  vec2 at = p;
  vec2 lean = vec2(0.0, LEAN * uUnit);
  // Nothing to look for behind solid cloud.
  if (bank > 0.985) best = 9.0;
  if (best < 4.0) {
    float was = TOP;
    const int STEPS = 64;
    for (int i = 0; i < STEPS; i++) {
      float s = float(i + 1) / float(STEPS);
      z = TOP * (1.0 - s);
      vec2 q = p + lean * z;
      if (z <= 0.0015) { hit = sea.g > 0.0; z = height(k, p); at = p; hit = tile(k, p).g > 0.0; break; }
      if (height(k, q) >= z) {
        float a = z, b = was;
        for (int j = 0; j < 5; j++) { float m = (a + b) * 0.5; if (height(k, p + lean * m) >= m) a = m; else b = m; }
        z = a; at = p + lean * a; hit = true;
        break;
      }
      was = z;
    }
  }

  // The sea: deep water to a lit shelf, with slow foam at the shore.
  vec2 w = p / uUnit;
  float shelf = smoothstep(-0.45, 0.0, sea.g);
  vec3 deep = mix(vec3(0.22, 0.43, 0.55), vec3(0.03, 0.05, 0.10), uNight);
  vec3 shallow = mix(vec3(0.58, 0.80, 0.79), vec3(0.085, 0.17, 0.25), uNight);
  vec3 c = mix(deep, shallow, shelf * shelf);
  float swell = fbm(w * 5.0 + vec2(uTime * 0.05, uTime * 0.03), 4);
  c *= 0.93 + 0.14 * swell;
  c += mix(0.05, 0.02, uNight) * smoothstep(0.62, 0.8, fbm(w * 17.0 - uTime * 0.09, 3));
  float surf = fract(sea.g * 13.0 + uTime * 0.11);
  c = mix(c, vec3(1.0), smoothstep(-0.14, -0.005, sea.g) * smoothstep(0.84, 1.0, surf) * smoothstep(0.35, 0.6, swell) * mix(0.5, 0.14, uNight));

  vec3 sun = normalize(mix(vec3(-0.62, -0.38, 0.62), vec3(0.5, -0.45, 0.72), uNight));
  // Shade cast across land and water alike.
  float shadow = 1.0;
  if (best < 4.0) {
    for (int i = 1; i <= 16; i++) {
      float s = float(i) * 0.034 * (0.6 + float(i) * 0.05);
      float over = height(k, at + sun.xy * s * uUnit) - (hit ? z : 0.0) - s * sun.z * 0.9 - 0.006;
      shadow = min(shadow, 1.0 - clamp(over * 26.0, 0.0, 1.0));
    }
  }

  if (hit) {
    vec4 t = tile(k, at);
    float e = max(1.5 / (uCam.z * uDpr), uUnit * 0.004);
    float h = height(k, at);
    vec2 g = vec2(height(k, at + vec2(e, 0.0)) - height(k, at - vec2(e, 0.0)), height(k, at + vec2(0.0, e)) - height(k, at - vec2(0.0, e))) / (2.0 * e) * uUnit;
    vec3 n = normalize(vec3(-g * (k == 2 ? 0.8 : 0.25), 1.0));
    // Met below the top: this is a wall facing the viewer.
    side = h - z > 0.012 ? 1.0 : 0.0;
    float lit = max(dot(n, sun), 0.0) * shadow;
    vec3 land_;
    if (k == 0) land_ = city(at, z, t, side, sun, (side > 0.5 ? 0.4 : sun.z) * shadow);
    else if (k == 1) land_ = sheets(at, t, side, shadow * (side > 0.5 ? 0.6 : 1.0)) * mix(1.0, 0.9, uNight);
    else land_ = mountain(at, t, n, lit * 1.15);
    vec3 beach = k == 0 ? mix(vec3(0.26, 0.25, 0.32), vec3(0.12, 0.115, 0.16), uNight) : mix(vec3(0.94, 0.87, 0.72), vec3(0.25, 0.24, 0.27), uNight);
    land_ = mix(beach * (0.65 + 0.35 * shadow), land_, smoothstep(0.015, 0.06, t.g));
    c = land_;
  } else {
    c *= 0.66 + 0.34 * shadow;
  }

  // Two decks of cloud, the upper one moving faster under the camera, each
  // with its shade on what is below.
  if (uCloud > 0.01) {
    vec2 view = (pix - mid) / uCam.z;
    vec2 a = (uCam.xy * 1.12 + view * 0.88) / uUnit, b = (uCam.xy * 1.5 + view * 0.62) / uUnit;
    float lo = smoothstep(0.50, 0.80, fbm(a * 0.95 + vec2(uTime * 0.012, 3.0), 6));
    float hi = smoothstep(0.54, 0.86, fbm(b * 1.5 + vec2(11.0 - uTime * 0.02, 8.0), 6));
    vec3 white = mix(vec3(1.0, 0.985, 0.96), vec3(0.30, 0.33, 0.45), uNight);
    c = mix(c, white * (0.86 + 0.14 * lo), lo * 0.85 * uCloud);
    c = mix(c, white, hi * 0.6 * uCloud);
  }

  vec2 v = (pix - mid) / mid;
  c *= 1.0 - 0.24 * smoothstep(0.5, 1.6, length(v));
  if (bank > 0.0) {
    vec3 white = mix(vec3(0.985, 0.98, 0.965), vec3(0.20, 0.215, 0.30), uNight);
    c = mix(c, white * (0.83 + 0.27 * puff), bank);
  }
  c = clamp(c + (hash(pix) - 0.5) / 255.0, 0.0, 1.0);
  outColor = vec4(c, 1.0) * (1.0 - hole);
}`;

export type WorldMap = ReturnType<typeof createWorldMap>;

const TILE = 640;

export function createWorldMap(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext("webgl2", { antialias: false, alpha: true, premultipliedAlpha: true, powerPreference: "high-performance", failIfMajorPerformanceCaveat: true });
  if (!gl) return null;
  const parallel = gl.getExtension("KHR_parallel_shader_compile");
  // Finer steps of height where the GPU can write them.
  const fine = !!gl.getExtension("EXT_color_buffer_float") || !!gl.getExtension("EXT_color_buffer_half_float");
  const build = (source: string) => {
    const program = gl.createProgram();
    ([[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, source]] as const).forEach(([type, text]) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, text);
      gl.compileShader(s);
      gl.attachShader(program, s);
    });
    // Linked in the background where the browser can: nothing asks after it
    // until the first draw.
    gl.linkProgram(program);
    return program;
  };
  const bake = build(BAKE);
  const main = build(FRAG);
  const vao = gl.createVertexArray();
  const texture = gl.createTexture();
  const target = gl.createFramebuffer();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, fine ? gl.RGBA16F : gl.RGBA8, TILE * 3, TILE, 0, gl.RGBA, fine ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, target);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  let at: Record<string, WebGLUniformLocation | null> | null = null;
  let failed = false;
  let baked = "";
  const began = performance.now();
  const prepare = () => {
    for (const p of [bake, main]) {
      if (gl.getProgramParameter(p, gl.LINK_STATUS)) continue;
      if (!gl.isContextLost()) console.warn("world map: shader failed", gl.getProgramInfoLog(p), gl.getAttachedShaders(p)?.map((s) => gl.getShaderInfoLog(s)).join("\n"));
      failed = true;
      return;
    }
    at = Object.fromEntries(
      ["uMap", "uRes", "uDpr", "uCam", "uIsle", "uRad", "uTime", "uNight", "uCloud", "uUnit", "uPage", "uReveal"].map((n) => [n, gl.getUniformLocation(main, n)]),
    );
  };
  const survey = (l: Layout) => {
    const unit = Math.min(l.rx, l.ry);
    const key = `${(l.rx / unit).toFixed(3)},${(l.ry / unit).toFixed(3)}`;
    if (key === baked) return;
    baked = key;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.viewport(0, 0, TILE * 3, TILE);
    gl.useProgram(bake);
    gl.uniform2f(gl.getUniformLocation(bake, "uAspect"), l.rx / unit, l.ry / unit);
    gl.uniform1f(gl.getUniformLocation(bake, "uSize"), TILE);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  };

  return {
    /** Compiled, so that a flight can start without waiting on it. */
    ready() {
      if (failed || gl.isContextLost()) return false;
      return !!at || !parallel || [bake, main].every((p) => gl.getProgramParameter(p, parallel.COMPLETION_STATUS_KHR));
    },
    draw(l: Layout, cam: Camera, night: boolean) {
      if (failed || gl.isContextLost()) return;
      if (!at) prepare();
      if (!at) return;
      gl.bindVertexArray(vao);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      survey(l);
      // Every pixel walks its own ray, so no more of them than it needs.
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5, Math.sqrt(1.3e6 / (l.w * l.h)));
      const w = Math.round(l.w * dpr);
      const h = Math.round(l.h * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, w, h);
      gl.useProgram(main);
      gl.uniform1i(at.uMap, 0);
      gl.uniform2f(at.uRes, w, h);
      gl.uniform1f(at.uDpr, w / l.w);
      gl.uniform3f(at.uCam, cam.x, cam.y, cam.s);
      gl.uniform2fv(at.uIsle, MODES.flatMap((m) => [l.spot[m].x, l.spot[m].y]));
      gl.uniform2f(at.uRad, l.rx, l.ry);
      gl.uniform1f(at.uUnit, Math.min(l.rx, l.ry));
      gl.uniform1f(at.uTime, (performance.now() - began) / 1000);
      gl.uniform1f(at.uNight, night ? 1 : 0);
      gl.uniform1f(at.uCloud, cloudAt(cam));
      const page = pageAt(l, cam, nearest(l, cam));
      gl.uniform4f(at.uPage, page.x, page.y, (l.w * page.k) / 2, (l.h * page.k) / 2);
      gl.uniform1f(at.uReveal, revealAt(cam));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}
