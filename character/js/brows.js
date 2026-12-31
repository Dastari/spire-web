// Eyebrows, hair by hair. A few numbers in millimetres give the shape; every
// hair is then laid on the face once as paint in the skin and once as a real
// hair that stands off it, so the brows hold at every distance and follow the
// face when its shape changes.
import { settings, program, bind, texture, target } from "./gl.js";
import { BOX } from "./regions.js";
import { VIEW, OUTPUTS } from "./skin.js";
import { LAMPS } from "./light.js";
import { hairFragment, MOVE } from "./hair.js";
/** height, spacing (from the middle to the inner end), length, thickness, arch
    and drop in mm; peak: where along the brow it is highest; tilt in degrees. */
export const BROW = { height: 11.6, spacing: 8.6, length: 47.5, thickness: 8.6, taper: 0.27, arch: 3.9, peak: 0.68, drop: 0.6, tilt: 0, density: 1, hair: 1, stray: 0.12, brushed: 0.35, uneven: 0.15, shade: 0, slit: 0 };
export const BROW_STYLES = {
  Own: {},
  Straight: { height: 13, thickness: 7.4, arch: 1.2, drop: 0.6, taper: 0.2 },
  "Soft arch": { height: 13.4, spacing: 9.5, thickness: 6.4, arch: 4.6, peak: 0.62, drop: 2.5, taper: 0.32 },
  "High arch": { height: 13, spacing: 10, length: 50, thickness: 5.8, arch: 8.2, peak: 0.62, drop: 3.5, taper: 0.45, stray: 0.04 },
  Round: { height: 13, spacing: 10.5, length: 46, thickness: 5.6, arch: 6.6, peak: 0.52, drop: 4, taper: 0.2, stray: 0.05 },
  Thin: { height: 14.2, spacing: 10.5, length: 48, thickness: 2.9, arch: 5.6, peak: 0.6, drop: 3, taper: 0.3, density: 0.75, hair: 0.72, stray: 0.02 },
  Full: { height: 12, spacing: 7.4, length: 50, thickness: 10.8, arch: 3.6, peak: 0.66, drop: 1.6, density: 1.35, hair: 1.12, stray: 0.3, brushed: 0.55 },
  Brushed: { height: 12.6, spacing: 8, thickness: 9.6, arch: 3.4, drop: 1.4, density: 1, hair: 1.3, stray: 0.35, brushed: 1 },
  Short: { height: 12.5, spacing: 10, length: 36, thickness: 7.8, arch: 2.6, peak: 0.7, drop: 1, density: 0.9 },
  Sparse: { height: 12.6, thickness: 7.2, arch: 3.4, drop: 1.5, density: 0.35, stray: 0.25 },
};
const WIDE = 2048, HIGH = 640, POINTS = 6, MOST = 2600;
const PAINT_V = `layout(location=0) in vec2 at; layout(location=1) in vec2 how; out vec2 w; void main(){w=how; gl_Position=vec4((at.x)/${BOX.w}*2.,(at.y-${BOX.y})/${BOX.h}*2.-1.,0.,1.);}`,
  PAINT_F = `in vec2 w; out vec4 o; void main(){float a=(1.-w.x*w.x); a*=a*w.y; o=vec4(a);}`,
  HAIR_V = VIEW + MOVE + `
uniform highp sampler2D points,normals; uniform float wide,least; uniform vec3 pushed;
out vec3 p,tangent,normal; out float across,shade,tint,cover,along_,width_; flat out float own;
void main(){int k=gl_VertexID>>1,i=gl_InstanceID,last=${POINTS - 1}; vec4 q=texelFetch(points,ivec2(k,i),0),n=texelFetch(normals,ivec2(k,i),0); vec3 a=texelFetch(points,ivec2(max(0,k-1),i),0).xyz,b=texelFetch(points,ivec2(min(last,k+1),i),0).xyz;
    p=put(q.xyz); normal=aim(n.xyz); tangent=normalize(aim(b-a)); float s=float(k)/float(last),side=float(gl_VertexID&1)*2.-1.; along_=0.; own=float(i)*.37; tint=n.w; shade=.55+.45*s; across=side;
    vec3 V=toward(p),x=normalize(cross(tangent,V)); float w=wide*q.w*mix(1.,.18,smoothstep(.35,1.,s)),px=distance(eye.xyz,p)*ahead.w; cover=min(1.,w/(least*px)); w=max(w,least*px); width_=min(2.,w/px); p+=x*side*w*.5;
    gl_Position=clip*vec4(p,1.);}`;
