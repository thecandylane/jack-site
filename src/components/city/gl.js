// The five programs that draw the city, in WebGL2. Everything is a box: instances say where it stands, how large it is,
// how much its top narrows, and how it moves. The movement is worked out in the shaders, so the page only sends the time.
const GLSL = `#version 300 es
precision highp float;
uniform mat4 vp; uniform vec3 eye, haze; uniform float night, time;
`;
// face: 0 top, 1 and 2 the long sides, 3 front, 4 back
const LIGHT = `
float shade(float face) { return face < 0.5 ? 1.0 : face < 1.5 ? 0.78 : face < 2.5 ? 0.7 : 0.54; }
`;
const PIXEL = `
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
vec3 dusk(vec3 c) { return mix(c, c * vec3(0.27, 0.29, 0.44), night); }
vec3 far(vec3 c, vec3 at) { return mix(c, haze, smoothstep(190.0, 900.0, distance(at, eye))); }
// a wall with windows: u across it, y up. Some lamps go on and off now and then.
vec3 windows(vec3 wall, vec2 at, float seed, float lit) {
  vec2 g = vec2(at.x * 4.0, at.y * 2.3), id = floor(g), f = fract(g), wide = fwidth(g);
  float glass = step(0.24, f.x) * step(f.x, 0.76) * step(0.3, f.y) * step(f.y, 0.78);
  float r = hash(id + seed), on = lit * step(0.42, fract(r * 7.0 + floor(time * 0.12 + r * 9.0) * 0.37));
  float near = clamp(1.35 - max(wide.x, wide.y) * 1.5, 0.0, 1.0);
  vec3 pane = mix(wall * 0.55, mix(vec3(0.07, 0.09, 0.22), vec3(1.0, 0.84, 0.5), on), max(night, 0.0));
  vec3 whole = mix(wall * 0.87, wall + vec3(1.0, 0.8, 0.45) * 0.26 * lit, night); // too far to see single windows
  return mix(whole, mix(wall, pane, glass), near);
}
out vec4 o;
`;

const BUILDINGS = [`
layout(location=0) in vec3 p; layout(location=1) in float face; layout(location=2) in float tier;
layout(location=3) in vec2 at; layout(location=4) in vec4 b; // height x 12, field, shape + 4 when lit, seed
uniform vec3 pal[12]; uniform float grow, pick; uniform vec3 hand;
flat out vec3 c; flat out vec3 w; out vec2 wall; out vec3 world; ${LIGHT}
void main() {
  float up = clamp((grow - log2(float(gl_InstanceID) + 1.0)) * 1.4, 0.0, 1.0);
  float near = max(0.0, 1.0 - distance(at + 0.5, hand.xy) / 7.0);
  float h = up * (b.x / 12.0 + hand.z * near * near * 2.0), shape = mod(b.z, 4.0), lit = floor(b.z / 4.0), seed = b.w / 255.0;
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
  if (float(gl_InstanceID) == pick) col = vec3(1.0);
  c = col * shade(face); wall = vec2(face < 2.5 ? q.x + 0.5 : q.z + 0.5, q.y);
  w = vec3(b.w, lit, face < 0.5 || (tier > 0.5 && shape < 1.5) ? 0.0 : 1.0);
  gl_Position = up > 0.0 ? vp * vec4(world, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`, `flat in vec3 c; flat in vec3 w; in vec2 wall; in vec3 world; ${PIXEL}
void main() { vec3 k = dusk(c); if (w.z > 0.5) k = windows(k, wall, w.x, w.y); o = vec4(far(k, world), 1.0); }`];

