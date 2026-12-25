// The programs that draw the city, in WebGL2. Everything is a box: instances say where it stands, how large it is,
// how much its top narrows, and how it moves. What turns, blinks or falls is worked out here from the time; where the cars,
// people, trains, boats and birds are comes as a small texture (`poses`) from lib/city-life.mjs.
// The city is one phosphor, the page's accent colour (`ink`); only the town keeps colours of its own. The letters in the
// sky, on the sea and on some walls are the names of the refs added last (plan.sky), in the site's 8x8 font.
// The sun or the moon lights it and casts one map of shadows for the whole city, drawn again only when the light has moved.
export const SKY_ROW = 32, SKY_ROWS = 128; // letters in a row of names, and rows
const CELL = 32; // pixels of a letter in the atlas, 16 letters by 6
const GLSL = `#version 300 es
precision highp float;
uniform mat4 vp; uniform vec3 eye, haze, ink; uniform vec2 mid; uniform float night, time;
// the radar over the middle of the city: how many turns ago its beam passed a place
float swept(vec2 at) { vec2 d = at - mid; return fract((time * 0.45 - atan(d.y, d.x)) / 6.28319); }
vec2 drift(float k) { return vec2(sin(time * 0.031 + k * 6.3) * 9.0, cos(time * 0.024 + k * 9.0) * 7.0); } // a cloud's, and that of all that falls from it
`;
// A wheel is a box too: only its sides are drawn full size, as a disc (spokes), and the tread between them keeps inside that disc.
const WHEEL = `
vec3 tread(vec3 p, float face) { return face < 0.5 || face > 2.5 ? vec3(0.5 + (p.xy - 0.5) * 0.7, p.z) : p; }
float rolled(vec2 at, vec2 way) { return dot(mod(at + 4.5, 9.0) - 4.5, way) * 11.73; } // read off the place, so it needs no memory
`;
// face: 0 top, 1 and 2 the long sides, 3 front, 4 back. Only the clouds use it: they stand in the light, not under it.
const LIGHT = `
float shade(float face) { return face < 0.5 ? 1.0 : face < 1.5 ? 0.78 : face < 2.5 ? 0.7 : 0.54; }
`;
const PIXEL = `
uniform sampler2D glyphs, names; uniform highp sampler2DShadow shadows; uniform mat4 fromSun; uniform vec3 orb; uniform vec4 under; uniform float full;
uniform vec3 lampAt[2], lampTo[2]; uniform vec4 lamps; // the lamps of what the visitor steers: where, which way; the cosines of its edge and of its bright middle, how far it reaches, how strong
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
// a thing in the phosphor's light: its own colour only shades it
vec3 dusk(vec3 c) { float l = dot(c, vec3(0.35, 0.5, 0.15)); return mix(ink * pow(l, mix(1.4, 2.0, night)) * mix(1.0, 1.15, night), c * l, 0.22) * mix(1.0, 0.5, night); }
float letter(vec2 id, vec2 at, float lod) { // the letter of a cell, drawn at a place in it, y up
  float n = texelFetch(names, ivec2(int(mod(-id.y, ${SKY_ROW}.0)), int(mod(id.x, ${SKY_ROWS}.0))), 0).r * 255.0;
  return textureLod(glyphs, (vec2(mod(n, 16.0), floor(n / 16.0)) + vec2(at.x, 1.0 - at.y)) / vec2(16.0, 6.0), clamp(lod, 0.0, 3.0)).r;
}
// Names down columns of cells. The letters stand still and a light falls through them: x is its trail, y its head.
vec2 rain(vec2 p, float seed, float lod) {
  vec2 id = floor(p); float a = hash(vec2(id.x, seed)), b = hash(vec2(id.x, seed + 7.0)), way = 30.0 + 34.0 * a;
  float u = fract((id.y + time * (4.0 + 8.0 * b)) / way + a * 31.0 + b);
  return step(0.3, hash(vec2(id.x, seed + 3.0))) * letter(vec2(id.x * 7.0 + seed, id.y), fract(p), lod) * vec2(pow(1.0 - u, 3.0), step(u * way, 1.0));
}
float dots(vec2 p) { p = floor(p); return fract(p.x * 0.5 + p.y * p.y * 0.75); }
vec3 far(vec3 c, vec3 at) { // clear from high up, misty down in the streets
  float low = smoothstep(0.0, 24.0, eye.y); return mix(c, haze, smoothstep(mix(6.0, 190.0 + eye.y * 1.4, low), mix(230.0, 900.0 + eye.y * 3.0, low), distance(at, eye)) * mix(0.92, 1.0, low));
}
// How much light falls on a place, 0.5 in the shade. Every face is flat, so the way it looks comes from the positions
// around it, in steps that swallow their noise. "under" is what the visitor steers: where it is, how wide and how high.
float lit(vec3 at) {
  vec3 n = normalize(cross(dFdx(at), dFdy(at))); n = normalize(floor(n * sign(dot(n, eye - at)) * 5.0 + 0.5));
  vec3 q = (fromSun * vec4(at + n * 0.13, 1.0)).xyz * 0.5 + 0.5; vec2 d = 0.8 / vec2(textureSize(shadows, 0)); float open = 0.0;
  for (int i = 0; i < 4; i++) open += texture(shadows, q + vec3(d * vec2(i < 2 ? -1.0 : 1.0, i % 2 == 0 ? -1.0 : 1.0), 0.0));
  float high = under.w - at.y, wide = under.z * (1.0 + high * 0.05), spot = high < 0.0 ? 0.0 : smoothstep(wide, wide * 0.35, distance(at.xz, under.xy)) * 0.8 / (1.0 + high * 0.09) * step(0.5, n.y);
  float torch = 0.0; if (lamps.w > 0.0) for (int i = 0; i < 2; i++) { vec3 to = at - lampAt[i]; float away = max(length(to), 0.01); to /= away; torch += smoothstep(lamps.x, lamps.y, dot(to, lampTo[i])) * (0.3 + 0.7 * max(0.0, -dot(n, to))) * exp(-away / lamps.z); }
  return (0.58 + 0.15 * n.z - 0.05 * n.x - 0.09 * max(n.y, 0.0) + 0.52 * min(1.0, 1.4 * max(0.0, dot(n, orb))) * mix(1.0, open * 0.25, full)) * (1.0 - spot) + torch * lamps.w;
}
// a wheel: q from its middle in radii, and how far it has turned. Five spokes.
vec3 spokes(vec3 c, vec2 q, float turn) {
  float r = length(q), soft = fwidth(r); if (r > 1.0) discard;
  float spoke = smoothstep(-0.1, 0.5, cos(5.0 * (atan(q.y, q.x + 1e-4) + turn))), metal = smoothstep(0.7 + soft, 0.7, r) * max(max(spoke, smoothstep(0.24 + soft, 0.24, r)), smoothstep(0.58, 0.58 + soft, r));
  return mix(c, vec3(0.6, 0.66, 0.86), mix(0.35 * step(r, 0.7), metal, clamp(1.5 - soft * 4.0, 0.0, 1.0)));
}
// the ground floor: a door, and a window on each side of it. "high" is where the wall ends.
vec3 shop(vec3 wall, vec2 at, float seed, float lit, float high) {
  float top = min(0.34, high * 0.62), u = at.x - 0.5 - (fract(seed * 0.37) - 0.5) * 0.3, soft = fwidth(at.x) + fwidth(at.y), door = step(abs(u), 0.07) * step(at.y, top);
  float pane = step(abs(abs(u) - 0.25), 0.11) * step(abs(at.y - top * 0.62), top * 0.36) * step(0.012, abs(abs(u) - 0.25)), frame = step(abs(u), 0.085) * step(at.y, top + 0.018) - door;
  vec3 c = mix(mix(mix(wall * 0.8, ink * (0.1 + 0.5 * lit), pane), wall * 0.25, door), ink * (0.25 + 0.5 * lit), frame);
  return mix(wall + ink * lit * 0.12, c, clamp(1.6 - soft * 24.0, 0.0, 1.0));
}
// a wall with windows: u across it, y up. In a lit wall about half of them are lit.
vec3 panes(vec3 wall, vec2 at, float seed, float lit) {
  vec2 g = (at - vec2(0.5, 0.56)) * 3.6 + vec2(1.5, 0.0), id = floor(g), wide = fwidth(g), q = abs(fract(g) - 0.5); float size = max(wide.x, wide.y), r = hash(id + seed);
  float near = clamp(1.35 - size * 1.5, 0.0, 1.0), pane = smoothstep(0.29 + wide.x, 0.29, q.x) * smoothstep(0.34 + wide.y, 0.34, q.y), on = lit * step(0.5, r) * (r * 1.3 - 0.35);
  return mix(wall + ink * lit * (0.04 + 0.16 * hash(vec2(floor(id.y / 3.0), seed))), mix(wall, mix(wall * 0.3, mix(ink, vec3(1.0), 0.25), on), pane), near); // too far to see them: only the light
}
// a wall whose windows are letters, with a light that runs down them
vec3 windows(vec3 wall, vec2 at, float seed, float lit, float high) {
  if (high > 0.0 && at.y < 0.56) return shop(wall, at, seed, lit, high);
  vec2 g = (at - vec2(0.0, high > 0.0 ? 0.56 : -0.139)) * 3.6 + vec2(0.5, 0.0), id = floor(g), wide = fwidth(g); float size = max(wide.x, wide.y), r = hash(vec2(id.x, seed));
  float near = clamp(1.35 - size * 1.5, 0.0, 1.0), run = pow(1.0 - fract((id.y + time * (1.5 + 3.0 * r)) / 17.0 + r * 9.0), 2.5);
  float mark = letter(vec2(id.x + seed, id.y), fract(g), log2(size * ${CELL}.0));
  vec3 pane = wall * 0.8 + mark * mix(ink * 0.16, mix(ink, vec3(1.0), run * run * 0.6) * (0.3 + 1.0 * run), lit);
  return mix(wall + ink * lit * (0.05 + 0.2 * run), pane, near); // too far to read: only the light
}
out vec4 o;
`;

