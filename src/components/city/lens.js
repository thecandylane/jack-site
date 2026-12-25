// What happens between the drawn city and the screen: the glow of an old tube around everything that shines, and the
// view in letters, where each cell shows the character whose shape comes closest to what stands behind it.
const CORNERS = `#version 300 es
out vec2 uv; void main() { uv = vec2(gl_VertexID & 2, (gl_VertexID << 1) & 2); gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0); }`;
const HEAD = `#version 300 es
precision highp float; precision highp sampler2D;
in vec2 uv; uniform sampler2D from, glow, glyphs, table; uniform float first, cell; out vec4 o;
`;
// each step halves the picture, then each step doubles it again and lies on the one before: a wide blur for few reads
const DOWN = `${HEAD}void main() {
  vec2 d = 1.0 / vec2(textureSize(from, 0)); vec3 c = textureLod(from, uv, 0.0).rgb * 4.0; // level 0: only the view in letters fills the smaller ones, and its last picture would stay in the glow
  c += textureLod(from, uv + d, 0.0).rgb + textureLod(from, uv - d, 0.0).rgb + textureLod(from, uv + vec2(d.x, -d.y), 0.0).rgb + textureLod(from, uv - vec2(d.x, -d.y), 0.0).rgb; c /= 8.0;
  o = vec4(first > 0.5 ? c * smoothstep(0.25, 0.9, max(c.r, max(c.g, c.b))) : c, 1.0);
}`;
const UP = `${HEAD}void main() {
  vec2 d = 0.5 / vec2(textureSize(from, 0)); vec3 c = vec3(0.0);
  for (int i = -1; i < 2; i += 2) { float s = float(i); c += texture(from, uv + vec2(d.x * 2.0 * s, 0.0)).rgb + texture(from, uv + vec2(0.0, d.y * 2.0 * s)).rgb + 2.0 * (texture(from, uv + d * s).rgb + texture(from, uv + vec2(d.x, -d.y) * s).rgb); }
  o = vec4(c / 12.0, 1.0);
}`;
const SHOW = `${HEAD}void main() { vec2 q = uv - 0.5; o = vec4((texture(from, uv).rgb + texture(glow, uv).rgb * 0.15) * (1.0 - 0.45 * dot(q, q)), 1.0); }`;
const LETTERS = `${HEAD}void main() {
  vec2 size = vec2(textureSize(from, 0)), id = floor(uv * size / cell), at = fract(uv * size / cell); float s[6], top = 0.0, lod = log2(cell / 2.5);
  for (int i = 0; i < 6; i++) { vec3 c = textureLod(from, (id + vec2(0.25 + 0.5 * float(i % 2), (float(i / 2) + 0.5) / 3.0)) * cell / size, lod).rgb; s[i] = max(c.r, max(c.g, c.b)); top = max(top, s[i]); }
  int n = 0; float level = clamp(pow(top, 0.7) * 1.35, 0.0, 1.0);
  for (int i = 0; i < 6; i++) n |= int(pow(s[i] / max(top, 0.001), 1.7) * level * 3.0 + 0.5) << (2 * i); // the darker part of a cell counts less, so edges show
  float g = floor(texelFetch(table, ivec2(n & 63, n >> 6), 0).r * 255.0 + 0.5);
  vec3 c = textureLod(from, (id + 0.5) * cell / size, log2(cell)).rgb; float most = max(c.r, max(c.g, c.b));
  float mark = textureLod(glyphs, (vec2(mod(g, 16.0), floor(g / 16.0)) + vec2(at.x, 1.0 - at.y)) / vec2(16.0, 6.0), 0.0).r;
  o = vec4(c * 0.22 + mark * c / max(most, 0.02) * (0.25 + 0.95 * min(1.0, top * 1.5)) * smoothstep(0.0, 0.05, most) + texture(glow, uv).rgb * 0.25, 1.0);
}`;

