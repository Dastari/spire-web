// Muzzle flash and powder smoke.
"use strict";

const AIR = {};
AIR.flash = [`#version 300 es
precision highp float; layout(location=0) in vec2 aAt; uniform mat4 uEye; uniform vec3 uAt, uX, uY; out vec2 v; void main() { v = aAt; gl_Position = uEye * vec4(uAt + uX * aAt.x + uY * aAt.y, 1.); }`,
`#version 300 es
precision highp float; in vec2 v; out vec4 o; uniform float uSeed, uPower; uniform int uKind;
float hash(float n) { return fract(sin(n * 12.9898 + uSeed) * 43758.5453); }
float n1(float x) { float i = floor(x), f = x - i; return mix(hash(i), hash(i + 1.), f * f * (3. - 2. * f)); }
void main() {
  float e; float r = length(v), a = atan(v.y, v.x);
  if (uKind == 0) { float k = 6.2832 / 5.; float s = 0.; for (int i = 0; i < 5; i++) { float at = (float(i) + (hash(float(i) + 3.) - .5) * .7) * k; float d = abs(mod(a - at + 3.14159, 6.2832) - 3.14159); float lng = .35 + .6 * hash(float(i) + 11.); s += exp(-d * d * 60. / (r + .15)) * smoothstep(lng, .0, r); } e = s * .9 + exp(-r * r * 26.) * 2.2; }
  else { float x = v.x * .5 + .5, w = (.16 + .42 * sin(min(1., x * 1.25) * 3.1416)) * (.75 + .5 * n1(x * 7.)) ; float y = abs(v.y + (n1(x * 5. + 9.) - .5) * .25 * x); e = smoothstep(w, w * .12, y) * smoothstep(1., .30, x) * (.6 + .8 * n1(x * 11. + 30.)) + exp(-pow(length(vec2(x * 3.4, v.y * 2.2)), 2.) * 2.4) * 1.5; }
  e *= smoothstep(1., .8, max(abs(v.x), abs(v.y))) * uPower; vec3 c = vec3(1., .46, .13) * e + vec3(1., .80, .48) * e * e * .8 + vec3(1., .96, .88) * e * e * e * .35; o = vec4(c * 3.2, 0.); }`];

AIR.smoke = [`#version 300 es
precision highp float; layout(location=0) in vec2 aAt; layout(location=1) in vec4 aSpot; layout(location=2) in vec4 aLook; uniform mat4 uEye; uniform vec3 uX, uY; out vec2 v; out vec3 vPlace; out vec2 vLook;
void main() { float c = cos(aLook.y), s = sin(aLook.y); vec2 q = mat2(c, s, -s, c) * aAt * aSpot.w; vPlace = aSpot.xyz + uX * q.x + uY * q.y; v = aAt; vLook = vec2(aLook.x, aLook.z); gl_Position = uEye * vec4(vPlace, 1.); }`,
`#version 300 es
precision highp float; in vec2 v, vLook; in vec3 vPlace; out vec4 o; uniform vec4 uLamp[5]; uniform vec3 uHue[5]; uniform float uAmbient;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float n2(vec2 p) { vec2 i = floor(p), f = p - i; f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y); }
void main() { float r = length(v); if (r > 1.) discard; vec2 p = v * 1.7 + vLook.y * 37.; p += (vec2(n2(p * 1.6), n2(p * 1.6 + 9.)) - .5) * 1.2; float d = n2(p * 1.5) * .5 + n2(p * 3.1) * .3 + n2(p * 6.3) * .2; d = smoothstep(.22, .95, d + .20 * (1. - r)) * smoothstep(1., .05, r) * 1.5; float a = d * vLook.x; if (a < .002) discard;
  vec3 c = vec3(uAmbient); for (int i = 0; i < 5; i++) if (uLamp[i].w > 0.) { vec3 e = uLamp[i].xyz - vPlace; float q = dot(e, e), f = max(0., 1. - q / (uLamp[i].w * uLamp[i].w)); c += uHue[i] * f * f / (q + .05) * .11; } c /= 1. + .9 * max(c.r, c.g); o = vec4(c * a, a); }`];