const BUILDINGS = [`
layout(location=0) in vec3 p; layout(location=1) in float face; layout(location=2) in float tier;
layout(location=3) in vec2 at; layout(location=4) in vec4 b; // height x 12, field, shape + 4 when lit + 8 when names run down it, seed
uniform vec3 pal[12]; uniform float grow, pick;
flat out vec3 c; flat out vec4 w; out vec2 wall; out vec3 world;
void main() {
  float up = clamp((grow - log2(float(gl_InstanceID) + 1.0)) * 1.4, 0.0, 1.0);
  float h = up * b.x / 12.0, shape = mod(b.z, 4.0), lit = mod(floor(b.z / 4.0), 2.0), seed = b.w / 255.0;
  float wide = 0.8 + 0.16 * fract(seed * 7.0), low = h; vec2 top = vec2(1.0); vec3 q = vec3(p.x - 0.5, p.y, p.z - 0.5);
  if (shape < 0.5) low = h * 0.6; else if (shape > 2.5) low = h * 0.55; else if (shape > 1.5) low = h * (0.45 + 0.25 * fract(seed * 3.0));
  float y0 = 0.0, y1 = low, size = wide;
  if (tier > 0.5) {
    y0 = low; y1 = h;
    if (shape < 0.5) { y1 = h + 0.3 * up; top = seed < 0.5 ? vec2(0.0, 1.0) : vec2(1.0, 0.0); }
    else if (shape < 1.5) { y1 = h + 0.22 * up; size = 0.34; q.x += 0.35 * (fract(seed * 5.0) - 0.5); }
    else if (shape < 2.5) size = wide * 0.62;
    else { y1 = h * 1.12; size = wide * 0.66; top = vec2(0.25); }
  }
  q.xz *= size * mix(vec2(1.0), top, p.y); q.y = mix(y0, y1, p.y);
  world = vec3(at.x + 0.5 + q.x, 0.3 + q.y, at.y + 0.5 + q.z);
  vec3 col = pal[int(b.y)] * (0.86 + 0.14 * fract(seed * 11.0));
  col = lit > 0.5 ? col : mix(col, vec3(dot(col, vec3(0.3, 0.5, 0.2))) * vec3(0.8, 0.85, 1.0), 0.55) * 0.8; // quiet for half a year: faded
  if (tier > 0.5 && shape < 0.5) col *= 0.72;
  c = col; wall = vec2((face < 2.5 ? q.x : q.z) * (face == 1.0 || face == 4.0 ? 1.0 : -1.0) + 0.5, q.y); // to the right, for who reads it
  w = vec4(b.w, lit + 2.0 * floor(b.z / 8.0) + 4.0 * float(float(gl_InstanceID) == pick), face < 0.5 || (tier > 0.5 && shape < 1.5) ? 0.0 : 1.0, low);
  gl_Position = up > 0.0 ? vp * vec4(world, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`, `flat in vec3 c; flat in vec4 w; in vec2 wall; in vec3 world; ${PIXEL}
void main() {
  float street = exp(-wall.y * 1.3); vec3 k = dusk(c * lit(world) * (1.0 - 0.4 * street)); // darker down between the houses
  if (w.z > 0.5) { float on = mod(w.y, 2.0); k = (mod(w.y, 4.0) > 1.5 || wall.y < 0.56 ? windows(k, wall, w.x, on, w.w) : panes(k, wall, w.x, on)) + ink * street * 0.05 * night; }
  k = far(k, world); if (w.y > 3.5) k = mix(k, mix(ink, vec3(1.0), 0.5), 0.6); o = vec4(k, 1.0); // the one under the pointer shines
}`];