/** For each of the 4096 ways to fill 2 x 3 parts of a cell in four shades, the letter that comes closest. `sheet` is the atlas, 16 by 6. */
export function shapes({ data, width }, across = 16, down = 6) {
  const size = width / across, count = across * down, ink = new Float32Array(count * 6);
  for (let g = 0; g < count; g++) for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const px = ((g % across) * size + x + (Math.floor(g / across) * size + y) * width) * 4;
    ink[g * 6 + (2 - Math.min(2, Math.floor((y * 3) / size))) * 2 + Math.floor((x * 2) / size)] += data[px]; // the lowest row first, as the shader counts
  }
  const most = Math.max(...ink), table = new Uint8Array(4096);
  for (let n = 0; n < 4096; n++) {
    let best = Infinity;
    for (let g = 0; g < count; g++) { let off = 0; for (let i = 0; i < 6; i++) off += (ink[g * 6 + i] / most - ((n >> (2 * i)) & 3) / 3) ** 2; if (off < best) { best = off; table[n] = g; } }
  }
  return table;
}

/** `samples` smooths the edges of the city, `sheet` is the canvas with the letters (texture unit 0 has them too). */
export function makeLens(gl, { samples, sheet }) {
  const program = (fragment) => {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, CORNERS], [gl.FRAGMENT_SHADER, fragment]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s); }
    gl.linkProgram(p); gl.useProgram(p); for (const [name, unit] of [['glyphs', 0], ['from', 3], ['glow', 4], ['table', 5]]) gl.uniform1i(gl.getUniformLocation(p, name), unit);
    return { p, first: gl.getUniformLocation(p, 'first'), cell: gl.getUniformLocation(p, 'cell') };
  };
  const down = program(DOWN), up = program(UP), show = program(SHOW), letters = program(LETTERS), none = gl.createVertexArray();
  const smooth = (min) => { for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, min], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); };
  const bind = (unit, texture) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, texture); };
  const layer = (w, h, mips) => { // a picture one can draw into
    const texture = gl.createTexture(), frame = gl.createFramebuffer(); bind(3, texture); gl.texStorage2D(gl.TEXTURE_2D, mips ? 1 + Math.floor(Math.log2(Math.max(w, h))) : 1, gl.RGBA8, w, h); smooth(mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0); return { texture, frame, w, h };
  };
  let w = 0, h = 0, scene, city, colour, depth, steps = [], table;
  function fit() {
    if (w === gl.drawingBufferWidth && h === gl.drawingBufferHeight) return;
    for (const l of [scene, ...steps]) if (l) { gl.deleteTexture(l.texture); gl.deleteFramebuffer(l.frame); } gl.deleteRenderbuffer(colour); gl.deleteRenderbuffer(depth); gl.deleteFramebuffer(city);
    w = gl.drawingBufferWidth; h = gl.drawingBufferHeight; scene = layer(w, h, true); steps = [1, 2, 3, 4, 5].map((n) => layer(Math.max(1, w >> n), Math.max(1, h >> n)));
    city = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, city); const many = Math.min(samples, gl.getParameter(gl.MAX_SAMPLES));
    [colour, depth] = [[gl.RGBA8, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]].map(([format, at]) => { const b = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, b); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, many, format, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, b); return b; });
  }
  const pass = (to, from, p) => { gl.useProgram(p.p); gl.bindFramebuffer(gl.FRAMEBUFFER, to?.frame ?? null); gl.viewport(0, 0, to?.w ?? w, to?.h ?? h); bind(3, from.texture); gl.drawArrays(gl.TRIANGLES, 0, 3); };
  return {
    /** From here on the city is drawn for the lens. */
    begin() { fit(); gl.bindFramebuffer(gl.FRAMEBUFFER, city); gl.viewport(0, 0, w, h); },
    /** Puts it on the screen; `cell` is the size of a letter in pixels, or 0 for the plain view. */
    end(cell) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, city); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, scene.frame); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.bindVertexArray(none);
      gl.useProgram(down.p); for (const [i, s] of steps.entries()) { gl.uniform1f(down.first, i ? 0 : 1); pass(s, steps[i - 1] ?? scene, down); }
      gl.enable(gl.BLEND); for (let i = steps.length - 1; i > 0; i--) pass(steps[i - 1], steps[i], up); gl.disable(gl.BLEND);
      bind(4, steps[0].texture);
      if (cell) {
        if (!table) { table = shapes(sheet.getContext('2d').getImageData(0, 0, sheet.width, sheet.height)); bind(5, gl.createTexture()); smooth(gl.NEAREST); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 64, 64, 0, gl.RED, gl.UNSIGNED_BYTE, table); }
        bind(3, scene.texture); gl.generateMipmap(gl.TEXTURE_2D); gl.useProgram(letters.p); gl.uniform1f(letters.cell, cell);
      }
      pass(null, scene, cell ? letters : show); gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE);
    },
  };
}