class Air {
  constructor(gl) {
    this.gl = gl; this.flashP = program(gl, ...AIR.flash); this.smokeP = program(gl, ...AIR.smoke);
    this.quad = gl.createVertexArray(); gl.bindVertexArray(this.quad); const corners = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, corners); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.smokeB = gl.createBuffer(); this.smokeV = gl.createVertexArray(); gl.bindVertexArray(this.smokeV); gl.bindBuffer(gl.ARRAY_BUFFER, corners); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindBuffer(gl.ARRAY_BUFFER, this.smokeB);
    for (const i of [1, 2]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, (i - 1) * 16); gl.vertexAttribDivisor(i, 1); } gl.bindVertexArray(null);
  }

  // flash: { at, way, up, power, seed, size }, smoke: instances
  // Into the picture that is bound, over what is there and behind what is nearer.
  draw(view, flash, smoke) {
    const gl = this.gl; gl.enable(gl.DEPTH_TEST); gl.depthMask(false); gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND);
    if (smoke.length) { gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); const p = this.smokeP; gl.useProgram(p.p); gl.uniformMatrix4fv(p.at.uEye, false, view.eye); gl.uniform3fv(p.at.uX, view.right); gl.uniform3fv(p.at.uY, view.up); gl.uniform4fv(p.at.uLamp, view.lamps.flat()); gl.uniform3fv(p.at.uHue, view.hues.flat()); gl.uniform1f(p.at.uAmbient, view.ambient ?? 0.012); gl.bindVertexArray(this.smokeV); gl.bindBuffer(gl.ARRAY_BUFFER, this.smokeB); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(smoke), gl.DYNAMIC_DRAW); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, smoke.length / 8); }
    if (flash && flash.power > 0.01) { gl.blendFunc(gl.ONE, gl.ONE); const p = this.flashP, u = p.at, f = flash; gl.useProgram(p.p); gl.uniformMatrix4fv(u.uEye, false, view.eye); gl.bindVertexArray(this.quad); const go = (at, x, y, kind, seed, k) => { gl.uniform3fv(u.uAt, at); gl.uniform3fv(u.uX, x); gl.uniform3fv(u.uY, y); gl.uniform1i(u.uKind, kind); gl.uniform1f(u.uSeed, seed); gl.uniform1f(u.uPower, k * f.power); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };
      const s = f.size, side = V.cross(f.way, f.up), look = V.unit(V.sub(view.from, f.at)), end = Math.abs(V.dot(look, f.way)); go(V.mad(f.at, f.way, 0.006), V.mul(view.right, s * 0.62), V.mul(view.up, s * 0.62), 0, f.seed, 0.35 + 0.65 * end); for (let i = 0; i < 3; i++) { const a = f.seed + i * 1.05, y = V.add(V.mul(side, Math.cos(a)), V.mul(f.up, Math.sin(a))), face = Math.abs(V.dot(V.cross(f.way, y), look)); go(V.mad(f.at, f.way, s * 0.9), V.mul(f.way, s * 0.9), V.mul(y, s * 0.42), 1, f.seed + i * 7.7, 0.75 * face); } }
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
  }
}

// Powder smoke: puffs from the muzzle and the port, a thread from a hot barrel.
class Smoke {
  constructor(random) { this.list = []; this.random = random; this.wait = 0; }
  puff(at, v, size, dense, life, grow) { if (this.list.length > 90) this.list.shift(); const r = this.random; this.list.push({ at, v, size, dense, life, grow, age: 0, turn: r() * 6.28, spin: (r() - 0.5) * 1.2, seed: r() }); }
  shot(muzzle, way, port, up) { const r = this.random, j = (k) => [(r() - 0.5) * k, (r() - 0.5) * k, (r() - 0.5) * k]; this.puff(V.mad(muzzle, way, 0.02), V.add(V.mul(way, 2.2), j(0.4)), 0.012, 0.085, 0.8, 0.11); this.puff(V.mad(muzzle, way, 0.05), V.add(V.mul(way, 3.4), j(0.5)), 0.018, 0.060, 1.2, 0.15); this.puff(port, V.add(V.mul(up, 0.55), j(0.15)), 0.006, 0.055, 0.7, 0.06); }
  step(dt, muzzle, heat) {
    this.wait -= dt; if (heat > 0.22 && this.wait <= 0) { this.wait = 0.045; const r = this.random; this.puff(muzzle, [(r() - 0.5) * 0.02, 0.05, (r() - 0.5) * 0.02], 0.0032, 0.085 * Math.min(1, heat * 1.6), 1.6, 0.024); }
    for (const p of this.list) { p.age += dt; const slow = Math.exp(-dt * 5.5); p.v = [p.v[0] * slow + 0.012 * Math.sin(p.age * 3 + p.seed * 9) * dt * 6, p.v[1] * slow + 0.42 * dt, p.v[2] * slow + 0.012 * Math.cos(p.age * 2.6 + p.seed * 7) * dt * 6]; p.at = V.mad(p.at, p.v, dt); p.turn += p.spin * dt; }
    this.list = this.list.filter((p) => p.age < p.life);
  }
  instances(from) { const far = (p) => { const d = V.sub(p.at, from); return V.dot(d, d); }; return [...this.list].sort((a, b) => far(b) - far(a)).flatMap((p) => { const u = p.age / p.life, size = p.size + p.grow * (1 - (1 - u) ** 2); return [...p.at, size, p.dense * Math.min(1, u * 14) * (1 - u) ** 1.6, p.turn, p.seed, 0]; }); }
}