function random(seed) { let a = (seed * 2654435761) >>> 0 || 1; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const ease = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Middle line and half width of a brow at t, millimetres from the eye's height. */
export function browShape(b, t) {
  const k = b.peak, up = t < k ? Math.sin((Math.PI / 2) * (t / k)) ** 1.35 : 1 - ((t - k) / (1 - k)) ** 1.8, x = b.spacing + b.length * t,
    y = b.height + b.arch * up - b.drop * ease(k, 1, t) + Math.tan((b.tilt * Math.PI) / 180) * b.length * (t - 0.4),
    w = 0.5 * b.thickness * (0.62 + 0.38 * ease(0, 0.09, t)) * (1 - b.taper * ease(0.12, 0.5, t)) * (1 - 0.86 * ease(0.66, 1.02, t));
  return [x, y, w];
}
export function createBrows(gl, body) {
  const paint = program(gl, PAINT_V, PAINT_F), hair = { full: program(gl, HAIR_V, hairFragment, "#define FULL\n"), light: program(gl, HAIR_V, hairFragment) },
    picture = texture(gl, gl.RG8, WIDE, HIGH, { levels: 9, min: gl.LINEAR_MIPMAP_LINEAR }), into = target(gl, [picture]),
    points = texture(gl, gl.RGBA32F, POINTS, MOST, { min: gl.NEAREST, mag: gl.NEAREST }), normals = texture(gl, gl.RGBA16F, POINTS, MOST, { min: gl.NEAREST, mag: gl.NEAREST }),
    vao = gl.createVertexArray(), buffer = gl.createBuffer(), none = gl.createVertexArray();
  gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 16, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 16, 8); gl.bindVertexArray(null);
  // ---- which triangle of the face lies behind each spot, seen from the front
  const NX = 272, NY = 84, under = new Int32Array(NX * NY).fill(-1), deep = new Float32Array(NX * NY).fill(-9), P = body.base, I = body.index, { first, count } = body.group.head;
  const share = (t, x, y) => { const [i, j, k] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3], d = (P[j] - P[i]) * (P[k + 1] - P[i + 1]) - (P[k] - P[i]) * (P[j + 1] - P[i + 1]), u = ((x - P[i]) * (P[k + 1] - P[i + 1]) - (P[k] - P[i]) * (y - P[i + 1])) / d, v = ((P[j] - P[i]) * (y - P[i + 1]) - (x - P[i]) * (P[j + 1] - P[i + 1])) / d; return [1 - u - v, u, v]; };
  for (let t = first; t < first + count; t += 3) {
    const v = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3], xs = v.map((i) => P[i]), ys = v.map((i) => P[i + 1]), zs = v.map((i) => P[i + 2]);
    if (Math.max(...ys) < BOX.y || Math.min(...ys) > BOX.y + BOX.h || Math.max(...zs) < 0.04) continue;
    const a = (x) => Math.floor(((x + BOX.x) / BOX.w) * NX), b = (y) => Math.floor(((y - BOX.y) / BOX.h) * NY);
    for (let y = Math.max(0, b(Math.min(...ys)) - 1); y <= Math.min(NY - 1, b(Math.max(...ys)) + 1); y++) for (let x = Math.max(0, a(Math.min(...xs)) - 1); x <= Math.min(NX - 1, a(Math.max(...xs)) + 1); x++) {
      const w = share(t, ((x + 0.5) / NX) * BOX.w - BOX.x, ((y + 0.5) / NY) * BOX.h + BOX.y); if (Math.min(...w) < -0.02) continue;
      const z = w[0] * zs[0] + w[1] * zs[1] + w[2] * zs[2], i = y * NX + x; if (z > deep[i]) { deep[i] = z; under[i] = t; }
    }
  }
  let hairs = 0, tied = null, lift = null;
  /** Lay the hairs afresh. b: a BROW, seed: the person's. */
  function lay(b, seed) {
    const lines = [], eyeY = body.plan.eye.centre[0][1];
    tied = []; lift = [];
    for (const side of [1, -1]) {
      const r = random(seed * 31 + 7), q = random(seed * 57 + (side > 0 ? 3 : 11)), c = { ...b }, u = b.uneven * 0.5 * side * (r() < 0.5 ? 1 : -1);
      c.height += u * 1.6; c.arch += u * 1.4; c.thickness *= 1 + u * 0.1; c.tilt += u * 1.5;
      const many = Math.min(MOST / 2 - 2, Math.round(620 * b.density * (0.4 + 0.6 * (b.thickness / 8.6)) * (0.5 + 0.5 * (b.length / 47.5)))), cut = 0.6 + 0.12 * q();
      for (let i = 0; i < many; i++) {
        const t = q() ** 0.96, [x, y, w] = browShape(c, t), [x1, y1] = browShape(c, Math.min(1, t + 0.03)), [x0, y0] = browShape(c, Math.max(0, t - 0.03)), l = Math.hypot(x1 - x0, y1 - y0), T = [(x1 - x0) / l, (y1 - y0) / l], N = [-T[1], T[0]],
          astray = q() < b.stray * 0.35, o = (q() * 2 - 1) * (astray ? 1.55 : 1) * (q() < 0.5 ? 1 : 0.92);
        if (b.slit > 0 && side < 0 && Math.abs(t - cut + 0.012 * o) < 0.018 * b.slit) continue;
        // Upright at the inner end, then swept outward; both edges lean to the ridge.
        const rise = (1.15 + 0.35 * b.brushed) * (1 - ease(0, 0.24 + 0.5 * b.brushed, t)) + 0.42 * (1 - ease(0.2, 0.9, t)) + 0.35 * b.brushed, lean = rise - o * (0.30 + 0.35 * ease(0.08, 0.4, t)) + (q() - 0.5) * (astray ? 1.3 : 0.34),
          d = [T[0] * Math.cos(lean) + N[0] * Math.sin(lean), T[1] * Math.cos(lean) + N[1] * Math.sin(lean)], long = (4.6 + 2.6 * ease(0, 0.3, t) - 2.6 * ease(0.62, 1, t)) * (0.72 + 0.5 * q()) * b.hair * Math.min(1.1, 0.45 + 0.07 * b.thickness), bow = (0.35 - 0.5 * o) * long * 0.10 + (q() - 0.5) * long * 0.12,
          rx = x + N[0] * o * w - d[0] * long * 0.32, ry = y + N[1] * o * w - d[1] * long * 0.32, dark = 0.6 + 0.4 * q(), thick = (0.75 + 0.45 * q()) * (1 - 0.25 * ease(0.7, 1, t)), pts = [], tint = q();
        for (let k = 0; k < POINTS; k++) { const s = k / (POINTS - 1); pts.push([side * (rx + d[0] * long * s - N[0] * bow * 4 * s * (1 - s)) * 1e-3, eyeY + (ry + d[1] * long * s - N[1] * bow * 4 * s * (1 - s)) * 1e-3]); }
        lines.push({ pts, dark, thick });
        const own = pts.map(([px_, py]) => { const cx = Math.min(NX - 1, Math.max(0, Math.floor(((px_ + BOX.x) / BOX.w) * NX))), cy = Math.min(NY - 1, Math.max(0, Math.floor(((py - BOX.y) / BOX.h) * NY))), t_ = under[cy * NX + cx]; return t_ < 0 ? null : [t_, share(t_, px_, py)]; });
        if (own.every(Boolean)) { tied.push(own); lift.push([thick, (0.25 + 0.55 * q() + (astray ? 0.5 : 0)) * 1e-3, tint]); }
      }
    }
    hairs = tied.length;
    // paint: x the hairs, y a soft shade of where they stand
    const v = [], quad = (a, b_, w, s) => { const dx = b_[0] - a[0], dy = b_[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = (-dy / l) * w, ny = (dx / l) * w, e = [[a, -1], [a, 1], [b_, 1], [a, -1], [b_, 1], [b_, -1]]; for (const [p_, k] of e) v.push(p_[0] + nx * k, p_[1] + ny * k, k, s); };
    for (const { pts, dark, thick } of lines) for (let k = 0; k < POINTS - 1; k++) quad(pts[k], pts[k + 1], 0.000135 * thick * (1 - 0.4 * (k / POINTS)), dark * (k > POINTS - 3 ? 0.62 : 0.95));
    const thin = v.length / 4;
    for (const { pts } of lines) quad(pts[0], pts[3], 0.0013, 0.10);
    const all = v.length / 4;
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.DYNAMIC_DRAW);
    gl.bindFramebuffer(gl.FRAMEBUFFER, into); gl.viewport(0, 0, WIDE, HIGH); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR); gl.useProgram(paint.program);
    gl.colorMask(true, false, false, false); gl.drawArrays(gl.TRIANGLES, 0, thin); gl.colorMask(false, true, false, false); gl.drawArrays(gl.TRIANGLES, thin, all - thin);
    gl.colorMask(true, true, true, true); gl.disable(gl.BLEND); gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE0 + settings.unit); gl.bindTexture(gl.TEXTURE_2D, picture); gl.generateMipmap(gl.TEXTURE_2D);
    fit();
  }
  /** Put the standing hairs on the face as it is shaped now. */
  function fit() {
    if (!tied) return;
    const a = new Float32Array(hairs * POINTS * 4), b = new Float32Array(hairs * POINTS * 4), p = body.position, n = body.normal;
    tied.forEach((own, i) => own.forEach(([t, w], k) => {
      const at = (i * POINTS + k) * 4, s = k / (POINTS - 1), up = lift[i][1] * Math.sin(Math.min(1, s * 1.15) * 2.2) * 1.05 + 0.00004;
      for (let c = 0; c < 3; c++) { let x = 0, m = 0; for (let q = 0; q < 3; q++) { const o = I[t + q] * 3 + c; x += w[q] * p[o]; m += w[q] * n[o]; } a[at + c] = x + m * up; b[at + c] = m; }
      a[at + 3] = lift[i][0]; b[at + 3] = lift[i][2];
    }));
    for (const [t, d] of [[points, a], [normals, b]]) { gl.activeTexture(gl.TEXTURE0 + settings.unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, POINTS, hairs, gl.RGBA, gl.FLOAT, d); }
  }
  function draw(mode, m, o, lamps) {
    const u = hair[mode]; gl.useProgram(u.program); lamps(u); gl.uniformMatrix3x4fv(u.bone, false, m); bind(gl, u, "points", points); bind(gl, u, "normals", normals);
    gl.uniform1f(u.wide, 0.00011); gl.uniform1f(u.least, 0.9); gl.uniform3fv(u.hairColour, o.colour); gl.uniform1f(u.hairGrey, o.grey || 0); gl.uniform1f(u.hairWet, o.wet || 0); gl.uniform1f(u.hairShine, 0.2);
    gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE); gl.bindVertexArray(none); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, POINTS * 2, Math.round(hairs * (o.amount ?? 1))); gl.bindVertexArray(null); gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
  }
  return { lay, fit, draw, picture, count: () => hairs };
}
void OUTPUTS; void LAMPS;