// Where a craft or a walker is, where it heads, and its roll, nose and size. engine.js does the same sum for the lamps.
const POSE = `
uniform vec3 stand; uniform vec2 way; uniform vec3 tilt;
vec3 posed(vec3 q) {
  q *= tilt.z; vec2 r = vec2(cos(tilt.x), sin(tilt.x)), n = vec2(cos(tilt.y), sin(tilt.y));
  q.yz = vec2(q.y * r.x - q.z * r.y, q.z * r.x + q.y * r.y); q.xy = vec2(q.x * n.x - q.y * n.y, q.y * n.x + q.x * n.y);
  return stand + vec3(q.x * way.x - q.z * way.y, q.y, q.x * way.y + q.z * way.x);
}
`;
// Loose parts: the town, trees, cranes, rails. `act` is what a part does, see ACT below.
const PARTS = [`
layout(location=0) in vec3 p; layout(location=1) in float face;
layout(location=3) in vec3 at; layout(location=4) in vec3 off; layout(location=5) in vec3 size; layout(location=6) in vec4 turn; // top x, top z, yaw, glow
layout(location=7) in vec2 act; layout(location=8) in vec3 rgb;
uniform float grow, solid; flat out vec4 c; out vec3 world; out vec2 wall; flat out vec2 w; ${POSE}${WHEEL}
void main() {
  int a = int(act.x); vec3 P = a == 9 ? tread(p, face) : p;
  vec3 q = vec3((P.x - 0.5) * size.x * mix(1.0, turn.x, P.y), P.y * size.y, (P.z - 0.5) * size.z * mix(1.0, turn.y, P.y)), o2 = off;
  float yaw = turn.z, swing = 0.0, glow = turn.w, t = time, k = act.y;
  if (solid > 0.5 && a > 0 && a != 3 && a != 7) q *= 0.0; // what moves casts no shadow
  if (a == 8) swing = t * 27.0;
  if (a == 1) swing = k + sin(t * 0.22 + k * 3.0) * 1.5;
  if (a == 2) { float s = fract(t * 0.09 + k); q *= (0.4 + s * 1.5) * smoothstep(1.0, 0.75, s); o2.y += s * 7.0; o2.x += s * s * 3.0; }
  if (a == 3) glow *= 0.35 + 0.65 * pow(0.5 + 0.5 * sin(t * 2.4 + k * 6.3), 2.0);
  if (a == 7) glow *= 0.22 + 1.1 * exp(-swept(at.xz) * 7.0);
  if (a == 4) o2 += vec3(sin(t * 0.7 + k * 6.3) * 0.8, sin(t * 1.1 + k * 9.0) * 0.45, cos(t * 0.5 + k * 4.0) * 0.4);
  float cy = cos(yaw), sy = sin(yaw), cs = cos(swing), ss = sin(swing);
  q = o2 + vec3(q.x * cy - q.z * sy, q.y, q.x * sy + q.z * cy); q.xz = vec2(q.x * cs - q.z * ss, q.x * ss + q.z * cs);
  world = posed(at + q * vec3(1.0, grow, 1.0)); wall = vec2((face < 2.5 ? (p.x - 0.5) * size.x : (p.z - 0.5) * size.z) * (face == 1.0 || face == 4.0 ? 1.0 : -1.0), p.y * size.y);
  c = vec4(rgb, glow); w = vec2(k * 255.0, glow < 0.0 && face > 0.5 ? 1.0 : 0.0); gl_Position = vp * vec4(world, 1.0);
  if (a == 9) { wall = p.xy * 2.0 - 1.0; w = vec2(rolled(stand.xz, way), face > 0.5 && face < 2.5 ? 2.0 : 0.0); }
}`, `flat in vec4 c; in vec3 world; in vec2 wall; flat in vec2 w; ${PIXEL}
void main() {
  float l = lit(world); vec3 b = (w.y > 1.5 ? spokes(c.rgb, wall, w.x) : c.rgb) * l, k = mix(dusk(b), b * 1.25, clamp(c.a, 0.0, 1.0)); if (w.y == 1.0) k = windows(k, wall, w.x, 1.0, 0.0); o = vec4(far(k, world), 1.0);
}`];

