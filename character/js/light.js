// Lights of the lab: up to three lamps with shadows, and the surroundings as a
// picture for reflections plus nine numbers for the soft light.
import { settings, program, bind, texture, target, SCREEN, screen, norm, add, scale, multiply, lookAt, ortho } from "./gl.js";
export const LIGHTS = {
  street: {
    name: "Street lamp",
    lamps: [
      { at: [-0.62, 0.72, 0.58], hue: [2.5, 1.62, 0.86], soft: 0.0045, size: 0.05 },
      { at: [0.86, -0.52, 0.34], hue: [0.13, 0.25, 0.42], soft: 0.006, size: 0.12 },
      { at: [-0.75, -0.8, 0.2], hue: [0.72, 0.4, 0.17], soft: 0.004, size: 0.05 },
    ],
    up: [0.006, 0.009, 0.014], rim: [0.018, 0.017, 0.019], down: [0.02, 0.013, 0.008],
    boxes: [
      { at: [-0.62, 0.72, 0.58], w: 0.09, h: 0.13, hue: [13, 8.4, 4.5], edge: 0.3, keep: 0 },
      { at: [0.9, 0.35, 0.05], w: 0.16, h: 0.3, hue: [0.5, 0.26, 0.1], edge: 0.2 },
      { at: [0.8, -0.6, 0.3], w: 0.5, h: 0.4, hue: [0.05, 0.09, 0.15], edge: 0.6 },
      { at: [-0.2, 1, -0.5], w: 0.9, h: 0.25, hue: [0.07, 0.04, 0.02], edge: 0.8 },
    ],
    back: [0.006, 0.006, 0.008], exposure: 1,
  },
  workshop: { // the light of the picture she was drawn in, fitted to the colours of the skin there
    name: "Workshop",
    lamps: [
      { at: [0.358, 0.876, 0.324], hue: [1.026, 0.835, 0.784], soft: 0.02, size: 0.12 },
      { at: [0.42, -0.95, 0.18], hue: [0.584, 0.248, 0.076], soft: 0.004, size: 0.06 },
      { at: [-0.9, -0.332, 0.325], hue: [0.218, 0.104, 0.0415], soft: 0.004, size: 0.06 },
    ],
    up: [0.202, 0.15, 0.088], rim: [0.289, 0.195, 0.103], down: [0.162, 0.09, 0.04],
    boxes: [
      { at: [0.358, 0.876, 0.324], w: 0.24, h: 0.3, hue: [2.33, 2.14, 2.24], edge: 0.25, keep: 0 },
      { at: [0.85, 0.45, 0.3], w: 0.5, h: 0.7, hue: [0.873, 0.648, 0.378], edge: 0.6 },
      { at: [-0.75, 0.6, 0.35], w: 0.3, h: 0.7, hue: [0.385, 0.351, 0.283], edge: 0.3 },
      { at: [0.42, -0.95, 0.2], w: 0.2, h: 0.3, hue: [2.34, 0.925, 0.263], edge: 0.4, keep: 0 },
    ],
    back: [0.022, 0.0125, 0.0075], exposure: 1,
  },
  studio: {
    name: "Studio",
    lamps: [
      { at: [-0.6, 0.85, 0.62], hue: [1.62, 1.62, 1.62], soft: 0.009, size: 0.2 },
      { at: [0.95, 0.55, 0.15], hue: [0.3, 0.3, 0.3], soft: 0.012, size: 0.3 },
      { at: [0.55, -0.85, 0.55], hue: [0.95, 0.95, 0.95], soft: 0.006, size: 0.12 },
    ],
    up: [0.2, 0.2, 0.2], rim: [0.13, 0.13, 0.13], down: [0.1, 0.1, 0.1],
    boxes: [
      { at: [-0.6, 0.85, 0.62], w: 0.36, h: 0.46, hue: [3.6, 3.6, 3.6], edge: 0.06, keep: 0 },
      { at: [0.95, 0.55, 0.15], w: 0.3, h: 0.62, hue: [0.85, 0.85, 0.85], edge: 0.12, keep: 0 },
      { at: [0.55, -0.85, 0.55], w: 0.2, h: 0.5, hue: [2.4, 2.4, 2.4], edge: 0.08, keep: 0 },
    ],
    back: [0.045, 0.045, 0.046], exposure: 1,
  },
  overcast: {
    name: "Overcast",
    lamps: [{ at: [-0.25, 0.35, 0.92], hue: [0.5, 0.52, 0.55], soft: 0.03, size: 0.6 }],
    up: [0.98, 1.03, 1.12], rim: [0.56, 0.59, 0.64], down: [0.15, 0.14, 0.125],
    boxes: [{ at: [-0.3, 0.6, 0.85], w: 0.9, h: 0.6, hue: [0.42, 0.42, 0.42], edge: 0.9 }],
    back: [0.2, 0.21, 0.225], exposure: 1,
  },
  neon: {
    name: "Neon",
    lamps: [
      { at: [-0.95, 0.5, 0.12], hue: [2.0, 0.11, 0.72], soft: 0.009, size: 0.2 },
      { at: [0.92, 0.42, 0.22], hue: [0.05, 0.62, 0.95], soft: 0.009, size: 0.2 },
      { at: [0.1, -1, 0.4], hue: [0.85, 0.4, 0.06], soft: 0.006, size: 0.1 },
    ],
    up: [0.012, 0.014, 0.03], rim: [0.028, 0.016, 0.034], down: [0.016, 0.012, 0.02],
    boxes: [
      { at: [-0.95, 0.5, 0.12], w: 0.06, h: 0.75, hue: [17, 0.9, 6.2], edge: 0.2, keep: 0 },
      { at: [0.92, 0.42, 0.22], w: 0.07, h: 0.62, hue: [0.4, 5.2, 8.2], edge: 0.2, keep: 0 },
      { at: [0.75, 0.75, -0.25], w: 0.5, h: 0.04, hue: [0.3, 2.4, 3.6], edge: 0.2 },
    ],
    back: [0.012, 0.008, 0.016], exposure: 1,
  },
};
const SKY = `
in vec2 uv; layout(location=0) out vec4 o;
uniform mat3 face; uniform vec3 up_,rim_,down_; uniform vec4 boxAt[8]; uniform vec4 boxHue[8]; uniform vec2 boxSize[8]; uniform float only;
vec3 sky(vec3 d){
    float h=d.z; vec3 c=mix(rim_,h>0.?up_:down_,pow(abs(h),.62));
    for(int i=0;i<8;i++){
        if(boxHue[i].w<=0.||boxAt[i].w<only)continue;
        vec3 a=boxAt[i].xyz; float f=dot(d,a); if(f<=.02)continue;
        vec3 r=normalize(cross(vec3(0.,0.,1.),a)),t=cross(a,r); vec2 q=abs(vec2(dot(d,r),dot(d,t))/f)/boxSize[i]; float e=boxHue[i].w;
        c+=boxHue[i].rgb*smoothstep(1.,1.-e,q.x)*smoothstep(1.,1.-e,q.y);
    }
    return c;
}`;
const RAW = SKY + `void main(){vec2 q=uv*2.-1.;o=vec4(sky(normalize(face*vec3(q,1.))),1.);}`;
const BLUR = `
in vec2 uv; layout(location=0) out vec4 o; uniform mat3 face; uniform samplerCube sharp; uniform float rough;
void main(){
    vec3 n=normalize(face*vec3(uv*2.-1.,1.)),t=normalize(cross(abs(n.z)<.9?vec3(0.,0.,1.):vec3(1.,0.,0.),n)),b=cross(n,t),s=vec3(0.); float a=rough*rough,w=0.; if(rough<.1){o=vec4(textureLod(sharp,n,0.).rgb,1.);return;}
    for(int i=0;i<384;i++){
        float u=(float(i)+.5)/384.,v=fract(float(i)*.61803398875),c=sqrt((1.-u)/(1.+(a*a-1.)*u)),k=sqrt(1.-c*c),f=v*6.2831853; vec3 h=t*k*cos(f)+b*k*sin(f)+n*c,l=2.*dot(n,h)*h-n; float nl=dot(n,l);
        if(nl<=0.)continue; float q=max(1e-6,c*c*(a*a-1.)+1.),D=a*a/(3.14159*q*q),pdf=D*.25+1e-4,lod=max(0.,.5*log2(6.*256.*256./(12.566*384.*pdf))+.7-1.);
        s+=textureLod(sharp,l,min(lod,6.)).rgb*nl; w+=nl;}
    o=vec4(s/w,1.);
}`;
const FACES = [
  [0, 0, -1, 0, -1, 0, 1, 0, 0], [0, 0, 1, 0, -1, 0, -1, 0, 0], [1, 0, 0, 0, 0, 1, 0, 1, 0],
  [1, 0, 0, 0, 0, -1, 0, -1, 0], [1, 0, 0, 0, -1, 0, 0, 0, 1], [-1, 0, 0, 0, -1, 0, 0, 0, -1],
];
export const SHADE_ = 2048;
export function createLight(gl, size = SHADE_) {
  let SHADE = size;
  const CUBE = gl.TEXTURE_CUBE_MAP, S = 256, L = 7,
    raw = program(gl, SCREEN, RAW), blur = program(gl, SCREEN, BLUR),
    cube = () => { const t = gl.createTexture(); gl.bindTexture(CUBE, t); gl.texStorage2D(CUBE, L, gl.RGBA16F, S, S); gl.texParameteri(CUBE, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(CUBE, w, gl.CLAMP_TO_EDGE); return t; };
  gl.activeTexture(gl.TEXTURE0 + settings.unit);
  const sharp = cube(), around = cube(), f = gl.createFramebuffer(), small = 16,
    bowl = texture(gl, gl.RGBA32F, small, small, { min: gl.NEAREST, mag: gl.NEAREST }), bowlF = target(gl, [bowl]),
    paper = () => texture(gl, gl.DEPTH_COMPONENT24, SHADE, SHADE, { depth: 6, min: gl.NEAREST, mag: gl.NEAREST }), shade = paper(),
    shadeF = Array.from({ length: 6 }, (_, i) => { const q = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, q); gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, shade, 0, i); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); return q; }),
    compare = gl.createSampler(), plain = gl.createSampler();
  gl.samplerParameteri(compare, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
  for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) { gl.samplerParameteri(compare, p, gl.LINEAR); gl.samplerParameteri(plain, p, gl.NEAREST); }
  for (const s of [compare, plain]) for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.samplerParameteri(s, w, gl.CLAMP_TO_EDGE);
  const state = { around, shade, compare, plain, sh: new Float32Array(27), dir: new Float32Array(9), hue: new Float32Array(9), soft: new Float32Array(3), size: new Float32Array(3), clip: new Float32Array(96), extent: new Float32Array(2), mean: [0, 0, 0], back: [0, 0, 0], exposure: 1, count: 0, dirs: [] };
  const spin = (a, t) => { const c = Math.cos(t), s = Math.sin(t); return [c * a[0] - s * a[1], s * a[0] + c * a[1], a[2]]; };
  /** preset: a LIGHTS entry. turn: radians about the upright axis. */
  function set(preset, turn = 0, power = 1) {
    const boxes = preset.boxes.map((b) => ({ keep: 1, ...b, at: norm(spin(b.at, turn)) }));
    state.count = preset.lamps.length;
    state.dirs = preset.lamps.map((l) => norm(spin(l.at, turn)));
    state.hue.fill(0);
    preset.lamps.forEach((l, i) => { state.dir.set(state.dirs[i], i * 3); state.hue.set(l.hue.map((v) => v * power), i * 3); state.soft[i] = l.soft; state.size[i] = l.size; });
    state.back = preset.back; state.exposure = preset.exposure;
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
    const paint = (face, only) => {
      gl.useProgram(raw.program);
      gl.uniformMatrix3fv(raw.face, false, FACES[face]);
      gl.uniform3fv(raw.up_, scale(preset.up, power)); gl.uniform3fv(raw.rim_, scale(preset.rim, power)); gl.uniform3fv(raw.down_, scale(preset.down, power));
      const at = new Float32Array(32), hue = new Float32Array(32), size = new Float32Array(16);
      boxes.forEach((b, i) => { at.set([...b.at, b.keep], i * 4); hue.set([...scale(b.hue, power), b.edge], i * 4); size.set([b.w, b.h], i * 2); });
      gl.uniform4fv(raw.boxAt, at); gl.uniform4fv(raw.boxHue, hue); gl.uniform2fv(raw.boxSize, size); gl.uniform1f(raw.only, only);
      screen(gl);
    };
    gl.activeTexture(gl.TEXTURE0 + settings.unit);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.viewport(0, 0, S, S);
    for (let i = 0; i < 6; i++) { gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, sharp, 0); paint(i, 0); }
    gl.activeTexture(gl.TEXTURE0 + settings.unit); gl.bindTexture(CUBE, sharp); gl.generateMipmap(CUBE);
    for (let l = 0; l < L; l++) {
      gl.viewport(0, 0, S >> l, S >> l);
      for (let i = 0; i < 6; i++) {
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, around, l);
        gl.useProgram(blur.program); bind(gl, blur, "sharp", sharp, CUBE);
        gl.uniformMatrix3fv(blur.face, false, FACES[i]); gl.uniform1f(blur.rough, Math.max(0.02, l / (L - 1)));
        screen(gl);
      }
    }
    // Soft light: everything but the lamps' own reflections, which shine by
    // themselves with a shadow.
    const sh = new Float64Array(27), px = new Float32Array(small * small * 4);
    let sum = 0;
    gl.viewport(0, 0, small, small);
    for (let i = 0; i < 6; i++) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, bowlF); paint(i, 1);
      gl.readPixels(0, 0, small, small, gl.RGBA, gl.FLOAT, px);
      for (let y = 0; y < small; y++)
        for (let x = 0; x < small; x++) {
          const u = ((x + 0.5) / small) * 2 - 1, v = ((y + 0.5) / small) * 2 - 1, m = FACES[i], r2 = 1 + u * u + v * v, w = 1 / (r2 * Math.sqrt(r2)),
            d = norm([m[0] * u + m[3] * v + m[6], m[1] * u + m[4] * v + m[7], m[2] * u + m[5] * v + m[8]]), [a, b, c] = d,
            Y = [0.282095, 0.488603 * b, 0.488603 * c, 0.488603 * a, 1.092548 * a * b, 1.092548 * b * c, 0.315392 * (3 * c * c - 1), 1.092548 * a * c, 0.546274 * (a * a - b * b)];
          sum += w;
          for (let k = 0; k < 9; k++) for (let q = 0; q < 3; q++) sh[k * 3 + q] += Y[k] * w * px[(y * small + x) * 4 + q];
        }
    }
    // Folded with a cosine and divided by pi: what a white matt surface shows.
    const A = [1, 2 / 3, 2 / 3, 2 / 3, 0.25, 0.25, 0.25, 0.25, 0.25], K = [0.282095, 0.488603, 0.488603, 0.488603, 1.092548, 1.092548, 0.315392, 1.092548, 0.546274];
    for (let k = 0; k < 9; k++) for (let q = 0; q < 3; q++) state.sh[k * 3 + q] = ((sh[k * 3 + q] * 4 * Math.PI) / sum) * A[k] * K[k];
    state.mean = [state.sh[0], state.sh[1], state.sh[2]];
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  /** Point the lamps' shadow pictures: one over all of her, one over the head. */
  function aim(whole, head, alone = false) { // alone: without the head's own picture
    const boxes = [[whole, 1.12], [head, 0.24]];
    state.extent.set([1.12, 0.24]);
    for (let i = 0; i < 3; i++)
      boxes.forEach(([c, r], k) => {
        if (i >= state.count) return;
        if (k && alone) { state.clip.fill(0, (i * 2 + 1) * 16, (i * 2 + 2) * 16); state.clip.set([9, 9, 9, 1], (i * 2 + 1) * 16 + 12); return; }
        const d = state.dirs[i], up = Math.abs(d[2]) > 0.95 ? [0, 1, 0] : [0, 0, 1], v = lookAt(add(c, d, 3), c, up), t = (2 * r) / SHADE;
        v[12] = Math.round(v[12] / t) * t; v[13] = Math.round(v[13] / t) * t; // steps of whole points: no crawling edges
        state.clip.set(multiply(ortho(r, r, 1, 5), v), (i * 2 + k) * 16);
      });
  }
  /** Her shadows in more or fewer points. They are drawn afresh in every picture. */
  function resize(n) {
    if (n === SHADE) return; SHADE = n; gl.deleteTexture(state.shade); state.shade = paper();
    shadeF.forEach((q, i) => { gl.bindFramebuffer(gl.FRAMEBUFFER, q); gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, state.shade, 0, i); }); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  return { state, set, aim, resize, shadeF, get size() { return SHADE; } };
}
export const LAMPS = `
uniform vec3 lampDir[3],lampHue[3]; uniform float lampSoft[3],lampSize[3]; uniform int lamps;
uniform highp sampler2DArrayShadow shades; uniform mat4 shadeClip[6]; uniform vec2 shadeSpan;
uniform vec3 sh[9]; uniform samplerCube around; uniform sampler2D split;
#ifdef FULL
uniform highp sampler2DArray depths_;
const int TAPS=20;
#else
const int TAPS=10;
#endif
/** Share of a lamp that reaches p, and in y how many metres of her it passed. */
float reachIn(int i,int k,vec3 s,float span,out float inside){
    s=s*.5+.5; float r=max(lampSoft[i],k%2==0?.0022:.0009)/(2.*span),v=0.;
    if(s.x<0.||s.y<0.||s.x>1.||s.y>1.){inside=9.;return 1.;}
    float turn=6.2831853*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))); vec2 w=vec2(cos(turn),sin(turn));
#ifndef FULL
    w=vec2(1.,0.);
#endif
    for(int j=0;j<TAPS+none;j++){v+=texture(shades,vec4(s.xy+w*r*sqrt((float(j)+.5)/float(TAPS)),float(k),s.z)); w=vec2(w.x*-.7373689-w.y*.6754903,w.x*.6754903+w.y*-.7373689);}
#ifdef FULL
    inside=max(0.,s.z-texture(depths_,vec3(s.xy,float(k))).r)*4.;
#else
    inside=0.;
#endif
    return v/float(TAPS);
}
float lampReach(int i,vec3 p,vec3 n,out float inside){ // the head has a picture of its own; toward its border it gives way to the one of all of her
    vec3 near=(shadeClip[i*2+1]*vec4(p+n*.0012+lampDir[i]*.0006,1.)).xyz; float m=max(abs(near.x),abs(near.y)),far=smoothstep(.62,.96,m),a=1.,b=1.,ia=0.,ib=0.;
    if(far<1.)a=reachIn(i,i*2+1,near,shadeSpan.y,ia);
    if(far>0.)b=reachIn(i,i*2,(shadeClip[i*2]*vec4(p+n*.004+lampDir[i]*.002,1.)).xyz,shadeSpan.x,ib);
    inside=mix(ia,ib,step(.5,far)); return mix(a,b,far);
}
/** The game's film drains colour, most where it is dark. An iris gets as much more as it will lose there. */
uniform float stock; vec3 rich(vec3 c){float g=dot(c,vec3(.32,.55,.13)); return max(vec3(0.),g+(c-g)*(1.+stock));}
vec3 soft(vec3 n){return max(vec3(0.),sh[0]+sh[1]*n.y+sh[2]*n.z+sh[3]*n.x+sh[4]*n.x*n.y+sh[5]*n.y*n.z+sh[6]*(3.*n.z*n.z-1.)+sh[7]*n.x*n.z+sh[8]*(n.x*n.x-n.y*n.y));}
float pow5(float x){float y=x*x;return y*y*x;}
/** GGX times visibility times pi: multiply by light, F and n.l. A wide lamp
    softens the glint and keeps its energy. */
float glint(float a,float nh,float nl,float nv,float widen){
    float k=min(1.,a+widen*.5),b2=k*k,d=nh*nh*(b2-1.)+1.;
    float v=nl*sqrt(nv*nv*(1.-b2)+b2)+nv*sqrt(nl*nl*(1.-b2)+b2);
    return b2/(d*d)*.5/max(v,1e-5);
}
`;
