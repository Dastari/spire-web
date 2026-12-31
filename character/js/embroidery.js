// The embroidery machine: reads line art from an SVG, lays it out on a pattern
// piece in metres, breaks every line into single stitches and sews them into a
// picture that holds how high the thread lies, which way it runs and where it
// covers the cloth.
import { settings, program, texture, target } from "./gl.js";
const TAU = Math.PI * 2;
/** Groups of an SVG as polylines: { id: [{ points:[[x,y]…], width, knot }] }. */
export function readLines(text) {
  const doc = new DOMParser().parseFromString(text, "image/svg+xml"), out = {};
  const times = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
  const matrix = (s) => {
    let m = [1, 0, 0, 1, 0, 0];
    for (const [, f, list] of (s || "").matchAll(/(\w+)\(([^)]*)\)/g)) {
      const a = list.trim().split(/[ ,]+/).map(Number), t = (a[0] * Math.PI) / 180;
      m = times(m, f === "translate" ? [1, 0, 0, 1, a[0], a[1] || 0] : f === "scale" ? [a[0], 0, 0, a[1] ?? a[0], 0, 0] : f === "rotate" ? [Math.cos(t), Math.sin(t), -Math.sin(t), Math.cos(t), 0, 0] : f === "matrix" ? a : [1, 0, 0, 1, 0, 0]);
    }
    return m;
  };
  const curves = (d) => {
    const w = d.match(/[a-z]|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/gi) || [], lines = []; let i = 0, c = "", at = [0, 0], line = null;
    while (i < w.length) {
      if (/[a-z]/i.test(w[i])) c = w[i++];
      if (/z/i.test(c)) { line.push(line[0].slice()); at = line[0].slice(); c = ""; continue; }
      const n = { m: 1, l: 1, q: 2, c: 3 }[c.toLowerCase()]; if (!n) throw new Error("SVG path command " + c);
      const p = [at]; for (let k = 0; k < n; k++, i += 2) p.push(c === c.toLowerCase() ? [at[0] + +w[i], at[1] + +w[i + 1]] : [+w[i], +w[i + 1]]);
      if (/m/i.test(c)) { lines.push((line = [p[1]])); c = c === "m" ? "l" : "L"; }
      else for (let k = 1, S = n === 1 ? 1 : 14; k <= S; k++) { const t = k / S, u = 1 - t, b = n === 1 ? [u, t] : n === 2 ? [u * u, 2 * u * t, t * t] : [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]; line.push([0, 1].map((q) => b.reduce((s, v, j) => s + v * p[j][q], 0))); }
      at = p[n];
    }
    return lines;
  };
  const walk = (e, m, ids) => {
    m = times(m, matrix(e.getAttribute("transform"))); const id = e.getAttribute("id"); if (id) ids = [...ids, id];
    const put = (line) => ids.forEach((k) => (out[k] ||= []).push(line)), on = ([x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]], width = +(e.getAttribute("stroke-width") || 1);
    if (e.tagName === "path") for (const l of curves(e.getAttribute("d"))) put({ points: l.map(on), width });
    if (e.tagName === "circle") put({ points: [on([+e.getAttribute("cx"), +e.getAttribute("cy")])], width: +e.getAttribute("r"), knot: true });
    for (const c of e.children) walk(c, m, ids);
  };
  walk(doc.documentElement, [1, 0, 0, 1, 0, 0], []);
  return out;
}
/** Lines (metres) into stitches: [x0,y0,x1,y1, width, kind, height, seed].
 * Stems are stem stitch, fine veins split stitch, buds French knots. */