// The boxes of all that lives. Where each body is and what it does stands in `poses`, see write() in lib/city-life.mjs.
export const PART = { plain: 0, legR: 1, legL: 2, wing: 3, car: 4, roof: 5, lamp: 6, brake: 7, person: 8, wheel: 9 };
const MOVERS = [`
layout(location=0) in vec3 p; layout(location=1) in float face;
layout(location=3) in vec4 who; layout(location=4) in vec4 size; // the body, how far ahead of its middle and right of it, PART; base height last
layout(location=5) in vec3 rgb; layout(location=6) in vec3 top; // top x, top z, glow
uniform highp sampler2D poses; uniform float grow, beam; flat out vec4 c; flat out vec4 does; flat out vec3 wide; out vec3 world; out vec3 at; ${WHEEL}
void main() {
  int i = int(who.x) * 2, part = int(who.w); vec4 A = texelFetch(poses, ivec2(i % 128, i / 128), 0), B = texelFetch(poses, ivec2(i % 128 + 1, i / 128), 0);
  vec3 P = part == 9 ? tread(p, face) : p;
  vec3 q = vec3((P.x - 0.5) * size.x * mix(1.0, top.x, P.y) + who.y, size.w + P.y * size.y, (P.z - 0.5) * size.z * mix(1.0, top.y, P.y) * mix(1.0, mix(0.55, 2.2, P.x), beam * step(float(part), 6.5)) + who.z);
  if (part == 1 || part == 2) q.x += (1.0 - p.y) * 0.05 * B.w * sin(A.w + float(part) * 3.14159); // a leg or an arm hangs and swings
  if (part == 3) q.y += abs(q.z) * sin(A.w) * 0.7;
  float cr = cos(B.z), sr = sin(B.z); q.yz = vec2(q.y * cr - q.z * sr, q.z * cr + q.y * sr);
  world = vec3(A.x + B.x * q.x - B.y * q.z, A.y + q.y, A.z + B.y * q.x + B.x * q.z); at = p; wide = vec3(size.xz, part == 9 ? rolled(A.xz, B.xy) : who.x * 0.37);
  bool gone = grow < 0.99 || (part == 1 || part == 2 || part == 8) && distance(eye.xz, A.xz) < 0.45 && eye.y < 1.6; // nobody stands in the visitor's eye
  // the ends of a train: white in front, red behind
  float lamp = max(top.z, 0.0) * step(2.5, face); vec3 col = rgb;
  if (part == 0 && lamp > 0.0 && top.z < 1.5) col = mix(col, face > 3.5 ? vec3(1.0, 0.16, 0.12) : vec3(1.0, 0.95, 0.75), night);
  c = vec4(col, top.z > 1.5 ? top.z - 1.0 : max(top.z, 0.0) * night * max(lamp, 0.35)); does = vec4(who.w, A.w, B.w, face);
  gl_Position = gone ? vec4(2.0, 2.0, 2.0, 1.0) : vp * vec4(world, 1.0);
}`, `flat in vec4 c; flat in vec4 does; flat in vec3 wide; in vec3 world; in vec3 at; uniform float beam; ${PIXEL}
void main() {
  int part = int(does.x), on = int(does.z); // on: 1 brakes, 2 wants to turn left, 4 right
  if (beam > 0.5) { // light on the road: before a car, and red behind one that brakes
    float off = at.z * 2.0 - 1.0, side = 1.0 - off * off, u = part == 6 ? at.x : 1.0 - at.x;
    o = vec4(c.rgb * side * side * pow(1.0 - u, 1.6) * smoothstep(0.0, 0.12, u) * smoothstep(0.6, 0.95, night) * (part == 6 ? 0.5 : float(on & 1)), 1.0); return;
  }
  float l = lit(world); vec3 paint = part == 9 && does.w > 0.5 && does.w < 2.5 ? spokes(c.rgb, at.xy * 2.0 - 1.0, wide.z) : c.rgb, k = mix(dusk(paint * l), paint * max(l, night), clamp(c.a, 0.0, 1.0));
  if (part == 4 && does.w > 0.5) { // the lamps of a car: two round ones in front, two red ones behind, and the signals at its corners
    bool front = does.w == 3.0, back = does.w == 4.0; float x = (at.x - 0.5) * wide.x, y = at.y * 0.14 - 0.075, z = (at.z - 0.5) * wide.y, soft = 0.004 + fwidth(z) + fwidth(y);
    if (front) { float r = length(vec2(abs(z) - 0.13, y)); k = mix(k, vec3(0.02), smoothstep(0.052 + soft, 0.052, r)); k = mix(k, vec3(1.0, 0.98, 0.88) * mix(0.75, 1.0, night), smoothstep(0.04 + soft, 0.04, r)); }
    if (back) k = mix(k, vec3(1.0, 0.13, 0.12) * ((on & 1) == 1 ? 1.0 : mix(0.3, 0.45, night)), smoothstep(soft, 0.0, max(abs(abs(z) - 0.14) - 0.042, abs(y) - 0.02)));
    bool right = front || back ? z > 0.0 : does.w == 1.0; float edge = front || back ? abs(abs(z) - 0.2) - 0.012 : abs(abs(x) - 0.445) - 0.02;
    if ((on & (right ? 4 : 2)) != 0) k = mix(k, vec3(1.0, 0.62, 0.1), smoothstep(soft, 0.0, max(edge, abs(y) - 0.022)) * step(0.45, fract(time * 1.7 + wide.z)));
  }
  if (part == 5 && does.w < 0.5) { // on its roof a light for each of its neurons: GO and HALT behind, LEFT, AHEAD and RIGHT in front
    vec2 q = (at.xz - 0.5) * wide.xy; int n = int(does.y);
    for (int j = 0; j < 5; j++) { float r = distance(q, j < 2 ? vec2(-0.07, float(j) * 0.1 - 0.05) : vec2(0.07, float(j - 3) * 0.09)), s = float((n >> (4 * j)) & 15) / 15.0; k = mix(k, mix(vec3(0.02), mix(ink, vec3(1.0), 0.6), s), smoothstep(0.034, 0.026, r)); }
  }
  o = vec4(far(k, world), 1.0);
}`];