// Loose parts: the town, trees, cranes, rails, beacons, birds. `act` is what a part does, see ACT below.
const PARTS = [`
layout(location=0) in vec3 p; layout(location=1) in float face;
layout(location=3) in vec3 at; layout(location=4) in vec3 off; layout(location=5) in vec3 size; layout(location=6) in vec4 turn; // top x, top z, yaw, glow
layout(location=7) in vec2 act; layout(location=8) in vec3 rgb;
uniform float grow; flat out vec4 c; out vec3 world; out vec2 wall; flat out vec2 w; ${LIGHT}
void main() {
  vec3 q = vec3((p.x - 0.5) * size.x * mix(1.0, turn.x, p.y), p.y * size.y, (p.z - 0.5) * size.z * mix(1.0, turn.y, p.y)), o2 = off;
  float yaw = turn.z, swing = 0.0, glow = turn.w, t = time, k = act.y; int a = int(act.x);
  if (a == 1) swing = k + sin(t * 0.22 + k * 3.0) * 1.5;
  if (a == 2) { float s = fract(t * 0.09 + k); q *= (0.4 + s * 1.5) * smoothstep(1.0, 0.75, s); o2.y += s * 7.0; o2.x += s * s * 3.0; }
  if (a == 3) glow *= 0.35 + 0.65 * pow(0.5 + 0.5 * sin(t * 2.4 + k * 6.3), 2.0);
  if (a == 4) o2 += vec3(sin(t * 0.7 + k * 6.3) * 0.8, sin(t * 1.1 + k * 9.0) * 0.45, cos(t * 0.5 + k * 4.0) * 0.4);
  if (a == 5 || a == 6) { swing = k + t * 0.16; float up = sin(t * 7.0 + k * 20.0) * 0.45; q.y += (a == 5 ? p.x : 1.0 - p.x) * up; o2.y += sin(t * 0.4 + k) * 1.5; }
  float cy = cos(yaw), sy = sin(yaw), cs = cos(swing), ss = sin(swing);
  q = o2 + vec3(q.x * cy - q.z * sy, q.y, q.x * sy + q.z * cy); q.xz = vec2(q.x * cs - q.z * ss, q.x * ss + q.z * cs);
  world = at + q * vec3(1.0, grow, 1.0); wall = vec2(face < 2.5 ? (p.x - 0.5) * size.x : (p.z - 0.5) * size.z, p.y * size.y);
  c = vec4(rgb * shade(face), glow); w = vec2(k * 255.0, glow < 0.0 && face > 0.5 ? 1.0 : 0.0); gl_Position = vp * vec4(world, 1.0);
}`, `flat in vec4 c; in vec3 world; in vec2 wall; flat in vec2 w; uniform float beam; ${PIXEL}
void main() {
  if (beam > 0.5) { o = vec4(c.rgb * c.a * (0.35 + 0.65 * night), 1.0); return; }
  vec3 k = mix(dusk(c.rgb), c.rgb * 1.25, clamp(c.a, 0.0, 1.0)); if (w.y > 0.5) k = windows(k, wall, w.x, 1.0); o = vec4(far(k, world), 1.0);
}`];