export function sew(lines, { thread = 0.00118, seed = 3 } = {}) {
  let r = seed; const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647), out = [];
  for (const { points: P, width, knot } of lines) {
    if (knot) { out.push([...P[0], ...P[0], 0.0016 + 0.0002 * rnd(), 1, 1, rnd()]); continue; }
    const s = [0]; for (let i = 1; i < P.length; i++) s.push(s[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
    const L = s[s.length - 1]; if (L < 0.0008) continue;
    let k = 0; const at = (d) => { d = Math.max(0, Math.min(L, d)); k = 0; while (k < P.length - 2 && s[k + 1] < d) k++; const t = (d - s[k]) / Math.max(1e-9, s[k + 1] - s[k]), a = P[k], b = P[k + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, -(b[1] - a[1]) / l, (b[0] - a[0]) / l]; };
    const stem = width >= 1, w = thread * (stem ? 1.12 : 0.8) * (0.9 + 0.2 * Math.min(1.3, width)), long = stem ? 0.0052 : 0.0031, step = stem ? long * 0.46 : long * 0.8, n = Math.max(1, Math.round(L / step));
    for (let i = 0; i < n; i++) {
      const d = (i * L) / n, a = at(d - (stem ? long * 0.2 : 0)), b = at(d + long * (0.94 + 0.12 * rnd())), o = w * (stem ? 0.3 : 0.05), j = w * 0.10 * (rnd() - 0.5);
      out.push([a[0] + a[2] * (o + j), a[1] + a[3] * (o + j), b[0] - b[2] * (o - j), b[1] - b[3] * (o - j), w * (0.93 + 0.14 * rnd()), 0, stem ? 0.85 + 0.15 * rnd() : 0.62 + 0.12 * rnd(), rnd()]);
    }
  }
  return out;
}
const VERTEX = `
layout(location=0) in vec4 ends; layout(location=1) in vec4 kind; uniform vec4 frame; // left, top, 1/width, 1/height of the piece
out vec2 q; flat out vec4 k; flat out vec2 way; flat out float far;
void main(){
    vec2 c=vec2(gl_VertexID&1,(gl_VertexID>>1)&1)*2.-1.; vec2 d=ends.zw-ends.xy; far=length(d); way=far>1e-6?d/far:vec2(1.,0.); vec2 s=vec2(-way.y,way.x),m=.5*(ends.xy+ends.zw); float w=kind.x*.5; 
    vec2 p=kind.y>.5?m+c*kind.x:m+way*c.x*(far*.5+w*.4)+s*c.y*w; q=kind.y>.5?c:vec2(c.x*(far*.5+w*.4),c.y); k=kind; gl_Position=vec4(((p-frame.xy)*frame.zw)*2.-1.,0.,1.);
}`;
const FRAGMENT = `
in vec2 q; flat in vec4 k; flat in vec2 way; flat in float far; layout(location=0) out vec4 o;
void main(){
    float h,a,t=atan(way.y,way.x);
    if(k.y>.5){ // two turns of thread round the needle, pulled into a knot
        float r=length(q); if(r>1.)discard; float w=fract(r*1.9+atan(q.y,q.x)/6.2831853+k.w); h=(.62+.38*sqrt(max(0.,1.-sq(w*2.-1.))))*sqrt(max(0.,1.-r*r*.86))*(.72+.28*smoothstep(.0,.35,r)); t=atan(q.y,q.x)+1.5708+.25; 
        gl_FragDepth=1.-h*.95; o=vec4(h,.5+.5*cos(2.*t),.5+.5*sin(2.*t),1.); return;
    }
    float e=abs(q.x)/(far*.5+k.x*.2),round_=sqrt(max(0.,1.-q.y*q.y)),dive=1.-smoothstep(.62,1.,e)*.72; if(abs(q.x)>far*.5&&length(vec2((abs(q.x)-far*.5)/(k.x*.2),q.y))>1.)discard;
    float ply=6.2831853*(q.x/(k.x*1.55)+q.y*.42+k.w); h=round_*dive*k.z*(.88+.12*cos(ply)); t+=.30*sin(ply)-.10;
    gl_FragDepth=1.-clamp(h*.9+.04*k.w,0.,1.); o=vec4(h,.5+.5*cos(2.*t),.5+.5*sin(2.*t),1.);
}`;
/** Sews lists of stitches side by side into one picture.
 * columns: [{ stitches, left, top, wide, tall }], all of the same size. */
export function createMachine(gl) {
  const u = program(gl, VERTEX, FRAGMENT);
  return function picture(columns, W, H) {
    const n = columns.length, levels = Math.floor(Math.log2(Math.max(W * n, H))) + 1, t = texture(gl, gl.RGBA8, W * n, H, { levels, min: gl.LINEAR_MIPMAP_LINEAR }), flat = target(gl, [t]), many = gl.createFramebuffer(), rb = [gl.createRenderbuffer(), gl.createRenderbuffer()];
    gl.bindFramebuffer(gl.FRAMEBUFFER, many);
    [[gl.RGBA8, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]].forEach(([f, a], i) => { gl.bindRenderbuffer(gl.RENDERBUFFER, rb[i]); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 4, f, W * n, H); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, a, gl.RENDERBUFFER, rb[i]); });
    gl.clearBufferfv(gl.COLOR, 0, [0, 0.5, 0.5, 0]); gl.clearBufferfv(gl.DEPTH, 0, [1]);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.useProgram(u.program);
    const vao = gl.createVertexArray(), b = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, b);
    for (const i of [0, 1]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, i * 16); gl.vertexAttribDivisor(i, 1); }
    let count = 0;
    columns.forEach((c, i) => { gl.viewport(W * i, 0, W, H); gl.enable(gl.SCISSOR_TEST); gl.scissor(W * i, 0, W, H); gl.uniform4f(u.frame, c.left, c.top, 1 / c.wide, 1 / c.tall); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(c.stitches.flat()), gl.STATIC_DRAW); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, c.stitches.length); count += c.stitches.length; });
    gl.disable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, many); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, flat); gl.blitFramebuffer(0, 0, W * n, H, 0, 0, W * n, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); rb.forEach((r) => gl.deleteRenderbuffer(r)); gl.deleteFramebuffer(many); gl.deleteFramebuffer(flat); gl.bindVertexArray(null); gl.deleteBuffer(b); gl.deleteVertexArray(vao); gl.disable(gl.DEPTH_TEST);
    gl.activeTexture(gl.TEXTURE0 + settings.unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.generateMipmap(gl.TEXTURE_2D);
    const sharp = gl.getExtension("EXT_texture_filter_anisotropic"); if (sharp) gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    return { texture: t, stitches: count };
  };
}
void TAU;