// Light in the air: a soft beam that starts at `a` and fades on its way to `b`, always turned to the eye, or a patch on the ground.
const BEAMS = [`
layout(location=0) in vec3 p; layout(location=3) in vec3 a; layout(location=4) in vec3 b;
layout(location=5) in vec4 how; layout(location=6) in vec4 rgb; // half its width at a and at b, how bright, its phase; colour and act
uniform float grow, reach; out vec3 world; out vec3 at; flat out vec3 c; ${POSE}
void main() {
  float wide = how.y, bright = how.z * grow * (0.35 + 0.65 * night), k = how.w; int act = int(rgb.w); vec2 q = vec2(p.x, p.z * 2.0 - 1.0);
  if (act == 3) bright *= 0.35 + 0.65 * pow(0.5 + 0.5 * sin(time * 2.4 + k * 6.3), 2.0);
  if (act == 7) bright *= 0.22 + 1.1 * exp(-swept(a.xz) * 7.0);
  if (wide < 0.0) { q.x = q.x * 2.0 - 1.0; world = posed(a + vec3(q.x * how.x, 0.0, -q.y * wide)); at = vec3(q, -1.0); } // a patch: how.x by -how.y
  else {
    vec3 A = posed(a), B = posed(a + (b - a) * reach), to = normalize(B - A), m = mix(A, B, q.x), over = cross(to, normalize(eye - m)); float half_ = mix(how.x, mix(how.x, wide, reach), q.x);
    bright *= smoothstep(0.03, 0.35, length(over)); world = m + normalize(over + vec3(1e-5)) * half_ * q.y; at = vec3(q.x, q.y * half_, half_);
  }
  c = rgb.rgb * bright; gl_Position = vp * vec4(world, 1.0);
}`, `in vec3 world; in vec3 at; flat in vec3 c; ${PIXEL}
void main() {
  float u = at.z < 0.0 ? min(1.0, length(at.xy)) : at.y / at.z, k = (1.0 - u * u) * (1.0 - u * u) * smoothstep(0.1, 0.8, distance(world, eye));
  o = vec4(c * k * (at.z < 0.0 ? 1.0 : pow(1.0 - at.x, 1.25)), 1.0);
}`];

// A city block's ground: street, kerb and yard are read off the position on the lattice, so blocks join without a seam.
const GROUND = [`
layout(location=0) in vec3 p; layout(location=1) in float face; layout(location=3) in vec3 at; // which block and its field; a bridge: from which crossing, and 20 or, along z, 40 and its length
uniform float spread, rim; out vec3 world; flat out float k; flat out vec4 span;
void main() {
  float m = 1.0 + rim * 1.5, low = -0.02; vec2 a = at.xy * 9.0 - m, b = at.xy * 9.0 + 9.0 + m; k = at.z; span = vec4(at.xy * 9.0, 0.0, 0.0);
  if (k > 19.0) { span.w = step(39.0, k); span.z = (k - 20.0 - 20.0 * span.w) * 9.0; low = 0.16; vec2 from = vec2(1.0, -1.0), to = vec2(span.z - 1.0, 1.0); a = span.xy + (span.w > 0.5 ? from.yx : from); b = span.xy + (span.w > 0.5 ? to.yx : to); }
  world = vec3(mix(a.x, b.x, p.x), mix(low, rim > 0.5 ? 0.14 : 0.28, p.y), mix(a.y, b.y, p.z));
  gl_Position = distance((a + b) * 0.5, mid) < spread && !(rim > 0.5 && k > 19.0) ? vp * vec4(world, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`, `in vec3 world; flat in float k; flat in vec4 span; uniform float rim; ${PIXEL}
void main() {
  vec3 c = vec3(0.96, 0.87, 0.66); float lamp = 0.0; // the shore
  if (rim < 0.5) {
    vec2 m = mod(world.xz + 4.5, 9.0) - 4.5, d = abs(m), soft = fwidth(world.xz); float near = min(d.x, d.y), end = max(d.x, d.y), wide = max(soft.x, soft.y), fine = clamp(1.3 - wide * 14.0, 0.0, 1.0);
    bool south = d.x < d.y; if (span.z > 0.0) { south = span.w > 0.5; vec2 q = world.xz - span.xy; if (south) q = q.yx; near = abs(q.y); end = min(q.x, span.z - q.x); }
    vec3 yard = k > 11.5 ? vec3(0.8, 0.84, 0.96) : vec3(0.2, 0.6, 0.38);
    c = near < 0.8 ? vec3(0.13, 0.17, 0.4) * mix(1.7, 1.0, night) : near < 1.02 ? vec3(0.62, 0.68, 0.9) : yard;
    vec2 run = south ? world.zx : world.xz; float dash = step(near, 0.04) * step(0.5, fract(run.x * 0.7)) * step(1.9, end);
    dash += step(near, 0.74) * (step(abs(end - 1.3), 0.2) * step(0.5, fract((south ? m.x : m.y) * 3.3)) + step(abs(end - 1.66), 0.03)); // where people cross
    float grain = hash(floor(world.xz * 24.0)) - 0.5; vec2 slab = abs(fract(vec2(run.x * 4.5, (near - 0.8) * 9.1)) - 0.5); // seen from close by
    c *= 1.0 + fine * (near < 0.8 ? grain * 0.4 : near < 1.02 ? (near < 0.825 ? 0.35 : -0.35 * step(0.46, max(slab.x, slab.y)) + grain * 0.1) : grain * 0.6);
    c = mix(c, vec3(0.85, 0.88, 1.0) * (1.0 + grain * 0.3 * fine), dash * clamp(1.0 - wide * 5.0, 0.0, 1.0));
    vec2 l = vec2(abs(fract(run.x / 4.5) - 0.5) * 4.5, near - 0.68); lamp = near < 1.6 ? exp(-dot(l, l) * 2.4) : 0.0; // one each half block, on both pavements
  }
  o = vec4(far(dusk(c * lit(world)) + mix(ink, vec3(1.0), 0.15) * lamp * smoothstep(0.5, 0.95, night) * 0.5, world), 1.0);
}`];