const MOVERS = [`
layout(location=0) in vec3 p; layout(location=1) in float face;
layout(location=3) in vec4 loop; layout(location=4) in vec4 go; // start, speed, lane, bend
layout(location=5) in vec4 size; layout(location=6) in vec3 rgb; layout(location=7) in vec3 top; // base height; top x, top z, glow
uniform float grow; flat out vec4 c; out vec3 world; ${LIGHT}
vec2 point(vec4 r, float s) {
  float w = r.z - r.x, d = r.w - r.y; s = mod(s, 2.0 * (w + d));
  return s < w ? vec2(r.x + s, r.y) : s < w + d ? vec2(r.z, r.y + s - w) : s < 2.0 * w + d ? vec2(r.z - s + w + d, r.w) : vec2(r.x, r.w - s + 2.0 * w + d);
}
void main() {
  vec4 r = loop + vec4(go.z, go.z, -go.z, -go.z); float s = go.x + go.y * time;
  vec2 a = point(r, s - go.w), b = point(r, s + go.w), f = normalize(b - a), m = (a + b) * 0.5;
  vec2 q = vec2((p.x - 0.5) * size.x * mix(1.0, top.x, p.y), (p.z - 0.5) * size.z * mix(1.0, top.y, p.y));
  world = vec3(m.x + f.x * q.x - f.y * q.y, size.w + p.y * size.y, m.y + f.y * q.x + f.x * q.y);
  // lamps: white in front, red behind
  float lamp = top.z * (face > 3.5 ? 1.0 : face > 2.5 ? 1.0 : 0.0); vec3 col = rgb * shade(face);
  if (lamp > 0.0 && top.z < 1.5) col = mix(col, face > 3.5 ? vec3(1.0, 0.16, 0.12) : vec3(1.0, 0.95, 0.75), night);
  c = vec4(col, top.z > 1.5 ? top.z - 1.0 : top.z * night * max(lamp, 0.35)); gl_Position = grow > 0.99 ? vp * vec4(world, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`, `flat in vec4 c; in vec3 world; ${PIXEL}
void main() { o = vec4(far(mix(dusk(c.rgb), c.rgb, clamp(c.a, 0.0, 1.0)), world), 1.0); }`];

// A city block's ground: street, kerb and yard are read off the position on the lattice, so blocks join without a seam.
const GROUND = [`
layout(location=0) in vec3 p; layout(location=1) in float face; layout(location=3) in vec3 at;
uniform float grow, rim; uniform vec2 mid; out vec3 world; flat out vec2 k; ${LIGHT}
void main() {
  float m = 1.0 + rim * 1.5; vec2 a = at.xy * 9.0 - m, b = at.xy * 9.0 + 9.0 + m; float top = rim > 0.5 ? 0.16 : 0.3;
  world = vec3(mix(a.x, b.x, p.x), p.y * top - 0.02, mix(a.y, b.y, p.z)); k = vec2(at.z, shade(face));
  gl_Position = distance((a + b) * 0.5, mid) < grow ? vp * vec4(world, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`, `in vec3 world; flat in vec2 k; uniform float rim; uniform vec3 pal[12]; ${PIXEL}
void main() {
  vec3 c = vec3(0.96, 0.87, 0.66); float lamp = 0.0; // the shore
  if (rim < 0.5) {
    vec2 m = mod(world.xz + 4.5, 9.0) - 4.5, d = abs(m), soft = fwidth(world.xz); float near = min(d.x, d.y), wide = max(soft.x, soft.y);
    vec3 yard = k.x > 11.5 ? vec3(0.8, 0.84, 0.96) : vec3(0.2, 0.6, 0.38);
    c = near < 0.8 ? vec3(0.13, 0.17, 0.4) : near < 1.02 ? vec3(0.62, 0.68, 0.9) : yard;
    vec2 run = d.x < d.y ? world.zx : world.xz; float dash = step(near, 0.05) * step(0.5, fract(run.x * 0.7)) * step(1.4, max(d.x, d.y));
    c = mix(c, vec3(0.85, 0.88, 1.0), dash * clamp(1.0 - wide * 5.0, 0.0, 1.0));
    vec2 l = vec2(abs(fract(run.x / 4.5) - 0.5) * 4.5, near - 0.9); lamp = near < 1.6 ? exp(-dot(l, l) * 2.4) : 0.0; // one each half block, on both pavements
  }
  o = vec4(far(dusk(c * k.y) + vec3(1.0, 0.72, 0.36) * lamp * night * 0.6, world), 1.0);
}`];