const AIR = `
uniform float sharp; // pixels a radian takes
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f *= f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y); }
uniform vec3 sun, moon; uniform float phase;
// where a direction falls on a disc in the sky, in radii and in coarse steps like the letters
vec2 disc(vec3 d, vec3 to, float r) { vec3 side = normalize(cross(to, vec3(0, 1, 0))); vec2 q = dot(d, to) > 0.0 ? vec2(dot(d, side), dot(d, cross(side, to))) / r : vec2(99.0); return (floor(q * 9.0) + 0.5) / 9.0; }
const vec3 SEAS[9] = vec3[9](vec3(-0.3, 0.48, 0.32), vec3(0.24, 0.42, 0.21), vec3(0.42, 0.13, 0.24), vec3(-0.62, 0.12, 0.27), vec3(0.72, 0.29, 0.12), vec3(-0.22, -0.32, 0.2), vec3(0.66, -0.08, 0.16), vec3(0.45, -0.22, 0.11), vec3(-0.52, -0.38, 0.12)); // the dark plains of the moon, where they are
vec3 lights(vec3 d) {
  vec2 s = disc(d, sun, 0.052), m = disc(d, moon, 0.046); float a = length(s), b = length(m), ray = atan(s.y, s.x) / 6.28319 * 12.0;
  float day = step(a, 1.0) + 0.7 * step(1.25, a) * step(a, 1.75 + 0.2 * sin(time * 1.3)) * step(abs(fract(ray) - 0.5), 0.17);
  float turn = cos(6.28319 * phase), rim = sqrt(max(0.0, 1.0 - m.y * m.y)), full = step(b, 1.0) * (phase < 0.5 ? step(turn * rim, m.x) : step(m.x, -turn * rim));
  float sea = 0.0; for (int i = 0; i < 9; i++) sea = max(sea, step(distance(m, SEAS[i].xy), SEAS[i].z));
  return mix(ink, vec3(1.0), 0.72) * (day + full * (1.0 - 0.45 * sea)) + ink * (0.06 * step(b, 1.0) + 0.5 * exp(-a * 0.9) + 0.32 * exp(-b * 1.1));
}
// what one sees in a direction: haze, clouds in a few shades like an old screen has them, and names that fall
vec3 sky(vec3 d, bool clouds) {
  float run = max(length(d.xz), 0.001), up = d.y / run, turn = atan(d.x, -d.z) / 6.28319, off = smoothstep(0.0, 0.12, up);
  vec3 c = haze * mix(1.0, 0.22, smoothstep(0.0, 0.5, up)), shine = lights(d);
  if (clouds) {
    vec2 q = d.xz / (d.y + 0.09 * run) * 0.9 + time * vec2(0.012, 0.02); float n = 0.0, k = 0.52, s = 1.0;
    for (int i = 0; i < 5; i++) { n += k * noise(q * s + float(i) * 17.0); k *= 0.5; s *= 2.1; }
    float body = smoothstep(0.42, 0.86, n), edge = smoothstep(0.36, 0.5, n) - smoothstep(0.5, 0.72, n), glow = pow(max(0.0, sin(time * 0.21) * sin(turn * 9.0 + time * 0.05)), 6.0);
    float v = (body * (0.3 + 1.1 * exp(-up * 3.2)) + edge * 0.35 + glow * body * 1.4) * off, grid = dots(gl_FragCoord.xy / 3.0) + 0.25 * dots(gl_FragCoord.xy / 6.0);
    c += ink * floor(v * 6.0 + grid * 0.8) / 6.0 * mix(0.3, 0.2, night); shine *= 1.0 - 0.75 * min(1.0, v);
  }
  c += shine;
  for (int i = 0; i < (clouds ? 3 : 1); i++) { // the far ones are small, slow and dim
    float n = i == 0 ? 230.0 : i == 1 ? 400.0 : 120.0; vec2 r = rain(vec2(turn * n, up * n / 6.28319), float(i) * 11.0 + 1.0, log2(${CELL}.0 * n / 6.28319 / sharp));
    c += (ink * r.x + mix(ink, vec3(1.0), 0.6) * r.y) * off * (i == 0 ? 0.5 : i == 1 ? 0.32 : 0.62);
  }
  return c;
}
`;

const SEA = [`
layout(location=0) in vec3 p; out vec3 world;
void main() { world = vec3(mid.x + (p.x * 2.0 - 1.0) * 1600.0, 0.0, mid.y + (p.z * 2.0 - 1.0) * 1600.0); gl_Position = vp * vec4(world, 1.0); }`, `in vec3 world; ${PIXEL} ${AIR}
float lanes(float f, float soft) { f = abs(f); return 1.0 - smoothstep(0.014, 0.014 + soft, min(f, abs(f - 0.13))); }
// from high up the sea is a circuit board: tiles of three lanes that always meet at their edges, and a chip here and there
float board(vec2 at) {
  vec2 g = at / 15.0, q = fract(g), c = abs(q - 0.5); float r = hash(floor(g) + 3.0), soft = max(fwidth(g.x), fwidth(g.y)) * 1.2, edge = max(c.x, c.y);
  if (r < 0.7) { if (r < 0.35) q.x = 1.0 - q.x; return lanes(abs(q.x - q.y) - 0.5, soft * 1.4); }
  float cross = max(lanes(q.x - 0.5, soft), lanes(q.y - 0.5, soft)); if (r < 0.86) return cross;
  return edge < 0.29 ? 0.35 + 0.65 * smoothstep(0.03, 0.0, abs(edge - 0.27)) : cross;
}
void main() {
  vec2 g = world.xz / 18.0, d = fwidth(g), l = abs(fract(g) - 0.5) / d; // the chart's grid
  float k = (1.0 - min(min(l.x, l.y), 1.0)) * clamp(1.0 - max(d.x, d.y) * 3.0, 0.0, 1.0);
  vec2 s = world.xz * vec2(0.5, 1.7), id = floor(s); float r = hash(id), wave = step(0.93, r) * step(0.35, abs(fract(s.x) - 0.5) + 0.36) * step(abs(fract(s.y) - 0.5), 0.13);
  wave *= max(0.0, sin(time * 0.9 + r * 400.0)) * clamp(1.0 - fwidth(s.y) * 1.2, 0.0, 1.0);
  vec3 to = normalize(world - eye); float graze = pow(1.0 - abs(to.y), 3.0); to.y = abs(to.y) + 0.004 * sin(world.z * 0.8 + time) * sin(world.x * 0.5 - time * 0.7);
  float high = smoothstep(55.0, 150.0, eye.y), age = swept(world.xz), r2 = distance(world.xz, mid), beam = exp(-age * 15.0) * smoothstep(520.0, 330.0, r2), ring = 1.0 - min(abs(fract(r2 / 55.0) - 0.5) / fwidth(r2 / 55.0), 1.0);
  float light = 0.022 + 0.07 * k * (1.0 - high) + 0.4 * wave * (1.0 - high) + beam * (0.09 + 0.3 * ring) + 0.35 * smoothstep(0.003, 0.0, age) * beam;
  if (high > 0.0) { float t = board(world.xz); light += high * t * (0.2 + 0.7 * beam + 0.9 * pow(fract((world.x + world.z * 0.7) * 0.011 - time * 0.13), 14.0)) * smoothstep(900.0, 300.0, r2); }
  o = vec4(far(ink * light + sky(to, false) * graze * 0.8, world), 1.0); // the names again, upside down
}`];