const SEA = [`
layout(location=0) in vec3 p; uniform vec2 mid; out vec3 world;
void main() { world = vec3(mid.x + (p.x * 2.0 - 1.0) * 1600.0, 0.0, mid.y + (p.z * 2.0 - 1.0) * 1600.0); gl_Position = vp * vec4(world, 1.0); }`, `in vec3 world; ${PIXEL}
void main() {
  vec2 g = world.xz / 18.0, d = fwidth(g), l = abs(fract(g) - 0.5) / d; // the chart's grid
  float k = (1.0 - min(min(l.x, l.y), 1.0)) * clamp(1.0 - max(d.x, d.y) * 3.0, 0.0, 1.0);
  vec2 s = world.xz * vec2(0.5, 1.7), id = floor(s); float r = hash(id), wave = step(0.93, r) * step(0.35, abs(fract(s.x) - 0.5) + 0.36) * step(abs(fract(s.y) - 0.5), 0.13);
  wave *= max(0.0, sin(time * 0.9 + r * 400.0)) * clamp(1.0 - fwidth(s.y) * 1.2, 0.0, 1.0);
  vec3 c = mix(vec3(0.106, 0.188, 0.659), vec3(0.24, 0.35, 0.86), k); c = mix(c, vec3(0.55, 0.66, 1.0), wave);
  o = vec4(far(mix(c, c * vec3(0.3, 0.34, 0.46), night), world), 1.0);
}`];

const SKY = [`layout(location=0) in vec3 p; out vec2 at; void main() { at = p.xz; gl_Position = vec4(p.xz * 2.0 - 1.0, 0.99999, 1.0); }`,
  `in vec2 at; uniform float horizon; uniform vec2 size; ${PIXEL}
void main() {
  float up = clamp(at.y - horizon, 0.0, 1.0); vec3 c = mix(haze, mix(vec3(0.16, 0.27, 0.86), vec3(0.02, 0.035, 0.16), night), min(1.0, up * 2.6));
  vec2 s = floor(at * size / 3.0); float r = hash(s); c += vec3(step(0.9982, r)) * night * smoothstep(0.02, 0.2, up) * (0.6 + 0.4 * sin(time * 1.3 + r * 9000.0));
  o = vec4(c, 1.0);
}`];

/** What a loose part can do: swing like a crane's arm, rise like smoke, blink, hover, or fly in a circle on two wings. */
export const ACT = { swing: 1, rise: 2, blink: 3, hover: 4, wingR: 5, wingL: 6 };

export function makeGl(gl) {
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
    return { use: () => gl.useProgram(p), u: (name) => (at[name] ??= gl.getUniformLocation(p, name)) };
  };

  // one box, or two for the buildings: position, face, tier
  const quad = (a, b, c, d, face, tier) => [a, b, c, a, c, d].flatMap((v) => [...v, face, tier]);
  const box = (tier) => [
    ...quad([0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0], 0, tier),
    ...quad([0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1], 1, tier), ...quad([1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0], 2, tier),
    ...quad([1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1], 3, tier), ...quad([0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0], 4, tier),
  ];
  const mesh = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, mesh);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([...box(0), ...box(1)]), gl.STATIC_DRAW);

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
      draw(vertices = 30) { if (count) { gl.bindVertexArray(vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, vertices, count); } },
    };
  };
  const floats = (...sizes) => { let from = 0; const layout = sizes.map((n, i) => { const at = [3 + i, n, gl.FLOAT, from]; from += n * 4; return at; }); return instances(from, layout); };

  return {
    programs: { buildings: program(BUILDINGS), parts: program(PARTS), movers: program(MOVERS), ground: program(GROUND), sea: program(SEA), sky: program(SKY) },
    buildings: (data) => instances(8, [[3, 2, gl.UNSIGNED_SHORT, 0], [4, 4, gl.UNSIGNED_BYTE, 4]]).set(data),
    parts: (data) => floats(3, 3, 3, 4, 2, 3).set(data),
    movers: (data) => floats(4, 4, 4, 3, 3).set(data),
    ground: (data) => floats(3).set(data),
    // one flat box without instances of its own, for the sea and the sky
    plain: (() => { const one = floats(3).set(new Float32Array(3)); return () => one.draw(6); })(),
  };
}