const SKY = [`layout(location=0) in vec3 p; uniform vec3 ahead, across, above; out vec3 to;
void main() { vec2 at = p.xz * 2.0 - 1.0; to = ahead + across * at.x + above * at.y; gl_Position = vec4(at, 0.99999, 1.0); }`,
  `in vec3 to; ${PIXEL} ${AIR}
void main() { o = vec4(sky(normalize(to), true), 1.0); }`];

// The same names, falling between the islands: tall strips that turn to the eye.
const FALL = [`
layout(location=0) in vec3 p; layout(location=3) in vec4 at; layout(location=4) in vec2 from; // x, z, width, seed; the cloud's height and drift
uniform float grow; out vec2 cell; out vec3 world; flat out float seed, top;
void main() {
  vec2 a = at.xy + drift(from.y), to = normalize(a - eye.xz), m = a + vec2(-to.y, to.x) * at.z * (p.x - 0.5); float y = p.z * from.x; top = from.x;
  world = vec3(m.x, y, m.y); cell = vec2(p.x * 0.998 + 0.001, y / at.z); seed = at.w; gl_Position = grow > 0.99 ? vp * vec4(world, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`, `in vec2 cell; in vec3 world; flat in float seed, top; ${PIXEL}
void main() {
  float away = distance(world, eye); vec2 r = rain(vec2(seed + cell.x, cell.y), 5.0, log2(fwidth(cell.y) * ${CELL}.0));
  o = vec4((ink * r.x + mix(ink, vec3(1.0), 0.6) * r.y) * smoothstep(30.0, 65.0, away) * (1.0 - smoothstep(150.0, 520.0, away)) * smoothstep(top + 1.0, top - 6.0, world.y) * 0.8 * (1.0 - 0.8 * smoothstep(70.0, 170.0, eye.y)), 1.0);
}`];

// The clouds: flat boxes with ragged edges, written over with the names they let fall. Seen from above they thin out.
const CLOUD = [`
layout(location=0) in vec3 p; layout(location=1) in float face;
layout(location=3) in vec4 at; layout(location=4) in vec3 off; layout(location=5) in vec3 size;
uniform float grow; out vec3 world; out vec2 wall; flat out vec2 k; ${LIGHT}
void main() {
  vec3 q = off + vec3((p.x - 0.5) * size.x, p.y * size.y, (p.z - 0.5) * size.z); world = at.xyz + q; world.xz += drift(at.w);
  wall = (face < 0.5 ? q.xz : face < 2.5 ? q.xy : q.zy) / 1.3 + at.w * 640.0; k = vec2(at.w, face < 0.5 && size.y < 0.0 ? 0.6 : shade(face));
  gl_Position = grow > 0.99 ? vp * vec4(world, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`, `in vec3 world; in vec2 wall; flat in vec2 k; ${PIXEL}
void main() {
  vec2 id = floor(wall); float away = distance(world, eye), size = max(fwidth(wall.x), fwidth(wall.y)), r = hash(vec2(id.x, k.x));
  float there = mix(0.95, 0.24, smoothstep(50.0, 130.0, eye.y)) * smoothstep(14.0, 45.0, away);
  if (hash(id + 2.0) < 0.14 || dots(gl_FragCoord.xy / 2.0) + 0.12 > there) discard;
  float run = pow(1.0 - fract((id.y + time * (1.0 + 2.0 * r)) / 13.0 + r * 9.0), 3.0), mark = letter(id, fract(wall), log2(size * ${CELL}.0)) * clamp(1.5 - size * 1.4, 0.0, 1.0);
  o = vec4(far(haze * 0.7 + ink * k.y * (0.17 + 0.07 * hash(id)) + mark * mix(ink, vec3(1.0), run * 0.5) * (0.2 + 0.8 * run) * k.y, world), 1.0);
}`];

// The letters over a door: each is a small board of its own.
const SIGN = [`
layout(location=0) in vec3 p; layout(location=3) in vec4 at; layout(location=4) in vec3 to; // where, how large; which way it reads, and the letter
out vec2 cell; out vec3 world; flat out float n;
void main() { world = at.xyz + vec3(to.x * p.x, 0.0, to.y * p.x) * at.w + vec3(0.0, p.z * at.w, 0.0); cell = p.xz; n = to.z; gl_Position = vp * vec4(world, 1.0); }`, `in vec2 cell; in vec3 world; flat in float n; ${PIXEL}
void main() {
  float lod = log2(max(fwidth(cell.x), fwidth(cell.y)) * ${CELL}.0), mark = textureLod(glyphs, (vec2(mod(n, 16.0), floor(n / 16.0)) + vec2(cell.x, 1.0 - cell.y)) / vec2(16.0, 6.0), clamp(lod, 0.0, 3.0)).r;
  o = vec4(far(ink * 0.03 + mix(ink, vec3(1.0), 0.25) * mark, world), 1.0);
}`];

/** What a loose part can do: swing like a crane's arm, rise like smoke, blink, hover, flash when the radar passes, or spin like a rotor. */
export const ACT = { swing: 1, rise: 2, blink: 3, hover: 4, echo: 7, spin: 8, wheel: 9 };

/** `rows` are the names, `size` the width of the map of shadows. */
export function makeGl(gl, rows, size) {
  const program = ([vertex, fragment]) => {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, GLSL + src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    const at = {}; // uniform locations, looked up once
    const u = (name) => (at[name] ??= gl.getUniformLocation(p, name));
    gl.useProgram(p); gl.uniform1i(u('glyphs'), 0); gl.uniform1i(u('names'), 1); gl.uniform1i(u('shadows'), 2); gl.uniform1i(u('poses'), 6); // lens.js has 3, 4 and 5
    return { use: () => gl.useProgram(p), u };
  };

  /* ---- the letters: an atlas of the 96 printable ones, and the names as numbers into it ---- */
  const texture = (unit, small, large) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, small); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, large); };
  const sheet = Object.assign(document.createElement('canvas'), { width: 16 * CELL, height: 6 * CELL }), pen = sheet.getContext('2d');
  pen.fillRect(0, 0, sheet.width, sheet.height); pen.fillStyle = '#fff'; pen.font = `${CELL}px Temple8, monospace`;
  const rise = pen.measureText('M').fontBoundingBoxAscent;
  for (let i = 0; i < 96; i++) pen.fillText(String.fromCharCode(32 + i), (i % 16) * CELL, Math.floor(i / 16) * CELL + rise);
  texture(0, gl.LINEAR_MIPMAP_LINEAR, gl.NEAREST); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sheet); gl.generateMipmap(gl.TEXTURE_2D);
  const text = Uint8Array.from({ length: SKY_ROW * SKY_ROWS }, (_, i) => (rows[Math.floor(i / SKY_ROW) % rows.length]?.charCodeAt(i % SKY_ROW) || 32) - 32);
  texture(1, gl.NEAREST, gl.NEAREST); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, SKY_ROW, SKY_ROWS, 0, gl.RED, gl.UNSIGNED_BYTE, text);

  /* ---- the map of shadows: how far the light reaches, seen from where it comes ---- */
  gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT16, size, size);
  for (const [k, v] of [[gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  const map = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, map); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, gl.getParameter(gl.TEXTURE_BINDING_2D), 0); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  const cast = (draw) => { gl.bindFramebuffer(gl.FRAMEBUFFER, map); gl.viewport(0, 0, size, size); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2); draw(); gl.disable(gl.POLYGON_OFFSET_FILL); gl.bindFramebuffer(gl.FRAMEBUFFER, null); };
  const bare = ([vertex]) => program([vertex, 'void main() {}']); // only how far away

  // one box with its underside, or two boxes for the buildings: position, face, tier
  const quad = (a, b, c, d, face, tier) => [a, b, c, a, c, d].flatMap((v) => [...v, face, tier]);
  const box = (tier) => [
    ...quad([0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0], 0, tier),
    ...quad([0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1], 1, tier), ...quad([1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0], 2, tier),
    ...quad([1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1], 3, tier), ...quad([0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0], 4, tier),
  ];
  const mesh = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, mesh);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([...box(0), ...quad([0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1], 0, 0), ...box(1)]), gl.STATIC_DRAW);

  /** A set of instances. `layout` lists [location, numbers, type, bytes from the start]; `set` replaces the data. */
  const instances = (stride, layout) => {
    const vao = gl.createVertexArray(), buffer = gl.createBuffer(); let count = 0;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh);
    for (const [loc, n, from] of [[0, 3, 0], [1, 1, 12], [2, 1, 16]]) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, 20, from); }
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    for (const [loc, n, type, from] of layout) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, type, false, stride, from); gl.vertexAttribDivisor(loc, 1); }
    return {
      set(data) { gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); count = data.byteLength / stride; return this; },
      part(from, data) { gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferSubData(gl.ARRAY_BUFFER, from, data); },
      draw(vertices = 36) { if (count) { gl.bindVertexArray(vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, vertices, count); } },
    };
  };
  const floats = (...sizes) => { let from = 0; const layout = sizes.map((n, i) => { const at = [3 + i, n, gl.FLOAT, from]; from += n * 4; return at; }); return instances(from, layout); };

  return {
    programs: { buildings: program(BUILDINGS), parts: program(PARTS), beams: program(BEAMS), movers: program(MOVERS), ground: program(GROUND), sea: program(SEA), sky: program(SKY), fall: program(FALL), cloud: program(CLOUD), sign: program(SIGN), castBuildings: bare(BUILDINGS), castParts: bare(PARTS) },
    cast, sheet,
    buildings: (data) => instances(8, [[3, 2, gl.UNSIGNED_SHORT, 0], [4, 4, gl.UNSIGNED_BYTE, 4]]).set(data),
    parts: (data) => floats(3, 3, 3, 4, 2, 3).set(data),
    beams: (data) => floats(3, 3, 4, 4).set(data),
    movers: (data) => floats(4, 4, 3, 3).set(data),
    /** The poses as a texture, 64 bodies in a row. Returns what sends them again. */
    poses(data) {
      const rows = data.length / 512; texture(6, gl.NEAREST, gl.NEAREST); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, 128, rows);
      return () => { gl.activeTexture(gl.TEXTURE6); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 128, rows, gl.RGBA, gl.FLOAT, data); };
    },
    ground: (data) => floats(3).set(data),
    sign: (data) => floats(4, 3).set(data),
    fall: (data) => floats(4, 2).set(data),
    cloud: (data) => floats(4, 3, 3).set(data),
    // one flat box without instances of its own, for the sea and the sky
    plain: (() => { const one = floats(3).set(new Float32Array(3)); return () => one.draw(6); })(),
  };
}
