// Sable: her body, skin, hair and clothes. Put together by pipeline/sable.py,
// so change it there and not here. Credits: data/SABLE.txt
const SABLE = (() => {
// ---------------------------------------------------------------- gl.js
const gl_ = (() => {
// Small WebGL2 helpers.
const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler3D;
precision highp sampler2DArray;
#define NONE
uniform int none; // always 0: a loop up to 27+none is not written out 27 times over, so the program is built in half the time
float sq(float x){return x*x;}
`;
/** For a game that draws her in its own picture: which programs to leave out, what to add to a material, where the camera block is bound. */
const settings = { light: false, soon: false, early: false, later: null, edit: null, block: 7, unit: 0, pause: (promise) => promise, breath: async () => {}, easy: async () => {} }; // easy: a breath, but only once this picture's share of the time is used up
const waiting = new Map(), early = new Map(), text_ = (s) => s.replace(/\s+/g, " ").slice(-60);
/** Starts building a program. Many build side by side; call ready() before use. */
function program(gl, vertex, fragment, defines = "", u = {}) {
  const wait = settings.light && defines.includes("#define FULL"); // not needed yet, perhaps never. soon: but start with it, so that it is built beside the others
  if (wait && !settings.soon) { settings.later?.push(() => program(gl, vertex, fragment, defines, u)); return u; }
  if (settings.edit && !wait && !defines.includes("#define MASK")) fragment = settings.edit(fragment);
  const key = defines + vertex + fragment, done = early.get(key);
  if (done && !settings.early) { early.delete(key); if (wait) settings.later.push(() => waiting.set(done.u, done.list)); else waiting.set(done.u, done.list); return done.u; }
  const p = gl.createProgram(), list = []; u.program = p;
  for (const [kind, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const s = gl.createShader(kind);
    gl.shaderSource(s, HEAD + defines + text);
    gl.compileShader(s);
    gl.attachShader(p, s);
    list.push([s, HEAD + defines + text]);
  }
  gl.linkProgram(p);
  if (settings.early) early.set(key, { u, list }); else if (wait) settings.later.push(() => waiting.set(u, list)); else waiting.set(u, list);
  settings.made?.push([p, defines, fragment.slice(-60), u]);
  return u;
}
async function ready(gl) {
  const quick = gl.getExtension("KHR_parallel_shader_compile");
  if (quick) while ([...waiting.keys()].some((u) => !gl.getProgramParameter(u.program, quick.COMPLETION_STATUS_KHR))) await settings.pause(new Promise((r) => setTimeout(r, 15)));
  // First everything that has to be asked, then everything that is only told: a question waits for what was told before it.
  const told = []; for (const [u, list] of [...waiting]) { waiting.delete(u); told.push(inspect(gl, u, list)); await settings.easy(); }
  for (const tell of told) { tell(); await settings.easy(); }
}
/** Whether a program can be used at once. wait: stop until it can. */
function made(gl, u, wait = true) {
  const list = waiting.get(u); if (!list) return true;
  const quick = gl.getExtension("KHR_parallel_shader_compile"); if (!wait && quick && !gl.getProgramParameter(u.program, quick.COMPLETION_STATUS_KHR)) return false;
  waiting.delete(u); inspect(gl, u, list)(); return true;
}
function inspect(gl, u, list) {
  const p = u.program;
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    let log = gl.getProgramInfoLog(p) || "";
    for (const [s, text] of list) {
      const l = gl.getShaderInfoLog(s);
      if (!l) continue;
      const lines = text.split("\n");
      log += "\n" + l + [...l.matchAll(/ERROR: 0:(\d+)/g)].slice(0, 6).map((m) => m[1] + ": " + (lines[m[1] - 1] || "").slice(0, 300)).join("\n");
    }
    throw new Error(log);
  }
  let unit = settings.unit; const samplers = [];
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
    const a = gl.getActiveUniform(p, i),
      name = a.name.replace(/\[0\]$/, "");
    if (name.includes(".")) continue;
    const at = gl.getUniformLocation(p, a.name);
    if (!at) continue;
    u[name] = at;
    if (SAMPLERS.has(a.type)) {
      const units = new Int32Array(a.size).map(() => unit++);
      samplers.push([at, units]);
      u["#" + name] = units[0];
    }
  }
  const block = gl.getUniformBlockIndex(p, "View");
  return () => { gl.useProgram(p); for (const [at, units] of samplers) gl.uniform1iv(at, units); if (block !== gl.INVALID_INDEX) gl.uniformBlockBinding(p, block, settings.block); };
}
const SAMPLERS = new Set([0x8b5e, 0x8b5f, 0x8b60, 0x8b62, 0x8dc1, 0x8dc4, 0x8dc5, 0x8dd2, 0x8dca]);
/** Bind a texture to a named sampler of a program. */
function bind(gl, u, name, texture, target = gl.TEXTURE_2D, sampler = null) {
  const unit = u["#" + name];
  if (unit === undefined) return;
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(target, texture);
  gl.bindSampler(unit, sampler);
}
function texture(gl, format, w, h, { levels = 1, min = gl.LINEAR, mag = gl.LINEAR, wrap = gl.CLAMP_TO_EDGE, depth = 0, target, aniso = 8 } = {}) {
  const t = gl.createTexture(),
    T = target || (depth ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D);
  gl.activeTexture(gl.TEXTURE0 + settings.unit);
  gl.bindTexture(T, t);
  if (depth) gl.texStorage3D(T, levels, format, w, h, depth);
  else gl.texStorage2D(T, levels, format, w, h);
  if (levels > 1 && aniso) { const e = gl.getExtension("EXT_texture_filter_anisotropic"); if (e) gl.texParameterf(T, e.TEXTURE_MAX_ANISOTROPY_EXT, aniso); }
  gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, min);
  gl.texParameteri(T, gl.TEXTURE_MAG_FILTER, mag);
  gl.texParameteri(T, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(T, gl.TEXTURE_WRAP_T, wrap);
  return t;
}
function target(gl, textures, depth) { // (whether it is whole is not asked while a game waits)
  const f = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, f);
  textures.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0));
  if (depth) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
  gl.drawBuffers(textures.length ? textures.map((_, i) => gl.COLOR_ATTACHMENT0 + i) : [gl.NONE]);
  const s = settings.trust ? gl.FRAMEBUFFER_COMPLETE : gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  if (s !== gl.FRAMEBUFFER_COMPLETE) throw new Error("framebuffer " + s.toString(16));
  return f;
}
const SCREEN = `
out vec2 uv;
void main(){
    vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1)*2.;
    uv=q; gl_Position=vec4(q*2.-1.,0.,1.);
}`;
let empty;
function screen(gl) {
  empty ||= gl.createVertexArray();
  gl.bindVertexArray(empty);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}
// ---- matrices, column major
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k],
  dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); },
  scale = (a, k) => a.map((v) => v * k);
function multiply(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++)
      for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
}
function lookAt(eye, at, up = [0, 0, 1]) {
  const f = norm(sub(at, eye)), s = norm(cross(f, up)), t = cross(s, f);
  return new Float32Array([s[0], t[0], -f[0], 0, s[1], t[1], -f[1], 0, s[2], t[2], -f[2], 0, -dot(s, eye), -dot(t, eye), dot(f, eye), 1]);
}
function perspective(fov, aspect, near, far) {
  const f = 1 / Math.tan(fov / 2);
  return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0]);
}
function ortho(w, h, near, far) {
  return new Float32Array([1 / w, 0, 0, 0, 0, 1 / h, 0, 0, 0, 0, 2 / (near - far), 0, 0, 0, (far + near) / (near - far), 1]);
}
return { SCREEN, add, bind, cross, dot, lookAt, made, multiply, norm, ortho, perspective, program, ready, scale, screen, settings, sub, target, texture };
})();
// ---------------------------------------------------------------- files.js
const files_ = (() => {
// Everything that is not a program comes through here, so that a page that
// cannot fetch (one file opened from a disk) can hand the bytes over itself.
const files = { load: async (name) => { const r = await fetch(name); if (!r.ok) throw new Error(name + " is missing"); return r.arrayBuffer(); } };
const text = async (name) => new TextDecoder().decode(await files.load(name));
const unpack = async (name) => new Response(new Blob([await files.load(name)]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
return { files, text, unpack };
})();
// ---------------------------------------------------------------- ageing.js
const ageing_ = (() => {
// How a face ages. One number of years, how much sun it has had and how readily
// it creases decide when each kind of line comes, how deep it gets, what sinks
// and what sags, and how colour goes out of lips and brows. Every line can also
// be set by hand. Where the numbers come from: research.md, "Ageing".
const LINES = ["forehead", "frown", "crow's feet", "under eyes", "nose to mouth", "mouth corners", "lips", "cheeks", "neck", "hands", "forearms"];
/** Years when a line first stays without moving the face, and when it is full. */
const COMES = { forehead: [32, 82], frown: [39, 84], "crow's feet": [29, 78], "under eyes": [33, 80], "nose to mouth": [31, 82], "mouth corners": [44, 84], lips: [47, 84], cheeks: [48, 86], neck: [38, 86], hands: [30, 80], forearms: [36, 84] };
/** Lines that sunlight brings on early; the others follow muscles and weight. */
const SUNNY = { forehead: 0.6, frown: 0.4, "crow's feet": 1, "under eyes": 0.8, "nose to mouth": 0.3, "mouth corners": 0.3, lips: 1, cheeks: 1, neck: 0.9, hands: 0.8, forearms: 0.9 };
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), ramp = (x, a, b) => clamp((x - a) / (b - a));
const yearsOf = (v) => 20 + 60 * v.age;
/** All that age does to one person. v: the settings of a character. */
function ageing(v) {
  const years = yearsOf(v), sun = v.sun, dark = Math.log(Math.max(v.melanin, 0.004) / 0.012) / Math.log(0.12 / 0.012), late = 12 * clamp(dark), lit = (sun - 0.4) * 22 * (1 - 0.55 * clamp(dark));
  const at = LINES.map((k) => clamp(ramp(years - late + lit * SUNNY[k], ...COMES[k]) ** 1.15 * v.wrinkles * 2 + (v.lines[k] || 0), 0, 1.15));
  const old = ramp(years, 32, 85), sag = ramp(years - late * 0.6, 34, 86) ** 1.25, spots = ramp(years + lit, 34, 80) * (0.35 + 0.9 * sun);
  return {
    years, lines: at, sag: sag * v.sagging * 2,
    dry: ramp(years, 45, 80), yellow: old * (0.35 + 0.5 * sun), spots, uneven: spots * (0.5 + 0.7 * clamp(dark)), threads: ramp(years + lit, 38, 80) * (1 - 0.7 * clamp(dark)) * (0.3 + 0.8 * sun), faded: old,
    grey: clamp(ramp(years, 36 + 8 * clamp(dark), 84) ** 2 * 1.15 * v.greying * 2),
  };
}
/** The settings of a character with the years laid over them. */
function aged(v) {
  const g = ageing(v), more = (a, b) => clamp(a + b);
  return {
    ...v, ageing: g, grey: Math.max(v.grey, g.grey), circles: more(v.circles, 0.22 * g.faded), sunspots: more(v.sunspots, 0.5 * g.spots), oiliness: v.oiliness * (1 - 0.45 * g.dry), veins: more(v.veins, 0.15 * g.faded),
    carotene: v.carotene + 0.42 * g.yellow, blood: v.blood * (1 - 0.13 * g.faded), brows: v.brows * (1 - 0.18 * g.faded), lashes: v.lashes * (1 - 0.3 * g.faded), lipMoist: v.lipMoist * (1 - 0.35 * g.dry),
    eyes: { ...v.eyes, yellowing: more(v.eyes.yellowing, 0.22 * g.faded), ageRing: more(v.eyes.ageRing, 0.5 * ramp(g.years, 60, 90)), rim: v.eyes.rim * (1 - 0.35 * g.faded) },
  };
}
/** What sinks and what sags, at 1: centre, reach, how far it moves (metres).
 * Given for her left side; the other side is its mirror. */
const MOVES = [
  [[0.044, 1.58, 0.095], [0.014, 0.013, 0.03], [-0.001, -0.0005, -0.0028]], // the cheek empties
  [[0.038, 1.6, 0.11], [0.014, 0.01, 0.03], [0, -0.0024, -0.0008]], // and slides down
  [[0.032, 1.5785, 0.116], [0.0075, 0.0115, 0.02], [0.0004, -0.0012, 0.002]], // onto the fold beside the nose
  [[0.047, 1.547, 0.075], [0.014, 0.01, 0.03], [0.0022, -0.0032, 0.0008]], // jowl
  [[0.028, 1.535, 0.105], [0.008, 0.007, 0.02], [-0.0006, 0, -0.0015]], // the dip in front of it
  [[0.02, 1.606, 0.122], [0.008, 0.005, 0.02], [0, 0, -0.0015]], // under the eye
  [[0.064, 1.648, 0.07], [0.012, 0.016, 0.03], [-0.0028, 0, -0.0008]], // temple
  [[0.038, 1.64, 0.115], [0.014, 0.007, 0.03], [0, -0.0028, 0.0002]], // outer brow
  [[0.015, 1.642, 0.13], [0.012, 0.007, 0.03], [0, -0.001, 0]],
  [[0, 1.598, 0.155], [0.012, 0.01, 0.02], [0, -0.002, -0.0003]], // tip of the nose
  [[0, 1.568, 0.135], [0.02, 0.006, 0.03], [0, -0.0018, -0.0012]], // the upper lip grows longer and flatter
  [[0.027, 1.562, 0.115], [0.007, 0.006, 0.02], [0, -0.002, 0]], // corners of the mouth
  [[0, 1.515, 0.075], [0.025, 0.012, 0.03], [0, -0.0035, 0.001]], // under the chin
];
/** Moves points of the head in place. eyes: centres of the balls, left alone. */
function sink(points, rest, count, amount, eyes) {
  if (Math.abs(amount) < 1e-3) return;
  for (let i = 0; i < count; i++) {
    const k = i * 3, x = rest[k], y = rest[k + 1], z = rest[k + 2]; if (y < 1.47 || z < 0.0) continue;
    let ax = 0, ay = 0, az = 0; const s = x < 0 ? -1 : 1, X = Math.abs(x);
    for (const [c, r, d] of MOVES) { const one = c[0] === 0, e = ((X - c[0]) / r[0]) ** 2 + ((y - c[1]) / r[1]) ** 2 + ((z - c[2]) / r[2]) ** 2; if (e > 12) continue; const w = Math.exp(-0.5 * e); ax += (one ? 0 : s) * d[0] * w; ay += d[1] * w; az += d[2] * w; }
    let near = 9; for (const e of eyes) near = Math.min(near, Math.hypot(x - e[0], y - e[1], z - e[2])); const q = clamp((near - 0.0145) / 0.008) * amount;
    points[k] += ax * q; points[k + 1] += ay * q; points[k + 2] += az * q;
  }
}
/** The lines themselves, engraved on the undeformed face: height in metres. */
const ENGRAVED = `
uniform float lineAt[${LINES.length}];
/** a crease: d across it, deep, wide; skin pushed aside stands up along it */
float crease(float d,float deep,float wide){float x=d/wide; return deep*(-exp(-x*x)+.38*exp(-sq((abs(x)-1.9)/1.0)));}
float taper(float t,float a,float b,float s){return smoothstep(a-s,a+s,t)*(1.-smoothstep(b-s,b+s,t));}
float engraved(vec3 P,vec3 N,float lip){
    if(part!=0)return 0.; float h=0.,x=P.x,ax=abs(P.x),y=P.y,uneven=.62+.76*value(P*170.,seed+501),shake=.0009*(value(P*95.,seed+503)-.5)+.0004*(value(P*330.,seed+505)-.5),front=smoothstep(.02,.06,P.z);
    float s=lineAt[0]; if(s>0.&&y>1.64){ // the brow lifts: lines across the forehead
        for(int k=0;k<5+none;k++){ float need=float(k)*.17,g=clamp((s-need)/(1.-need*.6),0.,1.2); if(g<=0.)continue; vec3 r=rnd(ivec3(k,7,2),seed+507); float off=k==0?0.:k==1?.0088:k==2?-.0078:k==3?.0168:-.0150;
            float y0=1.6672+off+.0006*cos((x-.003)*170.+float(k)*r.x*6.)-10.*sq(min(0.,x+.008))*(k==0?1.:.55)-(k==0?0.:5.*x*x),l=.030+.014*g-.004*float(k),mid=k==0?.003:(r.y-.5)*.012;
            h+=crease(y-y0+shake*1.6,(.00003+.00042*g)*uneven,.00060+.00036*g)*taper(x,mid-l,mid+l,.008)*(k==0?1.:.45+.55*smoothstep(.3,.6,value(P*vec3(75.,20.,20.)+float(k)*3.,seed+509)));}
    }
    s=lineAt[1]; if(s>0.&&ax<.02&&y>1.625&&y<1.662){ // the brows draw together
        float t=(y-1.637)/.0135,u=clamp(1.-t,0.,1.3),a=x+.0028+.0059*pow(u,1.6),b=x-.0061-.0046*u*u,e=taper(t,-.12,.98+.2*s,.22),deep=(.00006+.00070*s)*uneven,wide=.00125+.00060*s;
        h+=(crease(a+shake,deep,wide)+crease(b+shake,deep*.92,wide))*e; h+=.0006*s*exp(-sq((x-.0015)/.0042))*e;
        if(s>.45)h+=crease(y-1.6312-9.*x*x+shake,(s-.45)*.0009*uneven,.0008)*smoothstep(.011,.007,ax);
    }
    s=lineAt[2]; if(s>0.&&ax>.030&&y>1.59&&y<1.66){ // a fan from the outer corner of the eye
        vec3 c=rimPoints[(P.x>0.?0:32)+15]; float o=length(P.xz-c.xz)*sign(ax-abs(c.x))+.010,v=y-c.y,r=length(vec2(o,v)),an=atan(v,max(o,1e-4));
        for(int k=0;k<6+none;k++){ vec3 q=rnd(ivec3(k,x>0.?1:2,5),seed+511); float need=abs(float(k)-2.5)*.16,g=clamp((s-need)/(1.-need*.5),0.,1.2); if(g<=0.||o<0.)continue; float w=(float(k)-2.5)*.27+.10+.12*(q.x-.5),e=taper(r,.0135+.002*q.y,.0190+.013*g*(.6+.6*q.z),.0022);
            h+=crease((an-w-9.*(r-.012)*(q.x-.4))*r+shake*.7,(.000025+.00026*g)*uneven,.00036+.00026*g)*e; }
    }
    s=lineAt[3]; if(s>0.&&q_lid(P)<.030){ // under the eyes: a crease along the socket and crinkled thin skin
        vec3 nl; vec2 d=q_edge(P,(P.x>0.?0:32)+16,nl).xy; float below=smoothstep(.0002,-.0014,P.y-nl.y)*step(.0015,d.x);
        h+=below*crease(d.x-.0088-.0030*d.y+shake*1.4,(.00004+.00030*s)*uneven,.0008+.0004*s)*taper(d.y,.06,.62+.3*s,.12); h+=below*crease(d.x-.0048+shake,(.00002+.00016*s)*uneven,.0005)*taper(d.y,.15,.85,.12);
        float cr=value(vec3(d.x*1500.+d.y*4.,d.y*26.,3.),seed+521); h-=below*s*.00007*smoothstep(.45,.9,cr)*smoothstep(.013,.006,d.x);
    }
    s=lineAt[4]; if(s>0.&&ax<.045&&y<1.60&&y>1.545){ // from the wing of the nose past the mouth
        float t=(1.5923-y)/.028,u=clamp(t,.02,1.6),x0=.0148+.0154*pow(u,.8),k=.44*pow(u,-.2),d=(ax-x0)/sqrt(1.+k*k)+shake*1.3,e=taper(t,.16,.78+.56*s,.20)*front;
        h+=crease(d,(.00005+.00090*s)*uneven,.0013+.0007*s)*e; h+=(.00016+.0010*s)*exp(-sq((d-.0042)/.0040))*e-.0002*s*exp(-sq((d+.0035)/.003))*e;
    }
    s=lineAt[5]; if(s>0.&&ax>.015&&ax<.045&&y<1.567&&y>1.530){ // from the corners of the mouth down
        float t=(1.5595-y)/.021,d=(ax-.0272-.0042*t)*.98+shake*1.2; h+=crease(d,(.00010+.00075*s)*uneven,.0008+.0007*s)*taper(t,.06,.55+.55*s,.16)*front; h+=.0006*s*exp(-sq((d-.004)/.004))*taper(t,.2,.9,.2)*front;
    }
    s=lineAt[6]; if(s>0.&&ax<.030&&y<1.586&&y>1.540){ // short upright lines round the lips
        float up=smoothstep(1.5605,1.5635,y),X=x/(1.+max(0.,y-1.566)*11.*up+max(0.,1.556-y)*16.),i=floor(X/.0029),f=0.; for(int k=-1;k<2;k++){ vec3 q=rnd(ivec3(int(i)+k+64,up>.5?1:2,9),seed+531); float c=(i+float(k)+.2+.6*q.x)*.0029,l=mix(.0030,.0085,q.y)*(.5+.7*s); f+=crease(X-c+shake*.6,(.00002+.00026*s)*(.35+.9*q.z),.00036+.00014*s)*smoothstep(l,l*.55,up>.5?y-1.5670-2.*sq(ax)*-6.:1.5535-y)*(up>.5?1.:.45); }
        h+=f*mix(1.,.55,lip)*smoothstep(.028,.018,ax)*front;
    }
    s=lineAt[7]; if(s>0.){ // sun-worn cheeks: a net of fine crossing lines
        vec3 q=P*vec3(1.,1.,.8); vec2 a=vec2(dot(q,vec3(.75,.66,.2)),dot(q,vec3(-.66,.75,.1))); float z=smoothstep(.020,.036,ax)*front*(1.-smoothstep(1.606,1.622,y))*smoothstep(1.525,1.545,y),n1=value(vec3(a.x*520.,a.y*95.,1.),seed+541),n2=value(vec3(a.x*95.,a.y*560.,5.),seed+543);
        h-=z*s*.00013*(smoothstep(.55,.92,n1)+smoothstep(.58,.92,n2))*uneven;
    }
    s=lineAt[8]; if(s>0.&&y<1.535){ // rings round the neck
        for(int k=0;k<3;k++){ float g=clamp(s-.2*float(k),0.,1.1); if(g<=0.)continue; float y0=(k==0?1.5030:k==1?1.4880:1.5160)-.10*max(0.,.055-P.z)*.0-1.2*sq(ax)+.0012*sin(x*90.+float(k)*2.); h+=crease(y-y0+shake*2.,(.00008+.00055*g)*uneven,.0008+.0006*g)*smoothstep(-.02,.02,P.z)*smoothstep(1.55,1.53,y); }
    }
    return h;
}
/** Red threads of old sunlight on nose and cheeks. */
float threads_(vec3 P){ if(part!=0)return 0.; float ax=abs(P.x),z=exp(-(sq(ax/.012)+sq((P.y-1.592)/.012))*.8)*smoothstep(.11,.13,P.z)+.8*exp(-(sq((ax-.043)/.016)+sq((P.y-1.594)/.013))*.8); vec3 q=P+.0016*vec3(value(P*420.,seed+551),value(P*420.,seed+552),value(P*420.,seed+553)); float a=abs(value(q*310.,seed+555)-.5),b=abs(value(q*520.,seed+557)-.5); return z*max(smoothstep(.030,.006,a),.7*smoothstep(.034,.008,b))*smoothstep(.35,.65,value(P*130.,seed+559)); }
`;
return { ENGRAVED, LINES, aged, sink };
})();
// ---------------------------------------------------------------- sculpt.js
const sculpt_ = (() => {
// Likeness by hand: soft pushes on the face, fitted to a picture, and the
// mouth: where the lips end, the groove above them, the corners.
/** list: [x, y, z, reach, dx, dy, dz] in metres and millimetres; given for her left, mirrored to the right. x = 0 lies on the middle line.
    An eighth value, 1, marks a push that carries the eye with it: whole within 19 mm, then fading over its reach. */
function carve(points, rest, count, list, eyes) {
  const soft = list.filter((p) => !p[7]), whole = list.filter((p) => p[7]), hold = (d, r) => (d < 0.019 ? 1 : Math.exp(-((d - 0.019) ** 2) / (2 * r * r)));
  for (let i = 0; i < count; i++) {
    const k = i * 3, x = rest[k], y = rest[k + 1], z = rest[k + 2]; if (y < 1.45 || z < 0) continue;
    let ax = 0, ay = 0, az = 0;
    for (const [cx, cy, cz, r, dx, dy, dz] of soft) {
      const e = (y - cy) ** 2 + (z - cz) ** 2, q = 2 * r * r, a = (x - cx) ** 2 + e; if (a < 9 * r * r) { const w = Math.exp(-a / q); ax += (cx ? dx : 0) * w; ay += dy * w; az += dz * w; }
      if (!cx) continue; const b = (x + cx) ** 2 + e; if (b < 9 * r * r) { const w = Math.exp(-b / q); ax -= dx * w; ay += dy * w; az += dz * w; }
    }
    let near = 9; for (const e of eyes) near = Math.min(near, Math.hypot(x - e[0], y - e[1], z - e[2])); const s = Math.min(1, Math.max(0, (near - 0.0145) / 0.006)) * 0.001;
    points[k] += ax * s; points[k + 1] += ay * s; points[k + 2] += az * s;
    for (const [cx, cy, cz, r, dx, dy, dz] of whole) for (const m of [1, -1]) { const w = hold(Math.hypot(x - m * cx, y - cy, (z - cz) * 0.7), r) * 0.001; points[k] += m * dx * w; points[k + 1] += dy * w; points[k + 2] += dz * w; }
  }
  for (const [cx, cy, cz, r, dx, dy, dz] of whole) for (const e of eyes) { const w = hold(Math.hypot(Math.abs(e[0]) - cx, e[1] - cy, (e[2] - cz) * 0.7), r) * 0.001; e[0] += Math.sign(e[0]) * dx * w; e[1] += dy * w; e[2] += dz * w; }
}
/** Where the ear sits: { low, high } are the shifts of the lobe and of the ear's top as [outwards, up, ahead] in millimetres, lobe: how much fuller, 0..1.
    The skin round the ear goes along and lets go over a finger's width. */
function seat(points, rest, count, set) {
  const [l, h] = [set.low || [0, 0, 0], set.high || [0, 0, 0]], full = set.lobe || 0, c = [0.0755, 1.5775, 0.017];
  for (let i = 0; i < count; i++) {
    const k = i * 3, x = rest[k], y = rest[k + 1], z = rest[k + 2], side = Math.sign(x), ax = Math.abs(x); if (y < 1.53 || y > 1.67 || ax < 0.035 || z < -0.07 || z > 0.09) continue;
    const d = Math.hypot(Math.max(0, 0.071 - ax), Math.max(0, y - 1.632, 1.57 - y), Math.max(0, z - 0.024, -0.034 - z)), w = Math.exp(-(d * d) / 0.000162), u = Math.min(1, Math.max(0, (y - 1.575) / 0.05));
    const m = w * 0.001; points[k] += side * m * (l[0] + (h[0] - l[0]) * u); points[k + 1] += m * (l[1] + (h[1] - l[1]) * u); points[k + 2] += m * (l[2] + (h[2] - l[2]) * u);
    if (full && ax > 0.066) { const e = [ax - c[0], y - c[1], z - c[2]], g = full * Math.exp(-(e[0] ** 2 + e[1] ** 2 + e[2] ** 2) / (2 * 0.0065 ** 2)) * Math.min(1, (ax - 0.066) / 0.005); points[k] += side * e[0] * g * 0.8; points[k + 1] += (e[1] < 0 ? e[1] : e[1] * 0.3) * g; points[k + 2] += e[2] * g; }
  }
}
/** Edge of the upper lip, line between the lips, edge of the lower lip: heights on the resting face from the middle to the corner. */
const LIPS = {
  end: 0.02444,
  up: [1.57087, 1.57101, 1.57124, 1.57137, 1.57132, 1.57108, 1.57067, 1.57012, 1.56947, 1.56873, 1.56791, 1.56701, 1.56603, 1.565, 1.56398, 1.56315],
  seam: [1.56502, 1.56499, 1.56494, 1.56492, 1.56491, 1.5649, 1.56487, 1.56479, 1.56465, 1.56445, 1.56419, 1.5639, 1.56362, 1.5634, 1.56328, 1.5633],
  low: [1.5565, 1.55659, 1.55674, 1.55683, 1.55689, 1.55696, 1.55713, 1.55744, 1.55791, 1.55852, 1.55919, 1.55985, 1.56045, 1.56104, 1.56178, 1.56308],
};
const LIP_POINTS = new Float32Array(LIPS.up.flatMap((v, i) => [v, LIPS.seam[i], LIPS.low[i]]));
const MOUTH = `
uniform vec3 mouth[16]; uniform vec4 mouthSet; // how clear the border, how deep the groove above the lip, how far the corners run on, fullness of the painted edge
const float MOUTH_END=${LIPS.end};
vec3 lipsAt(float u){float f=clamp(u,0.,.9999)*15.; int i=int(f); f-=float(i); vec3 b=mouth[i],c=mouth[i+1],a=i>0?mouth[i-1]:c,d=i<14?mouth[i+2]:2.*c-b; return b+.5*f*(c-a+f*(2.*a-5.*b+4.*c-d+f*(3.*(b-c)+d-a)));}
bool atMouth(vec3 P){return part==0&&P.z>.09&&abs(P.x)<.034&&P.y>1.548&&P.y<1.590;}
/** x: metres inside the painted edge (below zero outside), y: height above the line between the lips, z: along, 1 at the corner */
vec3 lipField(vec3 P){float x=abs(P.x),u=x/MOUTH_END; vec3 l=lipsAt(u); float a=l.x+.0002-P.y,b=P.y-l.z+.0001; return vec3(u<1.?min(a,b)*mix(1.,.80,smoothstep(.35,.9,u)):-(x-MOUTH_END)-.0001,P.y-(u<1.?l.y:l.y+.30*(x-MOUTH_END)),u);}
float lipMask(vec3 P,float was,float px){ if(part!=0)return was; if(!atMouth(P))return 0.; vec3 f=lipField(P); float w=max(px*.75,f.y>0.?mix(.00055,.00016,mouthSet.x):mix(.0009,.00036,mouthSet.x)); return smoothstep(-w,w,f.x); }
/** the line between the lips, running on past the corner */
float lipLine(vec3 P){ if(!atMouth(P))return 0.; vec3 f=lipField(P); float past=max(0.,abs(P.x)-MOUTH_END),run=.0012+.0042*mouthSet.z; return exp(-sq(f.y/(.00042+.00010*f.z)))*(1.-smoothstep(run*.35,run,past)); }
float mouthHeight(vec3 P){
    if(part!=0||P.z<.09||abs(P.x)>.036||P.y<1.545||P.y>1.592)return 0.; float x=abs(P.x),h=0.;
    float t=(P.y-1.5712)/.0142,run=smoothstep(-.06,.10,t)*(1.-smoothstep(.72,1.02,t)),wide=mix(.0040,.0028,clamp(t,0.,1.)); // two ridges and the groove between them, from the bow to the nose
    h+=mouthSet.y*run*(.00062*exp(-sq((x-wide)/.00125))-.00115*exp(-sq(x/(wide*.62))));
    if(atMouth(P)){ vec3 f=lipField(P); float above=step(0.,f.y); h+=mouthSet.x*mix(.00016,.00030,above)*exp(-sq((f.x+.00075)/.00055))*smoothstep(1.02,.80,f.z); h-=.00010*mouthSet.x*exp(-sq((f.x-.0001)/.00030));  // the pale rim that borders the red
        float past=max(0.,x-MOUTH_END); h-=(.00035+.00055*mouthSet.z)*lipLine(P)*smoothstep(.55,1.,f.z); h-=.0009*mouthSet.z*exp(-(sq((x-MOUTH_END-.0022)/.0026)+sq((P.y-1.5636)/.0030))); }
    return h;
}
`;
return { LIP_POINTS, MOUTH, carve, seat };
})();
// ---------------------------------------------------------------- body.js
const body_ = (() => {
// Her body on the GNM model: geometry, face controls, eyelids and the rig that
// follows the game's own skeleton. Metres. The file has Y up and looks along
// +Z. `bones` puts it in the game's space: Z up, looking along +Y.
const { dot, cross, norm, sub } = gl_;
const { unpack } = files_;
const { sink } = ageing_;
const { carve, seat } = sculpt_;
const KIND = { i2: Int16Array, u2: Uint16Array, i1: Int8Array, u1: Uint8Array, f4: Float32Array, u4: Uint32Array };
async function loadBody(url) {
  const raw = await unpack(url),
    size = new DataView(raw).getUint32(0, true),
    plan = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, size))),
    a = {};
  for (const [name, [kind, at, count]] of Object.entries(plan.arrays)) a[name] = new KIND[kind](raw, 4 + size + at, count);
  const image = async (name) => createImageBitmap(new Blob([a["image " + name]], { type: "image/webp" }), { colorSpaceConversion: "none", premultiplyAlpha: "none" }),
    images = Object.fromEntries(Object.keys(plan.images).map((n) => [n, () => image(n)])); // unpacked one by one: together they would be 100 MB
  const n = a.position.length / 3,
    skins = plan.skins,
    base = Float32Array.from(a.position, (v) => v / 16000),
    baseNormal = Float32Array.from(a.normal, (v) => v / 127),
    lid = Float32Array.from(a.lid, (v) => v / 2e6),
    part = Uint8Array.from(a.part, (v) => v >> 2),
    layer = Uint8Array.from(a.part, (v) => v & 3),
    index = a.index,
    starts = [0];
  plan.counts.forEach((c, i) => starts.push(starts[i] + c * 3));
  const group = Object.fromEntries(plan.groups.map((g, i) => [g, { first: starts[i], count: plan.counts[i] * 3 }]));
  // Vertices split along the seams of the picture share one normal.
  const seen = new Map(), weld = new Uint16Array(n);
  for (let i = 0; i < n; i++) {
    const key = i < skins ? a.used[i] : -1 - i;
    if (!seen.has(key)) seen.set(key, seen.size);
    weld[i] = seen.get(key);
  }
  const moving = [], sideOf = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    let m = 0;
    for (let s = 0; s < 3; s++) for (let k = 0; k < 3; k++) m = Math.max(m, Math.abs(lid[(s * n + i) * 3 + k]));
    if (m > 2e-5) moving.push(i);
    sideOf[i] = base[i * 3] > 0 ? 0 : 1;
  }
  const inLid = new Uint8Array(n);
  for (const i of moving) inLid[i] = 1;
  const lidTris = [];
  for (let t = 0; t < group.eyes.first; t += 3) if (inLid[index[t]] || inLid[index[t + 1]] || inLid[index[t + 2]]) lidTris.push(t);
  const nearLid = new Uint8Array(n);
  for (const t of lidTris) for (let k = 0; k < 3; k++) nearLid[index[t + k]] = 1;
  const lidSkin = [];
  for (let i = 0; i < skins; i++) if (nearLid[i]) lidSkin.push(i);
  // All that a blink changes, as runs of vertices: only these go to the graphics card again.
  const lidRuns = [];
  for (let i = 0; i < n; i++) {
    if (!inLid[i] && !(i < skins && nearLid[i])) continue;
    const run = lidRuns[lidRuns.length - 1];
    // A short gap is cheaper sent along than left out.
    if (run && i - run[0] - run[1] < 200) run[1] = i - run[0] + 1;
    else lidRuns.push([i, 1]);
  }

  const sum = new Float32Array(seen.size * 3);
  /** Area-weighted normals of `p`, over all skin or over some triangles. */
  function smooth(p, tris) {
    sum.fill(0);
    const one = (t) => {
      const i = index[t] * 3, j = index[t + 1] * 3, k = index[t + 2] * 3,
        ax = p[j] - p[i], ay = p[j + 1] - p[i + 1], az = p[j + 2] - p[i + 2],
        bx = p[k] - p[i], by = p[k + 1] - p[i + 1], bz = p[k + 2] - p[i + 2],
        x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx;
      for (let q = 0; q < 3; q++) {
        const w = weld[index[t + q]] * 3;
        sum[w] += x; sum[w + 1] += y; sum[w + 2] += z;
      }
    };
    if (tris) for (const t of tris) one(t);
    else for (let t = 0; t < group.eyes.first; t += 3) one(t);
    return sum;
  }
  const unit = (s, w, out) => {
    const l = 1 / (Math.hypot(s[w], s[w + 1], s[w + 2]) || 1);
    out[0] = s[w] * l; out[1] = s[w + 1] * l; out[2] = s[w + 2] * l;
  };
  const ears = [1, -1].map((side) => {
    const list = []; if (a.ear) for (let i = 0; i < skins; i++) if (a.ear[i] > 2 && base[i * 3] * side > 0) list.push([i, a.ear[i] / 255]);
    const rim = list.filter(([, w]) => w > 0.05 && w < 0.6), use = rim.length > 4 ? rim : list; return { side, list, use: use.map(([i]) => i), at: [0, 1, 2].map((c) => use.reduce((x, [i]) => x + base[i * 3 + c], 0) / Math.max(1, use.length)) };
  });
  const lidScale = new Float32Array(n).fill(1), plain = new Float32Array(n * 3), tmp = [0, 0, 0];
  smooth(base);
  for (let i = 0; i < skins; i++) { unit(sum, weld[i] * 3, tmp); plain.set(tmp, i * 3); }

  const shaped = base.slice(), shapedNormal = baseNormal.slice(), shapedPlain = plain.slice(),
    position = base.slice(), normal = baseNormal.slice(),
    eyes = plan.eye.centre.map((c) => c.slice());
  // Legs reach further down, the heel stands higher, the foot is shorter. The hips and all above stay where they are.
  const soft = (a_, b_, x) => { const t = Math.min(1, Math.max(0, (x - a_) / (b_ - a_))); return t * t * (3 - 2 * t); }, stretch = { legs: 0, heel: 0, foot: 0 };
  function reach(x, y, z) {
    if (y > 0.93 || Math.abs(x) > 0.3) return [0, 0];
    return [-stretch.legs * Math.min(1, Math.max(0, (0.93 - y) / 0.83)) - stretch.heel * soft(-0.015, 0.095, z) * (1 - soft(0.05, 0.17, y)), -stretch.foot * Math.max(0, z + 0.053) * (1 - soft(0.08, 0.17, y))];
  }
  /** weights: { control name: amount }, 1 is the full reach of a control. */
  function shape(weights) {
    shaped.set(base);
    plan.eye.centre.forEach((c, e) => c.forEach((v, k) => (eyes[e][k] = v)));
    plan.names.forEach((name, m) => {
      const w = weights[name] || 0;
      if (!w) return;
      const s = w * plan.scale[m], at = m * n * 3;
      for (let i = 0; i < n * 3; i++) shaped[i] += s * a.morph[at + i];
      for (let e = 0; e < 2; e++) for (let k = 0; k < 3; k++) eyes[e][k] += w * plan.eye.shift[m][e][k];
    });
    if (a.chest) for (let i = 0, k = (weights.chest ?? 1) * 2e-6; i < skins * 3; i++) shaped[i] += k * a.chest[i];
    if (a.stays && weights.stays) for (let i = 0, k = weights.stays * 2e-6; i < skins * 3; i++) shaped[i] += k * a.stays[i]; // laced in under the dress
    body_.laced = weights.stays || 0; sink(shaped, base, n, weights.sag || 0, eyes);
    if (weights.sculpt) carve(shaped, base, n, weights.sculpt, eyes);
    if (weights.earSet) seat(shaped, base, skins, weights.earSet);
    Object.assign(stretch, { legs: 0.05 * (weights.legs || 0), heel: weights.heel || 0, foot: 0.1 * (weights.foot ?? 1) });
    for (let i = 0; i < skins; i++) if (base[i * 3 + 1] < 0.93) { const [dy, dz] = reach(base[i * 3], base[i * 3 + 1], base[i * 3 + 2]); shaped[i * 3 + 1] += dy; shaped[i * 3 + 2] += dz; }
    for (let i = 0; i < count; i++) { const [dy, dz] = own[i] === 2 ? reach(J[i * 3], J[i * 3 + 1], J[i * 3 + 2]) : [0, 0]; J1[i * 3] = J[i * 3]; J1[i * 3 + 1] = J[i * 3 + 1] + dy; J1[i * 3 + 2] = J[i * 3 + 2] + dz; }
    const big = weights["ear size"] || 0, off = weights["ear out"] || 0;
    if (a.ear && (big || off)) for (const e of ears) { for (let c = 0; c < 3; c++) e.at[c] = e.use.reduce((x, i) => x + shaped[i * 3 + c], 0) / Math.max(1, e.use.length); for (const [i, w] of e.list) {
      // Ears grow and turn about the line where they join the head.
      const k = i * 3, v = [0, 1, 2].map((c) => shaped[k + c] - e.at[c]), s_ = 1 + 0.2 * big * w, t = 0.38 * off * w * e.side, c_ = Math.cos(t), q_ = Math.sin(t);
      shaped[k] = e.at[0] + (c_ * v[0] + q_ * v[2]) * s_; shaped[k + 1] = e.at[1] + v[1] * s_; shaped[k + 2] = e.at[2] + (c_ * v[2] - q_ * v[0]) * s_;
    } }
    lidScale.fill(1);
    const wide = (weights["eye width"] || 0) * 0.24, tall = (weights["eye open"] || 0) * 0.2;
    if (wide || tall) for (let e = 0; e < 2; e++) for (const i of moving) {
      // Longer, more open lids: spread about the ball, never into it.
      const k = i * 3, c = eyes[e]; if (sideOf[i] !== e) continue;
      const v = [shaped[k] - c[0], shaped[k + 1] - c[1], shaped[k + 2] - c[2]], out_ = e ? -v[0] : v[0], far = Math.hypot(v[0] / 1.25, v[1]), w = Math.exp(-((far / 0.0165) ** 4)), r = Math.hypot(...v), sx = 1 + wide * w * (out_ < 0 ? 1.35 : 0.42), sy = 1 + tall * w;
      v[0] *= sx; v[1] = v[1] * sy - (out_ < 0 ? wide * w * 0.004 * Math.min(1, -out_ / 0.012) : 0);
      const n_ = Math.hypot(...v), floor = Math.min(r, plan.eye.ball + 0.0012); if (n_ < floor) for (let q = 0; q < 3; q++) v[q] *= floor / n_;
      for (let q = 0; q < 3; q++) shaped[k + q] = c[q] + v[q];
      lidScale[i] = sy;
    }
    smooth(shaped);
    for (let i = 0; i < skins; i++) {
      unit(sum, weld[i] * 3, tmp);
      shapedPlain.set(tmp, i * 3);
      const q = [0, 1, 2].map((k) => baseNormal[i * 3 + k] + tmp[k] - plain[i * 3 + k]);
      shapedNormal.set(norm(q), i * 3);
    }
    position.set(shaped);
    normal.set(shapedNormal);
    last = "";
  }
  let last = "";
  const openLid = new Float32Array(lidSkin.length * 3); // the normals of the open lid, as far as its own triangles make them
  /** Eyelids. closed: how far each eye is shut, 0 to 1. squint likewise.
   * fine: how many steps there are from open to shut. Returns whether anything moved. */
  function lids(closed, squint, fine = 1000) {
    const step = (v) => Math.round(v * fine) / fine;
    closed = [step(closed[0]), step(closed[1])]; squint = [step(squint[0]), step(squint[1])];
    const key = closed.join() + "," + squint.join();
    if (key === last) return false;
    if (!last) {
      smooth(shaped, lidTris);
      lidSkin.forEach((i, k) => { unit(sum, weld[i] * 3, tmp); openLid.set(tmp, k * 3); });
    }
    last = key;
    const N = n * 3;
    for (const i of moving) {
      const s = sideOf[i], t = closed[s], h = 4 * t * (1 - t), q = squint[s];
      for (let k = i * 3; k < i * 3 + 3; k++) position[k] = shaped[k] + (t * lid[k] + h * lid[N + k] + q * lid[2 * N + k]) * lidScale[i];
    }
    smooth(position, lidTris);
    // Only part of the ring round a border vertex is summed, so compare with
    // the same part of the open lid.
    for (let k = 0; k < lidSkin.length; k++) {
      const i = lidSkin[k] * 3, o = k * 3;
      unit(sum, weld[lidSkin[k]] * 3, tmp);
      const x = shapedNormal[i] + tmp[0] - openLid[o], y = shapedNormal[i + 1] + tmp[1] - openLid[o + 1], z = shapedNormal[i + 2] + tmp[2] - openLid[o + 2], l = 1 / (Math.hypot(x, y, z) || 1);
      normal[i] = x * l; normal[i + 1] = y * l; normal[i + 2] = z * l;
    }
    return true;
  }

  // ---------------------------------------------------------------- the rig
  const J = a.J, G = a.G, P0 = a.p, par = plan.par, count = par.length, g2 = plan.g2,
    joints = plan.joints,
    own = joints.map((s) => (s.includes("hand") || /_(shoulder|arm|elbow)$/.test(s) ? 1 : /_(leg|knee|foot|toe_base)$/.test(s) ? 2 : 0)), J1 = Float32Array.from(J), feet = joints.map((s, i) => [s, i]).filter(([s]) => s.endsWith("_foot")).map(([, i]) => i),
    R = Array.from({ length: count }, () => new Float32Array(9)), at = Array.from({ length: count }, () => [0, 0, 0]),
    bones = new Float32Array(plan.dj.length * 12),
    joint = (i) => [J1[i * 3], J1[i * 3 + 1], J1[i * 3 + 2]],
    mul = (o, x, y) => { for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[r * 3 + c] = x[r * 3] * y[c] + x[r * 3 + 1] * y[3 + c] + x[r * 3 + 2] * y[6 + c]; return o; },
    turn = (m, v) => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]],
    axisOf = plan.child.map((c, i) => (c < 0 ? null : norm(sub(joint(c), joint(i))))),
    shift = new Map(), want = [], body_ = { lift: 0 };
  /** Rotation matrix about a unit axis. */
  const about = (u, t) => {
    const c = Math.cos(t), s = Math.sin(t), k = 1 - c, [x, y, z] = u;
    return [c + x * x * k, x * y * k - z * s, x * z * k + y * s, y * x * k + z * s, c + y * y * k, y * z * k - x * s, z * x * k - y * s, z * y * k + x * s, c + z * z * k];
  };
  /** How far m turns about u. */
  const twist = (m, u) => {
    // Quaternion of the matrix, then its share along the axis.
    const t = m[0] + m[4] + m[8];
    let w, v;
    if (t > 0) { const s = Math.sqrt(t + 1) * 2; w = s / 4; v = [(m[7] - m[5]) / s, (m[2] - m[6]) / s, (m[3] - m[1]) / s]; }
    else if (m[0] > m[4] && m[0] > m[8]) { const s = Math.sqrt(1 + m[0] - m[4] - m[8]) * 2; w = (m[7] - m[5]) / s; v = [s / 4, (m[1] + m[3]) / s, (m[2] + m[6]) / s]; }
    else if (m[4] > m[8]) { const s = Math.sqrt(1 + m[4] - m[0] - m[8]) * 2; w = (m[2] - m[6]) / s; v = [(m[1] + m[3]) / s, s / 4, (m[5] + m[7]) / s]; }
    else { const s = Math.sqrt(1 + m[8] - m[0] - m[4]) * 2; w = (m[3] - m[1]) / s; v = [(m[2] + m[6]) / s, (m[5] + m[7]) / s, s / 4]; }
    let a_ = 2 * Math.atan2(dot(v, u), w);
    if (a_ > Math.PI) a_ -= 2 * Math.PI;
    if (a_ < -Math.PI) a_ += 2 * Math.PI;
    return a_;
  };
  const rel = new Float32Array(9), flip = (m) => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
  /** game: the 3x4 matrices figure.js makes, already in the game's space. */
  function pose(game) {
    for (let i = 0; i < count; i++) {
      const o = g2[i] * 12,
        M = [game[o], game[o + 1], game[o + 2], game[o + 4], game[o + 5], game[o + 6], game[o + 8], game[o + 9], game[o + 10]],
        g = G.subarray(i * 9, i * 9 + 9), q = par[i];
      mul(R[i], M, g);
      const p = turn(M, [P0[i * 3], P0[i * 3 + 1], P0[i * 3 + 2]]).map((v, k) => v + game[o + k * 4 + 3]);
      if (own[i]) {
        const d = turn(R[q], sub(joint(i), joint(q)));
        at[i] = d.map((v, k) => v + at[q][k]);
        if (own[i] === 1) shift.set(g2[i], sub(at[i], p)); else want[i] = p;
      } else at[i] = p;
    }
    // Stand on the floor again: the lower foot decides, the upper hardly counts.
    let lift = 0, sure = 0; for (const f of feet) { const w = Math.exp(-want[f][2] / 0.012); lift += w * (want[f][2] - at[f][2] + stretch.heel); sure += w; } lift /= sure || 1;
    for (let i = 0; i < count; i++) at[i][2] += lift; body_.lift = lift;
    for (let k = 0; k < plan.dj.length; k++) {
      const i = plan.dj[k], d = plan.dd[k], u = axisOf[i];
      let m = R[i];
      if (d >= 0 && u) {
        const t = d === i ? twist(mul(rel, flip(R[par[i]]), R[i]), u) * (plan.df[k] - 1) : twist(mul(rel, flip(R[i]), R[d]), u) * plan.df[k];
        m = mul(new Float32Array(9), R[i], about(u, t));
      }
      const j = turn(m, joint(i));
      for (let r = 0; r < 3; r++) {
        bones.set([m[r * 3], m[r * 3 + 1], m[r * 3 + 2], at[i][r] - j[r]], k * 12 + r * 4);
      }
    }
    return bones;
  }
  // Edges of the openings in the face: eyelids and nostrils, as rings of vertices.
  const openings = (() => {
    const seenEdge = new Map(), own_ = new Map(), { first, count: many } = group.head;
    for (let t = first; t < first + many; t += 3) for (let q = 0; q < 3; q++) { const i = index[t + q], j = index[t + ((q + 1) % 3)], a_ = weld[i], b_ = weld[j]; own_.set(a_, i); own_.set(b_, j); const k = Math.min(a_, b_) * 65536 + Math.max(a_, b_); seenEdge.set(k, seenEdge.has(k) ? null : [a_, b_]); }
    const next = new Map(); for (const e of seenEdge.values()) if (e) next.set(e[0], e[1]);
    const rings = []; while (next.size) { const [s] = next.keys(), r = []; let k = s; while (next.has(k)) { const n_ = next.get(k); next.delete(k); r.push(own_.get(k)); k = n_; } if (r.length > 8) rings.push(r); }
    const mid = (r) => [0, 1, 2].map((c) => r.reduce((x, i) => x + base[i * 3 + c], 0) / r.length), lids_ = [null, null], nose = [];
    for (const r of rings) { const m = mid(r), e = plan.eye.centre.findIndex((c) => Math.hypot(c[0] - m[0], c[1] - m[1]) < 0.01); if (e >= 0) lids_[e] = r; else if (Math.abs(m[0]) < 0.02 && m[1] > 1.575 && m[1] < 1.615 && m[2] > 0.09) nose.push(r); }
    // Each lid from the inner corner outward: the upper edge, then the lower.
    return { nose, lids: lids_.map((r) => { const x = (i) => Math.abs(base[i * 3]), a_ = r.indexOf(r.reduce((p_, i) => (x(i) < x(p_) ? i : p_))), q = [...r.slice(a_), ...r.slice(0, a_)], b_ = q.indexOf(q.reduce((p_, i) => (x(i) > x(p_) ? i : p_))), one = q.slice(0, b_ + 1), two = [...q.slice(b_), q[0]].reverse(), h = (l) => l.reduce((y, i) => y + base[i * 3 + 1], 0) / l.length; return h(one) > h(two) ? { up: one, low: two } : { up: two, low: one }; }) };
  })();
  const id = Object.fromEntries(joints.map((s, i) => [s, i]));
  return {
    plan, images, group, index, count: n, skins, uv: a.uv, part, layer, bone: a.bone, weight: a.weight, base, baseNormal, weld,
    /** The clothes are cut for this figure: what it adds to the resting shape. */
    cutFor: Float32Array.from(a.chest || new Int16Array(skins * 3), (v) => v * 2e-6), lacedFor: Float32Array.from({ length: skins * 3 }, (_, i) => ((a.chest?.[i] || 0) + (a.stays?.[i] || 0)) * 2e-6),
    position, normal, shaped, eyes, shape, state: body_, reach, lids, pose, bones, shift, joint: (s) => joint(id[s]),
    /** Where a joint is and how it is turned after the last pose(). */
    frame: (s) => ({ at: at[id[s]], turn: R[id[s]], rest: joint(id[s]) }),
    lid, lidRuns, openings,
  };
}
return { loadBody };
})();
// ---------------------------------------------------------------- biology.js
const biology_ = (() => {
// Skin colour from what is in the skin. Both the colour and how far light
// travels sideways come out of the same photon table, so they always agree.
const { unpack } = files_;
const MELANIN_TOP = 0.7,
  BLOOD_TOP = 0.3,
  SIZE = [48, 48, 4];
async function loadBiology(url) {
  const d = JSON.parse(new TextDecoder().decode(await unpack(url))),
    n = d.L.length,
    m = d.tau.length;
  const la = Float32Array.from(d.A, (v) => Math.log(v + 1e-6)),
    lr = Float32Array.from(d.r, (v) => Math.log(v + 1e-6)),
    lt = d.tau.map((v) => Math.log(v + 0.005)),
    lm = d.mud.map((v) => Math.log(v + 0.1));
  const wave = d.L.map((l) => {
    let k = 0;
    while (k < d.lam.length - 2 && d.lam[k + 1] <= l) k++;
    return [k, (l - d.lam[k]) / (d.lam[k + 1] - d.lam[k])];
  });
  const find = (list, v) => {
    if (v <= list[0]) return 0;
    let a = 0, b = m - 1;
    if (v >= list[b]) return b - 1.0001 + 1;
    while (b - a > 1) { const c = (a + b) >> 1; list[c] > v ? (b = c) : (a = c); }
    return a + (v - list[a]) / (list[b] - list[a]);
  };
  const S = new Float32Array(n), R = new Float32Array(n);
  /** Reflectance and mean sideways travel in mm at each wavelength.
   * melanin, blood: volume fractions. eu: share of eumelanin. */
  function spectrum({ melanin, blood, oxygen = 0.7, eu = 0.8, carotene = 0, vessel = 0.0015, base = 1 }) {
    for (let i = 0; i < n; i++) {
      const tau = d.te * (melanin * (eu * d.eu[i] + (1 - eu) * d.ph[i]) + base * d.base[i]),
        o = d.hbo[i] * oxygen + d.hb[i] * (1 - oxygen),
        x = Math.max(1e-9, 2 * o * vessel),
        mud = blood * o * ((1 - Math.exp(-x)) / x) + d.base[i] + carotene * d.car[i];
      const a = Math.min(m - 1.0001, find(lt, Math.log(tau + 0.005))),
        b = Math.min(m - 1.0001, find(lm, Math.log(mud + 0.1))),
        a0 = a | 0, b0 = b | 0, af = a - a0, bf = b - b0, [k, kf] = wave[i];
      let u = 0, v = 0;
      for (let q = 0; q < 8; q++) {
        const w = (q & 1 ? kf : 1 - kf) * (q & 2 ? af : 1 - af) * (q & 4 ? bf : 1 - bf);
        if (w === 0) continue;
        const at = ((k + (q & 1)) * m + a0 + ((q >> 1) & 1)) * m + b0 + ((q >> 2) & 1);
        u += w * la[at];
        v += w * lr[at];
      }
      S[i] = Math.exp(u) - 1e-6;
      R[i] = Math.exp(v);
    }
    return [S, R];
  }
  /** Linear sRGB under daylight and the mean travel for each channel, mm. */
  function look(p) {
    const [s, r] = spectrum(p), rgb = [0, 0, 0], far = [0, 0, 0];
    for (let c = 0; c < 3; c++) {
      let w = 0, t = 0;
      for (let i = 0; i < n; i++) {
        const k = d.W[c][i];
        rgb[c] += k * s[i];
        if (k > 0) { w += k * s[i]; t += k * s[i] * r[i]; }
      }
      far[c] = t / w;
    }
    return { rgb, far };
  }
  /** Table for the shader: melanin across, blood up, oxygen in depth. */
  function table(p) { const w = mixing(p); for (;;) { const s = w.next(); if (s.done) return s.value; } }
  /** The same in pieces, for a game that goes on meanwhile. */
  function* mixing({ eu, carotene, base = 1 }) {
    const [X, Y, Z] = SIZE, colour = new Float32Array(X * Y * Z * 4), travel = new Float32Array(X * Y * Z * 4),
      across = new Float32Array(X * n), up = new Float32Array(Y * Z * n);
    for (let x = 0; x < X; x++)
      for (let i = 0; i < n; i++)
        across[x * n + i] = Math.min(m - 1.0001, find(lt, Math.log(d.te * (MELANIN_TOP * (x / (X - 1)) ** 3 * (eu * d.eu[i] + (1 - eu) * d.ph[i]) + base * d.base[i]) + 0.005)));
    for (let z = 0; z < Z; z++)
      for (let y = 0; y < Y; y++)
        for (let i = 0; i < n; i++) {
          const oxygen = 0.1 + (0.85 * z) / (Z - 1), o = d.hbo[i] * oxygen + d.hb[i] * (1 - oxygen), k = Math.max(1e-9, 0.003 * o);
          up[(z * Y + y) * n + i] = Math.min(m - 1.0001, find(lm, Math.log(BLOOD_TOP * (y / (Y - 1)) ** 3 * o * ((1 - Math.exp(-k)) / k) + d.base[i] + carotene * d.car[i] + 0.1)));
        }
    let at = 0;
    for (let q = 0; q < Y * Z; q++) {
      if (q % 4 === 0) yield;
      for (let x = 0; x < X; x++, at += 4) {
        let c0 = 0, c1 = 0, c2 = 0, w0 = 0, w1 = 0, w2 = 0, t0 = 0, t1 = 0, t2 = 0;
        for (let i = 0; i < n; i++) {
          const a = across[x * n + i], b = up[q * n + i], a0 = a | 0, b0 = b | 0, af = a - a0, bf = b - b0, [k, kf] = wave[i],
            e = (k * m + a0) * m + b0, g = e + m * m,
            p00 = (1 - af) * (1 - bf), p01 = (1 - af) * bf, p10 = af * (1 - bf), p11 = af * bf,
            mix = (l) => (1 - kf) * (l[e] * p00 + l[e + 1] * p01 + l[e + m] * p10 + l[e + m + 1] * p11) + kf * (l[g] * p00 + l[g + 1] * p01 + l[g + m] * p10 + l[g + m + 1] * p11),
            s = Math.exp(mix(la)) - 1e-6, r = s * Math.exp(mix(lr)), W0 = d.W[0][i], W1 = d.W[1][i], W2 = d.W[2][i];
          c0 += W0 * s; c1 += W1 * s; c2 += W2 * s;
          if (W0 > 0) { w0 += W0 * s; t0 += W0 * r; }
          if (W1 > 0) { w1 += W1 * s; t1 += W1 * r; }
          if (W2 > 0) { w2 += W2 * s; t2 += W2 * r; }
        }
        colour[at] = Math.max(0, c0); colour[at + 1] = Math.max(0, c1); colour[at + 2] = Math.max(0, c2);
        travel[at] = t0 / w0; travel[at + 1] = t1 / w1; travel[at + 2] = t2 / w2;
        colour[at + 3] = travel[at + 3] = 1;
      }
    }
    return { colour, travel };
  }
  return { data: d, spectrum, look, table, mixing };
}
// ---- colour measures for the checks and the read-out
const M = [[0.4124564, 0.3575761, 0.1804375], [0.2126729, 0.7151522, 0.072175], [0.0193339, 0.119192, 0.9503041]],
  WHITE = [0.95047, 1, 1.08883];
function lab(rgb) {
  const f = M.map((r, i) => {
    const t = (r[0] * rgb[0] + r[1] * rgb[1] + r[2] * rgb[2]) / WHITE[i];
    return t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
  });
  return [116 * f[1] - 16, 500 * (f[0] - f[1]), 200 * (f[1] - f[2])];
}
const ita = ([L, , b]) => (Math.atan2(L - 50, b) * 180) / Math.PI;
function difference(p, q) {
  const [L1, a1, b1] = p, [L2, a2, b2] = q, rad = Math.PI / 180,
    c = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2,
    G = 0.5 * (1 - Math.sqrt(c ** 7 / (c ** 7 + 25 ** 7))),
    x1 = a1 * (1 + G), x2 = a2 * (1 + G), c1 = Math.hypot(x1, b1), c2 = Math.hypot(x2, b2),
    h1 = (Math.atan2(b1, x1) / rad + 360) % 360, h2 = (Math.atan2(b2, x2) / rad + 360) % 360,
    dh = ((h2 - h1 + 540) % 360) - 180, dL = L2 - L1, dC = c2 - c1, dH = 2 * Math.sqrt(c1 * c2) * Math.sin((dh / 2) * rad),
    Lm = (L1 + L2) / 2, Cm = (c1 + c2) / 2, hm = (h1 + dh / 2 + 360) % 360,
    t = 1 - 0.17 * Math.cos((hm - 30) * rad) + 0.24 * Math.cos(2 * hm * rad) + 0.32 * Math.cos((3 * hm + 6) * rad) - 0.2 * Math.cos((4 * hm - 63) * rad),
    SL = 1 + (0.015 * (Lm - 50) ** 2) / Math.sqrt(20 + (Lm - 50) ** 2), SC = 1 + 0.045 * Cm, SH = 1 + 0.015 * Cm * t,
    RT = -2 * Math.sqrt(Cm ** 7 / (Cm ** 7 + 25 ** 7)) * Math.sin(60 * Math.exp(-(((hm - 275) / 25) ** 2)) * rad);
  return Math.sqrt((dL / SL) ** 2 + (dC / SC) ** 2 + (dH / SH) ** 2 + ((RT * dC) / SC) * (dH / SH));
}
return { SIZE, loadBiology };
})();
// ---------------------------------------------------------------- regions.js
const regions_ = (() => {
// The parts of the body that freckle and that blush, as smooth masks in the
// space of the undeformed body, so there are no seams between head, arms and
// trunk. Used by the bake (freckles) and by the live shader (blush).
const FRECKLE_REGIONS = ["nose", "cheeks", "forehead", "jaw", "neck", "chest", "shoulders", "back", "arms", "hands", "legs"];
const BLUSH_REGIONS = ["cheeks", "nose", "ears", "forehead", "chin", "neck", "chest", "hands", "joints"];
const REGIONS = `
float blob(vec3 p,vec3 c,vec3 r){vec3 d=(p-c)/r;return exp(-.5*dot(d,d));}
vec3 fold(vec3 p){return vec3(abs(p.x),p.y,p.z);}
/** 1 on the arms, 0 on the trunk */
float limb(vec3 q){return smoothstep(.150,.205,q.x)*smoothstep(.80,.90,q.y);}
`;
const FRECKLED = `
uniform float freckleAt[${FRECKLE_REGIONS.length}];
/** How readily this spot freckles: where the sun gets to, times the wish of
    whoever made her. */
float freckled(vec3 p,vec3 n){
    vec3 q=fold(p); float s=sign(p.x),arm=limb(q),up=1.-smoothstep(1.500,1.535,q.y),
        head=1.-up,front=smoothstep(-.25,.45,n.z),face=head*smoothstep(.02,.075,q.z);
    float nose=blob(q,vec3(0.,1.603,.150),vec3(.0125,.021,.03)),cheeks=blob(q,vec3(.036,1.603,.115),vec3(.0235,.0150,.035)),
        brow=blob(q,vec3(0.,1.668,.12),vec3(.046,.018,.045)),jaw=face*(1.-smoothstep(1.585,1.60,q.y));
    float r=0.;
    r=max(r,freckleAt[0]*nose*1.05); r=max(r,freckleAt[1]*cheeks*1.10); r=max(r,freckleAt[2]*brow*.62);
    r=max(r,freckleAt[3]*(.30*jaw+.20*face)*(1.-.6*blob(q,vec3(.031,1.625,.12),vec3(.014,.009,.03))));
    float neck=smoothstep(1.545,1.51,q.y)*smoothstep(1.41,1.45,q.y)*(1.-arm);
    r=max(r,freckleAt[4]*neck*(.22+.18*(1.-front)));
    float torso=(1.-arm)*up;
    r=max(r,freckleAt[5]*torso*front*smoothstep(1.24,1.37,q.y)*.62);
    float cap=smoothstep(1.33,1.40,q.y)*smoothstep(.075,.125,q.x)*(.45+.55*smoothstep(-.2,.6,n.y));
    r=max(r,freckleAt[6]*cap*up*.95);
    r=max(r,freckleAt[7]*torso*(1.-front)*(.80*smoothstep(1.12,1.36,q.y)+.12*smoothstep(.95,1.05,q.y)));
    // Outer side of the arm, much less on the inside.
    float outer=smoothstep(-.35,.55,dot(n,normalize(vec3(s*.72,.62,-.15)))),t=clamp(dot(q-foreA,foreB-foreA)/dot(foreB-foreA,foreB-foreA),-2.,2.);
    float hand=arm*smoothstep(.93,1.03,t);
    r=max(r,freckleAt[8]*arm*(1.-hand)*(.10+.78*outer)*mix(.80,1.,smoothstep(-.2,.2,t)));
    r=max(r,freckleAt[9]*hand*(.08+.80*outer));
    r=max(r,freckleAt[10]*(1.-arm)*smoothstep(.93,.80,q.y)*(.14+.26*front*smoothstep(.55,.42,q.y))*smoothstep(.03,.09,q.y));
    return clamp(r,0.,1.);
}
`;
const BLUSHED = `
uniform float blushAt[${BLUSH_REGIONS.length}]; uniform vec3 foreA,foreB,knee; uniform float cold;
/** x: how strongly blood rises here, y: how cold this end of the body gets */
vec2 blushed(vec3 p,vec3 n){
    vec3 q=fold(p); float arm=limb(q),front=smoothstep(-.3,.4,n.z); vec2 r=vec2(0.);
    float nose=blob(q,vec3(0.,1.592,.150),vec3(.014,.013,.024)),ear=smoothstep(.060,.070,q.x)*blob(q,vec3(.076,1.615,.0),vec3(.03,.030,.030));
    r.x+=blushAt[0]*(blob(q,vec3(.043,1.598,.112),vec3(.0205,.0165,.034))+.32*blob(q,vec3(.058,1.610,.085),vec3(.015,.018,.03)));
    r.x+=blushAt[1]*nose*.85; r.x+=blushAt[2]*ear;
    r.x+=blushAt[3]*blob(q,vec3(0.,1.668,.12),vec3(.045,.016,.05))*.45; r.x+=blushAt[4]*blob(q,vec3(0.,1.533,.125),vec3(.017,.011,.03))*.55;
    r.x+=blushAt[5]*smoothstep(1.540,1.49,q.y)*smoothstep(1.40,1.45,q.y)*(1.-arm)*.55;
    r.x+=blushAt[6]*(1.-arm)*front*smoothstep(1.27,1.36,q.y)*smoothstep(1.46,1.41,q.y)*.62;
    float t=dot(q-foreA,foreB-foreA)/dot(foreB-foreA,foreB-foreA),tips=arm*smoothstep(1.35,1.75,t);
    r.x+=blushAt[7]*(tips*.85+.35*arm*smoothstep(1.0,1.2,t));
    vec3 el=(q-foreA-vec3(0.,0.,-.03))/.026,kn=(q-knee-vec3(0.,0.,.045))/.034; r.x+=blushAt[8]*(exp(-.5*dot(el,el))+exp(-.5*dot(kn,kn)))*.6;
    r.y=cold*max(max(nose*.9,ear),max(tips*.9,.18));
    return r;
}
`;
/** The part of the face the brows are painted on, metres, seen from the front. */
const BOX = { x: 0.068, y: 1.622, w: 0.136, h: 0.042 };
/** Reads the brows. x: painted hairs, y: the soft shade under them. */
const BROWS = `
uniform sampler2D brows; vec2 browAt(vec3 q){vec2 z=vec2(q.x/${BOX.w}+.5,(q.y-${BOX.y})/${BOX.h}); return q.z>.05&&z.y>0.&&z.y<1.?texture(brows,z).rg:vec2(0.);}
`;
return { BLUSHED, BLUSH_REGIONS, BOX, BROWS, FRECKLED, FRECKLE_REGIONS, REGIONS };
})();
// ---------------------------------------------------------------- light.js
const light_ = (() => {
// Lights of the lab: up to three lamps with shadows, and the surroundings as a
// picture for reflections plus nine numbers for the soft light.
const { settings, program, bind, texture, target, SCREEN, screen, norm, add, scale, multiply, lookAt, ortho } = gl_;
const LIGHTS = {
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
const SHADE_ = 2048;
function createLight(gl, size = SHADE_) {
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
const LAMPS = `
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
return { LAMPS, createLight };
})();
// ---------------------------------------------------------------- feet.js
const feet_ = (() => {
// Feet: nails, the pads and creases of the sole, the folds over the toes.
// Worked out on the resting left foot; the right one is its mirror.
// The nail plates are placed by the frames the sculpted toes were made with.
/** Middle, way to the tip, up, and half width and length of the five nails. */
function toenails(plan) {
  const f = plan.nails || [], pick = (a, b) => new Float32Array(f.flatMap((r) => r.slice(a, b)));
  return { at: pick(0, 3), way: pick(3, 6), up: pick(6, 9), size: pick(9, 11) };
}
const FEET = `
uniform vec3 nailAt[5],nailWay[5],nailUp[5]; uniform vec2 nailSize[5];
float lattice(vec3 p){vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); vec4 a=vec4(0.,1.,57.,113.); 
    vec4 u=fract(sin(vec4(dot(i,vec3(1.,57.,113.)))+vec4(0.,1.,57.,58.))*43758.5453),v=fract(sin(vec4(dot(i,vec3(1.,57.,113.))+113.)+vec4(0.,1.,57.,58.))*43758.5453);
    vec4 m=mix(u,v,f.z); vec2 n=mix(m.xz,m.yw,f.x); return mix(n.x,n.y,f.y);}
/** q: resting place, x to the outside. nail: x plate, y free edge, z the pale moon at its root, w the skin fold round it.
    ground: x sole, y pads that bear weight. Returns height in metres. */
float footRelief(vec3 q,vec3 n,out vec4 nail,out vec2 ground){
    nail=vec4(0.); ground=vec2(0.); float h=0.; if(q.y>.13)return h;
    float under=smoothstep(.15,.70,-n.y)*smoothstep(.045,.022,q.y); ground=vec2(under,under*smoothstep(.0085,.0010,q.y));
    if(q.z>.09)for(int i=0;i<5;i++){
        vec3 r=q-nailAt[i]; if(dot(r,r)>.0006)continue; vec3 w=nailWay[i],u=nailUp[i],s=cross(u,w); vec2 z=nailSize[i]; float l=dot(r,w),a=dot(r,s),up=dot(r,u),top=smoothstep(-.10,.25,dot(n,u)+.25*dot(n,w));
        // Straight sides, a rounded root, a softly rounded free edge.
        float back=-z.y+z.x*.55*pow(abs(a)/z.x,2.4),front=z.y*1.02-z.x*.26*pow(abs(a)/z.x,2.2); float d=max(max(back-l,l-front),abs(a)-z.x*(.94+.05*l/z.y)); 
        float on=smoothstep(.00028,-.00028,d)*top*step(-.0045,up); nail.x=max(nail.x,on);
        nail.y=max(nail.y,on*smoothstep(front-.0016,front-.0010,l)); nail.z=max(nail.z,on*smoothstep(back+z.y*.46,back+z.y*.34,l)*(i==0?1.:.35));
        float fold=exp(-pow(d/.00048,2.))*top*smoothstep(front+.0002,front-.0012,l); nail.w=max(nail.w,fold);
        h+=top*(.00022*smoothstep(.0005,-.0007,d)-.00020*fold+.00020*exp(-pow((d-.0011)/.0009,2.))*smoothstep(front,front-.003,l));
        float f=l+z.y+.0050+.6*a*a/z.x*.4; h-=top*.00013*smoothstep(z.x*1.05,z.x*.3,abs(a))*exp(-pow(f/.0021,2.))*pow(abs(cos(f*2100.+.8*lattice(q*700.))),3.); // folds over the end joint
    }
    if(under>.0){ // creases run across the hollow of the foot, bent by the pads
        float arch=under*(1.-.7*ground.y)*smoothstep(-.045,-.020,q.z)*smoothstep(.090,.060,q.z);
        vec3 k=q+.0060*(vec3(lattice(q*95.),lattice(q*95.+9.),lattice(q*95.+21.))-.5); float c=k.z+.42*(k.x-.17)+.010*sin(k.x*90.); 
        float a=abs(fract(c/.0074)-.5)*2.,b=abs(fract((c*.86+.30*k.x)/.0047+.3)-.5)*2.; float some=smoothstep(.42,.72,lattice(vec3(c*135.,k.x*38.,3.)));
        h-=arch*(.00034*pow(a,10.)*some+.00016*pow(b,9.)*smoothstep(.4,.7,lattice(q*150.+5.)));
    }
    return h;
}
`;
return { FEET, toenails };
})();
// ---------------------------------------------------------------- skin.js
const skin_ = (() => {
// The skin material. Colour and scattering are read from one table by how much
// melanin and blood there is. Light enters, travels sideways, takes the colour
// on its way out. Oil, water, mud and soot are layers over that.
const { BLUSHED, REGIONS, BROWS } = regions_;
const { LAMPS } = light_;
const { FEET } = feet_;
const VIEW = `
layout(std140) uniform View {
    mat4 clip; vec4 eye; vec4 ahead; vec4 sideX; vec4 sideY; vec4 size; vec4 focus; vec4 hero;
};
vec3 toward(vec3 p){return normalize(eye.xyz-p);}
`;
/** Skinning through a small picture of bone matrices. */
const BONES = `
layout(location=0) in vec3 position; layout(location=1) in vec3 direction; layout(location=2) in vec2 at;
layout(location=3) in uvec4 bone; layout(location=4) in vec4 weight; layout(location=5) in vec3 rest; layout(location=6) in vec3 restN;
uniform highp sampler2D rig;
void skinned(vec3 q,vec3 d,out vec3 p,out vec3 n){
    vec4 r0=vec4(0.),r1=vec4(0.),r2=vec4(0.);
    for(int i=0;i<4;i++){float w=weight[i];if(w<=0.)continue;int b=int(bone[i]);r0+=w*texelFetch(rig,ivec2(0,b),0);r1+=w*texelFetch(rig,ivec2(1,b),0);r2+=w*texelFetch(rig,ivec2(2,b),0);}
    vec4 v=vec4(q,1.); p=vec3(dot(r0,v),dot(r1,v),dot(r2,v)); n=vec3(dot(r0.xyz,d),dot(r1.xyz,d),dot(r2.xyz,d));
}
`;
const OUTPUTS = `
#ifdef FULL
// Shine and all that is not skin, and how much of the point is not hers. Many drivers build a program again for the pictures
// it draws into, if there are several: so only skin fills the other three, and everything else is drawn before it.
layout(location=0) out vec4 over;
#ifdef SKIN
layout(location=1) out vec4 o1; layout(location=2) out vec4 o2; layout(location=3) out vec4 o3; // what skin keeps; light in it; how far it travels
void plain(vec3 c){over=vec4(c,0.);o1=vec4(0.);o2=vec4(0.);o3=vec4(0.);}
#else
uniform float alone; // 1 in a picture with nobody in it, where the fourth number says that something is there
void plain(vec3 c){over=vec4(c,alone);}
#endif
#else
layout(location=0) out vec4 pixel;
void plain(vec3 c){pixel=vec4(c,1.);}
float flesh=0.; // how much of it is skin, for a game whose film would drain it
#endif
`;
const skinVertex = VIEW + BONES + REGIONS + BLUSHED + `
uniform mat4 lens; uniform float lift; uniform vec4 stump; uniform vec2 round_; uniform int neckBone; // through her own eyes: the middle of the cut through her neck and its half widths. All above is folded flat onto it and closes it
out vec3 p,normal,home,homeN; out vec2 uv; out vec2 flushed;
void main(){
    skinned(position+direction*lift,direction,p,normal); uv=at; home=rest;
#ifndef MASK
    if(stump.w>0.&&rest.y>stump.w){ vec2 k=(position.xz-stump.xz)/round_; k/=max(1.,length(k)); int b=neckBone; mat3x4 m=mat3x4(texelFetch(rig,ivec2(0,b),0),texelFetch(rig,ivec2(1,b),0),texelFetch(rig,ivec2(2,b),0)); p=vec4(stump.x+k.x*round_.x,stump.y,stump.z+k.y*round_.y,1.)*m; normal=vec3(0.,1.,0.)*mat3(m); }
#endif
    homeN=restN; flushed=blushed(rest,normalize(restN));
#ifdef MASK
    gl_Position=lens*vec4(p,1.);
#else
    gl_Position=clip*vec4(p,1.);
#endif
}`;
const skinFragment = "#define SKIN\n" + VIEW + OUTPUTS + LAMPS + BROWS + FEET + `
in vec3 p,normal,home,homeN; in vec2 uv; in vec2 flushed; uniform sampler2D beneath; uniform vec3 plug; /* what closes the neck: a place on the skin's picture, or black inside a collar */ uniform vec4 worn; // what lies well under a garment is left out
uniform sampler2D slopes,stateA,stateB,stateC,paint,light,tile,hide; uniform vec3 cheekColour,lipColour,shadowColour; uniform vec4 makeupA; uniform vec3 makeupB; /* cheek, lip, shadow, liner; lip shine, shimmer, powder */ uniform sampler3D skinColour; /* below its middle the colour, above it how far light travels */
uniform vec4 polish; /* colour and cover of nail varnish */ uniform float shod; uniform float part,span,micro,fuzz,hairy,lipMoist,pallor,cold,furnace,gloss; uniform vec3 hairColour,mudColour; uniform float browAmount,browPencil; uniform vec3 browColour; uniform vec3 foreA,foreB; uniform float cut; uniform vec4 stump;
#ifndef FULL
uniform sampler2D scatter,form; // how light wraps round a curve: n.l across, travel times curvature up
#endif
const float AE=.036; // what the surface of dry skin turns away on average
vec4 map(sampler2D t){return texture(t,vec2(uv.x,(uv.y+part)/3.));}
float limb_(vec3 q){return smoothstep(.150,.205,q.x)*smoothstep(.80,.90,q.y);}
vec3 table(float m,float b,float o,float k){vec3 z=vec3(textureSize(skinColour,0)),h=vec3(1.,1.,.5)*z;return texture(skinColour,(clamp(vec3(m,b,(o-.1)/.85),0.,1.)*(h-1.)+.5+vec3(0.,0.,k*h.z))/z).rgb;}
vec3 bounce(float ao,vec3 a){vec3 x=2.0404*a-.3324,y=-4.7951*a+.6417,z=2.7552*a+.6903;return max(vec3(ao),((ao*x+y)*ao+z)*ao);}
/** The navel: how deep, x across, y up from its middle. */
float navel(vec2 v){ float r=pow(v.x/.0040,2.)+pow(v.y/(v.y>0.?.0050:.0078),2.); return .0092*exp(-1.15*r*sqrt(r+.02))-.0021*exp(-pow(v.x/.0020,2.)-pow((v.y+.0018)/.0026,2.)); }
void main(){
    if(stump.w>0.&&home.y>stump.w){ if(plug.z<.5){plain(vec3(0.));return;}
        vec3 c=textureLod(stateA,plug.xy,4.).rgb,a=min(table(c.r,c.g,c.b,0.)/(1.-AE),vec3(.96)),n=normalize(normal),e=soft(n); for(int i=0;i<lamps;i++){float g; float s=lampReach(i,p,n,g); e+=lampHue[i]*s*max(0.,dot(n,lampDir[i]));} plain(a*e); return; }
    {vec3 q=vec3(abs(home.x),home.yz); float arm=limb_(q); if((arm>.5&&dot(q-foreA,foreB-foreA)/dot(foreB-foreA,foreB-foreA)<cut)||(cut>-9.5&&home.y<1.500-.10*max(0.,-home.z)&&arm<=.5&&(home.y>1.06||worn.w>.5)))discard;} // what a sleeve covers
    if(part>.5&&part<1.5){ vec2 k=(texture(beneath,vec2(uv.x,uv.y*2.)).rg-.5)*.024; if((worn.x>.5&&k.x>.0016)||(worn.y>.5&&k.y>.0016)||(worn.w>.5&&home.y<1.10&&home.y>.44))discard; } // bra, briefs, skirt
    if(shod>0.&&home.y<shod&&part>.5&&part<1.5)discard; // in the boot
    vec3 N=normalize(normal),V=toward(p);
    // ---- the frame of the picture on the skin
    vec3 px=dFdx(p),py=dFdy(p); vec2 ux=dFdx(uv),uy=dFdy(uv); float det=ux.x*uy.y-ux.y*uy.x;
    vec3 T=(px*uy.y-py*ux.y)*(det<0.?-1.:1.); T-=N*dot(N,T); T=normalize(T+1e-12); vec3 B=cross(N,T);
    vec4 a=texture(stateA,uv),b=texture(stateB,uv),c=texture(stateC,uv),lm=map(light);
    float film=max(0.,b.r*2.-1.),glow=min(1.,b.r*2.)*(1.-smoothstep(.0,.25,film)),mud=smoothstep(.02,.42,b.g),thick=b.g,damp=b.b,soot=b.a*(1.-mud),grease=a.a,lip=c.b,nail=smoothstep(.35,.65,c.a),root=c.g; vec2 bw=part<.5?browAt(home):vec2(0.); float brow=clamp(bw.x*browAmount,0.,1.);
    vec3 s=texture(slopes,uv).rgb; vec2 sl=s.rg*2.-1.; float var=max(0.,s.b-dot(sl,sl));
#ifdef FULL
    vec3 f=texture(tile,uv*span/.02).rgb,f2=texture(tile,uv.yx*span/.0133+.37).rgb; float fine=micro*(1.-mud)*(1.-.85*film)*(1.-nail);
    vec2 fs=(f.rg*2.-1.)*fine,fs2=(f2.rg*2.-1.).yx*fine*.55; var+=max(0.,f.b*fine*fine-dot(fs,fs))+max(0.,f2.b*fine*fine*.3-dot(fs2,fs2)); sl+=fs+fs2;
    var+=0.;
#else
    var+=.018*micro*(1.-film);
#endif
    // Trunk and limbs: pores, lines and mottled colour finer than their picture holds.
    float bare=(part<.5?smoothstep(1.545,1.500,home.y):part<1.5?1.:.55)*(1.-mud)*(1.-nail),speck=0.; if(bare>.0){ vec4 k=texture(hide,uv*span/.036); speck=(k.b-.35)*2.*bare; 
#ifdef FULL
        vec2 e=(k.rg*2.-1.)*bare*micro*(1.-.80*film)*1.15; var+=max(0.,k.a-dot(k.rg*2.-1.,k.rg*2.-1.))*bare*micro*micro; sl+=e;
#endif
    }
    vec4 toe=vec4(0.); vec2 ground=vec2(0.); float bump=0.; if(part>.5&&part<1.5){ float side=home.x<0.?-1.:1.; bump=footRelief(vec3(home.x*side,home.yz),normalize(vec3(homeN.x*side,homeN.yz)),toe,ground); }
    float sunk=0.; vec3 dent=vec3(0.); vec3 hx=dFdx(home),hy=dFdy(home); if(part>.5&&part<1.5&&home.z>.09&&abs(home.x)<.016&&abs(home.y-1.0175)<.018){ // follow the line of sight down into the hollow
        vec3 r1_=cross(py,N),r2_=cross(N,px); float dt=dot(px,r1_); vec3 slide=(hx*dot(V,r1_)+hy*dot(V,r2_))/(abs(dt)<1e-14?1e-14:dt)/max(.25,dot(N,V)); vec2 v0=home.xy-vec2(0.,1.0175),go=-slide.xy; float d=0.,q=0.,dq=0.; 
        for(int i=0;i<16;i++){ q=navel(v0+go*d); if(q<=d)break; dq=d; d+=.0007; } for(int i=0;i<5;i++){ float m=.5*(d+dq); if(navel(v0+go*m)>m)dq=m; else d=m; } vec2 at_=v0+go*d; sunk=max(0.,navel(at_)); const float e=.0002; vec2 gr=vec2(navel(at_+vec2(e,0.))-navel(at_-vec2(e,0.)),navel(at_+vec2(0.,e))-navel(at_-vec2(0.,e)))/(2.*e); // its slope, along the ways x and y run on the skin
        vec3 wx=(r1_*hx.x+r2_*hy.x)/dt,wy=(r1_*hx.y+r2_*hy.y)/dt; dent=(wx*gr.x+wy*gr.y); dent*=min(1.,2.4/max(length(dent),1e-5)); }
    vec3 n=normalize(N-T*sl.x-B*sl.y);
    if(sunk>0.)n=normalize(n+dent);
    if(part>.5&&part<1.5&&home.y<.13){ vec3 r1_=cross(py,N),r2_=cross(N,px); float dt=dot(px,r1_); vec3 g_=(dFdx(bump)*r1_+dFdy(bump)*r2_)*sign(dt); g_/=max(abs(dt),1e-12); g_*=min(1.,.75/max(length(g_),1e-6)); n=normalize(n-g_*(1.-mud)*(1.-.7*film)); nail=max(nail,toe.x); }
    if(dot(n,V)<.02)n=normalize(n+V*(.02-dot(n,V)));
    vec3 gx=dFdx(N),gy=dFdy(N); var+=min(.12,.35*(dot(gx,gx)+dot(gy,gy)));
    // ---- what is in the skin
    float mel=a.r,ox=a.b,bl=a.g*a.g*a.g*.3;
    float hollow=smoothstep(.0005,.0095,sunk);
    if(toe.x+ground.x>0.){ float pat=lattice(home*95.)*.6+lattice(home*260.)*.4; mel=mix(mel,.002+.70*mel,toe.x); bl=mix(bl,bl*1.5+.004,toe.x); mel*=1.-.40*ground.x; bl=mix(bl,bl*(.62+(.55+.95*pat)*ground.y)+.0035*ground.y,ground.x); }
    bl*=1.+.9*hollow; mel*=1.+.35*hollow;
    if(bare>0.){ float w1=lattice(home*62.)-.5,w2=lattice(home*150.+7.)-.5,w3=lattice(home*21.+3.)-.5; bl*=1.+bare*(.42*w1+.34*w2+.34*w3+.40*speck); mel*=1.+bare*(.12*w3-.10*w1+.24*speck); }
    float patchy=clamp(.35+.65*bl/.02,.5,1.5);
    bl+=flushed.x*.052*patchy*(1.-lip*.6)*(1.-nail);
    float chill=flushed.y; bl*=(1.-.62*pallor)*(1.-.40*chill); ox-=.22*pallor+.42*chill+.10*cold*lip;
    float bu=pow(clamp(bl/.3,0.,1.),1./3.);
    vec3 A=table(mel,bu,ox,0.),D=table(mel,bu,ox,1.); // travel in mm
    A=min(A/(1.-AE),vec3(.96));
    float clear_=exp(-7.*mel*mel*mel);
    A*=1.-c.r*vec3(.26,.11,.03)*clear_*(1.-lip);
    // Dead skin of palms and nails: a clear, faintly yellow plate.
    A=mix(A,A*vec3(1.05,1.0,.93)+vec3(.035,.022,.012)*clear_,nail*.8);
    A=mix(A,mix(A,vec3(.55,.48,.38),.42),toe.y); A=mix(A,A*vec3(1.06,1.10,1.10)+.012,toe.z*.5); A*=1.-toe.w*vec3(.10,.20,.20); A=mix(A,A*vec3(1.03,.98,.82)+vec3(.012,.009,.002)*clear_,ground.x*(1.-.35*ground.y)); // free edge, moon, fold, thick skin of the sole
    A=mix(A,polish.rgb,nail*polish.a); D*=1.-.85*nail*polish.a;
    // ---- makeup: pigment in a thin film. Light still comes through it.
    vec4 mk=texture(paint,uv)*vec4(makeupA); float glossy=mk.y*makeupB.x,shim=mk.z*makeupB.y;
    A=mix(A,A*pow(cheekColour,vec3(.72))*1.9,clamp(mk.x,0.,1.)*.62); A=mix(A,cheekColour*(.35+.65*A.g/.3),clamp(mk.x,0.,1.)*.22);
    A=mix(A,lipColour*(.55+.45*clamp(A.r/.35,0.,1.3)),clamp(mk.y,0.,1.)*.93); A=mix(A,shadowColour*(.45+.55*clamp(A.g/.28,0.,1.3)),clamp(mk.z,0.,1.)*.85); A=mix(A,vec3(.006,.005,.005),clamp(mk.w,0.,1.)*.97);
    D*=1.-.55*max(max(mk.y,mk.w),mk.z*.6);
    // ---- what is on the skin
    float cover=soot*(.25+.75*soot);
    A=mix(A*exp(-soot*vec3(1.7,1.8,1.9)),vec3(.020,.018,.0165),cover); D*=1.-.8*cover;
    vec3 M=mudColour*(.80+.4*fract(thick*7.31+.5*sin(home.y*310.)));
    M=mix(M,M*.42/(1.-.58*M),damp); A=mix(A,M,mud); D=mix(D,vec3(.10,.08,.06),mud);
    A*=1.-.42*bw.y*browAmount; A=mix(A,browColour*1.6+vec3(.004,.002,.001),smoothstep(.04,.55,bw.y)*browPencil*.9); A=mix(A,browColour*1.15+.002,brow*.95); D*=1.-.9*brow; A=mix(A,hairColour*.9,root*.88); D*=1.-.6*root; // brows, and the roots under the hair
    // ---- the surface
    float ndv=clamp(dot(n,V),.02,1.),ndg=clamp(dot(N,V),.02,1.);
    float oily=clamp(grease*gloss*1.35,0.,1.),dry=max(mud*(1.-damp),cover*.8);
    float r1=mix(mix(.66,.47,oily),.50,lip),r2=mix(mix(.42,.27,oily),.30,lip),w2=mix(.22,.52,oily); r1=mix(r1,mix(.34,.16,polish.a),nail);r2=mix(r2,mix(.20,.10,polish.a),nail);
    r1=mix(r1,.95,dry); r2=mix(r2,.8,dry); r1=mix(r1,.6,mud*damp); r2=mix(r2,.35,mud*damp); r1=mix(r1,.6,brow);r2=mix(r2,.45,brow);
    r1=mix(r1,.72,makeupB.z*.7*(1.-lip));r2=mix(r2,.62,makeupB.z*.8*(1.-lip)); r1=mix(r1,mix(.62,.26,makeupB.x),mk.y);r2=mix(r2,mix(.5,.13,makeupB.x),mk.y); r2=mix(r2,.30,shim);w2=mix(w2,.75,max(shim,glossy));
    float a1=sqrt(min(1.,r1*r1*r1*r1+var)),a2=sqrt(min(1.,r2*r2*r2*r2+var)),aw=sqrt(min(1.,.0016+var));
    float f0=mix(.028,.034,oily),ks=mix(.80,1.,oily)*(1.-.55*dry)*(1.-.5*brow); f0=mix(f0,mix(.040,.052,polish.a),nail); f0=mix(f0,.17,shim*.8); f0=mix(f0,.045,glossy);
    float moist=lip*lipMoist*(1.-.8*makeupB.z)*(1.-mud); film=max(film,moist); glow*=(1.-dry)*(1.-.7*makeupB.z)*(1.-.6*brow)*(1.-lip); float water=clamp(film,0.,1.),wet=max(water,glow*.92); wet=mix(wet,max(wet,smoothstep(.55,1.,damp)*.85),mud);
    float thin=wet<=0.?0.:clamp(1.-water/wet,0.,1.); // sweat of heat lies thinner than water, and rougher
    vec3 nw=normalize(mix(n,N,mix(.55*wet,.30*glow,thin))); if(dot(nw,V)<.02)nw=normalize(nw+V*(.02-dot(nw,V))); aw=sqrt(min(1.,mix(mix(.0016,.0040,lip),mix(.026,.0062,glow),thin)+var*(1.-.6*wet))); float fw=mix(.02,.040,thin);
    vec2 e1=texture(split,vec2(ndv,sqrt(a1))).rg,e2=texture(split,vec2(ndv,sqrt(a2))).rg,ew=texture(split,vec2(ndv,sqrt(aw))).rg;
    float Es=ks*mix(f0*e1.x+e1.y,f0*e2.x+e2.y,w2),Ew=fw*ew.x+ew.y,E=mix(Es,Ew+Es*(1.-Ew)*.75,wet);
    // Down on the skin catches light at the rim.
    float down=fuzz*(1.-wet)*(1.-mud)*(1.-cover)*(1.-lip)*(1.-nail)*.13*pow(1.-ndg,3.); 
    // ---- light
    float ao=mix(lm.r,lm.g,hairy)*(1.-.93*hollow),thickMm=lm.b*lm.b*30.; ao*=1.-.25*mud*(1.-thick);
    vec3 soft_=soft(normalize(mix(N,n,.6))),amb=soft_*bounce(ao,A);
    vec3 R=reflect(-V,n); float so=clamp(pow(ndg+ao,exp2(-8.*(1.-.5*oily)-1.))-1.+ao,0.,1.),fade=clamp(1.+1.4*dot(R,N),0.,1.); so*=fade*fade;
    const float TOP=6.;
#ifdef FULL
    vec3 rs=mix((f0*e1.x+e1.y)*textureLod(around,R,sqrt(a1)*TOP).rgb,(f0*e2.x+e2.y)*textureLod(around,R,sqrt(a2)*TOP).rgb,w2)*ks;
#else
    float am=mix(a1,a2,w2); vec3 rs=Es*textureLod(around,R,sqrt(am)*TOP).rgb;
#endif
    vec3 rw=Ew*textureLod(around,reflect(-V,nw),sqrt(aw)*TOP).rgb;
    vec3 spec=mix(rs,rw+rs*(1.-Ew)*.75,wet)*so,lit=amb;
#ifdef FULL
    vec3 through=vec3(0.);
#else
    vec4 fm=map(form); float bend=max(4.,(fm.r*255.-76.5)*1.9608)*.001; vec3 dc=D*.4*bend; // travel over radius
#endif
    for(int i=0;i<lamps;i++){
        vec3 L=lampDir[i]; float g=dot(N,L),nl=dot(n,L),inside;
#ifndef FULL
        if(g<-.75)continue;
#endif
       
        float reach=lampReach(i,p,N,inside)*(1.-.85*hollow); vec3 H=normalize(L+V); float nh=max(0.,dot(n,H)),fr=pow5(1.-max(0.,dot(V,H)));
        float edge=smoothstep(-.02,.10,g);
#ifdef FULL
        lit+=lampHue[i]*max(0.,nl)*reach*edge;
        // Light that comes in at the back: nostrils, fingers, and most of all ears, which are gristle and little else.
        float ear=smoothstep(.0675,.0715,abs(home.x))*step(1.55,home.y)*(1.-smoothstep(9.,15.,thickMm)),mm=max(thickMm*.75,(reach>.5?0.:inside*1000.))*mix(1.,.42,ear); vec3 dd=D*.62+.02; vec3 tr=.25*exp(-mm/dd)+.75*exp(-mm/(3.*dd));
        through+=lampHue[i]*tr*max(0.,.25-g)*(inside*1000.<thickMm*2.2+3.+6.*ear?1.:0.);
#else
        vec3 wrap=vec3(texture(scatter,vec2(mix(nl,g,.75)*.5+.5,sqrt(dc.r))).r,texture(scatter,vec2(mix(nl,g,.45)*.5+.5,sqrt(dc.g))).r,texture(scatter,vec2(mix(nl,g,.3)*.5+.5,sqrt(dc.b))).r);
        lit+=lampHue[i]*wrap*mix(vec3(reach),sqrt(vec3(reach)),clamp(D*vec3(.45),0.,.5));
#endif
        nl=max(0.,nl)*edge; if(nl<=0.||reach<=0.)continue;
        float d1=glint(a1,nh,nl,ndv,lampSize[i])*(f0+(1.-f0)*fr),d2=glint(a2,nh,nl,ndv,lampSize[i])*(f0+(1.-f0)*fr),dw=glint(aw,max(0.,dot(nw,H)),max(.001,dot(nw,L)),ndv,lampSize[i]*.6)*(fw+(1.-fw)*fr);
        spec+=lampHue[i]*nl*reach*mix(mix(d1,d2,w2)*ks,dw+mix(d1,d2,w2)*ks*(1.-Ew)*.75,wet);
    }
    spec=mix(spec,lit*.92,down);
    vec3 keep=A*(1.-E)*(1.-down);
#ifdef FULL
    over=vec4(spec,0.); o1=vec4(keep,0.); o2=vec4(lit+through,1.); o3=vec4(D,distance(eye.xyz,p));
#else
    pixel=vec4(lit*keep+spec,1.); flesh=1.;
#endif
}`;
/** Puts the picture together: light under the skin spreads, then takes the
    colour of the place where it comes out. */
const finish = `
in vec2 uv; layout(location=0) out vec4 pixel;
uniform float exposure,raw,vignette; uniform vec2 origin; // where this picture starts on the canvas
#ifdef FULL
uniform sampler2D lit,colour,over,travel,deep; uniform vec4 frame; // size, focal length in pixels, how deep her middle lies
uniform float beyond; uniform int taps; uniform vec2 fan[32]; // radius in units of d, share of the disc
vec3 burley(float r,vec3 d){return (exp(-r/d)+exp(-r/(3.*d)))/(25.1327*d*max(r,1e-4));}
#else
uniform sampler2D over;
#endif
vec3 curve(vec3 c){ // straight for ordinary light, rolls off above
    float m=max(c.r,max(c.g,c.b)),k=.72; if(m<=k)return c; float t=1.-(1.-k)*(1.-k)/(m+1.-2.*k); vec3 q=c*t/m; float g=1.-1./(.18*(m-t)+1.); return mix(q,vec3(t),g);
}
void main(){
#ifdef FULL
    vec2 here=gl_FragCoord.xy-origin; ivec2 at=ivec2(here); vec4 l=texelFetch(lit,at,0),c=texelFetch(colour,at,0),o=texelFetch(over,at,0); vec3 col=o.rgb;
    if(raw>2.5&&l.a<=.004)discard;
    if(l.a>.004&&raw<2.5){
        vec4 t=texelFetch(travel,at,0)/l.a; vec3 d=max(t.rgb*.4,vec3(.004)); float scale=frame.z/(t.w*1000.),top=max(d.r,max(d.g,d.b)); vec3 q=l.rgb/l.a;
        if(top*scale>.35){
            vec3 sum=vec3(0.),w=vec3(0.);
            for(int i=0;i<taps;i++){
                float r=fan[i].x*top,far=r*scale,an=float(i)*2.3999632; vec2 g=(here+vec2(cos(an),sin(an))*far)/frame.xy;
                float lod=max(0.,.5*log2(fan[i].y*top*top*scale*scale)-.35);
                vec4 v=textureLod(lit,g,lod); if(v.a<.002)continue; float z=textureLod(travel,g,lod).a/v.a,dz=(z-t.w)*1000.;
                vec3 k=burley(sqrt(r*r+dz*dz),d)*fan[i].y*top*top; sum+=k*v.rgb; w+=k*v.a;
            }
            vec3 full=sum/max(w,vec3(1e-6)); q=mix(q,full,smoothstep(.35,.9,top*scale));
        }
        col+=q*c.rgb;
    }
#else
    vec3 col=texelFetch(over,ivec2(gl_FragCoord.xy-origin),0).rgb;
#endif
#ifdef FULL
    gl_FragDepth=gl_FragCoord.z;
    if(raw>1.5){ float hers=1.-o.a; if(hers<=0.)discard; pixel=vec4(col,min(1.,raw>2.5?l.a:hers)); 
        float z=texelFetch(deep,at,0).r; if(z>beyond){ // at an edge some cards mix her depth with nothing's
 for(int i=0;i<9;i++)z=min(z,texelFetch(deep,clamp(at+ivec2(i%3-1,i/3-1),ivec2(0),ivec2(frame.xy)-1),0).r); if(z>beyond)z=frame.w; } gl_FragDepth=z; return; } // over a game's picture: how much of the point is hers
#endif
    if(raw>.5){pixel=vec4(col,1.);return;}
    vec2 e=uv-.5; col*=exposure*(1.-vignette*dot(e,e)); col=curve(max(col,vec3(0.)));
    col=mix(12.92*col,1.055*pow(col,vec3(1./2.4))-.055,step(.0031308,col));
    col+=(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5)/255.; pixel=vec4(col,1.);
}`;
/** Radii and shares for `n` taps, even in light carried by the widest colour. */
function fan(n) {
  const share = (r) => 1 - 0.25 * Math.exp(-r) - 0.75 * Math.exp(-r / 3),
    inverse = (u) => { let a = 0, b = 60; for (let i = 0; i < 40; i++) { const m = (a + b) / 2; share(m) < u ? (a = m) : (b = m); } return a; },
    out = new Float32Array(64), top = 0.975;
  for (let i = 0; i < n; i++) {
    const r = inverse(((i + 0.5) / n) * top), a = inverse((i / n) * top), b = inverse(((i + 1) / n) * top);
    out.set([r, Math.PI * (b * b - a * a)], i * 2); // ring this tap speaks for, in d squared
  }
  return out;
}
/** Light round a ball for the light version: 96 x 32, travel d over radius up
    (as its square root), cosine of the light's angle across. */
function wrapTable() {
  const W = 96, H = 32, o = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    const k = Math.max(0.004, (y / (H - 1)) ** 2), w = [], N = 160;
    let sum = 0;
    const xs = [];
    for (let i = 0; i < N; i++) {
      // even steps in the share of light near the middle, so thin profiles hold
      const t = ((i + 0.5) / N) * 2 - 1, x = Math.sign(t) * Math.min(Math.PI, k * 9 * t * t + 0), r = Math.max(1e-5, 2 * Math.sin(Math.abs(x) / 2)),
        dx = k * 18 * Math.abs(t) * (2 / N), R = Math.abs(k * 9 * t * t) > Math.PI ? 0 : Math.exp(-r / k) + Math.exp(-r / (3 * k));
      xs.push(x); w.push(R * dx); sum += R * dx;
    }
    for (let x = 0; x < W; x++) {
      const th = Math.acos(Math.max(-1, Math.min(1, (x / (W - 1)) * 2 - 1)));
      let s = 0;
      for (let i = 0; i < N; i++) s += Math.max(0, Math.cos(th + xs[i])) * w[i];
      o[y * W + x] = s / sum;
    }
  }
  return { W, H, data: o };
}
/** How much a rough surface sends back in all: scale and offset for F0. */
function splitTable(S = 48) {
  const o = new Float32Array(S * S * 2);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const nv = (x + 0.5) / S, r = (y + 0.5) / S, a = Math.max(0.002, r * r), v = [Math.sqrt(1 - nv * nv), 0, nv], N = 256;
      let A = 0, B = 0;
      for (let i = 0; i < N; i++) {
        const u = (i + 0.5) / N, f = 2 * Math.PI * ((i * 0.61803398875) % 1), c = Math.sqrt((1 - u) / (1 + (a * a - 1) * u)), s = Math.sqrt(1 - c * c), h = [s * Math.cos(f), s * Math.sin(f), c],
          vh = v[0] * h[0] + v[2] * h[2], nl = 2 * vh * h[2] - v[2];
        if (nl <= 0 || vh <= 0) continue;
        const g = (2 * nl * nv) / (nl * Math.sqrt(nv * nv * (1 - a * a) + a * a) + nv * Math.sqrt(nl * nl * (1 - a * a) + a * a)), k = (g * vh) / (h[2] * nv), F = (1 - vh) ** 5;
        A += (1 - F) * k; B += F * k;
      }
      o[(y * S + x) * 2] = A / N; o[(y * S + x) * 2 + 1] = B / N;
    }
  return { S, data: o };
}
return { BONES, OUTPUTS, VIEW, fan, finish, skinFragment, skinVertex, splitTable, wrapTable };
})();
// ---------------------------------------------------------------- climate.js
const climate_ = (() => {
// What the air does to a body. Warm air: blood rises to the skin and sweat
// spreads as a thin, even film that makes it shine; drops only form when asked
// for. Cold air: blood leaves the ends of the body.
const PLEASANT = 21; // degrees
const step = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** v.air in degrees, v.sweat from work or fear. */
function climate(v) {
  const heat = Math.min(1, Math.max(0, (v.air - PLEASANT) / 21)), chill = step(12, -8, v.air);
  return {
    heat, chill,
    sheen: 1 - (1 - Math.min(1, heat ** 0.75)) * (1 - v.sweat),
    flush: 0.34 * step(0.15, 1, heat),
    cold: Math.max(v.cold, chill), pallor: Math.max(v.pallor, 0.35 * chill),
  };
}
return { climate };
})();
// ---------------------------------------------------------------- hands.js
const hands_ = (() => {
// The backs of the hands and the forearms: tendons, veins, the folds over the
// knuckles, and the fine net thin skin falls into. All of it is there a little
// in the young and comes forward with the years, as the padding under the skin
// goes. Worked out on the resting left arm; the right one is its mirror.
const { cross, norm, sub } = gl_;
const FINGERS = ["thumb", "index", "middle", "ring", "pinky"];
/** Joints of the hand as uniforms: five fingers with four joints each, and which way the back of the hand faces. */
function handJoints(body) {
  const at = (s) => body.joint("left_hand" + s), points = FINGERS.flatMap((f) => [1, 2, 3, 4].map((i) => at(`_${f}_${i}`))), w = at("");
  let back = norm(cross(sub(at("_middle_1"), w), sub(at("_index_1"), at("_pinky_1")))); if (back[1] < 0) back = back.map((v) => -v);
  return { points: new Float32Array(points.flat()), back };
}
const HANDS = `
uniform vec3 handAt[20],handBack; 
float veinNet(vec3 q,vec3 way){ vec3 p=q-way*dot(q,way)*.62; p+=.0055*(vec3(value(p*70.,seed+611),value(p*70.,seed+612),value(p*70.,seed+613))-.5); float a=abs(value(p*36.,seed+615)-.5),b=abs(value(p*61.,seed+617)-.5); return max(exp(-sq(a/.085))*smoothstep(.36,.66,value(p*30.,seed+619)),.55*exp(-sq(b/.080))*smoothstep(.48,.72,value(p*40.,seed+621))); }
/** height in metres; tint: redness over the joints, blue of the veins */
float handsHeight(vec3 P,vec3 N,float palm,out vec2 tint){
    tint=vec2(0.); if(part!=2)return 0.; float side=P.x<0.?-1.:1.,old=lineAt[9],arm=lineAt[10],h=0.; vec3 q=vec3(abs(P.x),P.yz),n=normalize(vec3(N.x*side,N.yz)),wrist=foreB,way=normalize(foreB-foreA); float down=dot(q-foreA,way)/length(foreB-foreA);
    if(down<.18)return 0.; float back=smoothstep(-.05,.50,dot(n,handBack)); vec3 mid=.25*(handAt[4]+handAt[8]+handAt[12]+handAt[16]),palmway=normalize(mid-wrist); float on=dot(q-wrist,palmway)/length(mid-wrist); // 0 wrist, 1 knuckles
    if(down>.80){
        float ridge=0.,run=smoothstep(.10,.45,on)*(1.-smoothstep(.86,1.05,on));
        for(int i=1;i<5;i++){ vec3 b=handAt[i*4],a=wrist+(b-mid)*.42; vec3 r=q-a-(b-a)*clamp(dot(q-a,b-a)/dot(b-a,b-a),0.,1.); r-=handBack*dot(r,handBack); ridge=max(ridge,exp(-sq(length(r)/.00200)));
            vec3 k=q-b; k-=handBack*dot(k,handBack)*.4; float e=dot(k,k); h+=back*((.00165+.0010*old)*exp(-pow(e/.000052,1.35))+.0004*exp(-e/.00016)); tint.x=max(tint.x,back*exp(-e/.00009));
            if(i<4){ vec3 c=.5*(b+handAt[i*4+4])+.10*(b-wrist),g=q-c; g-=handBack*dot(g,handBack); h-=back*(.00110+.0008*old)*exp(-dot(g,g)/.000034); } }
        h+=back*run*((.00042+.00125*old)*ridge-(.0011*old)*(1.-ridge)*smoothstep(.2,.6,on));
        for(int i=0;i<5+none;i++)for(int j=1;j<3;j++){ // folds over the middle and end joints
            vec3 c=handAt[i*4+j],a=normalize(c-handAt[i*4+j-1]),r=q-c; float s=dot(r,a); vec3 l=r-a*s; float across=length(l-handBack*dot(l,handBack)),far=dot(r,r); if(far>.00040)continue;
            float win=exp(-sq(s/(j==1?.0062:.0042)))*smoothstep(.0105,.0035,across)*smoothstep(-.10,.35,dot(n,handBack)); float bow=s+sign(s)*across*across*38.+.0005*(value(q*620.,seed+625)-.5);
            float f=pow(abs(cos(bow*3.14159/(j==1?.00175:.00150))),5.); h-=win*(.00005+.00030*old+.00004*wrinkles)*f; h+=(j==1?.00085:.00040)*smoothstep(-.10,.35,dot(n,handBack))*exp(-pow(far/.000040,1.3))+win*.0003*old; tint.x=max(tint.x,.9*win); }
        // creases where the wrist bends back
        for(int k=0;k<3;k++){ float d=on+.02+.075*float(k)+.02*sin(dot(q,cross(palmway,handBack))*90.+float(k)*2.); h-=back*(.00003+.00022*old)*exp(-sq(d*.075/.0006))*smoothstep(.2,.6,value(q*70.+float(k),seed+627)); }
    }
    float reach=smoothstep(.22,.55,down)*(1.-smoothstep(1.35,1.75,down)),v=veinNet(q,down>1.?palmway:way)*reach*mix(.55,1.,back)*(1.-palm),grow=max(mix(arm,old,smoothstep(.85,1.05,down)),0.); 
    h+=v*(.00006+.00095*grow+.00012*veins)*mix(.55,1.,smoothstep(.75,1.05,down)); tint.y=v*(.45+.55*grow);
    // thin dry skin: a net of fine lines, mostly across the arm
    float s=max(0.,grow-.10); if(s>.02){ vec3 x=normalize(cross(way,handBack)); vec2 a=vec2(dot(q,way),dot(q,x)+.6*dot(q,handBack)); float n1=value(vec3(a.x*900.,a.y*170.,1.),seed+631),n2=value(vec3((a.x+a.y)*560.,(a.x-a.y)*200.,2.),seed+633),n3=value(vec3((a.x-a.y)*560.,(a.x+a.y)*200.,3.),seed+635); h-=(1.-palm)*s*(.00006+.00006*s)*(smoothstep(.55,.92,n1)+smoothstep(.58,.92,n2)+smoothstep(.58,.92,n3)); }
    return h;
}
`;
return { HANDS, handJoints };
})();
// ---------------------------------------------------------------- flow.js
const flow_ = (() => {
// Where running water goes: drops let loose on the skin walk downhill over the
// mesh, triangle by triangle, and leave a ribbon in the texture of each part.
const { dot, cross, norm, sub, add, scale } = gl_;
function random(seed) {
  let a = (seed * 2654435761) >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Returns, per part (head, arms, body), vertices: uv, side, along, rank, size. */
const traceFlows = function* (body, seed) { // in pieces: a game takes one a picture
  const { index, base, baseNormal, uv, weld, group } = body, rnd = random(seed),
    v = (i) => [base[i * 3], base[i * 3 + 1], base[i * 3 + 2]], nv = (i) => [baseNormal[i * 3], baseNormal[i * 3 + 1], baseNormal[i * 3 + 2]],
    edges = new Map(), key = (a, b) => (a < b ? a * 65536 + b : b * 65536 + a);
  for (const g of ["head", "arms", "body"])
    for (let t = group[g].first; t < group[g].first + group[g].count; t += 3)
      for (let k = 0; k < 3; k++) {
        const e = key(weld[index[t + k]], weld[index[t + ((k + 1) % 3)]]);
        edges.has(e) ? edges.get(e).push(t) : edges.set(e, [t]);
      }
  const wrist = { 1: norm(sub(body.joint("left_hand"), body.joint("left_arm"))), "-1": norm(sub(body.joint("right_hand"), body.joint("right_arm"))) },
    out = { head: [], arms: [], body: [] },
    partOf = (t) => (t < group.arms.first ? "head" : t < group.body.first ? "arms" : "body");
  function walk(t, p, rank, size, reach) {
    let along = 0, dir = null, steps = 0, sway = rnd() * 9;
    const line = [];
    while (along < reach && steps++ < 700) {
      const i = [index[t], index[t + 1], index[t + 2]], [a, b, c] = i.map(v), e1 = sub(b, a), e2 = sub(c, a), n0 = cross(e1, e2), area = dot(n0, n0), n = norm(n0),
        where = partOf(t), down = where === "arms" ? wrist[a[0] > 0 ? 1 : -1] : [0, -1, 0];
      if (where !== "arms" && n[1] < -0.72) break; // it drips off here
      let g = sub(down, scale(n, dot(down, n)));
      const steep = Math.hypot(...g);
      sway += along * 40;
      const across = cross(n, g);
      g = add(g, across, 0.34 * Math.sin(along * 190 + sway * 0.001 + rank * 60) + 0.18 * Math.sin(along * 71 + rank * 200));
      g = norm(g);
      if (dir) { const d = sub(dir, scale(n, dot(dir, n))); g = norm(add(scale(g, 0.45 + 0.4 * steep), norm(d), 0.55)); }
      // Barycentric speed along g, and the edge it meets first.
      const bary = (q) => { const d = sub(q, a), u = dot(cross(d, e2), n0) / area, w = dot(cross(e1, d), n0) / area; return [1 - u - w, u, w]; },
        l0 = bary(p), l1 = bary(add(p, g, 0.01)), rate = l1.map((x, k) => (x - l0[k]) / 0.01);
      let far = 0.004, hit = -1;
      for (let k = 0; k < 3; k++) if (rate[k] < -1e-6) { const s = Math.max(0, l0[k]) / -rate[k]; if (s < far) { far = s; hit = k; } }
      const l2 = l0.map((x, k) => Math.max(0, x + rate[k] * far)), at = (l) => [0, 1].map((k) => (uv[i[0] * 2 + k] * l[0] + uv[i[1] * 2 + k] * l[1] + uv[i[2] * 2 + k] * l[2]) / 65535),
        side = cross(n, g), uv0 = at(l0), uv1 = at(l2), ls = bary(add(p, side, 0.01)), dl = ls.map((x, k) => (x - l0[k]) / 0.01), lt = rate,
        wide = [0, 1].map((k) => (uv[i[0] * 2 + k] * dl[0] + uv[i[1] * 2 + k] * dl[1] + uv[i[2] * 2 + k] * dl[2]) / 65535),
        ahead = [0, 1].map((k) => (uv[i[0] * 2 + k] * lt[0] + uv[i[1] * 2 + k] * lt[1] + uv[i[2] * 2 + k] * lt[2]) / 65535);
      if (far > 1e-7) line.push([where, uv0, uv1, wide, ahead, along, along + far]);
      along += far;
      p = add(p, g, far);
      dir = g;
      if (hit >= 0) {
        const e = key(weld[i[(hit + 1) % 3]], weld[i[(hit + 2) % 3]]), next = (edges.get(e) || []).find((x) => x !== t);
        if (next === undefined) break;
        t = next;
        // Start a hair inside the next triangle.
        const m = [index[t], index[t + 1], index[t + 2]].map(v), mid = scale(add(add(m[0], m[1]), m[2]), 1 / 3);
        p = add(p, sub(mid, p), 0.004);
      }
    }
    if (along < 0.012) return;
    for (const [where, a, b, w, f, s0, s1] of line) {
      const end = Math.min(1, (along - s0) / 0.012) , r0 = size * (0.72 + 0.28 * Math.min(1, s0 / 0.01)) * Math.max(0.25, end), e = size * 0.6, o = out[where],
        q = (p_, sgn, s, push) => o.push(p_[0] + w[0] * sgn * r0 + f[0] * push, p_[1] + w[1] * sgn * r0 + f[1] * push, sgn, s, rank, r0);
      q(a, -1, s0, -e); q(a, 1, s0, -e); q(b, -1, s1, e);
      q(b, -1, s1, e); q(a, 1, s0, -e); q(b, 1, s1, e);
    }
  }
  // Springs: along the brow and temples, the scalp line, the nose, the neck and
  // chest, the shoulders and down the arms.
  const spots = [], tri = (t) => { const i = [index[t], index[t + 1], index[t + 2]], p = i.map(v), n = norm(add(add(nv(i[0]), nv(i[1])), nv(i[2]))), c = scale(add(add(p[0], p[1]), p[2]), 1 / 3), a = Math.hypot(...cross(sub(p[1], p[0]), sub(p[2], p[0]))) / 2; return { t, p, n, c, a, where: partOf(t) }; };
  yield; const cut = [];
  let total = 0;
  for (const g of ["head", "arms", "body"])
    for (let t = group[g].first; t < group[g].first + group[g].count; t += 3) {
      const q = tri(t), [x, y, z] = q.c, front = q.n[2];
      let w = 0;
      if (g === "head") w = y > 1.655 && y < 1.70 && z > 0.02 ? 9 : y > 1.61 && Math.abs(x) > 0.045 && z > 0.02 ? 2.4 : y < 1.53 && y > 1.44 ? 1.6 : z > 0.1 && y > 1.6 ? 0.8 : 0.25;
      else if (g === "arms") w = 0.65;
      else w = y > 1.3 ? 1.1 : y < 0.9 ? 0.28 : 0.35;
      if (q.n[1] < -0.5) w = 0;
      total += w * q.a;
      cut.push([total, q]);
    }
  yield; const drops = 230;
  for (let k = 0; k < drops; k++) {
    if (k % 12 === 11) yield;
    const r = rnd() * total;
    let lo = 0, hi = cut.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; cut[m][0] < r ? (lo = m + 1) : (hi = m); }
    const q = cut[lo][1];
    let u = rnd(), w = rnd();
    if (u + w > 1) { u = 1 - u; w = 1 - w; }
    const p = add(add(q.p[0], sub(q.p[1], q.p[0]), u), sub(q.p[2], q.p[0]), w);
    walk(q.t, p, (k + 0.5) / drops, 0.00055 + 0.0007 * rnd() ** 2, q.where === "head" ? 0.05 + 0.16 * rnd() : 0.08 + 0.3 * rnd());
  }
  return Object.fromEntries(Object.entries(out).map(([k, l]) => [k, new Float32Array(l)]));
}
return { traceFlows };
})();
// ---------------------------------------------------------------- bake.js
const bake_ = (() => {
// Everything that lies on or in the skin, drawn into the texture space of her
// body: heights become slopes, and pigment, blood, oil, water, mud and soot
// become state. Marks are placed in the space of the undeformed body from a
// seed, so they stay put on the skin while she moves and at every distance.
const { climate } = climate_;
const { ENGRAVED } = ageing_;
const { LIP_POINTS, MOUTH } = sculpt_;
const { HANDS, handJoints } = hands_;
const { settings, program, ready, made, bind, texture, target, SCREEN, screen } = gl_;
const { traceFlows } = flow_;
const { REGIONS, FRECKLED, FRECKLE_REGIONS } = regions_;
const NOISE = `
uvec3 pcg(uvec3 v){
    v=v*1664525u+1013904223u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y;
    v^=v>>16u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; return v;
}
vec3 rnd(ivec3 c,int salt){return vec3(pcg(uvec3(c+ivec3(4096))+uint(salt)*uvec3(7919u,104729u,1299709u)))*(1./4294967295.);}
float value(vec3 p,int salt){
    ivec3 i=ivec3(floor(p)); vec3 f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.);
    float r=0.;
    for(int k=0;k<8+none;k++){ivec3 o=ivec3(k&1,(k>>1)&1,k>>2); vec3 w=mix(1.-f,f,vec3(o)); r+=w.x*w.y*w.z*rnd(i+o,salt).x;}
    return r;
}
float fbm(vec3 p,int salt,int n){float a=.5,r=0.,s=0.;for(int i=0;i<n+none;i++){r+=a*value(p,salt+i);s+=a;a*=.5;p=p*2.03+7.1;}return r/s;}
`;
const VERTEX = `
layout(location=0) in vec3 rest; layout(location=1) in vec3 restN; layout(location=2) in vec2 at;
uniform vec3 nudge;
out vec3 P,N; out vec2 uv;
void main(){P=rest;N=restN;uv=at;gl_Position=vec4(at*2.-1.+nudge.xy,nudge.z,1.);}`;
const INPUT = `
in vec3 P,N; in vec2 uv;
uniform int part; uniform int seed;
uniform sampler2D form,oil,tone,hue,fine,flowmap; uniform sampler2D sculpt;
uniform float pores,age,wrinkles,definition,cleft,lidfold;
uniform float freckles,frecklesize,frecklestrength,moles,bumps,sunspots,melasma,vitiligo,blemishes,scars,veins,circles,tan_,melanin,blood,oiliness;
uniform float wet,sweat,beady,mud,mudwet,soot;
uniform vec3 eyeL,eyeR;
vec2 stack(vec2 q){return vec2(q.x,(q.y+float(part))/3.);}
vec4 map(sampler2D t){return texture(t,stack(clamp(uv,.0005,.9995)));}
float height16(vec2 q){
    ivec2 z=textureSize(sculpt,0); vec2 g=stack(q)*vec2(z)-.5; ivec2 i=ivec2(floor(g)); vec2 f=g-vec2(i); f=f*f*(3.-2.*f); float r=0.;
    for(int k=0;k<4;k++){ivec2 o=ivec2(k&1,k>>1); ivec2 c=clamp(i+o,ivec2(0),z-1); vec2 b=texelFetch(sculpt,c,0).rg*255.; r+=(b.x*256.+b.y)*mix(1.-f.x,f.x,float(o.x))*mix(1.-f.y,f.y,float(o.y));}
    return r/65535.*.016-.008;
}
/** Nearest scattered points: distance, and what each is. n: how full, 0..1 */
float covers(vec3 q){ // the plain top and shorts, >0 inside
    float x=abs(q.x),y=q.y,fr=1./(1.+exp(-q.z/.012)),ry=mix(.075,.100,fr);
    if(part==2)return -1.;
    float scoop=(sqrt(x*x/(.074*.074)+(y-1.415)*(y-1.415)/(ry*ry))-1.)*.074,t=clamp((y-1.232)/.17,0.,1.),hole=.106+.062*pow(1.-t,2.2)-x;
    float top=min(min(y-1.128,y<1.415?scoop:x-.074),y>1.232?hole:.05);
    return max(top,min(1.000-y,y-.742));
}
`;
const HEIGHT = `
layout(location=0) out float height;
float pits(vec3 p,float cell,float lo,float hi,int salt,float full){
    vec3 q=p/cell; ivec3 i=ivec3(floor(q)); float h=0.;
    for(int k=0;k<27+none;k++){ivec3 c=i+ivec3(k%3,(k/3)%3,k/9)-1; vec3 r=rnd(c,salt); vec3 s=rnd(c,salt+7); if(s.x>full)continue;
        float d=length(q-vec3(c)-.1-.8*r)*cell,w=mix(lo,hi,s.y*s.y); h=max(h,exp(-d*d/(w*w))*(.55+.45*s.z));}
    return h;
}
float net(vec3 p,float cell,int salt){ // distance to the border between cells
    vec3 q=p/cell; ivec3 i=ivec3(floor(q)); float a=9.,b=9.;
    for(int k=0;k<27+none;k++){ivec3 c=i+ivec3(k%3,(k/3)%3,k/9)-1; float d=length(q-vec3(c)-.1-.8*rnd(c,salt)); if(d<a){b=a;a=d;}else b=min(b,d);}
    return (b-a);
}
`;
const STATE = `
/** Drops: caps of a sphere that meet the skin at a real angle. */
float beads(vec3 p,float cell,float lo,float hi,int salt,float full,float angle){
    vec3 q=p/cell; ivec3 i=ivec3(floor(q)); float h=0.;
    for(int k=0;k<27+none;k++){ivec3 c=i+ivec3(k%3,(k/3)%3,k/9)-1; vec3 r=rnd(c,salt); vec3 s=rnd(c,salt+7); if(s.x>full)continue;
        vec3 o=vec3(c)+.15+.7*r; // slide the centre onto the skin
        vec3 v=(q-o)*cell; float off=dot(v,N); if(abs(off)>cell*.62)continue; v-=N*off;
        float w=mix(lo,hi,s.y*s.y*s.y),d=length(v)*(1.+.12*sin(3.*atan(v.x,v.y)+s.z*6.)); if(d>=w)continue;
        float R=w/sin(angle); h=max(h,sqrt(R*R-d*d)-R*cos(angle));}
    return h;
}
/** All drops: height, metres. */
float drops(vec3 p,float ooze,float seb){
    float w=0.,big=part==0?1.:1.7,cling=mix(.75,1.05,seb*oiliness);
    if(beady*sweat>.02){float dew=clamp(sweat*beady*1.4*ooze,0.,1.); w=max(w,beads(p,.0030*big,.00022*big,.00062*big,seed+201,dew*.75,cling)); w=max(w,beads(p,.0072*big,.0005*big,.00125*big,seed+211,max(0.,sweat*beady*1.5-.45)*ooze*.55,cling));}
    if(wet>0.){float lessen=1.-.75*smoothstep(.55,1.,wet)*(1.-.5*seb*oiliness); w=max(w,beads(p,.0052*big,.0003*big,.0012*big,seed+221,wet*.62*lessen,cling)); w=max(w,beads(p,.0125*big,.0008*big,.0023*big,seed+231,max(0.,wet-.15)*.55*lessen,cling));}
    return w;
}
float weight_(float f){return clamp(f,0.,1.);}
/** Patches of dirt. x: how thick, 0 where clean */
float mudfield(vec3 p,vec3 n){
    if(mud<=0.)return 0.;
    float low=part==1?smoothstep(.75,.05,p.y)*.35:0.,hand=part==2?.10+.10*smoothstep(.45,.75,abs(p.x)):0.;
    float face=part==0?.05*smoothstep(.02,.06,abs(p.x))-.10*exp(-dot(p-eyeL,p-eyeL)/.0004)-.10*exp(-dot(p-eyeR,p-eyeR)/.0004):0.;
    float f=.62*fbm(p*vec3(26.,19.,26.),seed+301,3)+.26*fbm(p*vec3(120.,85.,120.),seed+311,3)+.12*fbm(p*600.,seed+321,2);
    float drag=value(p*vec3(420.,60.,420.)+fbm(p*40.,seed+5,2)*3.,seed+331); // smeared by a hand
    f+=.05*(drag-.5)+low+hand+face;
    float edge=.80-.62*mud;
    float main_=smoothstep(edge-.012,edge+.16,f);
    vec3 q=p/.011; ivec3 i=ivec3(floor(q)); float drops=0.;
    for(int k=0;k<27+none;k++){ivec3 c=i+ivec3(k%3,(k/3)%3,k/9)-1; vec3 s=rnd(c,seed+343); if(s.x>mud*.55+low*.5)continue; float w=mix(.0004,.0026,s.y*s.y*s.y*s.y),d=length(q-vec3(c)-.1-.8*rnd(c,seed+341))*.011; d*=1.+.35*(value(p*1500.,seed+9)-.5); drops=max(drops,smoothstep(w,w*.6,d)*(.25+.3*s.z));}
    return max(main_,drops);
}
float sootfield(vec3 p){
    if(soot<=0.)return 0.;
    float f=.55*fbm(p*vec3(22.,15.,22.),seed+401,3)+.30*fbm(p*95.,seed+411,3)+.15*fbm(p*vec3(700.,170.,700.),seed+421,3);
    float face=part==0?.10*smoothstep(.0,.05,abs(p.x))*smoothstep(1.66,1.60,p.y):part==2?.10*smoothstep(.45,.75,abs(p.x)):0.;
    float edge=.86-.72*soot;
    return smoothstep(edge-.10,edge+.34,f+face)*(.45+.55*soot);
}
/** Standing water, 0 to 1. */
float pool(vec3 p,float seb){return wet<=0.?0.:clamp(wet*1.25-.15*seb*oiliness+.25*(fbm(p*160.,seed+241,3)-.5),0.,1.);}
/** Heat on the skin: a thin film of sweat and grease, never in drops. */
float shine(vec3 p,float ooze){return sweat<=0.?0.:clamp(sweat*(.72+.45*ooze)*(.72+.56*fbm(p*55.,seed+245,2)),0.,1.);}
/** Edges of the lids: 16 points each from the inner corner outward, upper then lower. */
uniform vec3 rimPoints[64],nosePoints[48];
vec3 q_edge(vec3 p,int from,out vec3 near){float d=9.,at=0.; for(int i=0;i<15+none;i++){vec3 a=rimPoints[from+i],u=rimPoints[from+i+1]-a; float h=clamp(dot(p-a,u)/dot(u,u),0.,1.); vec3 c=a+u*h; float e=distance(p,c); if(e<d){d=e;at=(float(i)+h)/15.;near=c;}} return vec3(d,at,0.);}
/** Distance from the rim of the nearer eye, metres. */
float q_lid(vec3 p){return part==0?min(distance(p,eyeL),distance(p,eyeR))-.0165:9.;}
/** How much this place sweats. */
float glands(vec4 o){
    float trunk=smoothstep(1.05,1.40,P.y)*.20+.76-.10*smoothstep(.55,.20,P.y); // neck, trunk and arms run into one another where their pictures meet
    if(part==0)return mix(clamp(.18+.95*o.r+.35*smoothstep(1.65,1.68,P.y),0.,1.),trunk,smoothstep(1.53,1.465,P.y));
    return part==1?trunk:mix(.72+.10*o.b,trunk,smoothstep(.27,.17,abs(P.x)));
}
`;
const HEIGHT_MAIN = `
uniform vec3 nudge;
void main(){
    vec4 o=map(oil),f=texture(fine,stack(uv)),g=map(form); float px=max(length(dFdx(P)),length(dFdy(P)));
    float face=part==0?1.:0.,seb=o.r,palm=o.b,lip=lipMask(P,g.g,px),nail=g.b; vec2 tint;
    float h=height16(uv)*definition+mouthHeight(P)+handsHeight(P,N,palm,tint); if(part==0&&P.z>.09)h-=cleft*.0017*exp(-sq(P.x/.0030))*exp(-sq((P.y-1.5385)/.0072));
    if(part==1&&P.z>.09&&abs(P.x)<.03&&abs(P.y-1.0175)<.03){ // round the navel: a fold hanging over it, soft walls. The hollow itself is sunk when drawn
        float t=P.y-1.0175,x=P.x; h+=.0011*exp(-sq(x/.0070)-sq((t-.0092)/.0030))+.0007*exp(-sq((abs(x)-.0078)/.0028)-sq((t+.001)/.0085))+.0005*exp(-sq(x/.0060)-sq((t+.0118)/.0028)); h-=.0016*exp(-sq(x/.0052)-sq(t/.0082)); }
    float line=(f.r-.5)*.001; // engraved lines, metres
    float ageing=part==0?mix(.18,1.9,age):mix(.55,1.5,age);
    line*=mix(ageing,.55,lip)*mix(1.,wrinkles*2.,1.-lip);
    float skin=line+engraved(P,N,lip);
    // Pores: wide on the nose and cheeks, tight elsewhere.
    float rough_=1.-max(lip,nail),amount=pores*rough_*(1.-.8*palm);
    if(px<.0005&&amount>0.){
        float seen=smoothstep(.0005,.00022,px);
        skin-=seen*amount*mix(.000018,.000085,seb*face)*pits(P,mix(.0016,.00145,face),.00016,mix(.00020,.00034,seb*face),seed+11,.86);
        skin-=seen*amount*.000022*(1.-smoothstep(.0,.20,net(P,.0011,seed+23)))*(1.-.4*face);
    }
    skin+=.00005*(fbm(P*900.,seed+31,2)-.5)*amount; // soft unevenness
    skin+=.00022*(fbm(P*190.,seed+33,2)-.5)*(.35+age)*rough_;
    // Age draws the finest net over cheeks and hands.
    if(age>.3)skin-=(age-.3)*.00006*(1.-smoothstep(.0,.12,net(P*vec3(1.,1.6,1.),.0026,seed+29)))*rough_;
    // Marks that stand out of the skin.
    if(moles>0.){
        vec3 q=P/.030; ivec3 i=ivec3(floor(q));
        for(int k=0;k<27+none;k++){ivec3 c=i+ivec3(k%3,(k/3)%3,k/9)-1; vec3 s=rnd(c,seed+111); if(s.x>moles*.22)continue; float w=mix(.0007,.0021,s.y*s.y),d=length(q-vec3(c)-.15-.7*rnd(c,seed+112))*.030; if(s.z>.45)skin+=.00042*smoothstep(1.15*w,.2*w,d)*s.z;}
    }
    if(blemishes>0.){
        vec3 q=P/.0125; ivec3 i=ivec3(floor(q));
        for(int k=0;k<27+none;k++){ivec3 c=i+ivec3(k%3,(k/3)%3,k/9)-1; vec3 s=rnd(c,seed+121); if(s.x>blemishes*(.10+.42*seb*face+.05*float(part==1)))continue; float w=mix(.0010,.0023,s.y),d=length(q-vec3(c)-.15-.7*rnd(c,seed+122))*.0125; skin+=(s.z>.3?1.:-.5)*.00036*exp(-d*d/(w*w*.45));}
    }
    if(bumps>0.)skin+=.55*beads(P,.0052,.00022,.00070,seed+131,bumps*(.25+.55*seb),.8)*rough_; // small raised spots
    skin+=scarAt(P).y;
    // What lies on top fills the hollows.
    float ooze=glands(o),film=0.,fl=texture(flowmap,uv).r;
    float m=mudfield(P,N);
    float run=smoothstep(.12,.55,fl);
    m*=1.-.96*run*min(1.,sweat*1.6+wet*1.3);
    float damp=clamp(mudwet+.8*wet,0.,1.);
    float body_=m*mix(.00042,.00075,m);
    if(m>0.){
        body_*=1.+mix(.55,.22,damp)*(fbm(P*850.,seed+351,3)-.5)*2.;
        float crack=net(P+.0012*vec3(value(P*400.,3),value(P*400.,4),value(P*400.,5)),.0052,seed+361);
        body_*=1.-(1.-damp)*smoothstep(.35,.75,m)*(1.-smoothstep(.02,.085,crack));
        body_+=(1.-damp)*.00005*m*(value(P*3800.,seed+371)-.5);
    }
    skin*=1.-.88*smoothstep(.1,.6,m);
    float water=px<.0006?drops(P,ooze,seb):0.;
    float stream=sqrt(clamp(fl,0.,1.))*.00033; water=max(water,stream);
    film=max(pool(P,seb),.30*shine(P,ooze));
    skin*=1.-.72*film;            // water levels pores and lines
    skin+=film*.00010*(fbm(P*140.,seed+251,2)-.5);
    skin*=1.-.9*smoothstep(.0,.00012,water);
    if(part==0&&q_lid(P)<.030){ // the fold of the upper lid
        vec3 nu; int g0=P.x>0.?0:32; vec2 du=q_edge(P,g0,nu).xy; float above=smoothstep(-.0010,.0008,P.y-nu.y+.35*(P.z-nu.z)),ends=smoothstep(.02,.22,du.y)*smoothstep(1.02,.80,du.y),at_=mix(.0040,.0056,sin(3.1416*clamp(du.y,0.,1.)));
        h+=above*ends*lidfold*(-.00062*exp(-sq((du.x-at_)/.00075))+.00048*exp(-sq((du.x-at_-.0019)/.0016))+.00020*exp(-sq((du.x-at_*.5)/.0014)));}
    height=h+skin+body_+water*(1.-.5*smoothstep(.2,.8,m))+(nudge.z>0.?16.:0.); // the rims are marked, so that slopes are never read across an edge
}`;
const SCAR = `
/** x: how much this is scar, y: height, z: how raw */
vec3 scarAt(vec3 p){
    if(scars<=0.)return vec3(0.);
    vec3 r=vec3(0.);
    for(int k=0;k<7+none;k++){
        vec3 s=rnd(ivec3(k,3,1),seed+131),t=rnd(ivec3(k,5,2),seed+131); if((float(k)+.5)/7.>scars)break;
        vec3 a,b; float w=.00085;
        if(k==0){a=vec3(.0245,1.6665,.12);b=vec3(.043,1.622,.11);}                       // through a brow
        else if(k==1){a=vec3(-.012+.02*s.x,1.548,.125);b=vec3(.006+.02*s.x,1.531,.12);}  // chin
        else if(k==2){a=vec3(-.052,1.612,.08);b=vec3(-.028,1.577,.11);w=.0011;}          // cheek
        else if(k==3){a=vec3(0.);b=a;}
        else{a=vec3(0.);b=a;}
        if(k>=3){ // forearms and hands: across a stretch of the limb
            float g=s.z>.5?1.:-1.; vec3 c=mix(foreA,foreB,.15+.8*s.x)*vec3(g,1.,1.); vec3 d=normalize(vec3(s.y-.5,t.x-.5,t.y-.5)+.7*normalize(foreB-foreA)*vec3(g,1.,1.)); a=c-d*.028;b=c+d*.028; if(part!=2)continue;
            vec3 u=b-a; float h=clamp(dot(p-a,u)/dot(u,u),0.,1.); vec3 v=p-a-u*h; v-=N*dot(v,N); float dd=length(v)*(1.+.5*(value(p*500.,7)-.5)); if(length(p-c)>.05)continue;
            float e=smoothstep(w*1.3,w*.4,dd)*smoothstep(.0,.12,h)*smoothstep(1.,.88,h); r=max(r,vec3(e,e*.00014*(t.z>.4?1.:-1.2),t.z)); continue;
        }
        if(part!=0)continue;
        vec3 u=b-a,q=p; float h=clamp(((q.x-a.x)*u.x+(q.y-a.y)*u.y)/(u.x*u.x+u.y*u.y),0.,1.); vec2 v=q.xy-a.xy-u.xy*h; v.x+=.0016*sin(h*7.+s.y*6.); if(q.z<.05)continue;
        float dd=length(v)*(1.+.6*(value(p*420.,7)-.5)); float e=smoothstep(w*1.4,w*.35,dd)*smoothstep(0.,.1,h)*smoothstep(1.,.85,h);
        r=max(r,vec3(e,0.,t.z)); r.y=min(r.y,-e*.00016);
    }
    return r;
}
`;
const MARKS = `
layout(location=0) out vec4 a; layout(location=1) out vec4 b; layout(location=2) out vec4 c; layout(location=3) out vec4 paint;
uniform float foundation,smudged,faded,uneven_,threadsAt;
float dither_(){return fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;}
/** Little spots of pigment with uneven rims. */
float spots(vec3 p,float cell,float lo,float hi,int salt,float full,float soft){
    vec3 q=p/cell; ivec3 i=ivec3(floor(q)); float h=0.,wob=value(p*(1.6/hi),salt+3);
    for(int k=0;k<27+none;k++){ivec3 c_=i+ivec3(k%3,(k/3)%3,k/9)-1; vec3 r=rnd(c_,salt),s=rnd(c_,salt+7); if(s.x>full)continue;
        vec3 v=(q-vec3(c_)-.1-.8*r)*cell; float off=dot(v,N); if(abs(off)>cell*.6)continue; v-=N*off;
        float w=mix(lo,hi,s.y*s.y),d=length(v)*(.72+.56*wob); h=max(h,smoothstep(w*(1.+soft),w*(1.-soft),d)*(.30+.70*s.z));}
    return h;
}
float brow_(float b){return clamp(b,0.,1.);}
float q_nose(vec3 p){float d=9.; for(int i=0;i<48+none;i++)d=min(d,distance(p,nosePoints[i])); return d;}
void main(){
    vec4 o=map(oil),t=map(tone),u=map(hue),g=map(form),f=texture(fine,stack(uv));
    float px=max(length(dFdx(P)),length(dFdy(P)));
    float seb=o.r,sun=o.g,palm=o.b,lip=lipMask(P,smoothstep(.12,.88,g.g),px),nail=smoothstep(.3,.7,g.b); vec2 tint; handsHeight(P,N,palm,tint);
    // ---- pigment
    float site=t.r*2.,clear_=(1.-palm)*(1.-nail)*(1.-lip);
    float mel=melanin*site;
    mel*=1.+.30*(fbm(P*75.,seed+51,3)-.5)*clear_+.20*(fbm(P*420.,seed+53,2)-.5)*clear_;
    float out_=smoothstep(.0015,-.0015,covers(P));
    mel*=1.+tan_*(.35+1.1*sun)*out_*(1.-palm); mel+=tan_*.012*(.3+sun)*out_*(1.-palm);
    if(melasma>0.){vec3 q=vec3(abs(P.x)*.92+.08*P.x,P.y,P.z); float zone=0.;
        if(part==0){zone=exp(-dot(q-vec3(.045,1.610,.10),q-vec3(.045,1.610,.10))/.00055)+.8*exp(-(sq(q.x/.034)+sq((q.y-1.668)/.012)))+.55*exp(-(sq(q.x/.017)+sq((q.y-1.578)/.0045)));}
        float n=fbm(q*vec3(110.,150.,110.),61,4); mel*=1.+melasma*1.7*clear_*smoothstep(.46,.60,n*.55+.42*min(1.,zone))*min(1.,zone*1.8);}
    if(freckles>0.){
        // Three sizes, each with its own scatter. More of them where the sun
        // reaches, and there they are darker as well.
        float where=freckled(P,normalize(N))*clear_*(.55+.9*fbm(P*vec3(34.),seed+63,2)),z=frecklesize;
        float full=clamp(freckles*where*1.25,0.,1.),lines=exp(-sq((q_lid(P))/.0045)); // few on the lids
        full*=1.-.7*lines;
        float s1=spots(P,.0046*z,.00055*z,.0016*z,seed+71,full*.88,.42),s2=spots(P,.0027*z,.00036*z,.00085*z,seed+81,full*.84,.45),s3=spots(P,.0088*z,.0011*z,.0029*z,seed+91,full*full*.55,.33);
        float s=max(max(s1,s2*.72),s3*.85);
        mel+=s*frecklestrength*(.030+.85*mel)*(.45+.75*min(1.,where));
    }
    mel*=1.+uneven_*.55*clear_*(fbm(P*48.,seed+561,3)-.45)*(.4+sun);
    if(sunspots>0.){float s=spots(P,.017,.0016,.0052,seed+101,sunspots*(.08+.75*sun),.16); mel+=clear_*s*(.040+.75*mel)*(.75+.5*value(P*900.,seed+102));}
    // A mole keeps its own dark core.
    float mole=0.;
    if(moles>0.){vec3 q=P/.030; ivec3 i=ivec3(floor(q)); float wob=value(P*900.,5);
        for(int k=0;k<27+none;k++){ivec3 c_=i+ivec3(k%3,(k/3)%3,k/9)-1; vec3 s=rnd(c_,seed+111); if(s.x>moles*.22)continue; float w=mix(.0007,.0021,s.y*s.y),d=length(q-vec3(c_)-.15-.7*rnd(c_,seed+112))*.030*(.85+.3*wob); mole=max(mole,smoothstep(w*1.12,w*.72,d)*(.55+.45*s.z));}
        mel=mix(mel,max(mel*1.6,.16+.30*mole),mole*clear_);}
    float white=0.;
    if(vitiligo>0.){vec3 q=vec3(abs(P.x)*.82+.18*P.x,P.y,P.z)+.004*(vec3(value(P*150.,1),value(P*150.,2),value(P*150.,3))-.5); float n=fbm(q*vec3(17.,15.,17.),seed+141,3); float bias=part==0?.09*exp(-dot(q-vec3(.03,1.64,.1),q-vec3(.03,1.64,.1))/.0009)+.09*exp(-(sq(q.x/.030)+sq((q.y-1.562)/.018))):part==2?.10*smoothstep(.45,.7,abs(P.x)):0.;
        float edge=.80-.46*vitiligo; white=smoothstep(edge,edge+.016,n+bias); white*=1.-.9*spots(P,.0065,.0005,.0011,seed+151,.30*smoothstep(edge+.10,edge,n+bias),.3); mel=mix(mel,.0016,white*.985);}
    // ---- blood
    float bl=blood*t.g*2.55;
    bl*=1.+.55*(fbm(P*120.,seed+55,3)-.5)*(1.-lip);          // capillaries come in patches
    bl*=1.+.35*(value(P*700.,seed+57)-.5)*(1.-lip)*(part==0?1.:.6);
    float ox=.72;
    float dk=u.r*circles; bl*=1.+1.1*dk; ox-=.34*dk; mel*=1.+.55*dk;
    if(part==0){float nn=q_nose(P),inner=smoothstep(.0040,.0004,nn); mel=mix(mel,max(mel,.16),inner*inner); bl=mix(bl,.10,inner*.8);} // into the nostrils
    bl*=1.+1.7*tint.x*(1.-nail); // blood shows over the joints
    { float s=lipLine(P); mel=mix(mel,max(mel*1.7,.05),s*.75); bl=mix(bl,.085,s*.8); } // the shadowed line between the lips
    // Lips: thin cover, much blood, their own pigment.
    bl+=threadsAt*.055*threads_(P)*clear_;
    float lipblood=mix(.052,.034,smoothstep(.05,.35,melanin))*(blood/.012)*(1.-.42*faded);
    bl=mix(bl,lipblood,lip*.92); mel=mix(mel,mix(.35*melanin+.004,.62*melanin,smoothstep(.06,.3,melanin)),lip);
    mel=mix(mel,.0035+.05*melanin,nail); bl=mix(bl,.020*(blood/.012),nail);
    if(blemishes>0.){vec3 q=P/.0125; ivec3 i=ivec3(floor(q)); float r=0.,m=0.;
        for(int k=0;k<27+none;k++){ivec3 c_=i+ivec3(k%3,(k/3)%3,k/9)-1; vec3 s=rnd(c_,seed+121); if(s.x>blemishes*(.10+.42*seb*(part==0?1.:0.)+.05*float(part==1)))continue; float w=mix(.0010,.0023,s.y),d=length(q-vec3(c_)-.15-.7*rnd(c_,seed+122))*.0125; r=max(r,exp(-d*d/(w*w*1.7))*(.35+.65*s.z)); m=max(m,exp(-d*d/(w*w*1.2))*step(.55,s.z));}
        bl+=r*.075*clear_; mel*=1.+m*1.3*smoothstep(.02,.12,melanin); }
    vec3 sc=scarAt(P); mel=mix(mel,mel*mix(.45,.95,sc.z),sc.x); bl=mix(bl,bl*mix(.75,2.3,sc.z*sc.z),sc.x);
    // Pores hold a little pigment and shed grease.
    // ---- what is on top
    float ooze=glands(o),fl=texture(flowmap,uv).r,run=smoothstep(.12,.55,fl)*min(1.,sweat*1.6+wet*1.3);
    float m=mudfield(P,N)*(1.-.96*run),damp=clamp(mudwet+.8*wet+.6*sweat*ooze+run,0.,1.);
    float crack=1.; 
    float so=sootfield(P)*(1.-.85*run); so*=1.-.25*wet; so*=.8+.35*seb*oiliness;
    float film=pool(P,seb),glow=shine(P,ooze)*(1.-palm*.5);
    film=max(film,smoothstep(.02,.2,fl)); film=max(film,smoothstep(.0,.00006,drops(P,ooze,seb)));
    float grease=clamp(seb*oiliness*1.15+.35*lip*.6,0.,1.)*(1.-palm);
    // ---- makeup: where each colour goes. x cheeks, y lips, z lids, w liner
    paint=vec4(0.);
    if(part==0){
        vec3 fp=vec3(abs(P.x),P.y,P.z); float sm=smudged,grainy=.80+.40*fbm(P*vec3(900.,700.,900.),93,2);
        vec2 d=vec2(fp.x-.0455,fp.y-1.5985); d=mat2(.82,.57,-.57,.82)*d; float cheek=exp(-.5*(sq(d.x/.0165)+sq(d.y/.0082)))*smoothstep(.03,.06,P.z);
        int g0=P.x>0.?0:32; vec3 nu,nl; vec2 du=vec2(9.,0.),dl=vec2(9.,0.); if(q_lid(P)<.030){du=q_edge(P,g0,nu).xy;dl=q_edge(P,g0+16,nl).xy;}
        float over_=P.y-nu.y+.35*(P.z-nu.z)<-.0012&&dl.x<du.x?0.:1.,lids_=over_*smoothstep(.0125+.004*sm,.0052,du.x)*(.42+.58*smoothstep(.0022,.0050,du.x)+.30*smoothstep(.0022,.0008,du.x))*smoothstep(.02,.05,P.z);
        // Liner: finer at the inner corner, then on past the outer one as a short wing.
        float lw=mix(.00055,.00125,smoothstep(.1,.8,du.y))*(1.+1.4*sm),rim_=smoothstep(.0017+lw*1.2,.0017+lw*.5,du.x)*smoothstep(-.02,.10,du.y)*over_;
        rim_=max(rim_,.62*smoothstep(.0020+.002*sm,.0012,dl.x)*smoothstep(.35,.8,dl.y));
        vec3 wd=P-rimPoints[g0+15]; vec2 w2=vec2(P.x>0.?wd.x:-wd.x,wd.y)-vec2(-.0004,.0012),wv=vec2(.915,.403); float wa=dot(w2,wv),wb=abs(dot(w2,vec2(-wv.y,wv.x))),wn=clamp(1.-wa/.0068,0.,1.);
        float wing=P.z>.04?smoothstep(.00115*wn+.00012,.0007*wn,wb)*smoothstep(-.0022,-.0008,wa)*step(0.,wn-.001):0.;
        float blot=.75+.5*fbm(P*260.,seed+95,3); float edge_=mix(.12,.45,sm);
        paint=vec4(cheek*grainy,mix(lipMask(P,0.,px),lipMask(P+.0012*(vec3(value(P*400.,97),value(P*400.,98),.5)-.5),0.,px+.0009),sm)*(atMouth(P)&&P.y<lipsAt(abs(P.x)/MOUTH_END).y?.80:1.)*mix(1.,blot,sm),lids_*grainy*mix(1.,blot,sm),clamp(max(max(rim_,wing*(1.-sm)),.72*lipLine(P)),0.,1.));
        paint*=1.-.85*run; paint*=1.-.55*sm*film;
        mel=mix(mel,melanin*(.92+.08*site),foundation*.86*(1.-lip)*(1.-0.)); bl=mix(bl,blood*1.55,foundation*.80*(1.-lip)*(1.-nail));
    }
    // cube roots: even steps for the eye
    float q=dither_()/255.;
    a=vec4(pow(clamp(mel/.7,0.,1.),1./3.)+q,pow(clamp(bl/.3,0.,1.),1./3.)+q,clamp(ox,0.,1.)+q,grease+q);
    b=vec4(film>.01?.5+.5*film:.5*glow,m,damp,so); // below a half: shine of heat; above: water
    float roots=t.b*smoothstep(.12,.75,t.b*.75+.62*fbm(P*vec3(1500.,1100.,1500.),seed+71,2)-.12); c=vec4(clamp(max(u.b*veins,tint.y*(.25+.6*veins)),0.,1.),roots,max(lip,0.),nail);
}`;
const SLOPE = `
in vec3 P,N; in vec2 uv; uniform highp sampler2D heights; uniform float limit; uniform vec3 nudge;
layout(location=0) out vec4 slope;
void main(){
    ivec2 i=ivec2(gl_FragCoord.xy)-ivec2(round(nudge.xy*.5*vec2(textureSize(heights,0))));
    #define H(x,y) texelFetch(heights,i+ivec2(x,y),0).r
    float c=H(0,0),e=H(1,0),w=H(-1,0),u=H(0,1),d=H(0,-1),ne=H(1,1),nw=H(-1,1),se=H(1,-1),sw=H(-1,-1),hu,hv; if(c>8.)c-=16.;
    if(max(max(max(e,w),max(u,d)),max(max(ne,nw),max(se,sw)))<8.){ // 3x3 derivative, a little smoother than plain differences
        hu=(e-w)*.25+(ne-nw+se-sw)*.125; hv=(u-d)*.25+(ne-se+nw-sw)*.125;
    }else{ hu=e<8.&&w<8.?(e-w)*.5:e<8.?e-c:w<8.?c-w:0.; hv=u<8.&&d<8.?(u-d)*.5:u<8.?u-c:d<8.?c-d:0.; }
    vec3 U=dFdx(P),V=dFdy(P),n=normalize(N); U-=n*dot(U,n); V-=n*dot(V,n);
    float E=dot(U,U),F=dot(U,V),G=dot(V,V),D=max(1e-20,E*G-F*F);
    vec3 grad=(U*(G*hu-F*hv)+V*(E*hv-F*hu))/D;
    vec3 T=U/sqrt(max(E,1e-20)),B=cross(n,T); vec2 s=vec2(dot(grad,T),dot(grad,B));
    float l=length(s); s*=min(1.,limit/max(l,1e-9));
    slope=vec4(s*.5+.5,min(1.,dot(s,s)),1.);
}`;
// Lines and pores finer than the texture, as a tile that repeats.
const TILE_HEIGHT = `
in vec2 uv; layout(location=0) out float height;
vec2 r2(ivec2 c,int n,int salt){c=((c%n)+n)%n; return rnd(ivec3(c,salt),salt).xy;}
void cells(vec2 p,int n,int salt,out float a,out float b,out vec2 id){vec2 q=p*float(n); ivec2 i=ivec2(floor(q)); a=9.;b=9.; for(int y=-1;y<2+none;y++)for(int x=-1;x<2+none;x++){ivec2 c=i+ivec2(x,y); vec2 r=r2(c,n,salt); float d=length(q-vec2(c)-.12-.76*r); if(d<a){b=a;a=d;id=r;}else b=min(b,d);}}
float wave(vec2 p,int n,int salt){vec2 q=p*float(n); ivec2 i=ivec2(floor(q)); vec2 f=fract(q); f=f*f*(3.-2.*f); return mix(mix(r2(i,n,salt).x,r2(i+ivec2(1,0),n,salt).x,f.x),mix(r2(i+ivec2(0,1),n,salt).x,r2(i+ivec2(1,1),n,salt).x,f.x),f.y);}
void main(){
    float a,b,h=0.; vec2 id,p=uv; p+=.004*vec2(wave(uv,9,1),wave(uv,9,2));
    cells(p,24,3,a,b,id); h-=.000016*(1.-smoothstep(.0,.16,b-a)); h+=.000006*id.x;          // plates of about 0.8 mm
    cells(p,61,4,a,b,id); h-=.0000075*(1.-smoothstep(.0,.22,b-a)); h+=.0000035*id.y;        // and 0.3 mm
    cells(p,15,5,a,b,id); h-=.000028*exp(-a*a/.011)*step(.35,id.x);                         // pores
    h+=.0000032*(wave(uv,140,6)+.6*wave(uv,230,7));
    height=h;
}`;
const TILE_SLOPE = `
in vec2 uv; layout(location=0) out vec4 slope; uniform highp sampler2D heights; uniform float metres;
void main(){ivec2 i=ivec2(gl_FragCoord.xy),z=textureSize(heights,0);
    #define T(x,y) texelFetch(heights,((i+ivec2(x,y))%z+z)%z,0).r
    vec2 s=vec2(T(1,0)-T(-1,0),T(0,1)-T(0,-1))*float(z.x)/(2.*metres); slope=vec4(clamp(s,-1.,1.)*.5+.5,min(1.,dot(s,s)),1.);}`;
// The skin of the trunk and limbs: hair pores with a small raised rim, the net of lines between them, and how much colour each holds.
const HIDE_HEIGHT = TILE_HEIGHT.slice(0, TILE_HEIGHT.indexOf("void main")).replace("out float height", "out vec2 height") + `
void main(){
    float a,b,h=0.,c=0.; vec2 id,p=uv+.0035*vec2(wave(uv,11,1),wave(uv,11,2));
    cells(p*vec2(1.,1.),34,13,a,b,id); float l=1.-smoothstep(.0,.15,b-a); h-=.000036*l; h+=.000014*id.x; c+=.10*(id.y-.5)-.10*l;
    cells(p,73,14,a,b,id); l=1.-smoothstep(.0,.20,b-a); h-=.000013*l; h+=.000006*id.y; c+=.10*(id.x-.5);
    cells(p,21,15,a,b,id); float on=step(.22,id.x),w=mix(.55,1.1,id.y),d=a/w; h+=on*(.000030*exp(-sq((d-.17)/.085))-.000075*exp(-d*d/.0065)); c+=on*(.25+.75*id.y*id.y)*(.70*exp(-d*d/.0085)+.24*exp(-d*d/.060));
    h+=.000010*(wave(uv,29,16)-.5)+.000004*(wave(uv,190,17)-.5); c+=.22*(wave(uv,16,18)-.5);
    height=vec2(h,c);
}`;
const HIDE_SLOPE = TILE_SLOPE.replace("slope=vec4(clamp(s,-1.,1.)*.5+.5,min(1.,dot(s,s)),1.);", "slope=vec4(clamp(s,-1.,1.)*.5+.5,clamp(texelFetch(heights,i,0).g*.5+.35,0.,1.),min(1.,dot(s,s)));");
const FLOW_V = `
layout(location=0) in vec2 at; layout(location=1) in vec4 what; out vec4 w; uniform vec2 few;
void main(){w=what; gl_Position=vec4(at*2.-1.,0.,1.); if(what.z>few.x)gl_Position=vec4(9.);}`;
const FLOW_F = `
in vec4 w; out vec4 o; uniform vec2 few;
void main(){float s=1.-w.x*w.x; // beaded rather than even, and thin where it has just passed
    float n=.72+.28*sin(w.y*430.+w.z*90.)*sin(w.y*170.+w.z*31.); o=vec4(clamp(s*n,0.,1.),w.y,0.,1.);}`;

const TILE_METRES = 0.02, HIDE_METRES = 0.036;
/** The pictures that came with her body, one after the other onto the card. Before any program is built: afterwards they would have to wait for it. */
async function skinPictures(gl, body) {
  const pictures = {};
  for (const [name, unpack] of Object.entries(body.images)) {
    const bitmap = await settings.pause(unpack()), raw = name === "sculpt", t = texture(gl, gl.RGBA8, bitmap.width, bitmap.height, { levels: raw ? 1 : 8, min: raw ? gl.NEAREST : gl.LINEAR_MIPMAP_LINEAR, mag: raw ? gl.NEAREST : gl.LINEAR });
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, bitmap); bitmap.close();
    if (!raw) gl.generateMipmap(gl.TEXTURE_2D);
    pictures[name] = t; await settings.breath();
  }
  body.images = {}; return pictures;
}
// What few people have. With noughts in their place the programs that paint the skin are built in half the time. Whoever has one of these gets the programs with all of them.
const RARE = ["moles", "bumps", "sunspots", "melasma", "vitiligo", "blemishes", "scars", "tan_", "mud", "mudwet", "soot"], rare = (v) => RARE.some((n) => n !== "mudwet" && v[n === "tan_" ? "tan" : n] > 0),
  spare = (text) => RARE.map((n) => `const float ${n}=0.;\n`).join("") + text.replace(/uniform float ([\w, ]+);/g, (_, list) => ((list = list.split(",").filter((n) => !RARE.includes(n.trim()))), list.length ? `uniform float ${list};` : ""));
// The four pictures of its colours. One program could paint them all at once, but Chrome on Windows builds such a one a second time, when it first draws, and everything stands still for half a minute.
const PARTS = [0, 1, 2], PAINTS = ["a", "b", "c", "paint"], only = (text, name) => PAINTS.reduce((s, n, i) => s.replace(`layout(location=${i}) out vec4 ${n};`, n === name ? `layout(location=0) out vec4 ${n};` : `vec4 ${n};`), text);
// Her head has no fingers and her arms have no lips: one program for the heights of each.
const skinText = (all, what) => (all ? (t) => t : spare)(typeof what === "number" ? NOISE + INPUT.replace("uniform int part", `const int part=${what}`) + HEIGHT + STATE + ENGRAVED + "uniform vec3 foreA,foreB;\n" + MOUTH + HANDS + SCAR + HEIGHT_MAIN
  : NOISE + INPUT + STATE + ENGRAVED + "uniform vec3 foreA,foreB;\n" + MOUTH + HANDS + REGIONS + FRECKLED + SCAR + only(MARKS, what));
/** The programs for this person's skin, as [vertex, fragment], for game.js to start before anything is loaded. */
const skinPrograms = (who) => [...PARTS, ...PAINTS].map((k) => [VERTEX, skinText(rare(who), k)]);
async function createBake(gl, body, fine, pictures, who = {}) {
  const sizes = (fine) => Object.fromEntries(Object.entries({ head: [4096, 2048], arms: fine < 1 ? [2048, 2048] : [4096, 2048], body: [2048, 1024] }).map(([k, v]) => [k, v.map((n) => n * fine)])),
    order = ["head", "body", "arms"]; // number of each layer in the pictures
  const joints = handJoints(body);
  const skins = new Map(), skin = (all, what) => { const key = all + " " + what; if (!skins.has(key)) skins.set(key, program(gl, VERTEX, skinText(all, what))); return skins.get(key); };
  for (const k of [...PARTS, ...PAINTS]) { skin(rare(who), k); await settings.breath(); }
  const slopeP = program(gl, VERTEX, SLOPE),
    flowP = program(gl, FLOW_V, FLOW_F),
    tileH = program(gl, SCREEN, NOISE + TILE_HEIGHT),
    tileS = program(gl, SCREEN, TILE_SLOPE),
    hideH = program(gl, SCREEN, NOISE + HIDE_HEIGHT),
    hideS = program(gl, SCREEN, HIDE_SLOPE);
  await settings.easy();
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const feed = (at, data, n, kind, unit) => {
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, n, kind, unit, 0, 0);
  };
  feed(0, body.base, 3, gl.FLOAT, false);
  feed(1, body.baseNormal, 3, gl.FLOAT, false);
  feed(2, body.uv, 2, gl.UNSIGNED_SHORT, true);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, body.index, gl.STATIC_DRAW);
  gl.bindVertexArray(null);

  // Points along the edges of the lids and the nostrils.
  const along = (ids, n) => { const p = ids.map((i) => [0, 1, 2].map((c) => body.base[i * 3 + c])), d = [0]; for (let i = 1; i < p.length; i++) d.push(d[i - 1] + Math.hypot(...p[i].map((v, c) => v - p[i - 1][c]))); return Array.from({ length: n }, (_, k) => { const x = (d[d.length - 1] * k) / (n - 1); let j = 1; while (j < p.length - 1 && d[j] < x) j++; const t = (x - d[j - 1]) / (d[j] - d[j - 1] || 1); return p[j - 1].map((v, c) => v + (p[j][c] - v) * t); }).flat(); },
    rims = new Float32Array(body.openings.lids.flatMap((l) => [...along(l.up, 16), ...along(l.low, 16)])), nose = new Float32Array(body.openings.nose.slice(0, 2).flatMap((r) => along([...r, r[0]], 24)));
  const levels = (s) => Math.log2(s) + 1, flowVao = {}, now = { fine, maps: {}, scratch: {} }, maps = now.maps;
  const linear = { min: gl.LINEAR_MIPMAP_LINEAR };
  async function room(set) { for (const [g, [fineS, stateS]] of Object.entries(sizes(set.fine))) {
    await settings.breath();
    const m = (set.maps[g] = {
      slope: texture(gl, gl.RGB10_A2, fineS, fineS, { levels: levels(fineS), ...linear }),
      a: texture(gl, gl.RGBA8, stateS, stateS, { levels: levels(stateS), ...linear }),
      b: texture(gl, gl.RGBA8, stateS, stateS, { levels: levels(stateS), ...linear }),
      c: texture(gl, gl.RGBA8, stateS, stateS, { levels: levels(stateS), ...linear }),
      paint: texture(gl, gl.RGBA8, stateS, stateS, { levels: levels(stateS), ...linear }),
      flow: texture(gl, gl.RG8, stateS, stateS, { levels: 1 }),
      size: [fineS, stateS],
    });
    m.slopeF = target(gl, [m.slope]);
    m.paintF = PAINTS.map((n) => target(gl, [m[n]]));
    m.flowF = target(gl, [m.flow]);
    // metres that one whole picture spans, for the repeating tile
    let real = 0, flat = 0;
    const { first, count } = body.group[g], p = body.base, u = body.uv;
    for (let t = first; t < first + count; t += 3) {
      const [i, j, k] = [body.index[t], body.index[t + 1], body.index[t + 2]],
        e = [0, 1, 2].map((c) => p[j * 3 + c] - p[i * 3 + c]), f = [0, 1, 2].map((c) => p[k * 3 + c] - p[i * 3 + c]);
      real += Math.hypot(e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]);
      flat += Math.abs((u[j * 2] - u[i * 2]) * (u[k * 2 + 1] - u[i * 2 + 1]) - (u[k * 2] - u[i * 2]) * (u[j * 2 + 1] - u[i * 2 + 1])) / 65535 ** 2;
    }
    m.span = Math.sqrt(real / flat);
  } }
  /** What a picture is drawn through, made when it is needed. */
  function plate(set, size) {
    return (set.scratch[size] ||= (() => { const t = texture(gl, gl.R32F, size, size, { min: gl.NEAREST, mag: gl.NEAREST }), z = texture(gl, gl.DEPTH_COMPONENT16, size, size, { min: gl.NEAREST, mag: gl.NEAREST }); return { t, z, f: target(gl, [t], z) }; })());
  }
  function rest(set = now) { for (const q of Object.values(set.scratch)) { gl.deleteTexture(q.t); gl.deleteTexture(q.z); gl.deleteFramebuffer(q.f); } set.scratch = {}; for (const m of Object.values(set.maps)) m.stateZ = null; }
  await room(now);
  // the tile
  await ready(gl);
  const tile = texture(gl, gl.RGB10_A2, 1024, 1024, { levels: 11, ...linear, wrap: gl.REPEAT });
  {
    const h = texture(gl, gl.R32F, 1024, 1024, { min: gl.NEAREST, mag: gl.NEAREST }), f = target(gl, [h]), g = target(gl, [tile]);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
    gl.viewport(0, 0, 1024, 1024);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.useProgram(tileH.program); screen(gl);
    gl.bindFramebuffer(gl.FRAMEBUFFER, g); gl.useProgram(tileS.program); bind(gl, tileS, "heights", h); gl.uniform1f(tileS.metres, TILE_METRES); screen(gl);
    gl.bindTexture(gl.TEXTURE_2D, tile); gl.generateMipmap(gl.TEXTURE_2D);
    gl.deleteTexture(h); gl.deleteFramebuffer(f); gl.deleteFramebuffer(g);
  }
  const hide = texture(gl, gl.RGBA8, 1024, 1024, { levels: 11, ...linear, wrap: gl.REPEAT });
  {
    const h = texture(gl, gl.RG32F, 1024, 1024, { min: gl.NEAREST, mag: gl.NEAREST }), f = target(gl, [h]), g = target(gl, [hide]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.useProgram(hideH.program); screen(gl);
    gl.bindFramebuffer(gl.FRAMEBUFFER, g); gl.useProgram(hideS.program); bind(gl, hideS, "heights", h); gl.uniform1f(hideS.metres, HIDE_METRES); screen(gl);
    gl.bindTexture(gl.TEXTURE_2D, hide); gl.generateMipmap(gl.TEXTURE_2D);
    gl.deleteTexture(h); gl.deleteFramebuffer(f); gl.deleteFramebuffer(g);
  }
  let flowSeed = null;
  const NUDGES = [[0, 0]];
  for (const r of [1, 2, 3.5]) for (let i = 0; i < 8; i++) NUDGES.push([Math.round(r * Math.cos((i * Math.PI) / 4)), Math.round(r * Math.sin((i * Math.PI) / 4))]);
  function draw(u, g, s) {
    // The picture first, then its rims pushed outward into the empty border.
    const { first, count } = body.group[g];
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
    gl.bindVertexArray(vao);
    NUDGES.forEach(([x, y], i) => {
      gl.uniform3f(u.nudge, (2 * x) / s, (2 * y) / s, i ? 0.02 + i * 0.01 : 0);
      gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, first * 2);
    });
    gl.bindVertexArray(null);
  }
  const NAMES = ["pores", "age", "wrinkles", "definition", "cleft", "lidfold", "freckles", "frecklesize", "frecklestrength", "moles", "sunspots", "melasma", "vitiligo", "blemishes", "bumps", "scars", "veins", "circles", "melanin", "blood", "oiliness", "wet", "sweat", "beady", "mud", "mudwet", "soot"];
  function setup(u, g, v, set) {
    gl.useProgram(u.program);
    for (const n of ["form", "oil", "tone", "hue", "fine", "sculpt"]) bind(gl, u, n, pictures[n]);
    bind(gl, u, "flowmap", set.maps[g].flow);
    gl.uniform1i(u.part, order.indexOf(g));
    gl.uniform1i(u.seed, v.seed * 17);
    for (const n of NAMES) if (u[n]) gl.uniform1f(u[n], v[n]);
    if (u.freckleAt) gl.uniform1fv(u.freckleAt, FRECKLE_REGIONS.map((r) => v.freckleAt[r] ?? 1));
    if (u.foundation) gl.uniform1f(u.foundation, v.makeup.foundation);
    if (u.smudged) gl.uniform1f(u.smudged, v.makeup.smudged);
    if (u.rimPoints) gl.uniform3fv(u.rimPoints, rims);
    if (u.mouth) gl.uniform3fv(u.mouth, LIP_POINTS);
    if (u.mouthSet) gl.uniform4f(u.mouthSet, v.mouth.border, v.mouth.philtrum, v.mouth.corners, 0);
    if (u.handAt) gl.uniform3fv(u.handAt, joints.points);
    if (u.handBack) gl.uniform3fv(u.handBack, joints.back);
    if (u.nosePoints) gl.uniform3fv(u.nosePoints, nose);
    if (u.tan_) gl.uniform1f(u.tan_, v.tan);
    if (u.lineAt) gl.uniform1fv(u.lineAt, v.ageing.lines);
    if (u.faded) gl.uniform1f(u.faded, v.ageing.faded);
    if (u.uneven_) gl.uniform1f(u.uneven_, v.ageing.uneven);
    if (u.threadsAt) gl.uniform1f(u.threadsAt, v.ageing.threads);
    gl.uniform3fv(u.eyeL, body.plan.eye.centre[0]);
    gl.uniform3fv(u.eyeR, body.plan.eye.centre[1]);
    gl.uniform3fv(u.foreA, body.joint("left_elbow"));
    gl.uniform3fv(u.foreB, body.joint("left_hand"));
  }
  function* flows(v, set = now) {
    const few = Math.max(0, v.sweat * v.beady - 0.45, (v.wet - 0.3) * 0.75);
    if (few > 0 && flowSeed !== v.seed) { // only once water runs at all
      const lines = yield* traceFlows(body, v.seed); yield;
      for (const [g, data] of Object.entries(lines)) {
        const f = (flowVao[g] ||= { vao: gl.createVertexArray(), buffer: gl.createBuffer() });
        gl.bindVertexArray(f.vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, f.buffer);
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 24, 0);
        gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 24, 8);
        f.count = data.length / 6;
      }
      gl.bindVertexArray(null); flowSeed = v.seed;
    }
    gl.useProgram(flowP.program);
    gl.uniform2f(flowP.few, few, 0);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND); gl.blendEquation(gl.MAX); gl.blendFunc(gl.ONE, gl.ONE);
    for (const g of order) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, set.maps[g].flowF);
      gl.viewport(0, 0, set.maps[g].size[1], set.maps[g].size[1]);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      if (few <= 0) continue;
      gl.bindVertexArray(flowVao[g].vao);
      gl.drawArrays(gl.TRIANGLES, 0, flowVao[g].count);
    }
    gl.bindVertexArray(null);
    gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND);
  }
  /** Draw the skin afresh. groups: which parts. */
  const asked = (who) => ({ ...who, sweat: climate(who).sheen, beady: who.drops });
  /** The same one part at a time, with a breath between its steps. */
  async function spread(who, g, breath) { const v = asked(who); if (g === order[0]) { for (const _ of flows(v)) await settings.easy(); await breath(); } for (const _ of steps(v, g, now, tiles(now) >> 2 || 1)) await breath(); gl.disable(gl.DEPTH_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, null); }
  function run(who, groups = order) {
    const v = asked(who); for (const _ of flows(v));
    for (const g of groups) for (const _ of steps(v, g));
    gl.disable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  /** All of it, one piece at a time, for a game: next() does a piece. */
  function* work(who, set = now) { const v = asked(who); yield* flows(v, set); yield; for (const g of order) yield* steps(v, g, set, tiles(set)); rest(set); }
  /** Finer or coarser pictures: painted beside the old ones, then put in their place at one stroke. */
  async function grow(who, fine, breath) {
    if (fine === now.fine) return; const next = { fine, maps: {}, scratch: {} }; await room(next); for (const _ of work(who, next)) await breath();
    for (const g of order) { const m = maps[g]; for (const k of ["slope", "a", "b", "c", "paint", "flow"]) gl.deleteTexture(m[k]); for (const f of [m.slopeF, m.flowF, ...m.paintF]) gl.deleteFramebuffer(f); maps[g] = next.maps[g]; }
    rest(now); now.fine = fine;
  }
  /** cut: into how many tiles each picture is divided, one a step, so that no step keeps the card long. */
  function* steps(v, g, set = now, cut = 1) {
    const all = rare(v), part = order.indexOf(g), heights = skin(all, part), marks = PAINTS.map((n) => skin(all, n));
    while (![heights, ...marks].every((u) => made(gl, u, cut === 1))) yield;
    const m = set.maps[g], [fineS, stateS] = m.size, wide = cut > 2 ? 2 : 1, tall = cut / wide;
    const tile_ = (S, k) => { gl.viewport(0, 0, S, S); if (cut === 1) return; gl.enable(gl.SCISSOR_TEST); gl.scissor((k % wide) * (S / wide), Math.floor(k / wide) * (S / tall), S / wide, S / tall); };
    for (let k = 0; k < cut; k++) {
      const s = plate(set, fineS); gl.bindFramebuffer(gl.FRAMEBUFFER, s.f); tile_(fineS, k);
      gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]); gl.clearBufferfi(gl.DEPTH_STENCIL, 0, 1, 0);
      setup(heights, g, v, set); draw(heights, g, fineS); gl.disable(gl.SCISSOR_TEST); yield;
    }
    for (let k = 0; k < cut; k++) { // slopes, drawn with the same depth so rims match
      const s = plate(set, fineS); gl.bindFramebuffer(gl.FRAMEBUFFER, m.slopeF); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, s.z, 0); tile_(fineS, k);
      gl.clearBufferfv(gl.COLOR, 0, [0.5, 0.5, 0, 1]); gl.clearBufferfi(gl.DEPTH_STENCIL, 0, 1, 0);
      gl.useProgram(slopeP.program); bind(gl, slopeP, "heights", s.t); gl.uniform1f(slopeP.limit, 0.98); draw(slopeP, g, fineS); gl.disable(gl.SCISSOR_TEST);
      if (k === cut - 1) { gl.bindTexture(gl.TEXTURE_2D, m.slope); gl.generateMipmap(gl.TEXTURE_2D); }
      yield;
    }
    for (let k = 0; k < cut; k++) {
      m.stateZ ||= plate(set, stateS).z;
      marks.forEach((u, i) => {
        gl.bindFramebuffer(gl.FRAMEBUFFER, m.paintF[i]); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, m.stateZ, 0); tile_(stateS, k);
        gl.clearBufferfv(gl.COLOR, 0, i ? [0, 0, 0, 0] : [Math.cbrt(v.melanin / 0.7), Math.cbrt(v.blood / 0.3), 0.7, 0.1]); gl.clearBufferfi(gl.DEPTH_STENCIL, 0, 1, 0);
        setup(u, g, v, set); draw(u, g, stateS); gl.disable(gl.SCISSOR_TEST);
      });
      if (k === cut - 1) for (const t of [m.a, m.b, m.c, m.paint]) { gl.bindTexture(gl.TEXTURE_2D, t); gl.generateMipmap(gl.TEXTURE_2D); }
      yield;
    }
  }
  /** Tiles for a game that is being played. */
  const tiles = (set) => (set.fine >= 1 ? 8 : set.fine >= 0.5 ? 4 : 2);
  /** Starts on the programs for everybody, so that they are there by the time somebody is changed. */
  const everybody = () => { for (const k of [...PARTS, ...PAINTS]) skin(true, k); };
  return { everybody, spread, work, grow, rest, get fine() { return now.fine; }, maps, tile, hide, pictures, run, order };
}
return { NOISE, createBake, skinPictures, skinPrograms };
})();
// ---------------------------------------------------------------- eyes.js
const eyes_ = (() => {
// Eyes. The iris colour comes from what is in it, as with skin: melanin in the
// front layer, how it leans to yellow, how much the fibres scatter, and the
// dark layer behind that albinism lacks. The shader bends the view through the
// cornea, so the iris lies deep and shifts as in a real eye.
const { VIEW, BONES, OUTPUTS } = skin_;
const { LAMPS } = light_;
const { NOISE } = bake_;
const { norm, cross, dot, sub, add, scale } = gl_;
const eyeVertex = VIEW + BONES + `
uniform mat4 lens; uniform vec3 restCentre0,restCentre1; uniform vec3 centre[2]; uniform mat3 gaze[2]; uniform vec4 shapeOf; uniform vec3 cornea; // eye to head; ball and cornea radius
out vec3 p,normal,look_; flat out int side;
void main(){
    side=rest.x>0.?0:1; vec3 d=normalize(rest-(side==0?restCentre0:restCentre1));
    // The cornea stands out of the ball and turns with the gaze.
    vec3 o=gaze[side]*cornea; float b=dot(d,o),k=b*b-dot(o,o)+shapeOf.y*shapeOf.y,r=shapeOf.x; if(k>0.)r=max(r,b+sqrt(k));
    skinned(centre[side]+d*(r+.00002),d,p,normal); look_=d*r;
#ifdef MASK
    gl_Position=lens*vec4(p,1.);
#else
    gl_Position=clip*vec4(p,1.);
#endif
}`;
const eyeFragment = VIEW + OUTPUTS + LAMPS + NOISE + `
in vec3 p,normal,look_; flat in int side;
uniform mat3 toEye[2],gaze[2]; uniform vec4 shapeOf; uniform vec3 cornea;
uniform float pupil[2]; uniform int eyeSeed;
uniform vec4 iris[2];   // melanin, lean to yellow, scatter of the fibres, dark layer behind (0 in albinism)
uniform vec4 ring[2];   // melanin round the pupil, how wide, dark rim, flecks
uniform vec4 wedge[2];  // a slice of another colour: angle, half width, its melanin, on
uniform vec4 white_;    // bloodshot, yellowing, blue cast, age ring
uniform vec4 whitePigment; // melanin specks in the white, wetness, contrast of the fibres, tired rims
uniform float lidUp[34],lidLow[34],eyeLight;
vec3 stroma(vec4 k,vec3 light,float fibre){ // light goes in, partly scatters back, partly meets melanin
    vec3 eu=vec3(1.05,1.95,3.3),ph=vec3(.42,1.55,4.6),s=mix(eu,ph,k.y);
    vec3 blue=vec3(.105,.185,.30)*k.z*(.55+.9*fibre)+vec3(.20,.215,.215)*k.z*k.z*fibre*.75;   // fine fibres scatter blue, thick ones white
    vec3 T=exp(-k.x*2.1*s*(.7+.6*fibre)); vec3 body_=mix(vec3(.135,.094,.066),vec3(.35,.205,.055),k.y)*(.35+.85*fibre);
    float full=1.-exp(-k.x*2.6); vec3 c=blue*T*(1.-.55*full)+body_*full*exp(-k.x*vec3(1.05,1.25,1.5));
    return c*light;
}
void main(){
    vec3 V=toward(p); mat3 M=toEye[side]; vec3 v=M*V; vec3 q=transpose(gaze[side])*look_;
    vec3 o=q+v*.004,d=-v; float RS=shapeOf.x,RC=shapeOf.y; // walk along the line of sight
    float b=dot(o,d),c=dot(o,o)-RS*RS,k=b*b-c,tS=k>0.?-b-sqrt(k):.0041; vec3 oc=o-cornea; float b2=dot(oc,d),c2=dot(oc,oc)-RC*RC,k2=b2*b2-c2,tC=k2>0.?-b2-sqrt(k2):9.;
    vec3 hS=o+d*tS,hC=o+d*tC; float zl=(RS*RS-RC*RC+cornea.z*cornea.z)/(2.*cornea.z),rl=sqrt(max(1e-9,RS*RS-zl*zl)); // where ball and cornea meet
    bool front=k2>0.&&hC.z>zl&&tC<tS+.0001; vec3 h=front?hC:hS; float rr=length(h.xy);
    vec3 nS=normalize(h),nC=normalize(h-cornea); float in_=smoothstep(rl+.00055,rl-.00075,rr)*step(0.,h.z); vec3 n=normalize(mix(nS,nC,in_));
    // ---- lids: how far this spot is under them
    vec3 inHead=gaze[side]*h; float ax=clamp((atan(inHead.x,inHead.z)*(side==0?1.:-1.)+1.05)/2.1,0.,1.)*16.; int ai=min(15,int(ax)); float af=ax-float(ai),el=asin(clamp(inHead.y/length(inHead),-1.,1.));
    float up=mix(lidUp[side*17+ai],lidUp[side*17+ai+1],af),low=mix(lidLow[side*17+ai],lidLow[side*17+ai+1],af);
    float open=smoothstep(-.03,.34,up-el)*smoothstep(-.04,.16,el-low),shade=.12+.88*open;
    // ---- light
    vec3 N=normalize(normal),nw=normalize(transpose(M)*n); vec3 amb=soft(normalize(nw+vec3(0.,0.,.1)))*shade; vec3 inside_=vec3(0.); float reach[3]; float fr=pow5(1.-max(0.,dot(nw,V)))*.98+.02;
    for(int i=0;i<3+none;i++){reach[i]=0.; if(i>=lamps)continue; float g; reach[i]=lampReach(i,p,N,g)*mix(1.,open,.72);}
    // The eye light: a small lamp just over the lens that lights nothing else, as strong as what lights her face.
    vec3 face=soft(V); for(int i=0;i<lamps;i++)face+=lampHue[i]*.32*mix(.35,1.,reach[i]); vec3 obie=face*eyeLight; amb+=obie*mix(.05,.22,open);
    // ---- white of the eye
    float ang=atan(h.y,h.x),lon=acos(clamp(normalize(h).z,-1.,1.)); vec3 sp=normalize(h)*vec3(1.,1.,1.);
    float shot=white_.x; vec3 sc=mix(vec3(.60,.565,.53),vec3(.58,.49,.32),white_.y); sc=mix(sc,vec3(.60,.66,.74),white_.z*.55);
    float vein=0.; {
        vec3 w=sp*7.+.55*vec3(value(sp*13.,31),value(sp*13.,32),value(sp*13.,33)); vec2 polar=vec2(ang*3.2,lon*4.6);
        float along=lon; // large ones run from the corners toward the iris and thin out
        for(int i=0;i<4+none;i++){float f=1.6*pow(1.9,float(i)); vec3 u=vec3(cos(ang)*f*2.4,sin(ang)*f*2.4,lon*f*1.15)+.9*vec3(value(sp*(9.*f),41+i),value(sp*(9.*f),45+i),0.); float r=abs(value(u,51+i+eyeSeed*7+side*13)-.5)*2.; float wd=mix(.040,.075,float(i)/3.)*(.6+shot); float l=smoothstep(wd,wd*.25,r); l*=smoothstep(.36,.62,value(u*.6+3.,61+i))+shot*.35; vein=max(vein,l*(i==0?1.:.75-.12*float(i))*(i<2?1.:smoothstep(.0,.5,shot+.15)));}
        vein*=smoothstep(rl/RS+.02,rl/RS+.42,lon)*(.30+.70*smoothstep(.0,.8,abs(cos(ang))));
    }
    float wash=shot*(.25+.75*smoothstep(.42,.95,lon))+.10*shot*exp(-sq((lon-asin(rl/RS)-.05)/.07));
    float cs=smoothstep(.62,1.02,lon)*step(0.,cos(ang)*(side==0?-1.:1.)); // pink toward the inner corner
    sc*=mix(vec3(1.),vec3(.93,.50,.44),clamp(wash*.75+cs*.35,0.,1.)); sc*=mix(vec3(1.),vec3(.70,.10,.075),clamp(vein*(.16+1.15*shot),0.,.92));
    sc*=1.-whitePigment.x*vec3(.30,.40,.52)*smoothstep(.55,.72,fbm(sp*9.,71+eyeSeed,3))*smoothstep(rl/RS+.0,rl/RS+.3,lon);
    vec3 whiteLit=amb; for(int i=0;i<lamps;i++){float g=dot(nw,lampDir[i]); vec3 w=vec3(.34,.20,.15); whiteLit+=lampHue[i]*reach[i]*max(vec3(0.),(vec3(g)+w)/(1.+w))/(1.+w);}
    vec3 col=sc*whiteLit*(1.-fr);
    // ---- through the cornea to the iris
    float zi=.01262,ri=.00588;
    if(in_>0.){
        vec3 t=refract(d,nC,1./1.376); float s=(h.z-zi)/max(.05,-t.z); vec3 x=h+t*s; float r=length(x.xy)/ri,an=atan(x.y,x.x),pr=pupil[side]*.001/ri;
        float e=(r-pr)/(1.-pr),z=clamp(e,0.,1.); vec2 u=vec2(cos(an),sin(an)); int sd=eyeSeed*31+side*3;
        // Fibres run from rim to pupil; a wide pupil folds them.
        float fold_=.10*pr*sin(z*9.+an*3.); vec3 base=vec3(u*(3.1),z*.55); float a0=an+fold_*.35+.045*(value(vec3(u*4.,z*2.4),sd)-.5);
        vec2 w=vec2(cos(a0),sin(a0)); float f1=1.-abs(value(vec3(w*17.,z*1.5),sd+1)*2.-1.),f2=1.-abs(value(vec3(w*39.,z*2.6),sd+2)*2.-1.),f3=value(vec3(w*8.,z*2.2),sd+3);
        float fibre=clamp(.10+.55*f1*f1+.38*f2*f2*f2+.42*(f3-.5),0.,1.3); fibre=mix(.5,fibre,whitePigment.z);
        float col_=.36+.05*(value(vec3(u*3.,1.),sd+4)-.5)*2.; float collar=exp(-sq((z-col_)/.05)); fibre+=.30*collar*(.5+f1); fibre*=mix(.82,1.,smoothstep(col_-.12,col_+.05,z));
        // Pits where the front layer is missing, and folds near the rim.
        float pit=smoothstep(.60,.78,value(vec3(u*5.2,z*3.6),sd+5))*smoothstep(.22,.38,z)*smoothstep(.88,.7,z); float folds=exp(-sq(fract(z*6.5+.12*f3)*2.-1.)*9.)*smoothstep(.62,.72,z)*smoothstep(1.,.92,z)*.55;
        vec4 mix_=iris[side]; float hz=ring[side].x*exp(-sq(z/max(.02,ring[side].y)))*(.55+.9*value(vec3(u*6.,z*2.),sd+6)); mix_.x+=hz; mix_.y=mix(mix_.y,.85,clamp(hz*1.4,0.,.8));
        vec4 wg=wedge[side]; float da=abs(mod(an-wg.x+3.14159,6.28318)-3.14159)+.22*(value(vec3(u*7.,z*4.),sd+7)-.5); mix_.x=mix(mix_.x,wg.z,wg.w*smoothstep(wg.y+.06,wg.y-.06,da));
        float fl=ring[side].w>0.?smoothstep(.985-.13*ring[side].w,.995-.13*ring[side].w,value(vec3(u*r*11.,2.),sd+8))*smoothstep(.1,.25,z):0.; mix_.x=mix(mix_.x,max(mix_.x,1.0),fl*.85); mix_.x*=.80+.45*value(vec3(u*3.4,z*2.5),sd+9);
        fibre=max(0.,fibre-.38*pit-.35*folds);
        vec3 gn=normalize(vec3(-u*.24*(collar*sign(z-col_)*1.2+.2)+.20*vec2(-u.y,u.x)*(f1-.5),1.));
        // Light bends in as well and gathers on the far side.
        vec3 il=soft(normalize(transpose(M)*vec3(0.,0.,1.)))*shade*.92+obie*1.5;
        for(int i=0;i<lamps;i++){vec3 L=M*lampDir[i]; if(L.z<-.1)continue; vec3 li=-refract(-L,vec3(0.,0.,1.),1./1.376); float g=max(0.,dot(gn,li)); float gather=1.+.95*dot(x.xy/ri,-L.xy)*smoothstep(-.1,.4,L.z); float rim=smoothstep(-.05,.35,L.z+.55*dot(x.xy/ri,-L.xy)); il+=lampHue[i]*reach[i]*g*max(.12,gather)*rim;}
        vec3 ic=stroma(mix_,il,fibre); ic=rich(ic)*(1.-.55*pit*(1.-.5*mix_.x));
        // Without the dark layer light comes back through from inside the eye.
        float glow=1.-iris[side].w; vec3 back=vec3(.62,.115,.085)*(amb*.5+whiteLit*.42); ic+=glow*back*exp(-mix_.x*vec3(1.2,2.2,3.4)*2.)*(.42+.5*(1.-fibre));
        ic*=1.-ring[side].z*.86*smoothstep(.76,1.0,r)*(1.-.4*glow); ic*=mix(1.,.55,smoothstep(.10,.0,z)); // dark rim, dark edge at the pupil
        float ruff=smoothstep(.035,.012,z)*(.6+.4*sin(an*46.+3.*f3)); ic=mix(ic,vec3(.020,.011,.006)*il*iris[side].w,ruff*.7);
        vec3 hole=vec3(.0012)+glow*vec3(.40,.050,.036)*(amb*.5+whiteLit*.30); ic=mix(hole,ic,smoothstep(-.030,.030,e));
        ic=mix(ic,vec3(.42,.44,.45)*whiteLit,white_.w*smoothstep(.80,.90,r)*smoothstep(1.0,.94,r)*.75); // ring of age
        float limb_=smoothstep(.93,1.07,r+.03*(value(vec3(u*6.,3.),sd+10)-.5)); vec3 shell=col*mix(vec3(.45,.43,.42),vec3(1.),smoothstep(1.,1.16,r));
        col=mix(col,mix(ic*(1.-fr)*1.0,shell,limb_),in_);
    }
    col*=mix(vec3(1.),vec3(.80,.48,.42),(1.-smoothstep(.0,.10,min(up-el,el-low)))*.55);
    // ---- the tear film over it all
    vec3 nt=normalize(n+.010*(vec3(value(h*900.,81),value(h*900.,82),.5)-.5)*(1.-in_)); nw=normalize(transpose(M)*nt); float ndv=max(.03,dot(nw,V)); vec3 R=reflect(-V,nw); float wetness=whitePigment.y;
    float so=smoothstep(-.10,.16,up-el)*smoothstep(-.06,.10,el-low); vec3 rh=R; vec3 spec=fr*textureLod(around,rh,mix(2.2,.35,wetness)).rgb*mix(.10,1.,so);
    for(int i=0;i<lamps;i++){vec3 H=normalize(lampDir[i]+V); float nl=max(0.,dot(nw,lampDir[i])); if(nl<=0.)continue; spec+=lampHue[i]*nl*mix(reach[i],reach[i]*so,.6)*glint(mix(.05,.012,wetness),max(0.,dot(nw,H)),nl,ndv,lampSize[i]*.55)*(.02+.98*pow5(1.-max(0.,dot(V,H))));}
    if(eyeLight>0.){ vec3 L=normalize(V+vec3(0.,0.,.42)),H=normalize(L+V); spec+=min(obie*3.2*glint(.045,max(0.,dot(nw,H)),max(.05,dot(nw,L)),ndv,.02)*.05,face*5.); }
    plain(col+spec*wetness);
}`;
// Lashes, the dark behind lips and in the nostrils, and the line of tears.
const smallVertex = VIEW + BONES + `
uniform mat4 lens; out vec3 p,normal; out vec2 uv;
void main(){skinned(position,direction,p,normal); uv=at;
#ifdef MASK
    gl_Position=lens*vec4(p,1.);
#else
    gl_Position=clip*vec4(p,1.);
#endif
}`;
const smallFragment = VIEW + OUTPUTS + LAMPS + `
in vec3 p,normal; in vec2 uv; uniform int kind; uniform vec3 hairColour; uniform vec3 corner; uniform float density,damp;
void main(){
    vec3 V=toward(p),N=normalize(normal); float g;
    if(kind==0){ // lash: uv.y is its place along the lid
        if(fract(uv.y*977.)>density)discard;
        vec3 lit=soft(N)*.6; for(int i=0;i<lamps;i++)lit+=lampHue[i]*lampReach(i,p+V*.001,N,g)*.35*clamp(dot(N,lampDir[i])+.4,0.,1.);
        plain(hairColour*lit*.8+lit*.004);
    }else if(kind==1){ vec3 l=soft(N)*.6; for(int i=0;i<lamps;i++)l+=lampHue[i]*.10*(.4+.6*lampReach(i,p,N,g)); plain(vec3(.060,.019,.012)*l); }
    else if(kind==3){ // what closes the corners of the eye: hardly there, in the shade of the lids
        vec3 l=soft(N),c=vec3(0.); for(int i=0;i<lamps;i++){float r=lampReach(i,p,N,g); l+=lampHue[i]*r*(vec3(.55,.32,.25)*.5+max(0.,dot(N,lampDir[i]))*.7); vec3 H=normalize(lampDir[i]+V); float nl=max(0.,dot(N,lampDir[i])); if(nl>0.)c+=lampHue[i]*nl*r*glint(.03,max(0.,dot(N,H)),nl,max(.05,dot(N,V)),lampSize[i])*(.02+.98*pow5(1.-max(0.,dot(V,H))));}
        plain(mix(corner,vec3(.42,.37,.34),.45)*l*(uv.x>.5?.16:.34)+c*damp*(uv.x>.5?0.:.35)+.012*textureLod(around,reflect(-V,N),2.5).rgb);
    }else{ // tears: only the shine, added to what is there
        float f=.02+.98*pow5(1.-max(.05,dot(N,V))); vec3 c=f*textureLod(around,reflect(-V,N),.8).rgb*.7;
        for(int i=0;i<lamps;i++){vec3 H=normalize(lampDir[i]+V); float nl=max(0.,dot(N,lampDir[i])); c+=lampHue[i]*nl*lampReach(i,p,N,g)*glint(.05,max(0.,dot(N,H)),nl,max(.05,dot(N,V)),lampSize[i])*(.02+.98*pow5(1.-max(0.,dot(V,H))));}
        c*=smoothstep(0.,.35,uv.x)*smoothstep(1.,.6,uv.x)*damp;
#ifdef FULL
        over=vec4(c,0.);
#else
        pixel=vec4(c,0.);
#endif
    }
}`;

/** Eye colours by what is in them. */
const IRISES = {
  "Deep brown": { melanin: 1.25, yellow: 0.1, scatter: 0.55, ring: 0.2, ringWidth: 0.3 },
  Brown: { melanin: 0.8, yellow: 0.25, scatter: 0.6, ring: 0.25, ringWidth: 0.35 },
  "Dark hazel": { melanin: 1.05, yellow: -0.3, scatter: 2.6, ring: 0.02, ringWidth: 0.4 },
  Amber: { melanin: 0.42, yellow: 0.95, scatter: 0.55, ring: 0.15, ringWidth: 0.4 },
  Hazel: { melanin: 0.2, yellow: 0.62, scatter: 0.8, ring: 0.55, ringWidth: 0.42 },
  Green: { melanin: 0.115, yellow: 0.85, scatter: 0.85, ring: 0.22, ringWidth: 0.35 },
  Grey: { melanin: 0.035, yellow: 0.1, scatter: 1.15, ring: 0.08, ringWidth: 0.25 },
  Blue: { melanin: 0.015, yellow: 0.2, scatter: 0.82, ring: 0.05, ringWidth: 0.25 },
  "Pale blue": { melanin: 0.0, yellow: 0.0, scatter: 1.0, ring: 0.0, ringWidth: 0.2 },
  Violet: { melanin: 0.0, yellow: 0.0, scatter: 0.62, ring: 0, ringWidth: 0.2, backing: 0.55 },
  Albino: { melanin: 0.0, yellow: 0.0, scatter: 0.5, ring: 0, ringWidth: 0.2, backing: 0.12 },
};
/** Pupil width in mm from the light on the eye, cd/m2 (Watson and Yellott
 * 2012, their unified formula: Stanley and Davies with age and field). */
function pupilWidth(luminance, age = 35, field = 60) {
  const f = (luminance * field * field * 0.1) / 846, k = f ** 0.41, D = 7.75 - 5.75 * (k / (k + 2));
  return Math.max(1.5, D + (Math.min(83, Math.max(20, age)) - 28.58) * (0.02132 - 0.009562 * D));
}
/** Where she looks and when she blinks. All angles in radians. */
function createGaze(random = Math.random) {
  const s = {
    turn: 0, // how far the head follows the eyes, 0 to 1
    follow: "you", // you, lamp, point, ahead, around: ahead, but alive
    point: [0, 1, 1.6], pupil: "auto", dilation: 0, blinking: true, rate: 17, lids: [0, 0], squint: 0, heavy: 0, rest: 0, focus: 1, wobble: 0, widest: 8.6, // the pupils, in mm
  };
  let yaw = [0, 0], pitch = [0, 0], from = null, t0 = 0, span = 0.05, goal = [0, 0, 1], held = [0, 0], tremor = [0, 0], next = 0, small = 0, aim = [0, 0], wide = [3.5, 3.5], clock = 0,
    blink = { at: 1.4, start: -9, full: 1, double: false }, headYaw = 0, headPitch = 0;
  /** Lid over time after a blink starts: shuts fast, opens slower. */
  const shutter = (t) => {
    const down = 0.085, hold = 0.028, up = 0.21;
    if (t < 0 || t > down + hold + up) return 0;
    if (t < down) { const x = t / down; return x * x * (3 - 2 * x); }
    if (t < down + hold) return 1;
    const x = (t - down - hold) / up; return (1 - x) ** 2 * (1 + 2 * x);
  };
  /**
   * head: { eyes: [[x,y,z],[x,y,z]], right, up, front } in the world
   * targets: { you: point, lamp: point }, light: luminance at the eye */
  function update(dt, head, targets, luminance, age) {
    clock += dt;
    const mid = scale(add(head.eyes[0], head.eyes[1]), 0.5);
    if (s.follow === "around") {
      // The way she faces, never quite the same spot. It goes with her head.
      if (clock > next) { aim = [(random() - 0.5) * 0.13, (random() - 0.6) * 0.08]; next = clock + 1.4 + 3 * random(); }
      goal = add(mid, add(add(scale(head.front, 6), scale(head.right, aim[0] * 6)), scale(head.up, aim[1] * 6)));
    } else goal = s.follow === "you" ? targets.you : s.follow === "lamp" ? targets.lamp : s.follow === "point" ? s.point : add(mid, scale(head.front, 6));
    // Small jumps that keep a steady gaze alive.
    if (clock > small) { small = clock + 0.7 + 1.4 * random(); held = [(random() - 0.5) * 0.012, (random() - 0.5) * 0.009]; }
    const want = head.eyes.map((e) => {
      const d = norm(sub(goal, e)), x = dot(d, head.right), y = dot(d, head.up), z = dot(d, head.front);
      return [Math.max(-0.72, Math.min(0.72, Math.atan2(x, Math.max(0.05, z)) * s.focus)), Math.max(-0.62, Math.min(0.42, Math.asin(Math.max(-1, Math.min(1, y))) * s.focus))];
    });
    const far = Math.hypot(want[0][0] - (from ? from.to[0][0] : 9), want[0][1] - (from ? from.to[0][1] : 9));
    if (!from || (far > 0.05 && clock - t0 > span + 0.12)) { // a jump of the eyes: longer ones take longer
      from = { a: [0, 1].map((e) => [yaw[e], pitch[e]]), to: want.map((w) => w.slice()) };
      t0 = clock; const amp = (Math.hypot(want[0][0] - yaw[0], want[0][1] - pitch[0]) * 180) / Math.PI; span = 0.021 + 0.0022 * amp;
      if (amp > 18 && s.blinking && clock - blink.start > 1 && random() < 0.45) blink.at = clock;
    }
    const x = Math.min(1, (clock - t0) / span), k = x * x * x * (x * (6 * x - 15) + 10), shake = [s.wobble * 0.045 * Math.sin(clock * 21) , 0];
    for (let e = 0; e < 2; e++) {
      const to = x >= 1 ? want[e] : from.to[e], follow = x >= 1 ? Math.min(1, dt * 14) : 1;
      const a = x < 1 ? from.a[e].map((v, i) => v + (to[i] - v) * k) : [yaw[e] + (to[0] - yaw[e]) * follow, pitch[e] + (to[1] - pitch[e]) * follow];
      yaw[e] = a[0]; pitch[e] = a[1];
    }
    if (x >= 1) from.to = want;
    tremor = [tremor[0] + (held[0] - tremor[0]) * Math.min(1, dt * 60), tremor[1] + (held[1] - tremor[1]) * Math.min(1, dt * 60)];
    // Blinks: uneven gaps round the mean rate, sometimes two at once.
    if (s.blinking && clock >= blink.at) { blink.start = clock; blink.full = random() < 0.14 ? 0.72 : 1; const mean = 60 / Math.max(1, s.rate); blink.at = clock + (random() < 0.08 ? 0.42 : 0.6 + (mean - 0.6) * (-Math.log(1 - random() * 0.95)) * 0.95); }
    const shut = shutter(clock - blink.start) * blink.full;
    // Lids travel with the gaze.
    const closed = [0, 1].map((e) => { const down = Math.max(0, -pitch[e]), base = Math.min(1, 0.62 * down + (s.heavy + s.rest) * 0.42 + s.lids[e]), wide_ = Math.max(-0.1, -0.20 * Math.max(0, pitch[e])); return Math.min(1, Math.max(wide_, base + (1 - base) * shut)); });
    // Pupils: quick to narrow, slow to widen, never quite still.
    const auto = pupilWidth(luminance, age), near = 1 - 0.18 * Math.min(1, 0.5 / Math.max(0.3, Math.hypot(...sub(goal, mid)))), base = s.pupil === "auto" ? auto * near * (1 + s.dilation * 0.6) : s.pupil,
      hippus = s.pupil === "auto" ? 1 + 0.018 * Math.sin(clock * 1.9) + 0.014 * Math.sin(clock * 3.3 + 1) : 1;
    for (let e = 0; e < 2; e++) { const w = Math.min(s.widest, Math.max(1.4, base * hippus)), rate = w < wide[e] ? 5.5 : 1.3; wide[e] += (w - wide[e]) * Math.min(1, dt * rate); }
    return { yaw: yaw.map((v) => v + tremor[0] * (1 - s.wobble) + shake[0]), pitch: pitch.map((v) => v + tremor[1]), closed, squint: [s.squint, s.squint], pupil: wide };
  }
  return { state: s, update, blink: () => { blink.at = clock; }, calm: () => { blink.start = -9; blink.at = clock + 3; }, still: () => { small = 1e9; held = [0, 0]; } , settle: () => { wide = [null, null].map(() => 3.5); } };
}
void cross;
return { IRISES, createGaze, eyeFragment, eyeVertex, smallFragment, smallVertex };
})();
// ---------------------------------------------------------------- hair.js
const hair_ = (() => {
// Hair. A style is a list of locks: a centre line with a frame, a width and a
// height at every step. The solid shape underneath fills the depth and throws
// the shadow; the hairs are grown along the locks by the graphics card, so
// volume, looseness, thickness and number can change while she moves.
const { settings, program, bind, texture } = gl_;
const { unpack } = files_;
const { VIEW, OUTPUTS } = skin_;
const { LAMPS } = light_;
const KIND = { i2: Int16Array, u2: Uint16Array, i1: Int8Array, u1: Uint8Array };
/** Light on one hair: the shine off its scales, the light through it and the
    coloured shine from its back wall. After Marschner 2003 in the short form
    of Karis 2016. T runs to the tip. `c` is the colour of a mass of hair. */
const STRAND = `
float bell(float b,float x){return exp(-.5*x*x/(b*b))/(2.5066*b);}
vec3 strandLight(vec3 T,vec3 V,vec3 L,vec3 c,float rough,float tilt,float open,float widen){
    float sl=clamp(dot(T,L),-1.,1.),sv=clamp(dot(T,V),-1.,1.),cd=cos(.5*abs(asin(sv)-asin(sl)));
    vec3 l=L-sl*T,v=V-sv*T; float cp=dot(l,v)*inversesqrt(dot(l,l)*dot(v,v)+1e-4),ch=sqrt(clamp(.5+.5*cp,0.,1.));
    float b=rough*rough+widen*.10,a=.035+tilt,n=1.19/cd+.36*cd; vec3 s=vec3(0.);
    float sa=sin(-2.*a),ca=cos(-2.*a),m=2.*sa*(ca*ch*sqrt(1.-sv*sv)+sa*sv),vl=dot(V,L);
    s+=bell(b*1.4142*max(ch,.2),sl+sv-m)*.25*ch*(.0465+.9535*pow5(1.-sqrt(clamp(.5+.5*vl,0.,1.))))*mix(1.,.30,smoothstep(.2,-.8,vl));
    float q=1./n,h=ch*(1.+q*(.6-.8*cp)),f=.0465+.9535*pow5(1.-cd*sqrt(clamp(1.-h*h,0.,1.)));
    s+=bell(b*.5+.02,sl+sv-a)*exp(-3.65*cp-3.98)*(1.-f)*(1.-f)*pow(c,vec3(.5*sqrt(max(0.,1.-h*h*q*q))/cd))*open;
    f=.0465+.9535*pow5(1.-cd*.5);
    s+=bell(b*2.,sl+sv-4.*a)*exp(17.*cp-16.78)*(1.-f)*(1.-f)*f*pow(c,vec3(.8/cd));
    return s*3.14159;
}
/** Light that has gone from hair to hair. */
vec3 strandGlow(vec3 T,vec3 V,vec3 L,vec3 c,float reach){
    vec3 n=normalize(V-T*dot(V,T)+1e-5); float w=clamp((dot(n,L)+1.)*.25,0.,1.),y=max(1e-4,dot(c,vec3(.3,.6,.1)));
    return c*w*pow(c/y,vec3(1.-reach))*.85;
}
uniform vec3 hairColour; uniform float hairGrey,hairWet,hairShine;
vec3 hairLit(vec3 p,vec3 T,vec3 N,vec3 V,vec3 c,float shade,float tilt){
    c*=mix(1.,.42,hairWet); float rough=mix(mix(.42,.20,hairShine),.14,hairWet); vec3 col=vec3(0.); float g;
    for(int i=0;i<lamps;i++){vec3 L=lampDir[i]; float r=lampReach(i,p+N*.0022+L*.0015,N,g); r*=mix(.25,1.,smoothstep(.02,.55,shade)); if(r<=0.)continue;
        col+=lampHue[i]*r*(strandLight(T,V,L,c,rough,tilt,1.,lampSize[i])*.42+strandGlow(T,V,L,c,r));}
    vec3 n=normalize(N-T*dot(N,T)*.9),m=normalize(mix(n,normalize(V-T*dot(V,T)+1e-5),.35)); vec3 R=reflect(-V,m);
    float so=shade*shade; col+=soft(n)*c*1.15*shade; col+=textureLod(around,normalize(R+T*tilt),mix(3.4,1.8,max(hairWet,hairShine*.7))).rgb*(.0045+.03*pow5(1.-max(0.,dot(m,V))))*so*(1.+hairWet*1.5);
    return col;
}
`;
const MOVE = `
uniform mat3x4 bone; uniform vec3 middle; // rows of the head's matrix
vec3 put(vec3 q){vec4 v=vec4(q,1.);return vec3(dot(bone[0],v),dot(bone[1],v),dot(bone[2],v));}
vec3 aim(vec3 d){return vec3(dot(bone[0].xyz,d),dot(bone[1].xyz,d),dot(bone[2].xyz,d));}
`;
// ---------------------------------------------------------------- the solid shape
const shellVertex = VIEW + MOVE + `
layout(location=0) in vec3 position; layout(location=1) in vec4 normalShade; layout(location=2) in vec4 flow; layout(location=3) in vec4 puff;
uniform mat4 lens; uniform float unit,volume,inset; out vec3 p,normal,along,rest; out float shade;
void main(){vec3 q=position*unit+puff.xyz/2000.*(volume-1.)-normalShade.xyz*inset; rest=q; p=put(q+middle); normal=aim(normalShade.xyz); along=aim(flow.xyz); shade=normalShade.w*.5+.5;
#ifdef MASK
    gl_Position=lens*vec4(p,1.);
#else
    gl_Position=clip*vec4(p,1.);
#endif
}`;
const shellFragment = VIEW + OUTPUTS + LAMPS + STRAND + `
in vec3 p,normal,along,rest; in float shade; uniform float fill; // how much of the look rests on this layer
void main(){vec3 N=normalize(normal),V=toward(p),T=normalize(along); if(dot(N,V)<0.)N=-N;
    plain(hairLit(p,T,N,V,hairColour*mix(.55,.9,fill),shade*mix(.40,.85,fill),0.));}`;
// ---------------------------------------------------------------- hairs along the locks
const hairVertex = VIEW + MOVE + `
layout(location=0) in vec4 seed; layout(location=1) in float lock; // four random numbers, and which lock it grows in
uniform highp sampler2D frames; uniform vec2 table; // steps, rows
uniform mat4 lens; uniform vec4 sway[LOCKS]; uniform float volume,loose,curl,clump,wide,segments,least,time;
out vec3 p,tangent,normal; out float across,shade,tint,cover,along_,width_; flat out float own;
vec4 row(float t,float k){return textureLod(frames,vec2((t*(table.x-1.)+.5)/table.x,(lock*5.+k+.5)/table.y),0.);}
float h1(float x){return fract(sin(x*127.1+lock*311.7)*43758.5453);}
void place(float s,float a,float d,float t0,float t1,float kind,float gang,out vec3 q,out vec3 n,out float dark){
    float t=mix(t0,t1,s); vec4 P=row(t,0.),N=row(t,1.),U=row(t,2.),F=row(t,3.),S=row(t,4.);
    // Hairs of one gang draw together on their way, and drift round the lock.
    float held=clump*smoothstep(0.,.55,s)*(1.-.55*smoothstep(.7,1.,s)*loose),an=mix(a,gang,held*.72)+U.w*.0+(seed.z-.5)*.55*t+.10*sin(t*9.+gang*3.+seed.x*2.);
    float c=cos(an),e=sin(an),r=d*(1.+.05*sin(t*21.+seed.y*40.)*curl);
    vec3 o=N.xyz*(N.w*c*r)+U.xyz*(P.w*e*r); n=normalize(N.xyz*c*P.w+U.xyz*e*N.w+1e-6);
    // A few leave the sweep.
    float away=step(1.-.10*loose-.015,seed.w)*(.0012+.0065*seed.y*seed.y)*(.4+loose); o+=n*away*sin(3.14159*min(1.,s*1.08))+U.xyz*away*.8*sin(s*6.+seed.x*30.);
    float w=curl*.0011*smoothstep(0.,.3,s); o+=w*(n*sin(s*17.+gang*5.)+U.xyz*cos(s*13.+gang*7.+seed.z*1.5));
    q=P.xyz+o+F.xyz*(volume-1.);
    dark=c*c*(c>0.?S.x:S.z)+e*e*(e>0.?S.y:S.w); dark*=mix(.30,1.,smoothstep(.62,1.02,r)); if(away>0.)dark=max(dark,.75);
    if(kind>1.5)dark=.4; vec3 go=sway[int(lock+.5)].xyz; q+=go*(kind>1.5?t*t*(1.6-.6*t):kind>.5?1.:0.);
}
void main(){
    float i=floor(float(gl_VertexID)*.5),side=float(gl_VertexID&1)*2.-1.,s=i/segments,kind=row(.5,3.).w;
    float gang=floor(seed.x*7.)/7.*(kind<.5?3.2:6.283)-(kind<.5?1.6:0.)+.25,a=kind<.5?(seed.x-.5)*3.5:seed.x*6.283,d=kind>1.5?sqrt(seed.y)*.95:mix(.60,1.12,sqrt(seed.y));
    float t0=kind>1.5?0.:seed.z*seed.z*.50*step(.35,seed.z),t1=kind>1.5?1.-.25*seed.w:mix(min(1.,t0+.35),1.,sqrt(fract(seed.w*7.3)));
    vec3 q,q2,n,n2; float dk,d2,e=.35/segments; place(s,a,d,t0,t1,kind,gang,q,n,dk); place(s>.5?s-e:s+e,a,d,t0,t1,kind,gang,q2,n2,d2);
    vec3 T=normalize((s>.5?q-q2:q2-q)+1e-9); p=put(q+middle); tangent=aim(T); normal=aim(n); along_=s; own=seed.x*91.+seed.y*37.; tint=seed.z;
    vec3 V=toward(p),x=cross(tangent,V); float l=length(x); x/=max(l,1e-4);
    float w=wide*(kind>1.5?.55:1.)*(seed.w>.985-.10*loose?.4:1.)*min(1.,.35+s*6.)*mix(1.,.12,smoothstep(.62,1.,s)),far=size.y>0.?0.:1.,px=distance(eye.xyz,p)*sideScale();
    cover=min(1.,w/(least*px)); w=max(w,least*px); width_=w/px; p+=x*side*w*.5*step(.015,dk)+V*.0003; across=side; shade=dk;
#ifdef MASK
    gl_Position=lens*vec4(p,1.);
#else
    gl_Position=clip*vec4(p,1.);
#endif
#ifdef MASK
    if(kind>1.5)gl_Position=vec4(2.,2.,2.,1.); // loose hairs are too fine to throw a clear shadow
#endif
}`.replace("sideScale()", "ahead.w").replace(",far=size.y>0.?0.:1.", "");
const hairFragment = VIEW + OUTPUTS + LAMPS + STRAND + `
in vec3 p,tangent,normal; in float across,shade,tint,cover,along_,width_; flat in float own;
float n1(float x){return fract(sin(x*78.233+own*12.9898)*43758.5453);}
void main(){
    vec3 T=normalize(tangent),N=normalize(normal),V=toward(p);
    // One ribbon carries several hairs once it is wide enough to see them.
    float k=6.,x=(across*.5+.5)*k,id=floor(x),f=fract(x)*2.-1.,see=smoothstep(3.,8.,width_),r=n1(id),gap=1.-see*smoothstep(.55,1.,abs(f))*.75;
    float a=cover*mix(1.,smoothstep(1.02,.7,abs(across)),1.-see)*mix(1.,step(along_*.9,.55+.55*r),see)*mix(1.,gap,see); if(a<.06)discard;
    vec3 X=normalize(cross(T,V)); vec3 n=normalize(N+X*f*.55*see);
    float grey=step(1.-hairGrey,fract(own*.731+r*see*.37)); vec3 c=mix(hairColour*(.72+.62*mix(tint,r,see*.6)),vec3(.40,.39,.385),grey);
    vec3 col=hairLit(p,T,n,V,c,shade*mix(1.,.55+.45*sqrt(1.-f*f),see),(mix(tint,r,see)-.5)*.13);
#ifdef FULL
    plain(col); over.a=a;
#else
    pixel=vec4(col,a);
#endif
}`;
async function createHair(gl, url) {
  const raw = await settings.pause(unpack(url)), size = new DataView(raw).getUint32(0, true),
    plan = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, size))), a = {};
  for (const [name, [kind, at, count]] of Object.entries(plan.arrays)) a[name] = new KIND[kind](raw, 4 + size + at, count);
  const many_ = "#define LOCKS " + plan.locks + "\n", FULL = "#define FULL\n", MASK = "#define MASK\n", empty = "void main(){}",
    shellP = { full: program(gl, shellVertex, shellFragment, FULL), light: program(gl, shellVertex, shellFragment), mask: program(gl, shellVertex, empty, MASK) },
    hairP = { full: program(gl, hairVertex, hairFragment, many_ + FULL), light: program(gl, hairVertex, hairFragment, many_), mask: program(gl, hairVertex, "in float cover; void main(){if(cover<.05)discard;}", many_ + MASK) };
  await settings.easy();
  // ---- the solid shape, in two sizes
  const shell = {};
  for (const k of ["shell", "small"]) {
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const feed = (i, d, n, kind, unit, step) => { gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, kind, unit, step || 0, 0); };
    feed(0, a[k + " position"], 3, gl.SHORT, false); feed(1, a[k + " normal"], 4, gl.BYTE, true); feed(2, a[k + " flow"], 4, gl.BYTE, true); feed(3, a[k + " puff"], 4, gl.BYTE, false);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, a[k + " index"], gl.STATIC_DRAW); gl.bindVertexArray(null);
    shell[k] = { vao, count: a[k + " index"].length };
  }
  // ---- the locks as a small picture: five rows each
  const F = plan.frames, M = plan.locks, u = plan.scale, table = new Float32Array(F * M * 5 * 4);
  for (let l = 0; l < M; l++) for (let f = 0; f < F; f++) {
    const i = (l * F + f) * 4, to = (k) => ((l * 5 + k) * F + f) * 4, near = (v, k) => (Math.abs(v) < 1e-7 ? 0 : v * k);
    for (let c = 0; c < 4; c++) {
      table[to(0) + c] = a["lock place"][i + c] * u; table[to(1) + c] = c < 3 ? a["lock out"][i + c] / 32000 : a["lock out"][i + c] * u; table[to(2) + c] = c < 3 ? a["lock side"][i + c] / 32000 : 0;
      table[to(3) + c] = c < 3 ? near(a["lock puff"][i + c], u) : plan.kind[l]; table[to(4) + c] = a["lock shade"][i + c] / 255;
    }
  }
  const frames = texture(gl, gl.RGBA16F, F, M * 5); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, F, M * 5, gl.RGBA, gl.FLOAT, table);
  // ---- which hair grows where: any first part of the list covers the whole head
  const MOST = 26000, room = [], shadeAt = (l, f, c) => a["lock shade"][(l * F + f) * 4 + c] / 255;
  let total = 0;
  for (let l = 0; l < M; l++) { let w = 0; for (let f = 0; f < F; f++) w += (a["lock place"][(l * F + f) * 4 + 3] * u) / F; const k = plan.kind[l]; total += k === 2 ? 0.0011 * Math.sqrt(plan.length[l]) * 2.6 : w * Math.sqrt(plan.length[l]) * (k ? 1.25 : 1); room.push(total); }
  const seeds = new Float32Array(MOST * 5), STEP = [0.6180339887, 0.7548776662, 0.5698402909, 0.8191725134, 0.3247179572], kinds = plan.kind;
  let n = 0;
  for (let i = 1; n < MOST && i < MOST * 6; i++) {
    if (i % 2000 === 0) await settings.easy();
    const want = ((i * STEP[0]) % 1) * total, g1 = (i * STEP[1]) % 1; let l = 0, high = M - 1; while (l < high) { const mid = (l + high) >> 1; if (room[mid] > want) high = mid; else l = mid + 1; }
    const k = kinds[l];
    // leave out hairs that lie buried all along
    if (k < 2) { const an = k ? g1 * 6.283 : (g1 - 0.5) * 3.5, c = Math.cos(an), s = Math.sin(an); let best = 0; for (let f = 2; f < F; f += 5) best = Math.max(best, c * c * shadeAt(l, f, c > 0 ? 0 : 2) + s * s * shadeAt(l, f, s > 0 ? 1 : 3)); if (best < 0.12) continue; }
    const to = n++ * 5; seeds[to] = g1; seeds[to + 1] = (i * STEP[2]) % 1; seeds[to + 2] = (i * STEP[3]) % 1; seeds[to + 3] = (i * STEP[4]) % 1; seeds[to + 4] = l;
  }
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, seeds.subarray(0, n * 5), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 20, 0); gl.vertexAttribDivisor(0, 1); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 20, 16); gl.vertexAttribDivisor(1, 1);
  gl.bindVertexArray(null);
  // ---- what can move: every loose lock by itself, and the knot as one. Each
  // is a weight on a soft spring that hangs in the world, not in her head.
  const swings = [], sway = new Float32Array(M * 4), rowAt = (l, f, r) => { const i = ((l * 5 + r) * F + f) * 4; return [table[i], table[i + 1], table[i + 2]]; }, knot = { tip: [0, 0, 0], root: [0, 0, 0], long: 0.10, most: 0.006, stiff: 420, drag: 15, locks: [], n: 0 };
  for (let l = 0; l < M; l++) {
    const root = rowAt(l, 0, 0), tip = rowAt(l, F - 1, 0);
    if (plan.kind[l] === 2) swings.push({ locks: [l], root, tip, long: Math.max(0.03, plan.length[l]), most: 0.42 * Math.max(0.03, plan.length[l]), stiff: 9.81 / Math.max(0.05, plan.length[l]) + 85, drag: 5.5 });
    else if (plan.kind[l] === 1) { knot.locks.push(l); const mid = rowAt(l, F >> 1, 0); for (let c = 0; c < 3; c++) { knot.tip[c] += mid[c]; knot.root[c] += root[c]; } }
  }
  if (knot.locks.length) { for (let c = 0; c < 3; c++) { knot.tip[c] /= knot.locks.length; knot.root[c] /= knot.locks.length; } swings.push(knot); }
  for (const w of swings) { w.at = null; w.v = [0, 0, 0]; w.goal = [0, 0, 0]; const o = [w.tip[0], 0, w.tip[2] + 0.01], l = Math.hypot(...o) || 1; w.out = o.map((x) => x / l); }
  /** m: rows of the head's matrix, in the world. place: where she stands there. wind: metres a second squared. */
  function step(m, dt, place = {}, wind = [0, 0, 0], thrown = false) {
    const P = [place.x || 0, place.y || 0, place.z || 0], spot = (q) => { const v = [q[0] + plan.mid[0], q[1] + plan.mid[1], q[2] + plan.mid[2]]; return [0, 1, 2].map((r) => m[r * 4] * v[0] + m[r * 4 + 1] * v[1] + m[r * 4 + 2] * v[2] + m[r * 4 + 3] + P[r]); };
    const many = Math.max(1, Math.min(16, Math.ceil(dt / 0.0067 - 0.02))), h = Math.min(dt, 0.1) / many;
    for (const w of swings) {
      const goal = spot(w.tip);
      if (!w.at || thrown || dt > 0.5) { w.at = goal.slice(); w.goal = goal; w.v = [0, 0, 0]; }
      if (dt > 0) {
        const from = w.goal, go = goal.map((v, c) => (v - from[c]) / Math.max(dt, 1e-4)), hold = Math.exp(-w.drag * h), O = [0, 1, 2].map((r) => m[r * 4] * w.out[0] + m[r * 4 + 1] * w.out[1] + m[r * 4 + 2] * w.out[2]);
        for (let k = 1; k <= many; k++) {
          const G = from.map((v, c) => v + (goal[c] - v) * (k / many)), x = w.at.map((v, c) => v - G[c]), far = Math.hypot(...x), tight = w.stiff * (1 + 3 * (far / w.most) ** 2); // the further out, the harder it is held
          for (let c = 0; c < 3; c++) { w.v[c] += (-tight * x[c] + (wind[c] || 0)) * h; w.v[c] = go[c] * 0.85 + (w.v[c] - go[c] * 0.85) * hold; w.at[c] += w.v[c] * h; }
          const y = w.at.map((v, c) => v - G[c]), inward = y[0] * O[0] + y[1] * O[1] + y[2] * O[2]; if (inward < 0) for (let c = 0; c < 3; c++) { w.at[c] -= O[c] * inward; const q = w.v[0] * O[0] + w.v[1] * O[1] + w.v[2] * O[2]; if (q < 0) w.v[c] -= O[c] * q * 0.8; } // not through the head
          const z = w.at.map((v, c) => v - G[c]), l = Math.hypot(...z); if (l > w.most) for (let c = 0; c < 3; c++) w.at[c] = G[c] + (z[c] * w.most) / l;
        }
        w.goal = goal;
      }
      const x = w.at.map((v, c) => v - goal[c]), flat = Math.hypot(x[0], x[1]); if (w !== knot) x[2] += (flat * flat) / (2 * w.long); // a lock does not grow longer: it rises as it swings
      const q = local(m, x); for (const l of w.locks) { sway[l * 4] = q[0]; sway[l * 4 + 1] = q[1]; sway[l * 4 + 2] = q[2]; }
    }
  }
  const local = (m, d) => [m[0] * d[0] + m[4] * d[1] + m[8] * d[2], m[1] * d[0] + m[5] * d[1] + m[9] * d[2], m[2] * d[0] + m[6] * d[1] + m[10] * d[2]];
  /** o: { hair (settings), colour, count, thick, segments, small, lens } */
  function draw(mode, m, o, lamps) {
    const h = o.hair, common = (u) => { gl.useProgram(u.program); if (lamps) lamps(u); gl.uniformMatrix3x4fv(u.bone, false, m); gl.uniform3fv(u.middle, plan.mid); gl.uniform1f(u.volume, h.volume); if (u.lens) gl.uniformMatrix4fv(u.lens, false, o.lens); if (u.hairColour) { gl.uniform3fv(u.hairColour, o.colour); gl.uniform1f(u.hairGrey, o.grey || 0); gl.uniform1f(u.hairWet, o.wet || 0); gl.uniform1f(u.hairShine, h.shine); } };
    const s = shellP[mode], g = shell[o.small ? "small" : "shell"];
    common(s); gl.uniform1f(s.unit, plan.scale); gl.uniform1f(s.inset, o.small ? 0 : 0.0016); if (s.fill) gl.uniform1f(s.fill, o.fill || 0); gl.bindVertexArray(g.vao); gl.drawElements(gl.TRIANGLES, g.count, gl.UNSIGNED_SHORT, 0);
    const c = Math.min(n, Math.round(o.count)); if (!c) return;
    const u = hairP[mode], seg = o.segments || 20;
    common(u); bind(gl, u, "frames", frames); gl.uniform2f(u.table, F, M * 5); gl.uniform1f(u.loose, h.loose); gl.uniform1f(u.curl, h.curl); gl.uniform1f(u.clump, h.clump); gl.uniform1f(u.wide, o.thick); gl.uniform1f(u.segments, seg); gl.uniform1f(u.least, mode === "mask" ? 0.0001 : 0.9); gl.uniform4fv(u.sway, sway);
    if (mode !== "mask") gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    gl.bindVertexArray(vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, seg * 2 + 2, c); gl.bindVertexArray(null); gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
  }
  return { draw, step, swings, hairs: n, triangles: { shell: shell.shell.count / 3, small: shell.small.count / 3 } };
}
return { MOVE, createHair, hairFragment };
})();
// ---------------------------------------------------------------- brows.js
const brows_ = (() => {
// Eyebrows, hair by hair. A few numbers in millimetres give the shape; every
// hair is then laid on the face once as paint in the skin and once as a real
// hair that stands off it, so the brows hold at every distance and follow the
// face when its shape changes.
const { settings, program, bind, texture, target } = gl_;
const { BOX } = regions_;
const { VIEW, OUTPUTS } = skin_;
const { LAMPS } = light_;
const { hairFragment, MOVE } = hair_;
/** height, spacing (from the middle to the inner end), length, thickness, arch
    and drop in mm; peak: where along the brow it is highest; tilt in degrees. */
const BROW = { height: 11.6, spacing: 8.6, length: 47.5, thickness: 8.6, taper: 0.27, arch: 3.9, peak: 0.68, drop: 0.6, tilt: 0, density: 1, hair: 1, stray: 0.12, brushed: 0.35, uneven: 0.15, shade: 0, slit: 0 };
const BROW_STYLES = {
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
function browShape(b, t) {
  const k = b.peak, up = t < k ? Math.sin((Math.PI / 2) * (t / k)) ** 1.35 : 1 - ((t - k) / (1 - k)) ** 1.8, x = b.spacing + b.length * t,
    y = b.height + b.arch * up - b.drop * ease(k, 1, t) + Math.tan((b.tilt * Math.PI) / 180) * b.length * (t - 0.4),
    w = 0.5 * b.thickness * (0.62 + 0.38 * ease(0, 0.09, t)) * (1 - b.taper * ease(0.12, 0.5, t)) * (1 - 0.86 * ease(0.66, 1.02, t));
  return [x, y, w];
}
function createBrows(gl, body) {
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
return { BROW, createBrows };
})();
// ---------------------------------------------------------------- fabric.js
const fabric_ = (() => {
// What clothes are made of: woven cloth with real threads, leather, brass and
// embroidery thread. Close up the cloth is marched through its own height
// (parallax occlusion with a shadow of its own); far away it turns into the
// average of itself, so nothing glitters.
const { VIEW, OUTPUTS } = skin_;
const { LAMPS } = light_;
const { NOISE } = bake_;
const { settings, texture } = gl_;
const WEAVES = ["twill", "plain", "drill", "satin", "knit", "none"];
/** dye: colour and roughness. make: weave, tile size, depth of the threads (m), nap. coat: reflectance, metal, wear. */
const CLOTHS = {
  // blouse: fine cotton with sprigs woven in; waistcoat: striped worsted; apron: waxed drill; skirt: slubbed wool
  cotton: { dye: [0.0016, 0.0015, 0.0015], rough: 0.66, weave: "plain", tile: 0.0105, depth: 0.00012, nap: 0.00036, shine: 0.0072, finish: "damask", tone: 0.34, relief: 0.00007, floats: 0.26 },
  worsted: { dye: [0.0024, 0.0022, 0.0023], rough: 0.56, weave: "twill", tile: 0.0130, depth: 0.00016, nap: 0.0006, shine: 0.012, finish: "stripe", tone: 0.75, relief: 0.00020, floats: 0.45 },
  umber: { dye: [0.0034, 0.0029, 0.0027], rough: 0.62, weave: "twill", tile: 0.0170, depth: 0.00010, nap: 0.0012, shine: 0.012, finish: "melton", tone: 0.70, relief: 0.00016, floats: 0.3 },
  leather: { dye: [0.0030, 0.0025, 0.0023], rough: 0.40, weave: "none", tile: 0.0190, depth: 0, nap: 0, shine: 0.045, finish: "hide", tone: 0.55, relief: 0.00030, floats: 0 },
  brass: { dye: [0.52, 0.33, 0.13], rough: 0.27, weave: "none", tile: 0.02, depth: 0, nap: 0, shine: 0, metal: 1 },
  satin: { dye: [0.0125, 0.0112, 0.0108], rough: 0.46, weave: "satin", tile: 0.0090, depth: 0.00005, nap: 0.0010, shine: 0.012, finish: "lawn", tone: 0.3, relief: 0.00004, floats: 0 },
  wool: { dye: [0.0016, 0.0014, 0.0014], rough: 0.78, weave: "twill", tile: 0.0230, depth: 0.00034, nap: 0.00045, shine: 0.0054, finish: "slub", tone: 1.15, relief: 0.00060, floats: 0.2 },
  drill: { dye: [0.0013, 0.0012, 0.0013], rough: 0.58, weave: "drill", tile: 0.0140, depth: 0.00016, nap: 0.00018, shine: 0.0088, finish: "waxed", tone: 0.80, relief: 0.00050, floats: 0 },
  horn: { dye: [0.0040, 0.0034, 0.0031], rough: 0.28, weave: "none", tile: 0.02, depth: 0, nap: 0, shine: 0.045 },
  bronze: { dye: [0.105, 0.056, 0.027], rough: 0.52, weave: "none", tile: 0.02, depth: 0, nap: 0, shine: 0, metal: 1 },
  sole: { dye: [0.0016, 0.0014, 0.0013], rough: 0.62, weave: "none", tile: 0.02, depth: 0, nap: 0, shine: 0.022 },
  bootleather: { dye: [0.00015, 0.00013, 0.00013], rough: 0.34, weave: "none", tile: 0.0170, depth: 0, nap: 0, shine: 0.014, finish: "calf", tone: 0.45, relief: 0.00022, floats: 0 },
  cord: { dye: [0.0034, 0.0030, 0.0030], rough: 0.50, weave: "none", tile: 0.02, depth: 0, nap: 0.0006, shine: 0.030 },
  jersey: { dye: [0.00012, 0.00012, 0.00012], rough: 0.58, weave: "knit", tile: 0.0120, depth: 0.00013, nap: 0.00004, shine: 0.0024, finish: "lawn", tone: 0.12, relief: 0.00002, floats: 0 },
  elastic: { dye: [0.00012, 0.00012, 0.00012], rough: 0.42, weave: "satin", tile: 0.0060, depth: 0.00007, nap: 0.00003, shine: 0.0040, finish: "lawn", tone: 0.10, relief: 0.00002, floats: 0 },
  lining: { dye: [0.0010, 0.0010, 0.0010], rough: 0.72, weave: "plain", tile: 0.0130, depth: 0.00018, nap: 0.00025, shine: 0.0060, finish: "lawn", tone: 0.5, relief: 0.00008, floats: 0 },
};
/** Tiles of 32 by 32 threads: height, slopes, tone. */
async function weaveTiles(gl, S = 512) {
  const T = 32, k = S / T, t = texture(gl, gl.RGBA8, S, S, { depth: WEAVES.length, levels: Math.log2(S) + 1, min: gl.LINEAR_MIPMAP_LINEAR, wrap: gl.REPEAT }), h = new Float32Array(S * S), tone = new Float32Array(S * S), out = new Uint8Array(S * S * 4);
  const rnd = (a, b = 0) => { const x = Math.sin(a * 127.1 + b * 311.7 + 7.3) * 43758.5453; return x - Math.floor(x); }, m = (a, b) => ((a % b) + b) % b;
  const over = { twill: (i, j) => m(i + j, 4) < 2, plain: (i, j) => m(i + j, 2) < 1, drill: (i, j) => m(i + j, 4) < 3, satin: (i, j) => m(j * 3 + i, 8) !== 0 };
  // Each crossing uses one of k samples along the other thread.
  // Keep the intermediate values as doubles, as in the direct calculation.
  const warp = Array.from({ length: T }, (_, i) => rnd(i, 11)),
    weft = Array.from({ length: T }, (_, j) => rnd(j, 23)),
    round = Array.from({ length: k }, (_, a) => Math.sqrt(Math.max(0, 1 - ((a / k - 0.5) / 0.52) ** 2))),
    curl = Float64Array.from({ length: S * k }, (_, n) => 0.05 * Math.cos(6.283 * (Math.floor(n / k) / k + (n % k) / k * 1.5)));
  for (const [layer, w] of WEAVES.entries()) {
    const f = over[w], up = new Float64Array(S * T), side = new Float64Array(S * T);
    if (f) for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) {
      const c = f(i, j) ? 1 : 0;
      for (let a = 0; a < k; a++) {
        const d = a < k / 2 ? -1 : 1, z = (Math.abs(a / k - 0.5) * 2) ** 3 * 0.5, at = (j * T + i) * k + a;
        up[at] = c * (1 - z) + (f(i, m(j + d, T)) ? z : 0);
        side[at] = 1 - (c * (1 - z) + (f(m(i + d, T), j) ? z : 0));
      }
    }
    for (let y = 0; y < S; y++) { if (y % 16 === 0) await settings.easy(); for (let x = 0; x < S; x++) {
      const u = x / k, v = y / k, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j; let H = 0.5, C = 1;
      if (w === "knit") { // fine jersey: columns of small loops, each lying in the one below
        const m2 = Math.abs(a - 0.5) * 2; H = 0.06;
        for (let q = -1; q < 2; q++) { const t = b + q; if (t < -0.3 || t > 1.3) continue; const c = 0.12 + 0.62 * t, d = (m2 - c) / 0.34, lift = 0.62 + 0.38 * Math.sin(Math.min(1, Math.max(0, (t + 0.3) / 1.6)) * Math.PI), z = Math.sqrt(Math.max(0, 1 - d * d)) * lift * (0.94 + 0.06 * Math.cos(6.283 * (t * 3 + m2 * 2))); if (z > H) { H = z; C = 0.84 + 0.22 * rnd(i, m(j + q, T)); } }
      } else if (w !== "none") {
        const ax = x % k, by = y % k, at = (j * T + i) * k, ra = warp[i], rb = weft[j],
          h1 = up[at + by] * 0.55 + round[ax] * 0.40 + curl[y * k + ax] + ra * 0.05,
          h2 = side[at + ax] * 0.55 + round[by] * 0.40 + curl[x * k + by] + rb * 0.05;
        H = Math.max(h1, h2); C = h1 > h2 ? 0.90 + 0.28 * ra : 0.74 + 0.28 * rb;
      }
      h[y * S + x] = Math.min(1, Math.max(0, H)); tone[y * S + x] = C;
    } }
    await settings.easy();
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const at = y * S + x, sx = (h[y * S + ((x + 1) % S)] - h[y * S + ((x + S - 1) % S)]) * 0.5, sy = (h[((y + 1) % S) * S + x] - h[((y + S - 1) % S) * S + x]) * 0.5;
      out[at * 4] = h[at] * 255; out[at * 4 + 1] = Math.max(0, Math.min(255, 127.5 + sx * 510)); out[at * 4 + 2] = Math.max(0, Math.min(255, 127.5 + sy * 510)); out[at * 4 + 3] = Math.min(255, tone[at] * 170);
    }
    gl.activeTexture(gl.TEXTURE0 + settings.unit); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, S, S, 1, gl.RGBA, gl.UNSIGNED_BYTE, out);
  }
  gl.generateMipmap(gl.TEXTURE_2D_ARRAY); const sharp = gl.getExtension("EXT_texture_filter_anisotropic"); if (sharp) gl.texParameterf(gl.TEXTURE_2D_ARRAY, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8);
  return t;
}
/** How a piece is cut: seams, gathers, plackets, rows of stitching. */
const CUTS = ["", "blouse", "sleeve", "cuff", "collar", "waistcoat", "band", "belt", "strap", "boot", "skirt", "under", "apron", "flap", "tail", "tab", "sole", "lace", "brass", "bandfold", "bra", "briefs", "edging"];
const TAILORING = `
float ridge(float x){return 1.-abs(fract(x)*2.-1.);}
float groove(float d,float w){return exp(-sq(d/w));}
/** a row of stitches: d away from the row, s along it */
float row(float d,float s,float pitch){float a=abs(fract(s/pitch)-.5)*2.; return .00030*exp(-sq(d/.00050))*smoothstep(.98,.55,a)-.00020*exp(-sq(d/.0011));}
// Every place that calls value() is written out in full by the driver, and two dozen of them took it six seconds. So the noise
// is asked for first, the place and the number of each, and answered in one go: twice, for some of it depends on other noise.
vec4 ask[7]; float told[7];
void answer(){for(int i=0;i<7+none;i++)told[i]=ask[i].w>0.?value(ask[i].xyz,int(ask[i].w)):0.;}
/** How high the cloth stands from its cut, in metres. h: where on the pattern, q: along the threads, e: from the side edge and from the hem */
float cut(vec3 h,vec2 q,vec2 e,vec2 g){
    float x=abs(h.x),y=h.y,s=0.,front=smoothstep(.0,.03,h.z); bool tight=g.y>.00002,worn=cutter<7||cutter>=10; for(int i=0;i<7+none;i++)ask[i]=vec4(0.);
    vec3 creased=h*vec3(24.,17.,24.); if(cutter>=10)creased=vec3(q*vec2(16.,7.),float(cutter)); if(cutter==2)creased=vec3(q.x*30.+q.y*9.,q.y*34.,float(cutter));
    vec2 collar=vec2(h.x,1.492-y); float round_=atan(collar.x,max(.004,collar.y)); vec3 fall=vec3(round_*4.2+sign(h.x)*length(collar)*5.,length(collar)*5.,1.); // folds that fall from the collar and cross toward the middle
    if(tight){vec3 z=vec3(h.x*15.,h.y*5.,h.z*15.); ask[0]=vec4(z,71.); ask[1]=vec4(z*3.,72.);}
    if(worn){ask[2]=vec4(creased,3.); ask[3]=vec4(creased*2.3+3.,5.);}
    if(cutter==1){ask[4]=vec4(fall,41.); ask[5]=vec4(fall*2.,42.);}
    else if(cutter==2){ask[4]=vec4(q*vec2(9.,7.),1.,21.); ask[5]=vec4(q*vec2(8.,11.),2.,23.);}
    else if(cutter==9){ask[4]=vec4(h*90.,61.); ask[5]=vec4(h*vec3(30.,20.,30.),51.); ask[6]=vec4(h*28.,53.);}
    else if(cutter==10||cutter==11)ask[4]=vec4(q*5.,1.,31.);
    answer(); float n0=told[0],n1=told[1],n2=told[2],n3=told[3],n4=told[4],n5=told[5],n6=told[6]; for(int i=0;i<7+none;i++)ask[i]=vec4(0.);
    float lie=g.x/.028+.55*(n0*2.-1.)+.10*(n1*2.-1.),lie2=lie*1.87+.37; vec2 gathers=vec2(q.x*13.+2.2*n4,q.y*4.2+q.x*3.5),gathers2=vec2(q.x*7.-q.y*9.+1.8*n5,q.y*24.+q.x*7.);
    if(tight){vec2 side=g.x<-.5?vec2(0.):vec2(sign(h.x),sign(h.z))*3.; ask[0]=vec4(floor(lie+.5)*1.7,side,73.); ask[1]=vec4(floor(lie2+.5)*1.3,side+9.,74.);}
    if(cutter==2){ask[4]=vec4(gathers,3.,25.); ask[5]=vec4(gathers2,5.,27.);}
    else if(cutter==9){ask[5]=vec4(h.x*24.,h.z*150.+3.*n5,1.,52.); ask[6]=vec4(h.x*22.+h.z*12.,y*120.+4.*n6,2.,54.);}
    else if(cutter==10||cutter==11)ask[4]=vec4(q.x*9.+1.5*n4,q.y*1.6,float(cutter),33.);
    answer();
    if(tight){ // cloth that has no room, drawn in by what is worn over it: folds at right angles to that, each of its own depth
        float a=lie,b=lie2,e1=.35+1.2*told[0],e2=told[1]; s+=g.y*(e1*(pow(.5+.5*cos(6.2831853*a),.62)-.6)+.45*e2*(pow(.5+.5*cos(6.2831853*b),.62)-.6));
    }
    if(worn){ // soft creases of worn cloth
        float w=cutter==1||cutter==2||cutter==3?1.:cutter==5?.45:cutter==4?.2:.55; s+=w*.0016*(n2-.5)+w*.0007*(n3-.5);
    }
    if(cutter==1){
        float a=round_,r=length(collar),g=front*smoothstep(.030,.055,r)*smoothstep(.24,.10,r);
        float f=a*11.+sign(h.x)*(3.2*r/.1)+1.9*n4+.8*sin(r*37.),q1=abs(cos(f)),q2=abs(cos(f*1.73+1.3+n5*2.)); s+=g*(.0030*(pow(q1,.8)-.6)+.0014*(pow(q2,.8)-.6)); s-=.0009*(1.-front)*groove(h.x,.0011);
    }else if(cutter==2){
        float r=q.x*6.2831853/.0125,m=1.6*sin(q.x*35.)+.8*sin(q.x*83.+2.); s+=.0007*exp(-q.y/.022)*(sin(r+m)+.4*sin(2.*r+m*1.7)); // gathers at the head, then folds that run down and bunch above the cuff
        float f1=told[4],f2=told[5],low_=smoothstep(.20,.40,q.y);
        s+=.0016*(1.-low_*.6)*(1.-abs(f1*2.-1.)-.55)*smoothstep(.0,.05,q.y)+.0014*low_*(1.-abs(f2*2.-1.)-.55);
    }else if(cutter==4){ s+=row(y-1.5385,atan(h.x,h.z)*.06,.0026);
    }else if(cutter==5){
        { float d=y-1.1500; s+=.0006*sqrt(max(0.,1.-sq(min(0.,(d-.0009)/.0009))))*smoothstep(.0085,.0070,d)+row(d-.0060,atan(h.x,h.z-.02)*.13,.0028); }
        float a=.056+.62*max(0.,y-1.235)*max(0.,y-1.235)*4.+.05*max(0.,1.20-y),b=.052+.30*max(0.,y-1.20); float d=x-mix(b,a,front); s-=.0011*groove(d,.0011); s+=.00022*smoothstep(-.004,-.001,d)*smoothstep(.004,.001,d);
        s-=(1.-front)*.0011*groove(h.x,.0011); s+=front*(.0007*smoothstep(-.0105,-.0095,h.x)+row(h.x+.0075,y,.0026)*step(y,1.31)); s+=(1.-smoothstep(.0,.0015,abs(h.z+.004)))*-.0005; { vec2 o=vec2(h.x,y-1.3105); float r=length(o),t=atan(o.y,abs(o.x)); s+=front*.0016*exp(-r/.045)*smoothstep(.004,.016,r)*(pow(abs(cos(t*4.3+.5*sin(r*90.))),.8)-.6); }
    }else if(cutter==6||cutter==14){ s+=.00030*smoothstep(.0,.002,e.x-.0062)*0.; s+=row(e.x-.0052,q.y,.0030); if(cutter==14){ s+=row(e.y-.0090,q.x,.0030); float d=min(e.x,e.y); s+=.0007*sqrt(max(0.,1.-sq((d-.0008)/.0008))); }
    }else if(cutter==7){ s+=0.;
    }else if(cutter==8){ float d=min(q.y,.0326-q.y); s+=.5*row(d-.0058,q.x,.0030)-.00030*groove(d-.0078,.0006);
    }else if(cutter==9){ // boots; h: across, up, along. The same lines as the pattern: quarters over the vamp, counter
        float X=h.x/.045,u=h.z,seam=.088+.074*smoothstep(.012,.096,y)-u,gap=x-(.0035+.0095*smoothstep(.100,.166,y)),d=u>.052?min(seam,gap):seam,back=.100-.050*sq(clamp(u/.078,0.,2.))-y;
        float along=u>.052&&gap<seam?y:h.x*1.3+y; s+=.00085*smoothstep(-.0007,.0007,d)-.0003*groove(d+.0006,.0008); s+=.8*(row(d-.0028,along,.0021)+row(d-.0052,along,.0021)); s+=row(back-.0022,u,.0019);
        float top=smoothstep(.030,.052,y),t=h.x*22.2,off=clamp(1.25-abs(t)*.8,0.,1.); // arcs where the toes bend, folds round the ankle
        #define FOLD(at,deep,wide) { float d_=at; s+=(deep)*(exp(-sq(d_/(wide)))-.62*exp(-sq((d_-(wide)*1.7)/((wide)*1.3)))); }
        { float w_=.0016*n4-.0008; FOLD(u-(.1805-.016*t*t+.0016*sin(t*4.))+w_,.0010*top*off,.0030) FOLD(u-(.1905-.010*t*t+.0016*sin(t*4.+.4))+w_,.0013*top*off,.0032) FOLD(u-(.2000-.013*t*t+.0016*sin(t*4.+1.1))+w_,.0009*top*off,.0026) FOLD(u-(.1690-.020*t*t+.0016*sin(t*4.+2.))+w_,.0006*top*off,.0030) FOLD(u-(.2140-.010*t*t+.001*sin(t*4.+.6)),.0008*top*off,.0022) FOLD(u-(.2200-.010*t*t+.001*sin(t*4.+.9)),.0005*top*off,.0018) }
        float ur=u<.06?u:.06+(u-.06)*.763,ang=atan(h.x,ur-.046),side=clamp((abs(ang)-.55)/.5,0.,1.)*clamp((3.-abs(ang))/.5,0.,1.);
        #define ROUND_(h0,am,a1,p1) FOLD(y-((h0)+(a1)*sin(ang*1.5+(p1))+.003*sin(ang*4.+(p1)*2.)),(am)*side*clamp(.55+.6*sin(ang*2.3+(p1)*3.),0.,1.),.0040)
        ROUND_(.114,.0013,.010,.3) ROUND_(.128,.0016,.014,1.2) ROUND_(.145,.0013,.012,2.4) ROUND_(.166,.0011,.016,.8) ROUND_(.192,.0009,.018,2.9) ROUND_(.220,.0007,.014,1.7)
        float bend=smoothstep(.16,.180,u)*smoothstep(.226,.204,u)*smoothstep(.035,.055,y); s-=.00022*bend*smoothstep(.62,.95,1.-abs(2.*told[5]-1.)); // fine creases where the toes bend
        float neck=smoothstep(.095,.110,y)*smoothstep(.235,.17,y)*smoothstep(.055,.040,u); s-=.00020*neck*smoothstep(.60,.95,1.-abs(2.*told[6]-1.));
    }else if(cutter==16){ s-=.0004*groove(fract(y/.0062)*.0062-.0031,.0005)*step(h.z,.078)*step(y,.050);
    }else if(cutter==17){ float a=q.x/.0030,b=q.y; float s1=abs(sin(3.14159*(a+b*3.))),s2=abs(sin(3.14159*(a-b*3.))); s+=.00026*max(s1*step(.5,fract(a*.5+b)),s2); /* braided cord: strands over and under */
    }else if(cutter==10||cutter==11){
        float r=q.x*6.2831853/.0135,m=1.3*sin(q.x*41.)+.9*sin(q.x*97.+1.); s+=.0011*exp(-q.y/.035)*(sin(r+m)+.4*sin(2.*r+m*1.7)); s+=.0030*(1.-abs(told[4]*2.-1.)-.55)*smoothstep(.02,.15,q.y); s+=.00022*smoothstep(.0245,.0235,e.y)+row(e.y-.0240,q.x,.0034);
    }else if(cutter==12||cutter==13){ float d=min(e.x,e.y); s+=.00025*smoothstep(.0115,.0105,d)+row(d-.0110,e.x<e.y?q.y:q.x,.0032);
    }else if(cutter==22){ s+=.6*row(q.y-.0040,q.x,.0022); // the turned edge of the first layer
    }else if(cutter==15){ s+=.0010*sin(q.x*6.2831853/.0085+1.2*sin(q.y*40.))*smoothstep(.0,.05,q.y); 
    }
    return s;
}`;
const clothFragment = VIEW + OUTPUTS + LAMPS + NOISE + `
in vec3 p,normal,home; in vec2 uv; in vec2 edge,fold; in float pleat; flat in ivec2 stuff;
uniform highp sampler2DArray weaves; uniform sampler2D stitches; uniform highp sampler2DArray finish; uniform vec4 dye[16],make[16],coat[16],last[16]; /* last: picture, metres of one repeat, tone, relief */ uniform vec4 frames[2]; uniform vec4 thread; uniform vec4 soil; uniform vec3 mudColour; // frames: left, top, 1/width, 1/height; thread: colour, roughness; soil: wet, mud, soot, dust
int cutter;
` + TAILORING + `
vec4 sewn(vec2 q,vec2 dx,vec2 dy){
    int c=cutter==14?0:1; float side=home.x>0.?-1.:1.; vec4 f=frames[c]; vec2 s=(vec2(q.x*side,q.y)-f.xy)*f.zw; if(s.x<=.004||s.x>=.996||s.y<=0.||s.y>=1.)return vec4(0.,.5,.5,0.); s.x=(s.x+float(c))*.5;
    vec2 k=vec2(side*f.z*.5,f.w); vec4 t=textureGrad(stitches,s,dx*k,dy*k); vec2 d=(t.gb*2.-1.-(1.-t.a)*0.); return vec4(t.r,d*vec2(1.,side),t.a);
}
float charlie(float nh,float r){float i=1./r,s2=max(1e-4,1.-nh*nh);return (2.+i)*pow(s2,i*.5)*.5;}
float aniso(float at,float ab,float th,float bh,float nh,float tv,float bv,float nv,float tl,float bl,float nl){
    float a2=at*ab; vec3 v=vec3(ab*th,at*bh,a2*nh); float w=a2/max(1e-7,dot(v,v)),D=a2*w*w; float gv=nl*length(vec3(at*tv,ab*bv,nv)),gl=nv*length(vec3(at*tl,ab*bl,nl)); return D*.5/max(gv+gl,1e-5);
}
vec3 bump(vec3 N,vec3 px,vec3 py,float hx,float hy){vec3 r1=cross(py,N),r2=cross(N,px); float d=dot(px,r1); vec3 g=sign(d)*(hx*r1+hy*r2); return normalize(max(abs(d),1e-12)*N-g);}
void main(){
    int k=stuff.x; cutter=stuff.y; vec4 D=dye[k],M=make[k],K=coat[k]; vec3 N=normalize(normal),V=toward(p); vec3 px=dFdx(p),py=dFdy(p),flat_=cross(px,py); flat_*=dot(flat_,V)<0.?-1.:1.; bool inner=dot(N,flat_)<0.; if(inner)N=-N; if(dot(N,V)<.02)N=normalize(N+V*(.02-dot(N,V))); vec2 ux=dFdx(uv),uy=dFdy(uv); float det=ux.x*uy.y-ux.y*uy.x; vec3 T=(px*uy.y-py*ux.y)*(det<0.?-1.:1.); T-=N*dot(N,T); T=normalize(T+vec3(1e-9,0.,0.)); vec3 B=cross(N,T); if(dot(B,(py*ux.x-px*uy.x)*(det<0.?-1.:1.))<0.)B=-B;
    float foot=max(length(px),length(py)); vec3 vt=vec3(dot(V,T),dot(V,B),max(.06,dot(V,N)));
    vec2 q=uv; int layer=int(M.x); vec4 Q=last[k]; bool hide=k==3||k==11; bool sews=k==2&&!inner; float size=M.y,deep=M.z; vec2 wx=ux/size*1.7,wy=uy/size*1.7;
    const float TALL=.00115; float room=deep+(sews?TALL:0.),lit_=1.; 
    float near=(1.-smoothstep(.00012,.00030,foot))*step(1e-6,room)*step(float(layer),4.5);
#ifdef FULL
    if(near>.01){ // walk down through the cloth until the line of sight meets a thread
        const int S=12; vec2 run=-vt.xy/max(.28,vt.z)*room*near; float step_=1./float(S),d=0.,was=1.,h=1.; vec2 a=uv-run*.5; 
        for(int i=0;i<=S;i++){ d=float(i)*step_; vec2 z=a+run*d; h=textureGrad(weaves,vec3(z/size,M.x),wx,wy).r*deep; if(sews){vec4 t=sewn(z,ux,uy); h=max(h*(1.-.6*t.a),t.r*TALL+deep*.55*t.a);} h/=room; float gap=1.-d-h; if(gap<=0.){d-=step_*(-gap)/max(1e-5,was-gap);break;} was=gap; }
        q=a+run*clamp(d,0.,1.);
    }
#endif
    // ---- seams, gathers, creases
    float s0,s1,s2; { vec3 hx=dFdx(home),hy=dFdy(home); vec2 ex=dFdx(edge),ey=dFdy(edge),gx=dFdx(fold),gy=dFdy(fold),fo=fold; float jump=1.-smoothstep(1.6,2.4,max(abs(gx.x)/(length(hx)+1e-7),abs(gy.x)/(length(hy)+1e-7))); fo.y*=jump; gx.y*=jump; gy.y*=jump; // where one direction of the folds ends and another begins there is none
      for(int i=0;i<3+none;i++){ float x=i==1?1.:0.,y=i==2?1.:0.,s=cut(home+hx*x+hy*y,q+ux*x+uy*y,edge+ex*x+ey*y,fo+gx*x+gy*y); if(i==0)s0=s; else if(i==1)s1=s; else s2=s; } } vec4 z=vec4(.5,.5,0.,.5); vec2 rise=vec2(0.); if(Q.x>=0.){ vec2 zx=ux/Q.y,zy=uy/Q.y; z=textureGrad(finish,vec3(q/Q.y,Q.x),zx,zy); float d=max(.6,foot/Q.y*512.); rise=vec2(textureGrad(finish,vec3((q+ux/foot*d*Q.y/512.)/Q.y,Q.x),zx,zy).g-z.g,textureGrad(finish,vec3((q+uy/foot*d*Q.y/512.)/Q.y,Q.x),zx,zy).g-z.g)*Q.w*foot/(d*Q.y/512.); }
    vec3 n=bump(N,px,py,s1-s0+rise.x,s2-s0+rise.y); if(inner)n=N; float over=z.b*K.w;
    vec4 w=layer<5?textureGrad(weaves,vec3(q/size,M.x),wx,wy):vec4(.5,.5,.5,.667); vec2 sl=(w.gb-.5)*4.*512.*.5/size*deep*.5; vec4 t=vec4(0.); vec2 way=vec2(1.,0.); float cover=0.;
    if(sews){ t=sewn(q,ux,uy); cover=t.a; float e=max(.00026,foot*.7); float hx=sewn(q+vec2(e,0.),ux,uy).r-t.r,hy=sewn(q+vec2(0.,e),ux,uy).r-t.r; sl=sl*(1.-cover)+vec2(hx,hy)*TALL/e*.9; float l=length(t.gb); way=l>.02?t.gb/l:way; float a=.5*atan(way.y,way.x); way=vec2(cos(a),sin(a)); }
    if(any(isnan(sl)))sl=vec2(0.); vec3 n1=normalize(n-T*sl.x-B*sl.y); if(dot(n1,V)<.03)n1=normalize(n1+V*(.03-dot(n1,V))); 
    float under=sews?clamp((textureGrad(stitches,vec2(0.),vec2(0.),vec2(0.)).r)*0.+sewn(q,ux+vec2(.0016,0.),uy+vec2(0.,.0016)).a-cover*.7,0.,1.):0.; // shade beside the thread
    float hollow=mix(1.,.45+.62*w.r,layer<4?.65:0.),ao=clamp(1.+min(0.,s0)*330.,.35,1.)*mix(1.,.42,smoothstep(.15,-1.,pleat))*(1.-.45*under)*(inner?.35:1.);
    // ---- colour
    float mottle=value(home*vec3(60.,38.,60.),2)*.6+value(home*170.,4)*.4,wear=smoothstep(.45,1.1,mottle+max(0.,s0*260.)); vec3 a=D.rgb*(layer<5?w.a*1.5:1.)*(.88+.24*mottle)*(K.y>.5?1.:1.+.18*wear)*max(.25,1.+Q.z*2.*(z.r-.5)); float rough=D.a,sheen=M.w,F0=K.x,metal=K.y;
    rough=clamp(rough+(z.a-.5)*(hide?.55:.35),.18,.9); if(hide)a+=a*vec3(1.6,1.05,.7)*smoothstep(.45,1.,z.b+max(0.,s0*500.))*K.z;
    if(cutter==14&&!inner){ float gilt=1.-smoothstep(.0015-foot*.5,.0015+foot*.5+.0002,min(edge.x,edge.y)); a=mix(a,dye[9].rgb,gilt); rough=mix(rough,dye[9].a,gilt); metal=step(.35,gilt); } // the fine bronze cord round a hanging band
    if(metal>.5){ float tarnish=smoothstep(.35,.75,mottle); a*=mix(vec3(1.),vec3(.46,.40,.34),tarnish*.75); rough=mix(rough,.55,tarnish*.6); }
    // mud and soot from the street, water
    float up=1.-smoothstep(.02,.16+.34*soil.y,home.y+.10*value(home*22.,4)),mud=soil.y*up*smoothstep(.25,.6,value(home*48.,3)+up*.5); a=mix(a,mudColour*(.7+.5*mottle),mud*(1.-metal)); a=mix(a,vec3(.006),soil.z*.6*smoothstep(.3,.8,mottle)); 
    float wet=soil.x*(layer==5?.0:1.); a*=1.-.45*wet*(1.-mud*.4); sheen*=1.-.85*wet; float film=wet*.55; 
    vec3 dust=vec3(.20,.165,.125); a=mix(a,dust,soil.w*.05*smoothstep(.2,.9,n1.z+.3*mottle));
    float nv=max(.03,dot(n1,V)); vec3 lit=soft(n1)*ao*hollow,shine=vec3(0.),R=reflect(-V,n1); vec3 tt=normalize(T*way.x+B*way.y-n1*dot(n1,T*way.x+B*way.y)),bb=cross(n1,tt); 
    vec3 silver=thread.rgb*(.45+.62*smoothstep(.15,.80,t.r))*(.82+.36*value(home*90.,2)); 
    // ---- surroundings
    vec3 back=soft(R)*.5+textureLod(around,R,clamp(rough*6.5,0.,6.)).rgb*.5; float fr=pow5(1.-nv); 
    vec3 env=metal>.5?textureLod(around,R,rough*6.5).rgb*(a+(1.-a)*fr*.6)*ao:back*(F0+(1.-F0)*fr*(1.-rough)*(hide||layer==3?.8:.10))*ao*hollow+lit*sheen*.7*(1.-nv)*(1.-nv); env+=film*textureLod(around,R,2.2).rgb*(.02+.98*fr*.5)*ao;
    vec3 rt=normalize(mix(n1,cross(cross(tt,V),tt),.55)); vec3 env2=textureLod(around,reflect(-V,rt),3.6).rgb*silver*ao;
    vec3 hues=vec3(0.),thr=vec3(0.);
    for(int i=0;i<lamps;i++){
        vec3 L=lampDir[i]; float g,nl=dot(n1,L); if(max(nl,dot(N,L))<=-.12)continue; float r=lampReach(i,p,N,g); 
#ifdef FULL
        if(near>.01&&nl>0.){ // the threads' own shadow
            vec3 lt=vec3(dot(L,T),dot(L,B),max(.12,dot(L,N))); float h0=textureGrad(weaves,vec3(q/size,M.x),wx,wy).r*deep; if(sews)h0=max(h0*(1.-.6*cover),t.r*TALL+deep*.55*cover); float s=0.; 
            for(int j=1;j<=5+none;j++){ float f=float(j)/5.; f*=f; vec2 z=q+lt.xy/lt.z*(room-h0)*f; float h=textureGrad(weaves,vec3(z/size,M.x),wx,wy).r*deep; if(sews){vec4 u=sewn(z,ux,uy); h=max(h*(1.-.6*u.a),u.r*TALL+deep*.55*u.a);} s=max(s,(h-h0-(room-h0)*f)/(room*.22)); } r*=mix(1.,1.-.82*clamp(s,0.,1.),near); }
#endif
        vec3 light=lampHue[i]*r; lit+=light*max(0.,nl+.06)/1.06*mix(1.,hollow,.5); if(nl<=0.)continue;
        vec3 H=normalize(L+V); float nh=max(0.,dot(n1,H)),vh=max(0.,dot(V,H)),F=pow5(1.-vh); hues=light*nl;
        if(cover<.99){ if(layer==3)shine+=hues*aniso(.16,.42,dot(T,H),dot(B,H),nh,dot(T,V),dot(B,V),nv,dot(T,L),dot(B,L),nl)*(F0+(1.-F0)*F)*ao; 
            else shine+=hues*glint(rough*rough,nh,nl,nv,lampSize[i])*(metal>.5?a+(1.-a)*F:vec3(F0+(1.-F0)*F)*hollow)*ao; if(over>.01&&layer!=3)shine+=hues*over*aniso(.40,.17,dot(T,H),dot(B,H),nh,dot(T,V),dot(B,V),nv,dot(T,L),dot(B,L),nl)*(.030+.97*F)*ao; if(sheen>0.)shine+=hues*sheen*charlie(nh,.42)*.25/(nl+nv-nl*nv)*3.14*ao; if(film>0.)shine+=hues*film*glint(.06,nh,nl,nv,lampSize[i])*(.02+.98*F); }
        if(cover>.01)thr+=hues*aniso(thread.a*.62,thread.a*1.55,dot(tt,H),dot(bb,H),nh,dot(tt,V),dot(bb,V),nv,dot(tt,L),dot(bb,L),nl)*(silver+(1.-silver)*F*.5);
    }
    vec3 c=metal>.5?shine+env:a*lit+shine+env; if(cover>0.)c=mix(c,thr+env2+silver*lit*.10,cover);
    plain(c);
}`;
return { CLOTHS, CUTS, WEAVES, clothFragment, weaveTiles };
})();
// ---------------------------------------------------------------- embroidery.js
const embroidery_ = (() => {
// The embroidery machine: reads line art from an SVG, lays it out on a pattern
// piece in metres, breaks every line into single stitches and sews them into a
// picture that holds how high the thread lies, which way it runs and where it
// covers the cloth.
const { settings, program, texture, target } = gl_;
const TAU = Math.PI * 2;
/** Groups of an SVG as polylines: { id: [{ points:[[x,y]…], width, knot }] }. */
function readLines(text) {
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
function sew(lines, { thread = 0.00118, seed = 3 } = {}) {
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
function createMachine(gl) {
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
return { createMachine, readLines, sew };
})();
// ---------------------------------------------------------------- solver.js
const solver_ = (() => {
// Built from pipeline/cloth/solver.c by build.sh: one step of the live cloth.
const SOLVER =
  "AGFzbQEAAAABDQNgAX8Bf2AAAGABfQADBgUAAQIBAQQFAXABAQEFAwEAIAYIAX8BQYCAAQsHKwYGbWVtb3J5AgACYXQAAANhaW0AAQRsZWFkAAIEbW92ZQADBXNvbHZlAAQKvDwFhQIBAX9BgICBgAAhAQJAAkACQAJAAkACQAJAAkACQAJAAkACQAJAAkACQAJAAkACQAJAAkACQAJAAkAgAA4WFgABAgMEBQYHCAkKCwwNDg8QERITFBULQZCAhIAADwtBoICHgAAPC0GwgIqAAA8LQcCAjYAADwtB0ICQgAAPC0HQgJGAAA8LQdCAkoAADwtB0ICTgAAPC0HQgJSAAA8LQdCAmIAADwtB0KGYgAAPC0HQoZmAAA8LQdDhmYAADwtB0OGagAAPC0HQ4b6AAA8LQdDhxIAADwtB0OHNgAAPC0HQ682AAA8LQdDszYAADwtB0O3NgAAPC0Hw7c2AAA8LQQAhAQsgAQu8BQUEfwF9A3sBfwF7QQAhAAJAQQAoAtDtzYAAIgFBAUgNAEHcgJSAACECQdChmIAAIQMDQAJAAkAgAkF0aioCACIEQwAAAABcDQD9DAAAAAAAAAAAAAAAAAAAAAAiBSEGIAUhBwwBCyADLQAAQTBsIghB8ICYgABq/QAEACAE/RMiB/3mASEFIAhB4ICYgABq/QAEACAH/eYBIQYgCEHQgJiAAGr9AAQAIAf95gEhBwsCQCACQXhqKgIAIgRDAAAAAFsNACADQQFqLQAAQTBsIghB8ICYgABq/QAEACAE/RMiCf3mASAF/eQBIQUgCEHggJiAAGr9AAQAIAn95gEgBv3kASEGIAhB0ICYgABq/QAEACAJ/eYBIAf95AEhBwsCQCACQXxqKgIAIgRDAAAAAFsNACADQQJqLQAAQTBsIghB8ICYgABq/QAEACAE/RMiCf3mASAF/eQBIQUgCEHggJiAAGr9AAQAIAn95gEgBv3kASEGIAhB0ICYgABq/QAEACAJ/eYBIAf95AEhBwsCQCACKgIAIgRDAAAAAFsNACADQQNqLQAAQTBsIghB8ICYgABq/QAEACAE/RMiCf3mASAF/eQBIQUgCEHggJiAAGr9AAQAIAn95gEgBv3kASEGIAhB0ICYgABq/QAEACAJ/eYBIAf95AEhBwsgAEG4gIqAAGogAEHAgI2AAGr9XQIAIABByICNgABqKgIA/SACQwAAgD/9IAMiCSAF/eYBIgX9HwAgBf0fAZIgBf0fApIgBf0fA5I4AgAgAEG0gIqAAGogCSAG/eYBIgX9HwAgBf0fAZIgBf0fApIgBf0fA5I4AgAgAEGwgIqAAGogCSAH/eYBIgX9HwAgBf0fAZIgBf0fApIgBf0fA5I4AgAgA0EEaiEDIAJBEGohAiAAQQxqIQAgAUF/aiIBDQALCwuFCQYGfwF7An8BewN9B3tBACEBAkBBACgC0O3NgAAiAkEBSA0AAkACQCACQQNsIgNBASADQQFKGyIEQQRJDQAgBEH8////B3EiAUF8aiIDQQJ2QQFqIgVBAXEhBiAA/RMhBwJAAkAgAw0AQQAhBQwBCyAFQf7///8HcSEIQQAhA0EAIQUDQCADQaCAh4AAaiIJIANBsICKgABq/QAEACAJ/QAEACIK/eUBIAf95gEgCv3kAf0LBAAgA0GwgIeAAGoiCSADQcCAioAAav0ABAAgCf0ABAAiCv3lASAH/eYBIAr95AH9CwQAIANBIGohAyAFQQhqIQUgCEF+aiIIDQALCwJAIAZFDQAgBUECdCIDQaCAh4AAaiIFIANBsICKgABq/QAEACAF/QAEACIK/eUBIAf95gEgCv3kAf0LBAALIAQgAUYNAQsgAUECdCEDIAQgAWshBQNAIANBoICHgABqIgggA0GwgIqAAGoqAgAgCCoCACILkyAAlCALkjgCACADQQRqIQMgBUF/aiIFDQALCyACQQFIDQBBACEFQQAqApTtzYAAIQxBACoCkO3NgAAhDQJAIAJBBEkNACAM/RMhDiAN/RMhD/0MAAAAAAEAAAACAAAAAwAAACEQIAJBfHEiBSEDA0AgEEEB/asBIgf9GwBBAnRB8O3NgABqIBD9DAMAAAADAAAAAwAAAAMAAAD9tQEiCv0bAEECdEGggIeAAGr9CQIAIAr9GwFBAnRBoICHgABqKgIA/SABIAr9GwJBAnRBoICHgABqKgIA/SACIAr9GwNBAnRBoICHgABqKgIA/SADIA/95QEiEf0MAACAPwAAgD8AAIA/AACAPyAK/QwBAAAAAQAAAAEAAAABAAAAIhL9rgEiCv0bAEECdEGggIeAAGr9CQIAIAr9GwFBAnRBoICHgABqKgIA/SABIAr9GwJBAnRBoICHgABqKgIA/SACIAr9GwNBAnRBoICHgABqKgIA/SADIA795QEiEyAT/eYBIBEgEf3mAf3kAf3jASIKIAr9DAAAAAAAAAAAAAAAAAAAAAD9Qf1SIhT95wEiCv0fADgCACAHIBL9UCIR/RsAQQJ0QfDtzYAAaiATIBT95wEiE/0fADgCACAH/RsBQQJ0QfDtzYAAaiAK/R8BOAIAIBH9GwFBAnRB8O3NgABqIBP9HwE4AgAgB/0bAkECdEHw7c2AAGogCv0fAjgCACAR/RsCQQJ0QfDtzYAAaiAT/R8COAIAIAf9GwNBAnRB8O3NgABqIAr9HwM4AgAgEf0bA0ECdEHw7c2AAGogE/0fAzgCACAQ/QwEAAAABAAAAAQAAAAEAAAA/a4BIRAgA0F8aiIDDQALIAIgBUYNAQsgAiAFayEIIAVBA3RB8O3NgABqIQMgBUEMbEGggIeAAGohBQNAIANBBGogBUEEaioCACAMkyILQwAAgD8gCyALlCAFKgIAIA2TIgsgC5SSkSIAIABDAAAAAFsbIgCVOAIAIAMgCyAAlTgCACADQQhqIQMgBUEMaiEFIAhBf2oiCA0ACwsLjAoPAn8CfQF/DX0BewV9BX8DfQF/AnsCfwF9AX8EfQJ/QQAhAAJAQQAoAtDtzYAAIgFBAUgNAEEAKgLk7M2AACICQwAAAABcQQAqAujszYAAIgNDAAAAAFxyIQRBACoC2OzNgABDzcxMP5QhBUEAKgLs7M2AACEGQQAqAqTtzYAAIQdBACoCoO3NgAAhCEEAKgKE7c2AACEJQQAqAvTszYAAIQpBACoC8OzNgAAhC0EAKgLg7M2AACEMQQAqAtzszYAAIQ1BACoC1OzNgAAhDkMAAIA/QQAqAtDszYAAlSEPQQAqAojtzYAAIhBDZmYGQJQhESAQQ83MbECU/RMhEkEAKgL47M2AACITIBOSIRQgEyATlCEVQQAqAvzszYAAIRZBACoCgO3NgAAhF0ECIRhBACEZQQAhGgNAAkACQCAZQdCAkYAAaioCAEMAAAAAXA0AIABBgICBgABqIABBoICHgABqKgIAOAIAIABBhICBgABqIABBpICHgABqKgIAOAIAIABBiICBgABqIABBqICHgABqKgIAOAIADAELIABBgICBgABqIhsqAgAhEAJAAkAgBA0AIBhBf2ohHCAAQYiAgYAAaioCACEdIABBhICBgABqKgIAIR5DAAAAACEfIBghIAwBCyAAQYSAgYAAav1dAgAiIf0MAACgQAAAwEAAAAAAAAAAAP3mASASIBBDAADgQJQgEZL9IAD95AH9DIP5Ij6D+SI+AAAAAAAAAAD95gEiIiAi/QwAAAA/AAAAPwAAAAAAAAAA/eQB/Wj95QEiIv0MAAAAQQAAAEEAAAAAAAAAAP3mASAi/QwAAIDBAACAwQAAAAAAAAAA/eYBICL94AH95gH95AEiIv0fAEMAAAA/lCAi/R8BlCAi/eAB/QxmZmY+ZmZmPgAAAAAAAAAA/eYB/QxmZkY/ZmZGPwAAAAAAAAAA/eQBIiL9HwCUICL9HwGUQwAAAD+SIA6UIR8gGkECaiEgIBpBAWohHCAh/R8BIR0gIf0fACEeCyAgQQJ0IiNBkICEgABqIiQqAgAhJSAcQQJ0IiZBkICEgABqIhwqAgAhJyAAQZCAhIAAaiIgKgIAISggICAQOAIAIBsgECAfIAKUkiAMIB4gJ5MgDZQiJyAnlCAQICiTIA2UIiggKJSSIB0gJZMgDZQiJSAllJKRIimVQwAAgD8gKSAMXhsiKSAolJIiKjgCACAcIB44AgAgJkGAgIGAAGoiKyAeIB8gA5SSICkgJ5SSIh84AgAgJCAdOAIAICNBgICBgABqIiwgHSAFkiApICWUkiIlOAIAAkACQCAGQwAAAABcDQAgKyoCACEeDAELIBsgKiAQIBWUIBaTIB4gCZSSIB4gE5QgC5MgCJSSICcgFJQgD5SSIA6UkjgCACArIB8gHiAVlCAUICiUIA+UkyAXIBAgE5QgCpIgCJQgECAJlJKSkyAOlJIiHjgCACAsKgIAISULIBsgAEGggIeAAGoqAgAgGyoCACInkyAZQdCAkIAAaioCACIQlCIoICeSOAIAICAgICoCACAoIAeUkjgCACArIBAgJkGggIeAAGoqAgAgHpOUIicgHpI4AgAgHCAcKgIAICcgB5SSOAIAICwgECAjQaCAh4AAaioCACAlk5QiECAlkjgCACAkIBAgB5QgHZI4AgALIBhBA2ohGCAAQQxqIQAgGUEEaiEZIBpBA2ohGiABQX9qIgENAAsLC98hFAJ9BX8CfQR/AXsDfwN7An8BewJ/AnsCfwF7An8CewJ/AXsCfwV7GX1BACoCnO3NgAAhAEEAKgKY7c2AACEBAkBBACgC5O3NgAAiAkEBSA0AQQAoAtTtzYAAIgNB4ABsQdDhmoAAaiEEQQAoAtjtzYAAIQVBACgC4O3NgAAhBkEAKgKU7c2AACEHQQAqApDtzYAAIQhBACgC0O3NgAAhCUEAKALc7c2AACEKIANBAUghC0EAIQwDQAJAIAsNAEHQ4ZqAACEDA0AgA0HQAGr9AAAAIQ0gAy8BAEECdCIOQYiAgYAAaiADQQhqLwEAQQJ0Ig9BgICBgABqIhD9AAIAIhEgDkGAgIGAAGoiDv0AAgAiEv3lASITIBMgA0EKai8BAEECdCIUQYCAgYAAaiIV/QACACIWIANBAmovAQBBAnQiF0GAgIGAAGoiGP0AAgAiGf3lASIa/Q0ICQoLGBkaGwwNDg8cHR4fIANBDGovAQBBAnQiG0GAgIGAAGoiHP0AAgAiHSADQQRqLwEAQQJ0Ih5BgICBgABqIh/9AAIAIiD95QEiISADQQ5qLwEAQQJ0IiJBgICBgABqIiP9AAIAIiQgA0EGai8BAEECdCIlQYCAgYAAaiIm/QACACIn/eUBIij9DQgJCgsYGRobDA0ODxwdHh/9DQABAgMEBQYHEBESExQVFhciKSAp/eYB/QzMvIwrzLyMK8y8jCvMvIwr/eQBIBMgGv0NAAECAxAREhMEBQYHFBUWFyIpICEgKP0NAAECAxAREhMEBQYHFBUWFyIq/Q0AAQIDBAUGBxAREhMUFRYXIisgK/3mAf3kASApICr9DQgJCgsMDQ4PGBkaGxwdHh8iKSAp/eYB/eQB/eMBIikgA0EQav0AAAD95QEiKiADQSBq/QAAACADQTBq/QAAACAq/QwAAAAAAAAAAAAAAAAAAAAA/UT9Uv3mASAp/ecBIiogA0HAAGr9AAAA/eYBIikgKf0NAAECAwABAgMAAQIDAAECA/3mASAS/eQBIhL9WgIAAiAOIBL9WwIAACAPQYiAgYAAaiARIBMgKiAN/eYBIg0gDf0NAAECAwABAgMAAQIDAAECA/3mAf3lASIT/VoCAAIgECAT/VsCAAAgF0GIgIGAAGogGSAaICkgKf0NBAUGBwQFBgcEBQYHBAUGB/3mAf3kASIT/VoCAAIgGCAT/VsCAAAgFEGIgIGAAGogFiAaIA0gDf0NBAUGBwQFBgcEBQYHBAUGB/3mAf3lASIT/VoCAAIgFSAT/VsCAAAgHkGIgIGAAGogICAhICkgKf0NCAkKCwgJCgsICQoLCAkKC/3mAf3kASIT/VoCAAIgHyAT/VsCAAAgG0GIgIGAAGogHSAhIA0gDf0NCAkKCwgJCgsICQoLCAkKC/3mAf3lASIT/VoCAAIgHCAT/VsCAAAgJUGIgIGAAGogJyAoICkgKf0NDA0ODwwNDg8MDQ4PDA0OD/3mAf3kASIp/VoCAAIgJiAp/VsCAAAgIkGIgIGAAGogJCAoIA0gDf0NDA0ODwwNDg8MDQ4PDA0OD/3mAf3lASIp/VoCAAIgIyAp/VsCAAAgA0HgAGoiAyAESQ0ACwsCQCAMQQFxDQACQCAKQQFIIhgNAEEAIRQDQAJAIBRBKGwiA0Hw4c2AAGoqAgBDAAAAAFsNACAJQQFIDQBDAACAPyADQeDhzYAAaioCACADQdThzYAAaioCACIskyItIC2UIANB3OHNgABqKgIAIANB0OHNgABqKgIAIi6TIi8gL5SSIANB5OHNgABqKgIAIjAgA0HY4c2AAGoqAgAiMZMiMiAylJKVIjORIDKLlCE0IANB7OHNgABqKgIAIANB6OHNgABqKgIAIjWTITYgMSAwlyI3QwrXIz2SITggMSAwlkMK16O8kiE5QwAAgD8gMpUhOkHw7c2AACEPQdCAkYAAIQ5BACEDIAkhEANAAkAgA0GIgIGAAGoqAgAiMCA5XQ0AIDAgOF4NACAOKgIAQwAAAABbDQAgA0GEgIGAAGoiFSoCACE7IANBgICBgABqIhcqAgAhPAJAAkAgNEMAAAA/Xw0AIDAgMZMgOpQhPQwBCyA8IC6TIC+UIDAgMZMgMpSSIDsgLJMgLZSSIDOUIT0LIDwgLiA9QwAAgD+WQwAAAACXIj0gL5SSkyI+IA9BBGoqAgAiP5QgOyAsID0gLZSSkyJAIA8qAgAiQZSTIkIgPSA2lCA1kiAwIDeTQwAAAACXIjAgMJRDAYA7w5RDAACAP5KUIjBgDQAgQiAwjF8NACAwIDCUIEIgQpSTkSA+IEGMlCBAID+Uk5IiMEMAAAAAXw0AIBUgMEOPwvU8liIwID+UIj0gO5I4AgAgFyAwIEGUIjAgPJI4AgAgA0GQgISAAGoiFSAVKgIAIDAgAZSSOAIAIANBlICEgABqIhUgFSoCACA9IAGUkjgCAAsgA0EMaiEDIA5BBGohDiAPQQhqIQ8gEEF/aiIQDQALCyAUQQFqIhQgCkcNAAsLAkAgBkEBSCIiDQBBACEQA0ACQAJAIBBBA3QiA0HU682AAGooAgAiDkEBTg0A/Qwoa25OKGtuTihrbk4oa25OIQ39DChrbs4oa27OKGtuzihrbs4hKQwBCyAOQQNsIANB0OvNgABqKAIAQQNsIg5qIQ8gDkECdEGAgIGAAGohA/0MKGtuzihrbs4oa27OKGtuziEp/Qwoa25OKGtuTihrbk4oa25OIQ0DQCApIAP9AAIAIhP96wEhKSANIBP96gEhDSADQQxqIQMgDkEDaiIOIA9IDQALCyAQQRhsIgNBhO7PgABqICn9HwI4AgAgA0GA7s+AAGogKf0fATgCACADQfDtz4AAaiANICn9DQABAgMEBQYHCAkKCxAREhP9CwMAIBBBAWoiECAGRw0ACwsCQCAYDQBBACEVA0ACQCAVQShsIgNB8OHNgABqKgIAQwAAAABcDQAgIg0AIANB6OHNgABqKgIAIjIgA0Hs4c2AAGoqAgAiP5ciOSADQdjhzYAAaioCACJBIANB5OHNgABqKgIAIjiXkiEvIEEgOJYgOZMhLSA5IANB1OHNgABqKgIAIiwgA0Hg4c2AAGoqAgAiPZeSITwgLCA9liA5kyFCIDkgA0HQ4c2AAGoqAgAiLiADQdzhzYAAaioCACI7l5IhMCAuIDuWIDmTITkgPyAykyEzIANB9OHNgABqIR9DAACAPyA9ICyTIj4gPpQgOyAukyJAIECUkiA4IEGTIjEgMZSSlSE6QQAhAwNAAkAgA0EYbCIOQfDtz4AAaioCACAwXg0AIA5B/O3PgABqKgIAIDldDQAgDkH07c+AAGoqAgAgPF4NACAOQYDuz4AAaioCACBCXQ0AIA5B+O3PgABqKgIAIC9eDQAgDkGE7s+AAGoqAgAgLV0NACADQQN0Ig5B1OvNgABqKAIAIg9BAUgNACAPIA5B0OvNgABqKAIAIhRqIRsgFEEMbCEcIBRBAnRB0ICRgABqIRBBACEOA0ACQCAcIA5qIg9BgICBgABqIhcqAgAiOCA5XQ0AIDggMF4NACAPQYSAgYAAaiIYKgIAIj0gQl0NACA9IDxeDQAgD0GIgIGAAGoiHioCACI7IC1dDQAgOyAvXg0AIBAqAgBDAAAAAFsNACA9ID0gLJMgPpQgOCAukyBAlJIgOyBBkyAxlJIgOpRDAACAP5ZDAAAAAJciPyA+lCAskiJDkyI0IDSUIDsgQSA/IDGUkpMiNSA1lJIgOCA/IECUIC6SIkSTIjYgNpSSkSI3ID8gM5QgMpIiP2ANAAJAIB8qAgBDAAAAAFsNACAXID8gN5NDvTeGNSA3IDdDAAAAAFsblSI/IDaUIjYgOJI4AgAgGCA/IDSUIjggPZI4AgAgD0GQgISAAGoiFyAXKgIAIDYgAZSSOAIAIA9BlICEgABqIhcgFyoCACA4IAGUkjgCACAPQZiAhIAAaiIPIA8qAgAgPyA1lCI4IAGUkjgCACAeIDggO5I4AgAMAQsgFyA4ID8gN5NDAAAAP5QiPyBEIAiTIjuUQwAAgD8gOyA7lCBDIAeTIjsgO5SSkSI0IDRDAAAAAFsbIjSVkzgCACAYID0gPyA7lCA0lZM4AgALIA5BDGohDiAQQQRqIRAgFEEBaiIUIBtIDQALCyADQQFqIgMgBkcNAAsLIBVBAWoiFSAKRw0ACwsgBUEBSA0AQeThxIAAIQNB0OG+gAAhDiAFIRUDQAJAIA5BDGooAgBBAnQiD0GEgIGAAGoqAgAgDkEEaigCAEECdCIQQYSAgYAAaioCACIwkyADQXBqKgIAIjmUIjggDkEIaigCAEECdCIUQYiAgYAAaioCACAQQYiAgYAAaioCACI9kyADQWxqKgIAIjuUIjyUIA9BiICBgABqKgIAID2TIDmUIkIgFEGEgIGAAGoqAgAgMJMgO5QiLZSTIi9DAACAPyBCIBRBgICBgABqKgIAIBBBgICBgABqKgIAIj+TIDuUIjuUIA9BgICBgABqKgIAID+TIDmUIjkgPJSTIkEgQZQgOSAtlCA4IDuUkyIsICyUkiAvIC+UkpEiLyAvQwAAAABbGyADKgIAlCIvlSI+IA4oAgAiD0ECdCIQQYCAgYAAaiIUKgIAIkAgPyA5IANBeGoqAgAiLpQgOyADQXRqKgIAIjmUkpKTlCBBIC+VIjsgD0EBakECdCIXQYCAgYAAaiIYKgIAIj8gMCA4IC6UIC0gOZSSkpOUkiAsIC+VIjAgD0ECakECdCIPQYCAgYAAaiIbKgIAIjggPSBCIC6UIDwgOZSSkpOUkiI5IANBfGoqAgAiPWANACAYID0gOZMiOSA7lCA/kjgCACAUIDkgPpQgQJI4AgAgGyA5IDCUIDiSOAIAIBBBkICEgABqIhAgECoCACA5IAGUIjkgPpSSOAIAIBdBkICEgABqIhAgECoCACA5IDuUkjgCACAPQZCAhIAAaiIPIA8qAgAgOSAwlJI4AgALIA5BEGohDiADQRhqIQMgFUF/aiIVDQALCyAMQQFqIgwgAkcNAAsLAkBBACgC0O3NgAAiBkEBSA0AQQghDiAGIQ9BACEDA0ACQCADQdDhmYAAaigCACIQQQBIDQAgDkGAgIGAAGoiFSoCACI9IBBBDGwiEEGIgIGAAGoqAgAgAEPNzEy+IABDzcxMviAQQaiAh4AAaioCACAOQaCAh4AAaioCAJNDZmbmPpQgA0HQgJOAAGoqAgAiOZUiMCAwQ83MTL5dIhAbXSIUGyI4IDggMCAUGyAQGyA5lJMiMF8NACAVID0gPSAwk0MzMzM/lCIwkzgCACAOQZCAhIAAaiIQIBAqAgAgMCABlJM4AgALIA5BDGohDiADQQRqIQMgD0F/aiIPDQALIAZBAUgNAEEAIQNB0KGZgAAhD0GAgIGAACEOA0ACQCADQdCAkYAAaioCAEMAAAAAWw0AAkAgDkEEaiIVKgIAIA8vAQBBDGwiEEGEgIGAAGoiFyoCAJMiMCAwlCAOKgIAIBBBgICBgABqKgIAIjuTIjkgOZSSIA5BCGoiFCoCACI4IBBBiICBgABqIhAqAgCTIj0gPZSSkSI8IANB0ICSgABqKgIAIkJfDQAgDiBCIDyVIjggOZQgO5I4AgAgFSAXKgIAIDggMJSSOAIAIBQgECoCACA4ID2UkiI4OAIACyA4Q6abRDxgDQAgFEGmt5LiAzYCAAsgDkEMaiEOIA9BAmohDyADQQRqIQMgBkF/aiIGDQALCws=";
return { SOLVER };
})();
// ---------------------------------------------------------------- layers.js
const layers_ = (() => {
// What every garment is, and how worn things act on what lies beneath them.
//
// The pieces are cut close to the body, as they lie when something holds them.
// A garment that is sewn looser than that has slack: round the waist her own
// width, which a belt draws in, and the hollow between two places where the
// cloth is carried, which loose cloth bridges. Whatever is worn over it and
// presses takes the slack away near itself. The cloth does not become less, so
// what has no room any more lies in folds.
//
// All heights are those of the pattern (metres above the floor, on the figure
// the clothes were cut on). They are places on the body and not measures: on
// another body the same height is the same place.
const TURN = Math.PI * 2;
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x), soft = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/**
 * layer   what lies over what: a higher number lies further out
 * sewn    pieces that are sewn to each other and give way together: a name in SEWN
 * stiff   0 silk, 1 a board: how far apart folds are and how deep they can be
 * keeps   "width": a flat strip or sheet. It is laid round a wider body and not stretched
 * joins   a hanging sheet that goes on where a piece ends: { sheet: piece }
 * down    an end of the piece that nothing goes on from is sewn down at this height
 * tucked  the upper edge of a hanging sheet lies inside the piece of that layer
 * presses what it does to all that lies beneath:
 *   at     from which height to which, for something that goes round her
 *   line   or a path [[x, y, z], …] on the pattern with a width of its own: { line, closed, wide }
 *   reach  how far beyond its edges the cloth is drawn taut, and where that ends, in metres
 *   deep   how far it sinks in where the cloth already lies close, in metres
 *   firm   0 to 1: how much of the room it takes. Left out it takes all, a coat that only lies over the rest takes some
 * over    the sewn garment it is worn on, if it lies on what hangs loose
 */
const GARMENTS = {
  Underwear: { layer: 0 },
  Blouse: { layer: 1, sewn: "suit", stiff: 0.25 },
  Waistcoat: { layer: 2, sewn: "suit", stiff: 0.45 },
  Skirt: { layer: 3, sewn: "suit", stiff: 0.4, tucked: 2 },
  Apron: { layer: 4, sewn: "suit", stiff: 0.6, keeps: "width", tucked: 2 },
  Bands: { layer: 5, sewn: "suit", stiff: 0.85, keeps: "width", joins: { tail: "band" }, down: 1.1492 },
  Belt: { layer: 8, stiff: 1, over: "suit", presses: { at: [1.152, 1.206], reach: [0.3, 0.36], deep: 0 } },
  Boots: { layer: 1, stiff: 1 },
};
/** by: the piece whose shape shows how it lies. loose: how much of a hollow the cloth bridges when nothing holds it. cloth: how much of it there is cloth for. from, to: between which heights it hangs free, from where it is carried down to where it lies on again. */
const SEWN = { suit: { by: "waistcoat", loose: 0.5, cloth: 0.72, from: 1.292, to: 0.9 } };
/** Small hard things: each moves as one and is never bent. */
const HARD = ["button", "brass", "eyelet"];
/** Trims that go where another piece goes. */
const RIDES = { piping_band: "band" };
// ------------------------------------------------------------------ slack
const AROUND = 48, STEP = 0.0125;
/** Her middle line lies so far ahead of the middle of the pattern, in metres. */
const AXIS = 0.018;
const angle = (x, z) => Math.atan2(x, z - AXIS);
/**
 * The slack of what is sewn together, as a table over the angle round her and the height on the pattern.
 * each(take): calls take(x, y, z on the pattern, x, z on the body, x, z of how far the body under it is drawn in) for points of the outermost layer.
 */
function slackOf(each, { loose, cloth, from, to }) {
  const rows = Math.round((from - to) / STEP) + 1, size = rows * AROUND, far = new Float64Array(size), was = new Float64Array(size), lace = new Float64Array(size), sum = new Float64Array(size);
  each((x, y, z, X, Z, lx, lz) => {
    const v = (y - to) / STEP; if (v < -2 || v > rows + 1) return;
    const u = ((angle(x, z) / TURN + 1) % 1) * AROUND, r = Math.hypot(X, Z - AXIS) || 1e-6, r0 = Math.hypot(x, z - AXIS), give = Math.max(0, -(lx * X + lz * (Z - AXIS)) / r);
    for (let j = Math.max(0, Math.ceil(v - 2)); j <= Math.min(rows - 1, v + 2); j++) for (let i = Math.ceil(u - 2.5); i <= u + 2.5; i++) {
      const w = Math.exp(-((i - u) ** 2) * 0.9 - (j - v) ** 2 * 1.3), k = j * AROUND + ((i + AROUND) % AROUND); far[k] += w * r; was[k] += w * r0; lace[k] += w * give; sum[k] += w;
    }
  });
  for (let k = 0; k < size; k++) if (sum[k] > 1e-4) { far[k] /= sum[k]; was[k] /= sum[k]; lace[k] /= sum[k]; } else far[k] = NaN;
  // A place no point is near takes what is next to it at the same height, or below.
  for (let j = 0; j < rows; j++) for (let i = 0; i < AROUND; i++) { const k = j * AROUND + i; if (far[k] === far[k]) continue; for (let d = 1; d < AROUND / 2; d++) { const a = j * AROUND + ((i + d) % AROUND), b = j * AROUND + ((i - d + AROUND) % AROUND), q = sum[a] > 1e-4 ? a : sum[b] > 1e-4 ? b : -1; if (q >= 0) { far[k] = far[q]; was[k] = was[q]; lace[k] = lace[q]; break; } } if (!(far[k] === far[k])) far[k] = j ? far[k - AROUND] : 0.15; }
  const gap = new Float64Array(size), give = new Float64Array(size), at = new Float64Array(rows);
  for (let i = 0; i < AROUND; i++) {
    for (let j = 0; j < rows; j++) { const end = soft(0, 3, Math.min(j, rows - 1 - j)); at[j] = far[j * AROUND + i] + lace[j * AROUND + i] * end; give[j * AROUND + i] = lace[j * AROUND + i] * end; }
    // The line a thread takes that is carried above and below: it never goes into a hollow.
    const line = []; for (let j = 0; j < rows; j++) { while (line.length > 1) { const [a, b] = line.slice(-2); if ((at[b] - at[a]) * (j - a) > (at[j] - at[a]) * (b - a)) break; line.pop(); } line.push(j); }
    for (let q = 0; q + 1 < line.length; q++) for (let j = line[q]; j <= line[q + 1]; j++) gap[j * AROUND + i] = Math.max(0, at[line[q]] + ((at[line[q + 1]] - at[line[q]]) * (j - line[q])) / (line[q + 1] - line[q]) - at[j]);
  }
  const even = (t) => { for (let n = 0; n < 3; n++) { const o = t.slice(); for (let j = 0; j < rows; j++) for (let i = 0; i < AROUND; i++) { const k = j * AROUND, v = (q, c) => o[q * AROUND + ((c + AROUND) % AROUND)]; t[k + i] = (4 * o[k + i] + 2 * (v(j, i - 1) + v(j, i + 1)) + (j ? o[k + i - AROUND] : o[k + i]) + (j < rows - 1 ? o[k + i + AROUND] : o[k + i])) / 10; } } for (let i = 0; i < AROUND; i++) t[(rows - 1) * AROUND + i] = t[i] = 0; };
  even(gap); even(give);
  const read = (t, a, y) => { const v = (y - to) / STEP; if (v <= 0 || v >= rows - 1) return 0; const u = ((a / TURN + 2) % 1) * AROUND, i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, i1 = (i + 1) % AROUND, k = j * AROUND, i0 = i % AROUND; return (t[k + i0] * (1 - f) + t[k + i1] * f) * (1 - g) + (t[k + AROUND + i0] * (1 - f) + t[k + AROUND + i1] * f) * g; };
  // What is not on her trunk, a sleeve for one, has nothing to do with it.
  const on = (a, y, r) => (r === undefined ? 1 : 1 - soft(0.03, 0.06, r - read(far, a, clamp(y, to + 0.001, from - STEP - 0.001))));
  return {
    on,
    /** How much farther out a place on the pattern is than the cloth there, in metres. */
    above(x, y, z) { return y > to && y < from - STEP ? Math.max(0, Math.hypot(x, z - AXIS) - read(was, angle(x, z), y)) : 0; },
    /** How far the cloth stands off further than it was cut, in metres, with nothing round it. Loose cloth does not hang like a pipe: a few wide waves go round. */
    room(a, y) { const g = read(gap, a, y); return read(give, a, y) + g * loose * (1 + 0.16 * Math.cos(a * 7 + 1.3 * Math.sin(a * 2 + 0.6) + 0.4)); },
    /** How far it would if all the cloth there is were spread out. */
    full(a, y) { return read(give, a, y) + read(gap, a, y) * cloth; },
  };
}
// ------------------------------------------------------------- what presses
/** One worn thing, ready to be asked about places on the pattern. slack: of what it is worn on. */
function pressOf({ at, line, closed, wide, reach, deep = 0, firm = 1 }, layer, slack) {
  if (at) { // goes round her
    const [lo, hi] = at; return { layer, deep, ring: true, ask(x, y, z, o) { const d = Math.max(lo - y, y - hi, 0); o.hold = firm * (1 - soft(reach[0], reach[1], d)); if (o.hold <= 0) return false; const a = angle(x, z); o.along = Math.abs(a) * 0.12; o.side = d; o.room = 0; o.nx = Math.sin(a); o.ny = 0; o.nz = Math.cos(a); return true; } };
  }
  const n = line.length, P = line, way = P.map((_, i) => { const a = P[closed ? (i + n - 1) % n : Math.max(0, i - 1)], b = P[closed ? (i + 1) % n : Math.min(n - 1, i + 1)], d = [0, 1, 2].map((k) => b[k] - a[k]), l = Math.hypot(...d) || 1; return d.map((v) => v / l); }), run = [0]; for (let i = 1; i < n; i++) run.push(run[i - 1] + Math.hypot(...[0, 1, 2].map((k) => P[i][k] - P[i - 1][k])));
  const whole = run[n - 1] + (closed ? Math.hypot(...[0, 1, 2].map((k) => P[0][k] - P[n - 1][k])) : 0), end = wide / 2 + reach[1], rise = P.map((p) => (slack ? slack.above(...p) : 0));
  return { layer, deep, ask(x, y, z, o) {
    let best = (end + 0.05) ** 2, k = -1; for (let i = 0; i < n; i++) { const d = (P[i][0] - x) ** 2 + (P[i][1] - y) ** 2 + (P[i][2] - z) ** 2; if (d < best) { best = d; k = i; } } if (k < 0) return false;
    const t = way[k], q = [x - P[k][0], y - P[k][1], z - P[k][2]], s = q[0] * t[0] + q[1] * t[1] + q[2] * t[2], c = [P[k][0], 0, P[k][2] - AXIS], up = [-t[1] * t[0], 1 - t[1] * t[1], -t[1] * t[2]];
    // Out of her: away from her middle line, at right angles to the strap. Over the shoulder that is upward.
    const l0 = Math.hypot(c[0], c[2]) || 1, top = clamp((y - 1.4) / 0.08), w = [c[0] / l0 * (1 - top) + up[0] * top, up[1] * top, c[2] / l0 * (1 - top) + up[2] * top], e = w[0] * t[0] + w[1] * t[1] + w[2] * t[2]; for (let j = 0; j < 3; j++) w[j] -= t[j] * e; const l = Math.hypot(...w) || 1; for (let j = 0; j < 3; j++) w[j] /= l;
    const b = [t[1] * w[2] - t[2] * w[1], t[2] * w[0] - t[0] * w[2], t[0] * w[1] - t[1] * w[0]], across = Math.abs(q[0] * b[0] + q[1] * b[1] + q[2] * b[2]), past = closed ? 0 : Math.max(0, Math.abs(s) - 0.02) * (k === 0 || k === n - 1 ? 1 : 0), d = Math.hypot(Math.max(0, across - wide / 2), past);
    o.hold = firm * (1 - soft(reach[0], reach[1], d)); if (o.hold <= 0) return false; const along = run[k] + s; o.along = closed ? Math.min(along, whole - along) : along; o.side = d; { const i = closed ? (k + (s > 0 ? 1 : n - 1)) % n : clamp(k + (s > 0 ? 1 : -1), 0, n - 1), l = Math.hypot(P[i][0] - P[k][0], P[i][1] - P[k][1], P[i][2] - P[k][2]) || 1; o.room = rise[k] + (rise[i] - rise[k]) * clamp(Math.abs(s) / l); } o.nx = w[0]; o.ny = w[1]; o.nz = w[2]; return true;
  } };
}
const FOLD = 0.026, o = { hold: 0, along: 0, side: 0, room: 0, nx: 0, ny: 0, nz: 0 };
/**
 * Where one point of the cloth is, for all that is worn over it. x, y, z: on the pattern. r: its distance from the middle line on the body.
 * presses: only what acts on this garment.
 * Gives { out: outward from the middle line, x, y, z: pressed in, along, fold: where on the pressing thing it is and how deep the folds are }. along is below -1 on a strap, which has no left and right.
 */
function laid(to, x, y, z, r, garment, slack, presses) {
  const a = angle(x, z), on = slack ? slack.on(a, y, r) : 0, room = on && slack.room(a, y) * on, all = on && slack.full(a, y) * on; let out = room, along = Math.abs(a) * 0.12, most = 0, px = 0, py = 0, pz = 0, dent = 0, own = 0;
  for (const p of presses) {
    if (!p.ask(x, y, z, o)) continue;
    // A strap that is taut goes straight over a hollow, and the cloth comes in no further than to it.
    out += (Math.min(out, o.room) - out) * o.hold; const deep = p.deep * o.hold * (1 - soft(0, 0.004, o.room));
    if (deep) { px -= o.nx * deep; py -= o.ny * deep; pz -= o.nz * deep; dent = Math.max(dent, deep * soft(-0.001, 0.006, o.side)); }
    if (!p.ring) { if (o.hold > most) { most = o.hold; if (most > 0.15) along = -1 - o.along; } own = Math.max(own, o.hold); }
  }
  // The length that has no room, as waves of one width: how deep they have to be. Near a strap they stand across it, and between those and the others the cloth is smooth.
  const k = Math.sqrt(Math.max(0, ((r + Math.max(all, out)) / (r + out)) ** 2 - 1)), turn = own > 0.15 ? soft(0.15, 0.5, own) : 1 - soft(0, 0.15, own);
  to.out = out; to.x = px; to.y = py; to.z = pz; to.along = along;
  to.fold = (1 - garment.stiff) * Math.min(0.0042, 0.62 * k * (FOLD / Math.PI) + dent * 0.5) * turn;
  return to;
}
/** How much of a place nobody sees, 0 to 1, because something that goes round her lies right on it. */
function hidden(x, y, z, presses) { let most = 0; for (const p of presses) if (p.ring && p.ask(x, y, z, o)) most = Math.max(most, soft(0.35, 1, o.hold) * (1 - soft(0, 0.012, o.side))); return most; }
// -------------------------------------------------------- layers of live cloth
/** The layers a point may lie on: the one right beneath it, and every other that is near enough to touch. */
const NEAR = 0.018;
const beneath = (nets, m) => nets.filter((q) => q.layer < m.layer).sort((p, q) => q.layer - p.layer);
return { AXIS, GARMENTS, HARD, NEAR, RIDES, SEWN, angle, beneath, clamp, hidden, laid, pressOf, slackOf, soft };
})();
// ---------------------------------------------------------------- cloth.js
const cloth_ = (() => {
// Live cloth. Each hanging layer is a net of points that knows how far its
// threads reach. Points fall, are held at the waist, keep off the legs and the
// hands, lie on the layer beneath, and give way to a touch.
const { SOLVER } = solver_;
const { beneath, NEAR } = layers_;
const len = Math.hypot;
/** The part that is done thousands of times, as WebAssembly. Without it the same is done here, more slowly. */
async function engine() {
  try {
    const bytes = Uint8Array.from(atob(SOLVER), (c) => c.charCodeAt(0)), { instance } = await WebAssembly.instantiate(bytes, {}), e = instance.exports, room = e.memory.buffer;
    const F = (k, n) => new Float32Array(room, e.at(k), n);
    return { ...e, F, U8: (k, n) => new Uint8Array(room, e.at(k), n), U16: (k, n) => new Uint16Array(room, e.at(k), n), I32: (k, n) => new Int32Array(room, e.at(k), n) };
  } catch { return null; }
}
function createCloth(nets, rest, bone, weight, E = null) {
  const n = rest.length / 3, base = rest; if (n > 4090) E = null;
  const F = (k, m) => (E ? E.F(k, m) : new Float32Array(m)), X0 = F(4, n * 3), goal = F(2, n * 3), p = F(0, n * 3), was = F(1, n * 3), next = F(3, n * 3), mass = F(6, n), reach = F(7, n), down = F(8, n), tug = F(5, n), away = F(21, n * 2), top = E ? E.U16(12, n) : new Uint16Array(n), over = E ? E.I32(13, n) : new Int32Array(n), pull = new Float32Array(n), normal0 = new Float32Array(n * 3);
  for (const a of [X0, p, was]) a.set(rest); over.fill(-1); if (E) { E.F(9, n * 4).set(weight); E.U8(11, n * 4).set(bone); }
  const place = E && E.F(10, 1056), how = E && E.F(19, 32), many_ = E && E.I32(20, 8), arms = E && E.F(17, 32 * 10);
  let I = [], J = [], kind = [];
  for (const m of nets) {
    const at = (r, c) => m.first + r * m.cols + (m.closed ? (c + m.cols) % m.cols : c);
    for (let r = 0; r < m.rows; r++) {
      for (let c = 0; c < m.cols; c++) { const i = at(r, c), t = r / (m.rows - 1); mass[i] = r === 0 ? 0 : 1; pull[i] = r === 0 ? 1 : 0.012 + 0.22 * Math.exp(-t * 9) + (m.layer < 2 ? 0.004 : 0); top[i] = at(0, c); }
      if (!r) continue;
      // Row after row from the waist down, and within a row so that threads which follow each other share no point: the processor then works on several at once.
      const tie = (a, b, q) => { I.push(a); J.push(b); kind.push(q); }, most = (k) => (m.closed ? m.cols : m.cols - k), every = (k, f) => { for (let s = 0; s < k * 2; s++) for (let c = 0; c < most(k); c++) if (c % (k * 2) === s) f(c); };
      for (let c = 0; c < m.cols; c++) tie(at(r - 1, c), at(r, c), 0);
      every(1, (c) => tie(at(r, c), at(r, c + 1), 1));
      for (let c = 0; c < most(1); c++) tie(at(r - 1, c), at(r, c + 1), 2);
      for (let c = 0; c < most(1); c++) tie(at(r - 1, c + 1), at(r, c), 2);
      if (r > 1) for (let c = 0; c < m.cols; c++) tie(at(r - 2, c), at(r, c), 3);
      every(2, (c) => tie(at(r, c), at(r, c + 2), 4));
    }
  }
  if (E) { many_[0] = n; many_[4] = nets.length; nets.forEach((m, k) => E.I32(18, 32).set([m.first, m.rows * m.cols], k * 2)); }
  I = Uint16Array.from(I); J = Uint16Array.from(J); kind = Uint8Array.from(kind);
  const L = new Float32Array(I.length), STIFF = [1, 0.75, 0.18, 0.25, 0.12], SOFT = [1, 0.35, 0.12, 0.25, 0.12]; // stretching, pressing together
  // ---- which points lie on which layer. Worked out without making anything new, as it is done in every picture while the cut changes.
  const pairs = []; for (const a of nets) for (const b of beneath(nets, a)) pairs.push({ a, b, near: new Int32Array(a.rows * a.cols).fill(-1) }); // the nearest layer first
  const some = new Uint8Array(n), LI = E ? E.I32(15, 6144 * 4) : new Int32Array(6144 * 4), LF = E ? E.F(16, 6144 * 6) : new Float32Array(6144 * 6); let lies = 0;
  const apart = (i, j) => { const x = X0[i * 3] - X0[j * 3], y = X0[i * 3 + 1] - X0[j * 3 + 1], z = X0[i * 3 + 2] - X0[j * 3 + 2]; return x * x + y * y + z * z; };
  function layers() {
    lies = 0; some.fill(0);
    for (const { a, b, near } of pairs) for (let i = a.first + a.cols, end = a.first + a.rows * a.cols; i < end && lies < 6144; i++) {
      let k = near[i - a.first], best;
      if (k < 0) { best = 1e9; for (let j = b.first; j < b.first + b.rows * b.cols; j++) { const d = apart(i, j); if (d < best) { best = d; k = j; } } }
      else { best = apart(i, k); for (let on = true; on; ) { // the nearest when the cut was another: on to the next as long as that is nearer
        on = false; const c = (k - b.first) % b.cols, r = ((k - b.first) / b.cols) | 0;
        for (let dr = -1; dr < 2; dr++) for (let dc = -1; dc < 2; dc++) { const r_ = r + dr, c_ = b.closed ? (c + dc + b.cols) % b.cols : c + dc; if (r_ < 0 || r_ >= b.rows || c_ < 0 || c_ >= b.cols) continue; const j = b.first + r_ * b.cols + c_, d = apart(i, j); if (d < best - 1e-12) { best = d; k = j; on = true; } }
      } }
      near[i - a.first] = k;
      const c = (k - b.first) % b.cols, r = ((k - b.first) / b.cols) | 0, r1 = r === b.rows - 1 ? r - 1 : r + 1, c1 = b.closed ? (c + 1) % b.cols : c === b.cols - 1 ? c - 1 : c + 1, K = k * 3, C = (b.first + r * b.cols + c1) * 3, R = (b.first + r1 * b.cols + c) * 3, sr = r1 > r ? 1 : -1, sc = b.closed || c1 > c ? 1 : -1, x = X0[K], y = X0[K + 1], z = X0[K + 2],
        ex = (X0[C] - x) * sc, ey = (X0[C + 1] - y) * sc, ez = (X0[C + 2] - z) * sc, fx = (X0[R] - x) * sr, fy = (X0[R + 1] - y) * sr, fz = (X0[R + 2] - z) * sr, ox = fy * ez - fz * ey, oy = fz * ex - fx * ez, oz = fx * ey - fy * ex, l = Math.sqrt(ox * ox + oy * oy + oz * oz) || 1,
        dx = X0[i * 3] - x, dy = X0[i * 3 + 1] - y, dz = X0[i * 3 + 2] - z, h = Math.abs(dx * ox + dy * oy + dz * oz) / l, u = (dx * ex + dy * ey + dz * ez) / (ex * ex + ey * ey + ez * ez), v = (dx * fx + dy * fy + dz * fz) / (fx * fx + fy * fy + fz * fz);
      if (Math.abs(u) > 1.05 || Math.abs(v) > 1.05 || (some[i] && h > NEAR)) continue; // hangs past its edge, or there is another in between and this one is too far to touch
      some[i] = 1; const q = lies * 4, w = lies++ * 6; LI[q] = i * 3; LI[q + 1] = K; LI[q + 2] = C; LI[q + 3] = R; LF[w] = sc; LF[w + 1] = sr; LF[w + 2] = u; LF[w + 3] = v; LF[w + 4] = Math.max(0.003, h * 0.8); LF[w + 5] = ox * x + oz * (z - 0.018) > 0 ? 1 : -1;
    }
    if (E) many_[2] = lies;
  }
  // What a thread needs in every round, laid out in order: two places, its length, how hard it holds when long and when short.
  const slot = new Int32Array(E ? I.length : 0); let TI = new Uint16Array(0), TL = new Float32Array(0), HI = new Uint16Array(0), HL = new Float32Array(0);
  function lay() {
    if (E) { // in fours that share no point, a run of one kind at a time; what is missing at its end holds on to nothing
      const at4 = E.at(14), room = E.memory.buffer; let f = 0;
      for (let k = 0; k < I.length; ) {
        const seen = new Set(), four = []; while (k < I.length && four.length < 4 && !seen.has(I[k]) && !seen.has(J[k])) { seen.add(I[k]); seen.add(J[k]); four.push(k++); }
        const ij = new Uint16Array(room, at4 + f * 96, 8).fill(n * 3), v = new Float32Array(room, at4 + f * 96 + 16, 20).fill(0); f++;
        four.forEach((t, c) => { const a = mass[I[t]], b = mass[J[t]], w = a + b || 1; ij[c] = I[t] * 3; ij[4 + c] = J[t] * 3; v[c] = L[t]; slot[t] = (at4 + (f - 1) * 96 + 16) / 4 + c; v[4 + c] = STIFF[kind[t]]; v[8 + c] = SOFT[kind[t]]; v[12 + c] = a / w; v[16 + c] = b / w; });
      }
      many_[1] = f; return;
    }
    const ti = [], tl = [], hi = [], hl = [];
    for (let k = 0; k < I.length; k++) { const a = mass[I[k]], b = mass[J[k]], q = kind[k]; if (a && b) { ti.push(I[k] * 3, J[k] * 3); tl.push(L[k], STIFF[q] * 0.5, SOFT[q] * 0.5); } else if (a || b) { hi.push((a ? J : I)[k] * 3, (a ? I : J)[k] * 3); hl.push(L[k], STIFF[q], SOFT[q]); } }
    TI = Uint16Array.from(ti); TL = Float32Array.from(tl); HI = Uint16Array.from(hi); HL = Float32Array.from(hl);
  }
  function measure() { for (let k = 0; k < I.length; k++) { const i = I[k] * 3, j = J[k] * 3; L[k] = len(X0[i] - X0[j], X0[i + 1] - X0[j + 1], X0[i + 2] - X0[j + 2]); } for (const m of nets) for (let c = 0; c < m.cols; c++) for (let r = 1, s = 0; r < m.rows; r++) { const i = m.first + r * m.cols + c, j = i - m.cols; s += len(X0[i * 3] - X0[j * 3], X0[i * 3 + 1] - X0[j * 3 + 1], X0[i * 3 + 2] - X0[j * 3 + 2]); reach[i] = s * 1.004; over[i] = j; down[i] = len(X0[i * 3] - X0[j * 3], X0[i * 3 + 1] - X0[j * 3 + 1], X0[i * 3 + 2] - X0[j * 3 + 2]); } }
  /** Cut to a body: how far every point of the pattern moves. */
  function fit(shift) { for (let i = 0; i < n * 3; i++) X0[i] = base[i] + (shift ? shift[i] : 0); measure(); lay(); layers(); fresh = true; }
  /**
   * From one cut to another while it is worn. Nothing starts anew: each point lies at once on what it will lie on in the
   * end, but as near to it as it is now, and from there it comes to its own distance; what it lay on lets go of it in
   * the same time. Then turn(x), x from 0 to 1.
   */
  let way = null; const all = E && new Float32Array(E.memory.buffer);
  /** How far a point is from the layer that a tie holds it on. */
  function height(q) {
    const i = LI[q * 4], k = LI[q * 4 + 1], c = LI[q * 4 + 2], r = LI[q * 4 + 3], f = q * 6, sc = LF[f], sr = LF[f + 1], u = LF[f + 2], v = LF[f + 3], ex = (p[c] - p[k]) * sc, ey = (p[c + 1] - p[k + 1]) * sc, ez = (p[c + 2] - p[k + 2]) * sc, fx = (p[r] - p[k]) * sr, fy = (p[r + 1] - p[k + 1]) * sr, fz = (p[r + 2] - p[k + 2]) * sr, ox = fy * ez - fz * ey, oy = fz * ex - fx * ez, oz = fx * ey - fy * ex, l = (Math.sqrt(ox * ox + oy * oy + oz * oz) || 1) * LF[f + 5];
    return ((p[i] - p[k] - ex * u - fx * v) * ox + (p[i + 1] - p[k + 1] - ey * u - fy * v) * oy + (p[i + 2] - p[k + 2] - ez * u - fz * v) * oz) / l;
  }
  function toward(from, to) {
    const old = []; for (let q = 0; q < lies; q++) if (height(q) < LF[q * 6 + 4] + 0.0015) old.push([LI.slice(q * 4, q * 4 + 4), LF.slice(q * 6, q * 6 + 6)]);
    for (let i = 0; i < n * 3; i++) X0[i] = base[i] + to[i]; layers(); const own = lies; for (const [i, f] of old) if (lies < 6144) { LI.set(i, lies * 4); LF.set(f, lies++ * 6); } if (E) many_[2] = lies;
    const gaps = new Float32Array(lies * 2); for (let q = 0; q < lies; q++) { const g = LF[q * 6 + 4]; gaps[q * 2] = q < own ? Math.min(height(q), g) : g; gaps[q * 2 + 1] = q < own ? g : g - 0.03; }
    way = { from, to, gaps, own }; turn(0);
  }
  function turn(x) {
    const { from, to, gaps, own } = way; for (let i = 0; i < n * 3; i++) X0[i] = base[i] + from[i] + (to[i] - from[i]) * x; measure(); if (E) for (let k = 0; k < L.length; k++) all[slot[k]] = L[k]; else lay();
    for (let q = 0; q < lies; q++) LF[q * 6 + 4] = gaps[q * 2] + (gaps[q * 2 + 1] - gaps[q * 2]) * x; if (x === 1) { lies = own; if (E) many_[2] = lies; }
  }
  let fresh = true, time = 0, before = null;
  function aim(M) { // where the bones alone would carry every point
    if (E) { place.set(M); E.aim(); return; }
    for (let i = 0; i < n; i++) { let x = 0, y = 0, z = 0; const a = X0[i * 3], b = X0[i * 3 + 1], c = X0[i * 3 + 2];
      for (let k = 0; k < 4; k++) { const w = weight[i * 4 + k]; if (!w) continue; const m = bone[i * 4 + k] * 12; x += w * (M[m] * a + M[m + 1] * b + M[m + 2] * c + M[m + 3]); y += w * (M[m + 4] * a + M[m + 5] * b + M[m + 6] * c + M[m + 7]); z += w * (M[m + 8] * a + M[m + 9] * b + M[m + 10] * c + M[m + 11]); }
      next[i * 3] = x; next[i * 3 + 1] = y; next[i * 3 + 2] = z; }
  }
  function outward(m) { // which way is out, for every point
    for (let i = 0; i < n; i++) { const x = goal[i * 3] - m[0], y = goal[i * 3 + 1] - m[1], l = Math.sqrt(x * x + y * y) || 1; away[i * 2] = x / l; away[i * 2 + 1] = y / l; } }
  // Steps are H long, so nothing depends on how many pictures there are in a
  // second. The last one ends a little after the picture, and the picture shows
  // the moment between the last two. When pictures come late the steps grow
  // longer, and in the end the cloth falls behind: late pictures must not make
  // the next one later.
  const H = 1 / 120, MOST = E ? 5 : 3, SLOW = 1 / 60, DEAD = 0.92, AIR = 0.7, STEEP = 0.34,
    // Heavy wool. DAMP: speed kept in a step. SHAPE: how hard it keeps the shape it was cut in, CREEP: how much of that is slow giving
    // way and not a spring. LATE: seconds until her own speed has reached it, THROW: how much a start or a stop throws it, FULL: turns
    // faster than this, in radians a second, lift it no further.
    DAMP = 0.965, SHAPE = 1.6, CREEP = 0.93, LATE = 0.13, THROW = 0.82, FULL = 2.6, e_ = [0, 0, 0], f_ = [0, 0, 0], o_ = [0, 0, 0];
  // How she herself moves, in her own directions: metres and radians a second, and how fast that changes.
  const ride = { vx: 0, vy: 0, w: 0, ax: 0, ay: 0, aw: 0 };
  /** Every point's goal goes on by a share of what is left. */
  function lead(s, m) { if (E) { how[16] = m[0]; how[17] = m[1]; E.lead(s); return; } for (let i = 0; i < n * 3; i++) goal[i] += (next[i] - goal[i]) * s; outward(m); }
  let H0 = H; const box = nets.map(() => new Float32Array(6)); let tugOf = "";
  function sub(limbs, o, h = H) {
    const hh = h * h, part = h / H, g = -9.81 * hh, damp = Math.pow(DAMP, part) * (h / H0), FAST = 3.2 * h, wx = o.wind[0], wy = o.wind[1], loose = o.loose ?? 1, { vx: RX, vy: RY } = ride, W = Math.max(-FULL, Math.min(FULL, ride.w)), AX = ride.ax * THROW, AY = ride.ay * THROW, AW = ride.aw * THROW, turning = W || AW || RX || RY || AX || AY;
    H0 = h;
    { const key = part.toFixed(4) + loose; if (key !== tugOf) { tugOf = key; for (let i = 0; i < n; i++) tug[i] = 1 - Math.pow(1 - pull[i] * (pull[i] < 0.5 ? loose * SHAPE : 1), part); } }
    if (E) {
      how.set([h, hh, g, damp, FAST, wx, wy, turning ? 1 : 0, RX, RY, W, AX, AY, AW, time, 0, o.middle[0], o.middle[1], DEAD, STEEP, AIR, CREEP]); many_[5] = o.rounds || 4; many_[3] = limbs.length;
      limbs.forEach(([a, b, ra, rb, leg], k) => { const q = k * 10; arms[q] = a[0]; arms[q + 1] = a[1]; arms[q + 2] = a[2]; arms[q + 3] = b[0]; arms[q + 4] = b[1]; arms[q + 5] = b[2]; arms[q + 6] = ra; arms[q + 7] = rb; arms[q + 8] = leg ? 1 : 0; arms[q + 9] = a.out ? 1 : 0; });
      E.move();
    } else for (let i = 0; i < n; i++) {
      const k = i * 3; if (!mass[i]) { p[k] = goal[k]; p[k + 1] = goal[k + 1]; p[k + 2] = goal[k + 2]; continue; }
      const gust = wx || wy ? (0.5 + 0.5 * Math.sin(time * 2.1 + p[k] * 7 + p[k + 1] * 5) * Math.sin(time * 3.7 + p[k + 2] * 6)) * hh : 0;
      const vx = (p[k] - was[k]) * damp, vy = (p[k + 1] - was[k + 1]) * damp, vz = (p[k + 2] - was[k + 2]) * damp; was[k] = p[k]; was[k + 1] = p[k + 1]; was[k + 2] = p[k + 2];
      const v_ = Math.sqrt(vx * vx + vy * vy + vz * vz), lag = v_ > FAST ? FAST / v_ : 1; p[k] += vx * lag + wx * gust; p[k + 1] += vy * lag + wy * gust; p[k + 2] += vz * lag + g * 0.8;
      if (turning) { // the cloth would rather stay where it is in the world: it lags, flares out and swings past
        const x = was[k], y = was[k + 1], ux = vx / h, uy = vy / h; // air holds it back as well
        p[k] += (W * W * x + AW * y + 2 * W * uy - AX - AIR * (RX - W * y)) * hh; p[k + 1] += (W * W * y - AW * x - 2 * W * ux - AY - AIR * (RY + W * x)) * hh;
      }
      const s = tug[i], dx = (goal[k] - p[k]) * s, dy = (goal[k + 1] - p[k + 1]) * s, dz = (goal[k + 2] - p[k + 2]) * s; // back into shape, without the rebound of a spring
      p[k] += dx; p[k + 1] += dy; p[k + 2] += dz; was[k] += dx * CREEP; was[k + 1] += dy * CREEP; was[k + 2] += dz * CREEP;
    }
    if (o.touch) { const t = o.touch, a = t.from, d = t.way, r = t.radius; // a finger along a line of sight
      for (let i = 0; i < n; i++) { if (!mass[i]) continue; const k = i * 3, x = p[k] - a[0], y = p[k + 1] - a[1], z = p[k + 2] - a[2], s = x * d[0] + y * d[1] + z * d[2], ux = x - s * d[0], uy = y - s * d[1], uz = z - s * d[2], q = len(ux, uy, uz); if (q > r * 2.5 || (t.depth && s > t.depth + 0.12)) continue; const w = Math.exp(-(q * q) / (r * r)); p[k] += t.push[0] * w; p[k + 1] += t.push[1] * w; p[k + 2] += t.push[2] * w; } }
    if (E) E.solve(); else plainly(limbs, o);
    time += h;
  }
  /** solve() of solver.c, for a browser that cannot run it. */
  function plainly(limbs, o) {
    for (let it = 0, all = o.rounds || 4; it < all; it++) {
      for (let k = 0, q = 0, m = HI.length; k < m; k += 2, q += 3) { // from a held point
        const i = HI[k], j = HI[k + 1], x = p[j] - p[i], y = p[j + 1] - p[i + 1], z = p[j + 2] - p[i + 2], l = Math.sqrt(x * x + y * y + z * z) || 1e-6, d = l - HL[q], s = ((d > 0 ? HL[q + 1] : HL[q + 2]) * d) / l; p[j] -= x * s; p[j + 1] -= y * s; p[j + 2] -= z * s;
      }
      for (let k = 0, q = 0, m = TI.length; k < m; k += 2, q += 3) {
        const i = TI[k], j = TI[k + 1], ax = p[i], ay = p[i + 1], az = p[i + 2], bx = p[j], by = p[j + 1], bz = p[j + 2], x = bx - ax, y = by - ay, z = bz - az, l = Math.sqrt(x * x + y * y + z * z) || 1e-6, d = l - TL[q], s = ((d > 0 ? TL[q + 1] : TL[q + 2]) * d) / l, sx = x * s, sy = y * s, sz = z * s;
        p[i] = ax + sx; p[i + 1] = ay + sy; p[i + 2] = az + sz; p[j] = bx - sx; p[j + 1] = by - sy; p[j + 2] = bz - sz;
      }
      if (it % 2) continue;
      for (const [a, b, ra, rb, long] of limbs) if (long) { // thighs and shins: every point stays on its own side of them, however fast they pass
        const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], q = 1 / (dx * dx + dy * dy + dz * dz), steep = Math.abs(dz) * Math.sqrt(q) > 0.5, z0 = Math.min(a[2], b[2]) - 0.02, end = Math.max(a[2], b[2]), z1 = end + 0.04; // and round at the upper end
        for (let i = 0; i < n; i++) { const k = i * 3, pz = p[k + 2]; if (pz < z0 || pz > z1 || !mass[i]) continue;
          const px = p[k], py = p[k + 1], t = Math.max(0, Math.min(1, steep ? (pz - a[2]) / dz : ((px - a[0]) * dx + (py - a[1]) * dy + (pz - a[2]) * dz) * q)), e = Math.max(0, pz - end) * 25, r = (ra + (rb - ra) * t) * (1 - 0.3 * e * e), x = px - a[0] - dx * t, y = py - a[1] - dy * t, ox = away[i * 2], oy = away[i * 2 + 1], side = x * oy - y * ox; if (side >= r || side <= -r) continue;
          const s = Math.sqrt(r * r - side * side) - x * ox - y * oy; if (s <= 0) continue; const m = Math.min(s, 0.03); p[k] += ox * m; p[k + 1] += oy * m; was[k] += ox * m * DEAD; was[k + 1] += oy * m * DEAD; } }
      for (let q = 0; q < nets.length; q++) { const m = nets[q], c = box[q]; c[0] = c[1] = c[2] = 1e9; c[3] = c[4] = c[5] = -1e9; for (let k = m.first * 3, e = (m.first + m.rows * m.cols) * 3; k < e; k += 3) { const x = p[k], y = p[k + 1], z = p[k + 2]; if (x < c[0]) c[0] = x; if (x > c[3]) c[3] = x; if (y < c[1]) c[1] = y; if (y > c[4]) c[4] = y; if (z < c[2]) c[2] = z; if (z > c[5]) c[5] = z; } }
      for (const [a, b, ra, rb, long] of limbs) if (!long) { // feet, arms, hands
        const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], q = 1 / (dx * dx + dy * dy + dz * dz), big = Math.max(ra, rb), x0 = Math.min(a[0], b[0]) - big, x1 = Math.max(a[0], b[0]) + big, y0 = Math.min(a[1], b[1]) - big, y1 = Math.max(a[1], b[1]) + big, z0 = Math.min(a[2], b[2]) - big, z1 = Math.max(a[2], b[2]) + big, sure = a.out;
        for (let w = 0; w < nets.length; w++) { const c = box[w], net = nets[w]; if (c[0] > x1 || c[3] < x0 || c[1] > y1 || c[4] < y0 || c[2] > z1 || c[5] < z0) continue;
        for (let i = net.first, e = net.first + net.rows * net.cols; i < e; i++) { const k = i * 3, px = p[k], py = p[k + 1], pz = p[k + 2]; if (px < x0 || px > x1 || py < y0 || py > y1 || pz < z0 || pz > z1 || !mass[i]) continue;
          const t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy + (pz - a[2]) * dz) * q)), r = ra + (rb - ra) * t, cx = a[0] + dx * t, cy = a[1] + dy * t, cz = a[2] + dz * t; const ux = px - cx, uy = py - cy, uz = pz - cz, l = Math.sqrt(ux * ux + uy * uy + uz * uz); if (l >= r) continue;
          if (sure) { const s = (r - l) / (l || 1e-6); p[k] += ux * s; p[k + 1] += uy * s; p[k + 2] += uz * s; was[k] += ux * s * DEAD; was[k + 1] += uy * s * DEAD; was[k + 2] += uz * s * DEAD; } // legs: out of the leg, without being thrown
          else { const m = o.middle, hx = cx - m[0], hy = cy - m[1], h = len(hx, hy) || 1, s = (r - l) * 0.5; p[k] -= (hx / h) * s; p[k + 1] -= (hy / h) * s; } } } } // hands press the cloth in
      for (let q = 0; q < lies; q++) { // each layer stays on the one beneath
        const i = LI[q * 4], k = LI[q * 4 + 1], c = LI[q * 4 + 2], r = LI[q * 4 + 3], sc = LF[q * 6], sr = LF[q * 6 + 1], u = LF[q * 6 + 2], v = LF[q * 6 + 3], gap = LF[q * 6 + 4], way = LF[q * 6 + 5], kx = p[k], ky = p[k + 1], kz = p[k + 2];
        const ex = (p[c] - kx) * sc, ey = (p[c + 1] - ky) * sc, ez = (p[c + 2] - kz) * sc, fx = (p[r] - kx) * sr, fy = (p[r + 1] - ky) * sr, fz = (p[r + 2] - kz) * sr, ox = fy * ez - fz * ey, oy = fz * ex - fx * ez, oz = fx * ey - fy * ex, l = (Math.sqrt(ox * ox + oy * oy + oz * oz) || 1) * way, x = ox / l, y = oy / l, z = oz / l;
        const h = (p[i] - kx - ex * u - fx * v) * x + (p[i + 1] - ky - ey * u - fy * v) * y + (p[i + 2] - kz - ez * u - fz * v) * z; if (h >= gap) continue; const t = gap - h, d = t * DEAD; p[i] += x * t; p[i + 1] += y * t; p[i + 2] += z * t; was[i] += x * d; was[i + 1] += y * d; was[i + 2] += z * d;
      }
    }
    // A thread hangs: it may swing far out, but never doubles back up on itself.
    for (let i = 0; i < n; i++) { const j = over[i]; if (j < 0) continue; const k = i * 3, q = j * 3, l = down[i], most = p[q + 2] - l * Math.min(STEEP, Math.max(-0.2, ((goal[q + 2] - goal[k + 2]) / l) * 0.45)); if (p[k + 2] > most) { const d = p[k + 2] - most; p[k + 2] -= d * 0.7; was[k + 2] -= d * 0.7 * DEAD; } }
    for (let i = 0; i < n; i++) { if (!mass[i]) continue; const k = i * 3, j = top[i] * 3, x = p[k] - p[j], y = p[k + 1] - p[j + 1], z = p[k + 2] - p[j + 2], l = Math.sqrt(x * x + y * y + z * z); if (l > reach[i]) { const s = reach[i] / l; p[k] = p[j] + x * s; p[k + 1] = p[j + 1] + y * s; p[k + 2] = p[j + 2] + z * s; } if (p[k + 2] < 0.012) p[k + 2] = 0.012; }
  }
  // What is seen. ahead: how far the last step is beyond it, since: seconds since
  // the picture that `then` (her bones) and `seen` (her limbs) are from.
  const shown = new Float32Array(n * 3), prior = new Float32Array(n * 3), then = new Float32Array(n * 3); let ahead = 0, since = 0, seen = null;
  function blend(t) { for (let i = 0; i < n * 3; i++) shown[i] = prior[i] + (p[i] - prior[i]) * t; }
  function stay(limbs) { prior.set(p); shown.set(p); then.set(next); before = seen = limbs; ahead = since = 0; }
  /** She moves on for a moment as she did since the last steps: the goals and limbs at their end. */
  function onward(limbs, t) {
    for (let i = 0; i < n * 3; i++) { const now = next[i]; next[i] = now + (now - then[i]) * t; then[i] = now; }
    const to = limbs.map(([a, b, ...more], i) => [between(seen[i][0], a, 1 + t), between(seen[i][1], b, 1 + t), ...more]); seen = limbs; return to;
  }
  function between(x, y, t) { const v = [x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]; v.out = y.out; return v; }
  return {
    p: shown, goal, rest: X0, fast: !!E, count: n, normal0, fit, toward, turn, threads: I.length, ties: () => Array.from({ length: lies }, (_, q) => [LI[q * 4] / 3, LI[q * 4 + 1] / 3, LF[q * 6 + 2], LF[q * 6 + 3], LF[q * 6 + 4]]),
    /** M: 88 bone matrices. limbs: [from, to, radius, radius, leg], both in her own directions.
     * o.ride: how she moves through the world, see motion.js. o.loose: 1, less for cloth that swings more freely. */
    step(dt, M, limbs, o) {
      const r = o.ride;
      if (fresh || !o.live || !before) { aim(M); lead(1, o.middle); p.set(goal); was.set(goal); H0 = H; for (const k in ride) ride[k] = 0; const f = fresh; fresh = false; if (o.live && f) for (let i = 0; i < (o.settle ?? 50); i++) sub(limbs, o); stay(limbs); return; }
      since += dt; ahead -= dt; const due = Math.ceil(-ahead / H - 0.02); if (due < 1) { blend(1 - Math.max(0, ahead) / H); return; } // there already
      const behind = due > MOST, many = behind ? MOST : due, h = behind ? Math.min(-ahead / MOST, SLOW) : H, span = many * h; ahead = behind ? 0 : Math.max(0, ahead + span);
      aim(M); const start = before, end = onward(limbs, Math.min(1.5, ahead / since)); since = 0;
      const from = { vx: ride.vx, vy: ride.vy, w: ride.w }, late = 1 - Math.exp(-span / LATE), to = {}; for (const k in from) to[k] = from[k] + ((r?.[k] || 0) - from[k]) * late;
      ride.ax = (to.vx - from.vx) / span; ride.ay = (to.vy - from.vy) / span; ride.aw = (to.w - from.w) / span;
      for (let k = 1; k <= many; k++) { // she moves on evenly between two pictures
        const t = k / many; lead(1 / (many - k + 1), o.middle); ride.vx = from.vx + (to.vx - from.vx) * t; ride.vy = from.vy + (to.vy - from.vy) * t; ride.w = from.w + (to.w - from.w) * t;
        if (k === many) prior.set(p);
        sub(end.map(([a, b, ...more], i) => [between(start[i][0], a, t), between(start[i][1], b, t), ...more]), o, h);
      }
      before = end; blend(1 - ahead / h);
    },
    settle(M, limbs, o, steps = 60) { aim(M); lead(1, o.middle); for (let i = 0; i < steps; i++) sub(limbs, o); stay(limbs); },
    again() { fresh = true; },
  };
}
return { createCloth, engine };
})();
// ---------------------------------------------------------------- finish.js
const finish_ = (() => {
// The larger character of each cloth, above the single thread: the sprigs woven
// into the blouse, the shadow stripe of the waistcoat, the slubs of the skirt,
// the waxed face of the apron, felted cloth, worn leather. One repeating picture
// per cloth. r: tone, g: height, b: how much the thread floats (satin face),
// a: roughness. Made once at the start, with mip levels, so it never flickers.
const { settings, program, bind, texture, SCREEN, screen } = gl_;
const { NOISE } = bake_;
/** name: metres one repeat covers */
const FINISHES = { damask: 0.074, stripe: 0.096, slub: 0.170, waxed: 0.260, melton: 0.200, lawn: 0.120, hide: 0.230, calf: 0.170 };
const NAMES = Object.keys(FINISHES);
const MAKE = NOISE + `
in vec2 uv; layout(location=0) out vec4 o; uniform int kind; uniform sampler2D motif;
vec2 r2(ivec2 c,ivec2 n,int salt){c=((c%n)+n)%n; return rnd(ivec3(c,salt),salt).xy;}
/** smooth noise that repeats: n cells across and down */
float wave(vec2 p,ivec2 n,int salt){vec2 q=p*vec2(n); ivec2 i=ivec2(floor(q)); vec2 f=fract(q); f=f*f*(3.-2.*f); float r=0.; for(int k=0;k<4+none;k++){ivec2 o=ivec2(k&1,k>>1); r+=r2(i+o,n,salt).x*(o.x==0?1.-f.x:f.x)*(o.y==0?1.-f.y:f.y);} return r;}
float cloud(vec2 p,ivec2 n,int salt){float a=.5,s=0.,w=0.; for(int i=0;i<5+none;i++){s+=a*wave(p,n,salt+i); w+=a; a*=.55; n*=2;} return s/w;}
float cell(vec2 p,ivec2 n,int salt,out float edge,out vec2 id){vec2 q=p*vec2(n); ivec2 i=ivec2(floor(q)); float a=9.,b=9.; for(int y=-1;y<2+none;y++)for(int x=-1;x<2+none;x++){ivec2 c=i+ivec2(x,y); vec2 r=r2(c,n,salt); float d=length(q-vec2(c)-.1-.8*r); if(d<a){b=a;a=d;id=r;}else b=min(b,d);} edge=b-a; return a;}
float ridge(float x){return 1.-abs(2.*x-1.);}
void main(){
    vec2 u=uv; float tone=.5,high=.5,floats=0.,rough=.5; vec2 id; float e;
    float warp=wave(u,ivec2(256,5),1)-.5,weft=wave(u,ivec2(5,256),2)-.5; // no thread is quite like the next
    if(kind==0){ // blouse: fine cotton, sprigs in satin on a plain ground
        float m=texture(motif,u).r,soft=textureLod(motif,u,3.).r; floats=m; tone+=.10*(warp+weft)+.16*(m-.25)+.10*(cloud(u,ivec2(6),5)-.5); high=.35+.40*m+.25*(soft-.3)+.10*(cloud(u,ivec2(9),9)-.5); rough=.62-.30*m;
    }else if(kind==1){ // waistcoat: worsted with a shadow stripe, herringbone turning at every stripe
        float x=u.x*12.,s=fract(x),k=floor(x); bool odd=mod(k,2.)>.5; float zig=fract((u.x*(odd?1.:-1.)+u.y)*48.); float line=exp(-sq((s-.5)/.045))+.55*exp(-sq((s-.38)/.022))+.55*exp(-sq((s-.62)/.022));
        tone+=.10*(ridge(zig)-.5)+.17*line+.13*warp+.05*weft+(odd?.025:-.025); high=.45+.16*(ridge(zig)-.5)+.36*line; floats=line; rough=.60-.18*line+.06*(ridge(zig)-.5);
    }else if(kind==2){ // skirt: heavy wool, uneven yarn, slubs that run down the cloth
        float s=0.,a=.5; ivec2 n=ivec2(96,3); for(int i=0;i<4+none;i++){s+=a*(wave(u,n,20+i)-.5); a*=.75; n=ivec2(n.x+61,n.y*2+1);} float slub=smoothstep(.70,.95,wave(u,ivec2(150,17),31))*smoothstep(.35,.8,wave(u,ivec2(23,7),32)),across=smoothstep(.80,.97,wave(u,ivec2(13,170),33))*smoothstep(.5,.9,wave(u,ivec2(6,19),34)),fleck=smoothstep(.86,.97,wave(u,ivec2(190,190),35))*step(.55,wave(u,ivec2(40),36));
        float deep=smoothstep(.62,.95,ridge(wave(u,ivec2(26,2),37)))*smoothstep(.3,.7,wave(u,ivec2(9,5),38)); // soft ribs, like bark
        tone+=.55*s+.24*slub+.16*across+.30*fleck-.16*deep+.12*(cloud(u,ivec2(4,3),39)-.5); high=.5+.40*s+.34*slub+.24*across+.10*fleck-.22*deep; rough=.70-.12*slub; floats=.25*slub;
    }else if(kind==3){ // apron: dense cotton, waxed, rubbed along the creases
        float c=cloud(u,ivec2(4),40),d=cloud(u+.05*vec2(c),ivec2(3,5),45); float brush=0.,a=.5; vec2 q=vec2(u.x+u.y,u.y-u.x); for(int i=0;i<3+none;i++){brush+=a*(wave(vec2(q.x,q.y),ivec2(50<<i,10<<i),50+i)-.5); a*=.6;}
        float crease=0.; for(int i=0;i<3+none;i++){float n=wave(u+.02*vec2(c,d),ivec2(3+i*2,4+i),55+i); crease+=smoothstep(.90,1.,ridge(n))*smoothstep(.35,.7,wave(u,ivec2(5+i),60+i))*(1.-.25*float(i));}
        tone+=.42*(d-.5)+.20*brush+.18*crease; high=.5+.24*(c-.5)+.10*brush+.26*crease; rough=.50+.26*(c-.5)+.10*crease; floats=0.;
    }else if(kind==4){ // bands: fulled wool, short fibres lying every way
        float f=0.,a=.5; for(int i=0;i<4+none;i++){float t=float(i)*.785; ivec2 n=i==0?ivec2(210,60):i==1?ivec2(150,150):i==2?ivec2(60,210):ivec2(230,170); f+=a*(wave(u,n,70+i)-.5); a*=.85;} float c=cloud(u,ivec2(5),75),rub=smoothstep(.55,.85,cloud(u,ivec2(3,2),80));
        float nick=smoothstep(.93,1.,ridge(wave(u,ivec2(7,5),84)))*smoothstep(.6,.85,wave(u,ivec2(11,9),85)); tone+=.24*f+.30*(c-.5)+.10*rub+.14*nick; high=.5+.20*f+.10*(c-.5)+.10*nick; rough=.62-.14*rub;
    }else if(kind==5){ // lining and underskirt: plain cotton
        tone+=.20*warp+.20*weft+.12*(cloud(u,ivec2(5),90)-.5); high=.5+.14*(warp+weft); rough=.66;
    }else{ // hides: pores in groups, stretch lines, scuffs; the calf is finer
        bool calf=kind==7; float c=cloud(u,ivec2(4),100+kind),p=cell(u,calf?ivec2(150):ivec2(110),104,e,id); float grain=smoothstep(.0,.32,e)-.5,pore=exp(-p*p/.05)*step(.55,id.x);
        float line=0.; for(int i=0;i<3+none;i++){float n=wave(u+.015*vec2(c),ivec2(3+2*i,9+6*i),110+i); line+=smoothstep(.92,1.,ridge(n))*smoothstep(.45,.75,wave(u,ivec2(6+i,5+i),114+i));}
        float scuff=smoothstep(.60,.92,cloud(u,ivec2(9,3),118)*.7+.3*wave(u,ivec2(30,190),121));
        tone+=.34*(c-.5)+.10*grain-.14*pore-.16*line+.36*scuff; high=.55+.10*grain-.20*pore-.34*line+.10*(c-.5); rough=.46+.30*(c-.5)+.26*scuff+.10*pore-.08*grain; floats=scuff;
    }
    o=clamp(vec4(tone,high,floats,rough),0.,1.);
}`;
/** The sprig of the filigree, drawn as a repeating pattern: white where satin floats. */
function sprigs(lines, S) {
  const c = document.createElement("canvas"), g = c.getContext("2d"); c.width = c.height = S; g.fillStyle = "#000"; g.fillRect(0, 0, S, S); g.lineCap = g.lineJoin = "round"; g.strokeStyle = g.fillStyle = "#fff";
  const all = lines.flatMap((l) => l.points), lo = [0, 1].map((k) => Math.min(...all.map((p) => p[k]))), hi = [0, 1].map((k) => Math.max(...all.map((p) => p[k]))), mid = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2], tall = hi[1] - lo[1];
  const one = (x, y, size, turn, flip) => { for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { g.save(); g.translate((x + i) * S, (y + j) * S); g.rotate(turn); g.scale((flip * size * S) / tall, (size * S) / tall); g.translate(-mid[0], -mid[1]);
    for (const l of lines) { g.beginPath(); if (l.knot) { g.arc(...l.points[0], l.width * 1.5, 0, 7); g.fill(); continue; } l.points.forEach((p, k) => (k ? g.lineTo(...p) : g.moveTo(...p))); const shut = l.points.length > 6 && Math.hypot(l.points[0][0] - l.points.at(-1)[0], l.points[0][1] - l.points.at(-1)[1]) < 0.5; if (shut) { g.globalAlpha = 0.55; g.fill(); g.globalAlpha = 1; } g.lineWidth = Math.max(1.5, l.width * 1.6); g.stroke(); } g.restore(); } };
  // Half-drop: every other row steps aside and faces the other way; small ones fill the gaps.
  one(0.25, 0.25, 0.62, 0.4, 1); one(0.75, 0.75, 0.62, -0.4, -1); one(0.72, 0.2, 0.46, 2.5, 1); one(0.22, 0.72, 0.46, -2.5, -1); one(0.5, 0.48, 0.34, 1.2, 1); one(0, 0, 0.34, -1.9, -1); one(0.48, 0.02, 0.26, 0.2, -1); one(0.0, 0.5, 0.26, 2.9, 1);
  return c;
}
function createFinish(gl) {
  const make = program(gl, SCREEN, MAKE);
  return (lines, S = 512) => {
    const L = Math.log2(S) + 1, drawn = sprigs(lines, 1024), m = texture(gl, gl.RGBA8, 1024, 1024, { levels: 11, min: gl.LINEAR_MIPMAP_LINEAR, wrap: gl.REPEAT }); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, drawn); gl.generateMipmap(gl.TEXTURE_2D);
    const t = texture(gl, gl.RGBA8, S, S, { depth: NAMES.length, levels: L, min: gl.LINEAR_MIPMAP_LINEAR, wrap: gl.REPEAT }), f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.viewport(0, 0, S, S); gl.useProgram(make.program); bind(gl, make, "motif", m);
    NAMES.forEach((_, i) => { gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, t, 0, i); gl.drawBuffers([gl.COLOR_ATTACHMENT0]); gl.uniform1i(make.kind, i); screen(gl); });
    gl.activeTexture(gl.TEXTURE0 + settings.unit); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); const sharp = gl.getExtension("EXT_texture_filter_anisotropic"); if (sharp) gl.texParameterf(gl.TEXTURE_2D_ARRAY, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(f); gl.deleteTexture(m); return t;
  };
}
const finishOf = (name) => NAMES.indexOf(name);
return { FINISHES, createFinish, finishOf };
})();
// ---------------------------------------------------------------- garments.js
const garments_ = (() => {
// Garments: a pattern cut and sewn once by the tailoring scripts, then fitted
// here to whatever body wears it. Near: hanging layers are live cloth. Middle
// and far: the same clothes as one plain mesh that only follows the bones.
const { settings, program, bind, texture, target, SCREEN, screen } = gl_;
const { unpack, text } = files_;
const { VIEW } = skin_;
const { NOISE } = bake_;
const { CLOTHS, CUTS, WEAVES, clothFragment, weaveTiles } = fabric_;
const { createMachine, readLines, sew } = embroidery_;
const { createCloth, engine } = cloth_;
const { FINISHES, createFinish, finishOf } = finish_;
const { GARMENTS, SEWN, HARD, RIDES, slackOf, pressOf, laid, hidden, angle, soft, clamp, AXIS } = layers_;
const KINDS = ["cotton", "worsted", "umber", "leather", "brass", "satin", "wool", "drill", "horn", "bronze", "sole", "bootleather", "lining", "cord", "jersey", "elastic"], KIND = { i2: Int16Array, u2: Uint16Array, i1: Int8Array, u1: Uint8Array, f4: Float32Array, i4: Int32Array };
/** What each net is made of, and how it is cut. */
const NETS = { under: ["lining", "under"], skirt: ["wool", "skirt"], apron: ["drill", "apron"], flap: ["drill", "flap"], tail_left: ["umber", "tail"], tail_right: ["umber", "tail"] };
/** The clothes one can take off or put on: names of the pieces they are made of. */
const WARDROBE = {
  Blouse: ["blouse", "sleeve", "cuff", "collar", "tab", "brass_clasp", "brass_pin", "button_blouse"], Waistcoat: ["waistcoat", "piping_coat", "button_coat"], Bands: ["band", "piping_band", "tail"],
  Belt: ["belt", "strap", "brass_buckle"], Skirt: ["skirt", "under"], Apron: ["apron", "flap"], Boots: ["boot", "sole", "lace", "eyelet"],
  Underwear: ["bra", "briefs", "edging"],
};
/** The first layer is drawn only where nothing lies over it. */
const BENEATH = { bra: "Blouse", edging_top: "Blouse", briefs: "Skirt", edging_low: "Skirt" };
/** Settings of a costume. Colours are linear. */
const COSTUME = {
  on: Object.fromEntries(Object.keys(WARDROBE).map((k) => [k, true])),
  colour: Object.fromEntries(KINDS.map((k) => [k, CLOTHS[k].dye.slice()])),
  thread: [0.33, 0.275, 0.23], shine: 0.42, live: true, fullness: 1, folds: 1,
};
const BONES = `
uniform highp sampler2D rig;
void follow(uvec4 bone,vec4 weight,vec3 q,vec3 d,out vec3 p,out vec3 n){vec4 r0=vec4(0.),r1=vec4(0.),r2=vec4(0.);
    for(int i=0;i<4;i++){float w=weight[i];if(w<=0.)continue;int b=int(bone[i]);r0+=w*texelFetch(rig,ivec2(0,b),0);r1+=w*texelFetch(rig,ivec2(1,b),0);r2+=w*texelFetch(rig,ivec2(2,b),0);}
    vec4 v=vec4(q,1.); p=vec3(dot(r0,v),dot(r1,v),dot(r2,v)); n=vec3(dot(r0.xyz,d),dot(r1.xyz,d),dot(r2.xyz,d));}
`;
// What her bones carry, or a sheet of living cloth: there the first attribute says which point of it.
const PIECE = VIEW + BONES + `
uniform highp sampler2D places,facing; uniform int hang;
layout(location=0) in vec3 position; layout(location=1) in vec3 direction; layout(location=2) in vec2 at; layout(location=3) in uvec4 bone; layout(location=4) in vec4 weight; layout(location=5) in vec3 rest; layout(location=6) in uvec2 what; layout(location=7) in vec3 rim;
// The same place when other things are worn over it, and its folds: where on what presses, how deep.
layout(location=8) in vec3 position1; layout(location=9) in vec3 direction1; layout(location=10) in vec2 fold0; layout(location=11) in vec2 fold1; uniform float turning;
uniform mat4 lens; out vec3 p,normal,home; out vec2 uv,edge,fold; out float pleat; flat out ivec2 stuff;
void main(){home=rest;uv=at;edge=rim.xy;pleat=rim.z;stuff=ivec2(what);fold=mix(fold0,fold1,turning);
    if(hang==1){ivec2 c=ivec2(position.xy+.5); p=texelFetch(places,c,0).xyz; vec4 f=texelFetch(facing,c,0); normal=f.xyz; pleat=f.w; fold=vec2(0.);}else follow(bone,weight,mix(position,position1,turning),mix(direction,direction1,turning),p,normal);
#ifdef MASK
    gl_Position=lens*vec4(p,1.);
#else
    gl_Position=clip*vec4(p,1.);
#endif
}`;
// The coarse net rounded to a smooth sheet, with the folds the cloth falls in
// when it is fuller than the space it has.
const ROUND = NOISE + `
in vec2 uv; layout(location=0) out vec4 o; uniform highp sampler2D net; uniform ivec4 grid; uniform float part; uniform vec4 region; uniform vec4 full; uniform vec2 cut_; uniform int layer; // grid: first row, rows, cols, closed; full: cloth at the top, at the hem, folds, how strong; cut_: rounded corner, sinking of the hem
vec3 pt(int r,int c){ r=clamp(r,0,grid.y-1); c=grid.w==1?((c%grid.z)+grid.z)%grid.z:clamp(c,0,grid.z-1); return texelFetch(net,ivec2(c,grid.x+r),0).xyz; }
vec3 end(int r,int c){ vec3 a=pt(r,c); if(r<0)a=2.*a-pt(1,c); if(r>grid.y-1)a=2.*a-pt(grid.y-2,c); if(grid.w==0){ if(c<0)a+=pt(r,0)-pt(r,1); if(c>grid.z-1)a+=pt(r,grid.z-1)-pt(r,grid.z-2);} return a; }
vec4 spline(float t){return vec4(((-t+2.)*t-1.)*t,(3.*t-5.)*t*t+2.,((-3.*t+4.)*t+1.)*t,(t-1.)*t*t)*.5;}
vec4 steep(float t){return vec4((-3.*t+4.)*t-1.,(9.*t-10.)*t,(-9.*t+8.)*t+1.,(3.*t-2.)*t)*.5;}
void main(){
    vec2 g=(gl_FragCoord.xy-region.xy-.5)/(region.zw-1.); float u=g.x,v=g.y; if(grid.w==1)u=(gl_FragCoord.x-region.x-.5)/(region.z-1.);
    float a=u*float(grid.w==1?grid.z:grid.z-1),b=v*float(grid.y-1); int ci=int(floor(a)),ri=int(floor(b)); if(grid.w==0)ci=min(ci,grid.z-2); ri=min(ri,grid.y-2); vec4 wa=spline(a-float(ci)),wb=spline(b-float(ri)),da=steep(a-float(ci)),db=steep(b-float(ri)); vec3 P=vec3(0.),U=vec3(0.),V=vec3(0.);
    for(int j=0;j<4;j++)for(int i=0;i<4;i++){vec3 q=end(ri+j-1,ci+i-1); P+=q*wa[i]*wb[j]; U+=q*da[i]*wb[j]; V+=q*wa[i]*db[j];}
    vec3 N=normalize(cross(V,U)); float s=0.,h=0.;
    if(layer<2){ // a full skirt, open or closed in front
        float turn=grid.w==1?u:(part+u*(6.2831853-2.*part))/6.2831853,th=(turn-floor(turn+.5))*6.2831853,at=abs(th),hid=layer==0?smoothstep(.66,.92,at):0.,side=layer==0?(.55+.45*smoothstep(.20,.60,at))*(1.-hid):smoothstep(part-.04,part+.22,at),room=length(U),cloth=mix(full.x,full.y,v)/float(grid.w==1?grid.z:grid.z-1),k=sqrt(clamp(cloth*cloth/(room*room)-1.,0.,3.))/1.35; 
        float n=full.z,ph=n*th+1.9*sin(3.*th+1.)+1.5*sin(5.*th+.3)+.9*sin(9.*th+2.)+.35*sin(2.*th+v*3.),each_=clamp(.70+.42*sin(4.*th+.8)+.30*sin(7.*th+2.1),.12,1.35),w1=(cos(ph)+.24*cos(2.*ph+.5))/1.12,w2=cos(2.*ph+.6*sin(4.*th)),m=smoothstep(.10,.46,v); 
        s=mix(w2*.42,w1*each_,m); float amp=full.w*side*pow(max(0.,v-.035),.72)*k*(layer==0?.0230:.0360)+.0012*smoothstep(0.,.2,v)*(1.-side)*0.; h=layer==0?amp*(s*.72-.74)-.034*hid*smoothstep(.04,.30,v):amp*(s*.8+.1); s*=side*smoothstep(.03,.22,v)*min(1.,k*1.4);
    }else{ float f=layer==2?2.5:layer==3?2.:1.; s=sin(u*6.2831853*f+float(layer)*1.7+v*1.3)*.5; h=(layer>3?.0014:.0032)*full.w*s*smoothstep(.15,.9,v); s*=.35; }
    o=vec4(P+N*h,s);
}`;
const FACE = `
in vec2 uv; layout(location=0) out vec4 o; uniform highp sampler2D places; uniform vec4 region; uniform int closed;
vec4 at(int x,int y){int w=int(region.z),h=int(region.w); if(closed==1)x=((x%(w-1))+w-1)%(w-1); else x=clamp(x,0,w-1); y=clamp(y,0,h-1); return texelFetch(places,ivec2(region.xy)+ivec2(x,y),0);}
void main(){ivec2 i=ivec2(gl_FragCoord.xy)-ivec2(region.xy); vec3 U=at(i.x+1,i.y).xyz-at(i.x-1,i.y).xyz,V=at(i.x,i.y+1).xyz-at(i.x,i.y-1).xyz; o=vec4(normalize(cross(V,U)),at(i.x,i.y).w);}`;
/** The programs of the cloth, as [vertex, fragment], see skinPrograms in bake.js. */
const clothPrograms = () => [[PIECE, clothFragment]];
async function createGarments(gl, body, url, art) {
  const [raw, svg] = await settings.pause(Promise.all([unpack(url), text(art)])),
    size = new DataView(raw).getUint32(0, true), plan = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, size))), a = {};
  for (const [name, [kind, at, count]] of Object.entries(plan.arrays)) a[name] = new KIND[kind](raw, 4 + size + at, count);
  const FULL = "#define FULL\n", MASK = "#define MASK\n", nothing = "void main(){}",
    P = { full: program(gl, PIECE, clothFragment, FULL), light: program(gl, PIECE, clothFragment), mask: program(gl, PIECE, nothing, MASK) }, b1 = await settings.breath(),
    round = program(gl, SCREEN, ROUND), face = program(gl, SCREEN, FACE), machine = createMachine(gl), weaveFinish = createFinish(gl);
  await settings.easy();
  const n = a.position.length / 3, base = Float32Array.from(a.position, (v) => v / 16000), baseN = Float32Array.from(a.normal, (v) => v / 127), uv = Float32Array.from(a.uv, (v) => v / 20000), home = Float32Array.from(a.home, (v) => v / 16000), what = new Uint8Array(n * 2);
  for (let i = 0; i < n; i++) { const piece = plan.pieces[a.piece[i]], stem = piece.name.split("_")[0]; what[i * 2] = piece.name.startsWith("piping_coat") ? 1 : piece.kind; what[i * 2 + 1] = Math.max(0, CUTS.indexOf(stem)); }
  const make = (data, use = gl.STATIC_DRAW) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, use); return b; },
    link = (at, b, wide, kind = gl.FLOAT, unit = false, whole = false) => { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(at); whole ? gl.vertexAttribIPointer(at, wide, kind, 0, 0) : gl.vertexAttribPointer(at, wide, kind, unit, 0, 0); };
  const vao = gl.createVertexArray(), bufs2 = [0, 1].map(() => ({ pos: make(base, gl.DYNAMIC_DRAW), nor: make(baseN, gl.DYNAMIC_DRAW), fold: make(new Float32Array(n * 2), gl.DYNAMIC_DRAW) }));
  const fixed = [make(uv), make(a.bone), make(a.weight), make(home), make(what)], order = gl.createBuffer();
  const wire = () => { link(0, bufs2[0].pos, 3); link(1, bufs2[0].nor, 3); link(8, bufs2[1].pos, 3); link(9, bufs2[1].nor, 3); link(10, bufs2[0].fold, 2); link(11, bufs2[1].fold, 2); link(2, fixed[0], 2); link(3, fixed[1], 4, gl.UNSIGNED_BYTE, false, true); link(4, fixed[2], 4, gl.UNSIGNED_BYTE, true); link(5, fixed[3], 3); link(6, fixed[4], 2, gl.UNSIGNED_BYTE, false, true); gl.disableVertexAttribArray(7); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, order); };
  gl.bindVertexArray(vao); wire();
  const all = new Uint16Array(a.index0.length + a.index1.length + a.index2.length); all.set(a.index0); all.set(a.index1, a.index0.length); all.set(a.index2, a.index0.length + a.index1.length);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, all, gl.STATIC_DRAW); gl.bindVertexArray(null);
  { let at = 0; for (let l = 0; l < 3; l++) for (const p of plan.pieces) { (p.first ||= [])[l] = at; at += p.count[l]; } }
  // ---- nets
  const nets = plan.nets, cloth = createCloth(nets, a["net position"], a["net bone"], a["net weight"], await settings.pause(engine())), WIDE = 64, rows = nets.reduce((s, m) => s + m.rows, 0), netT = texture(gl, gl.RGBA32F, WIDE, rows, { min: gl.NEAREST, mag: gl.NEAREST }), netData = new Float32Array(WIDE * rows * 4);
  const GRID = { under: [193, 20], skirt: [289, 22], apron: [25, 26], flap: [25, 22], tail_left: [9, 40], tail_right: [9, 40] }; let W = 289, Hh = 0, row = 0, tall = 0;
  for (const m of nets) { m.open = m.part || 0; m.row = row; row += m.rows; const [w, h] = GRID[m.name]; m.region = [0, tall, w, h]; tall += h; } Hh = tall;
  /** Where the hanging sheets are worked out. */
  const sheetRoom = () => { const places = texture(gl, gl.RGBA32F, W, Hh, { min: gl.NEAREST, mag: gl.NEAREST }), facing = texture(gl, gl.RGBA16F, W, Hh, { min: gl.NEAREST, mag: gl.NEAREST }); return { places, facing, placesF: target(gl, [places]), facingF: target(gl, [facing]) }; },
    mine = { ...sheetRoom(), vao }, { placesF, facingF } = mine;
  // The sheet: which texel, where on the pattern, how far from the edges.
  const S = { cell: [], at: [], rest: [], what: [], rim: [], index: [[], [], []], bone: [], weight: [] };
  for (const m of nets) {
    const [x0, y0, w, h] = m.region, [cloth_, cut] = NETS[m.name], first = S.cell.length / 2, nu = a["net uv " + m.name], X = a["net position"], from = 0; m.from = from;
    const pick = (r, c, k) => X[(m.first + r * m.cols + (m.closed ? c % m.cols : c)) * 3 + k];
    for (let j = 0; j < h; j++) { await settings.easy(); for (let i = 0; i < w; i++) {
      const v = from + ((1 - from) * j) / (h - 1), u = i / (w - 1), fc = u * (m.closed ? m.cols : m.cols - 1), fr = v * (m.rows - 1), c = Math.min(Math.floor(fc), m.closed ? m.cols - 1 : m.cols - 2), r = Math.min(Math.floor(fr), m.rows - 2), tc = fc - c, tr = fr - r, mix4 = (f) => (f(r, c) * (1 - tc) + f(r, c + 1) * tc) * (1 - tr) + (f(r + 1, c) * (1 - tc) + f(r + 1, c + 1) * tc) * tr;
      S.cell.push(x0 + i, y0 + j); S.rest.push(mix4((p, q) => pick(p, q, 0)), mix4((p, q) => pick(p, q, 1)), mix4((p, q) => pick(p, q, 2))); S.what.push(KINDS.indexOf(cloth_), CUTS.indexOf(cut));
      if (m.wide) { const L = (p) => m.long[p], long = L(r) * (1 - tr) + L(r + 1) * tr, wide = m.wide.at(-1); S.at.push((u - 0.5) * wide, long); S.rim.push(m.closed ? 1 : (0.5 - Math.abs(u - 0.5)) * wide, L(m.rows - 1) - long, 0); }
      else { const g = (p, q, k) => nu[(p * m.cols + q) * 2 + k] / 20000, x = mix4((p, q) => g(p, q, 0)), y = mix4((p, q) => g(p, q, 1)), half = Math.abs(g(r, m.cols - 1, 0) * (1 - tr) + g(r + 1, m.cols - 1, 0) * tr), hem = g(m.rows - 1, c, 1) * (1 - tc) + g(m.rows - 1, Math.min(c + 1, m.cols - 1), 1) * tc; S.at.push(x, y); S.rim.push(half - Math.abs(x), hem - y, 0); }
      const ids = new Map(); for (const [rr, cc, ww] of [[r, c, (1 - tr) * (1 - tc)], [r, c + 1, (1 - tr) * tc], [r + 1, c, tr * (1 - tc)], [r + 1, c + 1, tr * tc]]) { const q = m.first + rr * m.cols + (m.closed ? cc % m.cols : cc); for (let k = 0; k < 4; k++) { const b = a["net bone"][q * 4 + k]; ids.set(b, (ids.get(b) || 0) + a["net weight"][q * 4 + k] * ww); } }
      const top = [...ids].sort((p, q) => q[1] - p[1]).slice(0, 4), sum = top.reduce((s, t) => s + t[1], 0); for (let k = 0; k < 4; k++) { S.bone.push(top[k]?.[0] || 0); S.weight.push((top[k]?.[1] || 0) / sum); }
    } }
    m.part = [0, 1, 2].map((l) => { const out = S.index[l], start = out.length, sx = l === 0 ? 1 : m.wide ? (l === 1 ? 2 : 5) : l === 1 ? 2 : 4, sy = l === 0 ? 1 : l === 1 ? 2 : 5, xs = [], ys = []; for (let i = 0; i < w - 1; i += sx) xs.push(i); xs.push(w - 1); for (let j = 0; j < h - 1; j += sy) ys.push(j); ys.push(h - 1);
      for (let j = 0; j < ys.length - 1; j++) for (let i = 0; i < xs.length - 1; i++) { const q = (x, y) => first + y * w + x, A = q(xs[i], ys[j]), B = q(xs[i + 1], ys[j]), C = q(xs[i], ys[j + 1]), D = q(xs[i + 1], ys[j + 1]); out.push(A, C, B, B, C, D); } return [start, out.length - start]; });
    m.of = Object.keys(WARDROBE).find((k) => WARDROBE[k].includes(m.name.split("_")[0]));
  }
  const starts = [0, S.index[0].length, S.index[0].length + S.index[1].length], sheet = gl.createVertexArray(), sheetIndex = gl.createBuffer(), sheetN = S.cell.length / 2, pieceOf = (name) => Object.keys(WARDROBE).find((k) => WARDROBE[k].some((s) => name === s || name.startsWith(s))); for (const p of plan.pieces) p.of = pieceOf(p.name);
  const bufs = { bone: make(new Uint8Array(S.bone)), weight: make(new Float32Array(S.weight)), at: make(new Float32Array(S.at)), rest: make(new Float32Array(S.rest)), what: make(new Uint8Array(S.what)), rim: make(new Float32Array(S.rim)) };
  gl.bindVertexArray(sheet); link(0, make(new Float32Array(S.cell)), 2); link(3, bufs.bone, 4, gl.UNSIGNED_BYTE, false, true); link(4, bufs.weight, 4); link(2, bufs.at, 2); link(5, bufs.rest, 3); link(6, bufs.what, 2, gl.UNSIGNED_BYTE, false, true); link(7, bufs.rim, 3);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, sheetIndex); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(S.index.flat()), gl.STATIC_DRAW); gl.bindVertexArray(null);
  // The same sheet without live cloth: baked into the shape it hangs in, then moved by the bones alone.
  const still = gl.createVertexArray(), stillP = make(new Float32Array(sheetN * 3), gl.DYNAMIC_DRAW), stillN = make(new Float32Array(sheetN * 3), gl.DYNAMIC_DRAW), stillR = make(new Float32Array(sheetN * 3), gl.DYNAMIC_DRAW);
  gl.bindVertexArray(still); link(0, stillP, 3); link(1, stillN, 3); link(2, bufs.at, 2); link(3, bufs.bone, 4, gl.UNSIGNED_BYTE, false, true); link(4, bufs.weight, 4); link(5, bufs.rest, 3); link(6, bufs.what, 2, gl.UNSIGNED_BYTE, false, true); link(7, stillR, 3); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, sheetIndex); gl.bindVertexArray(null);
  // ---- the embroidery: her right-hand tail and band, the others are their mirror
  await settings.easy(); const weaves = await weaveTiles(gl); await settings.easy(); const art_ = readLines(svg), tailW = 0.124, bandW = 0.09, tailH = 1.03, bandH = 0.8; let sewn = null, finish = null;
  const place = (lines, f, k = 1) => lines.map((l) => ({ ...l, width: l.width * k, points: l.points.map(f) }));
  /** half the width of a hanging tail, y metres below the belt */
  const tail = nets.find((m) => m.name === "tail_right"), halfAt = (y) => { const g = a["net uv tail_right"], c = tail.cols - 1; for (let r = 1; r < tail.rows; r++) { const y0 = g[(r - 1) * tail.cols * 2 + 1] / 20000, y1 = g[r * tail.cols * 2 + 1] / 20000; if (y <= y1 || r === tail.rows - 1) { const t = Math.min(1, Math.max(0, (y - y0) / (y1 - y0))); return (g[((r - 1) * tail.cols + c) * 2] * (1 - t) + g[(r * tail.cols + c) * 2] * t) / 20000; } } };
  const long = (a["net uv tail_right"].at(-1) || 0) / 20000;
  const tailLines = place(art_["skirt-right"], ([x, y]) => { const Y = long - 0.012 - (757 - y) * ((long - 0.055) / 706), h = halfAt(Math.max(0, Y)) - 0.0062; return [((x - 48.5) / 47) * h * (0.98 - 0.16 * Math.max(0, 1 - Y / 0.35)), Y]; }),
    bandLines = place(art_["shoulder-right"], ([x, y]) => [(x - 117) * 0.00108 * (1 - 0.12 * Math.min(1, Math.max(0, (900 - y) / 110))), 0.022 + (966 - y) * 0.00156]);
  let deltas = null;
  const beneath = plan.pieces.map((p) => WARDROBE.Underwear.includes(p.name.split("_")[0]));
  // The first layer is cut on the body itself, the dress on the body laced in.
  const gather = (at, by, count, out, piece) => { const B = body.base, Q = body.shaped, slackened = 1 - (body.state.laced || 0); for (let i = 0; i < count; i++) { const C = piece && beneath[piece[i]] ? body.cutFor : body.lacedFor; let x = 0, y = 0, z = 0; for (let k = 0; k < 8; k++) { const w = by[i * 8 + k] / 255, j = at[i * 8 + k] * 3; if (!w) continue; if (C === body.lacedFor && slackened) { x += w * slackened * (C[j] - body.cutFor[j]); y += w * slackened * (C[j + 1] - body.cutFor[j + 1]); z += w * slackened * (C[j + 2] - body.cutFor[j + 2]); } x += w * (Q[j] - B[j] - C[j]); y += w * (Q[j + 1] - B[j + 1] - C[j + 1]); z += w * (Q[j + 2] - B[j + 2] - C[j + 2]); } out[i * 3] = x; out[i * 3 + 1] = y; out[i * 3 + 2] = z; } return out; };
  const smooth = (p, only) => { const s = new Float32Array(n * 3), I = a.index0; for (let t = 0; t < I.length; t += 3) { if (only && !only[I[t]] && !only[I[t + 1]] && !only[I[t + 2]]) continue; const i = I[t] * 3, j = I[t + 1] * 3, k = I[t + 2] * 3, ax = p[j] - p[i], ay = p[j + 1] - p[i + 1], az = p[j + 2] - p[i + 2], bx = p[k] - p[i], by = p[k + 1] - p[i + 1], bz = p[k + 2] - p[i + 2], x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx; for (const q of [i, j, k]) { s[q] += x; s[q + 1] += y; s[q + 2] += z; } } for (let i = 0; i < n * 3; i += 3) { const l = Math.hypot(s[i], s[i + 1], s[i + 2]) || 1; s[i] /= l; s[i + 1] /= l; s[i + 2] /= l; } return s; };
  let flatN = null;
  /** Cut every garment to the body as it is now shaped: places, directions, and how far the nets move. */
  function cut(pos, nor, netShift) {
    deltas = gather(a.fitAt, a.fitBy, n, deltas || new Float32Array(n * 3), a.piece); let far = 0; for (let i = 0; i < n * 3; i++) { pos[i] = base[i] + deltas[i]; far = Math.max(far, Math.abs(deltas[i])); }
    if (far > 1e-5) { flatN ||= smooth(base); const s = smooth(pos); for (let i = 0; i < n * 3; i += 3) { const v = [0, 1, 2].map((k) => baseN[i + k] + s[i + k] - flatN[i + k]), l = Math.hypot(...v) || 1; nor[i] = v[0] / l; nor[i + 1] = v[1] / l; nor[i + 2] = v[2] / l; } } else nor.set(baseN);
    gather(a["net fitAt"], a["net fitBy"], cloth.count, netShift);
    for (const m of nets) for (let c = 0; c < m.cols; c++) for (let r = 1; r < m.rows; r++) { const i = (m.first + r * m.cols + c) * 3, j = (m.first + Math.min(r, 3) * m.cols + c) * 3, t = r / (m.rows - 1); netShift[i + 1] *= 1 - t; void j; }
  }
  // ---- what is worn acts on what lies beneath: see layers.js
  const ofPoint = (i) => plan.pieces[a.piece[i]], tightP = new Float32Array(n * 3), tightN = new Float32Array(n * 3), tightNet = new Float32Array(cloth.count * 3), lace = gatherOf(a.fitAt, a.fitBy, n), netLace = gatherOf(a["net fitAt"], a["net fitBy"], cloth.count), X = a["net position"];
  function gatherOf(at, by, count) { const L = body.lacedFor, C = body.cutFor, out = new Float32Array(count * 3); for (let i = 0; i < count; i++) for (let k = 0; k < 8; k++) { const w = by[i * 8 + k] / 255, j = at[i * 8 + k] * 3; if (w) for (let c = 0; c < 3; c++) out[i * 3 + c] += w * (L[j + c] - C[j + c]); } return out; }
  /** For a flat strip: how far a point is from its middle line, to her left. What rides on another piece goes with its nearest point. Hard things: all points of one. */
  const across = new Float32Array(n), rides = new Int32Array(n).fill(-1), lumps = [], netAcross = new Float32Array(cloth.count);
  for (let q = 0; q < plan.pieces.length; q++) {
    const p = plan.pieces[q], from = a.piece.indexOf(q), to = a.piece.lastIndexOf(q) + 1, stem = Object.keys(RIDES).find((k) => p.name.startsWith(k));
    if (stem) { p.rides = true; const on = []; for (let i = 0; i < n; i++) if (ofPoint(i).name.startsWith(RIDES[stem])) on.push(i); for (let i = from; i < to; i++) { let best = 1e9; for (const j of on) { const d = (base[i * 3] - base[j * 3]) ** 2 + (base[i * 3 + 1] - base[j * 3 + 1]) ** 2 + (base[i * 3 + 2] - base[j * 3 + 2]) ** 2; if (d < best) { best = d; rides[i] = j; } } } await settings.easy(); }
    else if (GARMENTS[p.of].keeps === "width") for (const way of [1, -1]) { let sum = 0, mid = 0, many = 0; for (let i = from; i < to; i++) if ((base[i * 3 + 2] - AXIS) * way > 0) { mid += angle(base[i * 3] * way, AXIS + Math.abs(base[i * 3 + 2] - AXIS)); many++; } mid /= many || 1; for (let i = from; i < to; i++) if ((base[i * 3 + 2] - AXIS) * way > 0) sum += (angle(base[i * 3] * way, AXIS + Math.abs(base[i * 3 + 2] - AXIS)) - mid) * uv[i * 2]; for (let i = from; i < to; i++) if ((base[i * 3 + 2] - AXIS) * way > 0) across[i] = uv[i * 2] * Math.sign(sum); }
    if (HARD.some((h) => p.name.startsWith(h))) { // found by the triangles that join them
      const up = new Map(), root = (i) => { while (up.get(i) !== i) { up.set(i, up.get(up.get(i))); i = up.get(i); } return i; }, whole = p.name.startsWith("brass"); for (let i = from; i < to; i++) up.set(i, i);
      for (let t = p.first[0]; t < p.first[0] + p.count[0]; t += 3) { const r = root(a.index0[t]); up.set(root(a.index0[t + 1]), r); up.set(root(a.index0[t + 2]), r); }
      if (whole) for (let i = from; i < to; i++) up.set(root(i), root(from)); const by = new Map(); for (let i = from; i < to; i++) { const r = root(i); by.has(r) ? by.get(r).push(i) : by.set(r, [i]); } lumps.push(...by.values());
    }
  }
  for (const m of nets) if (GARMENTS[m.of].keeps === "width") for (let r = 0; r < m.rows; r++) { const f = m.first + r * m.cols, mid = (m.cols - 1) / 2; let run = 0; const at = [0]; for (let c = 1; c < m.cols; c++) at.push((run += Math.hypot(...[0, 1, 2].map((k) => X[(f + c) * 3 + k] - X[(f + c - 1) * 3 + k])))); const way = Math.sign(X[(f + m.cols - 1) * 3] - X[f * 3]); for (let c = 0; c < m.cols; c++) netAcross[f + c] = (at[c] - at[mid]) * way; }
  const slacks = {}, others = new Map(), worn_ = (k) => GARMENTS[k] || others.get(k);
  /** How much room every sewn garment has on the body it is now cut to. */
  function measure(P, netP) {
    for (const [name, sewn] of Object.entries(SEWN)) {
      const mine_ = Object.keys(GARMENTS).filter((k) => GARMENTS[k].sewn === name);
      slacks[name] = slackOf((take) => {
        for (let i = 0; i < n; i++) if (ofPoint(i).name === sewn.by) take(base[i * 3], base[i * 3 + 1], base[i * 3 + 2], P[i * 3], P[i * 3 + 2], lace[i * 3], lace[i * 3 + 2]);
        for (const m of nets) if (m.closed && mine_.includes(m.of)) for (let i = m.first; i < m.first + m.rows * m.cols; i++) take(X[i * 3], X[i * 3 + 1], X[i * 3 + 2], X[i * 3] + netP[i * 3], X[i * 3 + 2] + netP[i * 3 + 2], netLace[i * 3], netLace[i * 3 + 2]);
      }, sewn);
    }
  }
  const spot = {};
  /** One point, moved to where it lies with these things worn over it. */
  function put(P, i, x, y, z, garment, presses, off) {
    const k = i * 3, dx = P[k], dz = P[k + 2] - AXIS, r = Math.hypot(dx, dz); laid(spot, x, y, z, r, garment, slacks[garment.sewn || garment.over], presses);
    if (spot.out) { const t = Math.atan2(dx, dz), t1 = off ? t - off / r + off / (r + spot.out) : t; P[k] = Math.sin(t1) * (r + spot.out); P[k + 2] = AXIS + Math.cos(t1) * (r + spot.out); }
    P[k] += spot.x; P[k + 1] += spot.y; P[k + 2] += spot.z; return spot;
  }
  /** How much of a point of the nets is to be seen, 0 to 1: what a belt lies on is not. */
  const bare = (i, presses) => 1 - hidden(X[i * 3], X[i * 3 + 1], X[i * 3 + 2], presses);
  /** Under a belt nobody sees how the upper edge of a sheet lies, and it lies as it was cut. Without one it is tucked under the bodice, one layer inside the other, … */
  function tuck(m, g, P, presses) {
    for (let c = 0; c < m.cols; c++) for (let r = 0; r < 3; r++) { const i = m.first + r * m.cols + c, k = i * 3, w = 1 - soft(0.004, 0.06, X[(m.first + c) * 3 + 1] - X[k + 1]); if (w <= 0) continue; const x = P[k], z = P[k + 2] - AXIS, l = Math.hypot(x, z), f = 1 - ((0.0022 + 0.0011 * (4 - m.layer)) * w * bare(m.first + c, presses)) / l; P[k] = x * f; P[k + 2] = AXIS + z * f; }
  }
  /** … or it goes on where a piece ends, as wide as that is there. */
  function join(m, g, P, pos, presses) {
    const [stem, side] = m.name.split("_"), from = g.joins[stem], q = plan.pieces.findIndex((p) => p.name === `${from}_${side}`); if (!from || q < 0) return;
    const f0 = a.piece.indexOf(q), f1 = a.piece.lastIndexOf(q) + 1, ends = (m.ends ||= (() => { let low = 9; const list = []; for (let i = f0; i < f1; i++) if (base[i * 3 + 2] > AXIS) low = Math.min(low, base[i * 3 + 1]); for (let i = f0; i < f1; i++) if (base[i * 3 + 2] > AXIS && base[i * 3 + 1] < low + 0.003) list.push(i); return list.sort((i, j) => base[i * 3] - base[j * 3]); })());
    const e = ends.map((i) => [angle(pos[i * 3], pos[i * 3 + 2]), Math.hypot(pos[i * 3], pos[i * 3 + 2] - AXIS), pos[i * 3 + 1]]), at = (t) => { let k = 0; while (k < e.length - 2 && e[k + 1][0] < t) k++; const [u, v] = [e[k], e[k + 1]], s = clamp((t - u[0]) / (v[0] - u[0])); return [u[1] + (v[1] - u[1]) * s, u[2] + (v[2] - u[2]) * s]; }, mid = (e[0][0] + e.at(-1)[0]) / 2, wide = (e.at(-1)[0] - e[0][0]) * at(mid)[0];
    const free = bare(m.first + (m.cols - 1) / 2, presses); if (!free) return;
    const top = []; for (let r = 0; r < 7; r++) {
      const near = free * (1 - soft(0, 4, r)), narrow = free * (1 - soft(0, 7, r)), f = m.first + r * m.cols, last = f + m.cols - 1, middle = (netAcross[last] + netAcross[f]) / 2, core = f + (m.cols - 1) / 2, c0 = angle(P[core * 3], P[core * 3 + 2]) + middle / Math.hypot(P[core * 3], P[core * 3 + 2] - AXIS), own = netAcross[last] - netAcross[f], s = 1 + (wide / Math.abs(own) - 1) * narrow;
      for (let c = 0; c < m.cols; c++) { const k = (f + c) * 3, R = Math.hypot(P[k], P[k + 2] - AXIS), A0 = c0 + (mid - c0) * near, o = netAcross[f + c] - middle, off = (o + (own * (c / (m.cols - 1) - 0.5) - o) * near) * s, to = at(A0 + off / R); if (!r) top[c] = [to[0] + 0.0007 - R, to[1] + 0.002 - P[k + 1]]; const R1 = R + top[c][0] * near, A = A0 + off / R1; P[k] = Math.sin(A) * R1; P[k + 1] += top[c][1] * near; P[k + 2] = AXIS + Math.cos(A) * R1; }
    }
  }
  /** All clothes as they lie with these things worn: { pos, nor, fold, net }. P0, N0, net0: how they were cut. */
  function lay(on, P0 = tightP, N0 = tightN, net0 = tightNet) {
    const presses = on.map(worn_).filter((g) => g?.presses).map((g) => pressOf(g.presses, g.layer, slacks[g.over])), lists = new Map(), over = (g) => { if (!lists.has(g)) lists.set(g, presses.filter((p) => p.layer > g.layer || (g.presses && p.layer === g.layer))); return lists.get(g); },
      pos = P0.slice(), nor = N0.slice(), fold = new Float32Array(n * 2), moved = new Uint8Array(n); let any = false;
    for (let i = 0; i < n; i++) {
      if (rides[i] >= 0) continue; const g = GARMENTS[ofPoint(i).of], k = i * 3; if (!g.layer || base[k + 1] < 0.5) continue;
      const q = put(pos, i, base[k], base[k + 1], base[k + 2], g, over(g), across[i]); fold[i * 2] = q.along; fold[i * 2 + 1] = q.fold; if (pos[k] !== P0[k] || pos[k + 1] !== P0[k + 1] || pos[k + 2] !== P0[k + 2]) moved[i] = any = 1;
    }
    for (const p of plan.pieces) { const g = GARMENTS[p.of]; if (g.down && !p.rides) sewDown(p, g, pos, moved, over(g)); }
    for (let i = 0; i < n; i++) { const j = rides[i]; if (j >= 0 && moved[j]) { moved[i] = 1; for (let k = 0; k < 3; k++) pos[i * 3 + k] += pos[j * 3 + k] - P0[j * 3 + k]; } }
    for (const list of lumps) { const d = [0, 0, 0]; let s = 0; for (const i of list) { s += moved[i]; for (let k = 0; k < 3; k++) d[k] += (pos[i * 3 + k] - P0[i * 3 + k]) / list.length; } if (s) for (const i of list) { moved[i] = 1; fold[i * 2 + 1] = 0; for (let k = 0; k < 3; k++) pos[i * 3 + k] = P0[i * 3 + k] + d[k]; } }
    if (any) { const u = smooth(P0, moved), v = smooth(pos, moved); for (let i = 0; i < n * 3; i += 3) { if (!moved[i / 3]) continue; const x = N0[i] + v[i] - u[i], y = N0[i + 1] + v[i + 1] - u[i + 1], z = N0[i + 2] + v[i + 2] - u[i + 2], l = Math.sqrt(x * x + y * y + z * z) || 1; nor[i] = x / l; nor[i + 1] = y / l; nor[i + 2] = z / l; } }
    const P = new Float32Array(cloth.count * 3); for (let i = 0; i < P.length; i++) P[i] = X[i] + net0[i];
    for (const m of nets) { const g = GARMENTS[m.of]; for (let i = m.first; i < m.first + m.rows * m.cols; i++) put(P, i, X[i * 3], X[i * 3 + 1], X[i * 3 + 2], g, over(g), netAcross[i]); if (g.tucked) tuck(m, g, P, over(g)); if (g.joins) join(m, g, P, pos, over(g)); }
    for (let i = 0; i < P.length; i++) P[i] -= X[i];
    return { pos, nor, fold, net: P };
  }
  /** An open end that no belt covers reaches down to the hem and is sewn there. */
  function sewDown(p, g, pos, moved, presses) {
    const [all, rim] = (p.ends ||= (() => { const q = plan.pieces.indexOf(p), by = []; for (let i = a.piece.indexOf(q), t = a.piece.lastIndexOf(q) + 1; i < t; i++) if (base[i * 3 + 2] < AXIS && base[i * 3 + 1] < g.down + 0.14) by.push(i); const last = Math.max(...by.map((i) => uv[i * 2 + 1])); return [by, by.filter((i) => uv[i * 2 + 1] > last - 0.002).sort((i, j) => uv[i * 2] - uv[j * 2])]; })());
    for (const i of all) { const x = uv[i * 2]; let k = 0; while (k < rim.length - 2 && uv[rim[k + 1] * 2] < x) k++; const u = rim[k], v = rim[k + 1], low = base[u * 3 + 1] + (base[v * 3 + 1] - base[u * 3 + 1]) * clamp((x - uv[u * 2]) / (uv[v * 2] - uv[u * 2] || 1)), d = (1 - hidden(base[u * 3], low, base[u * 3 + 2], presses)) * (low - g.down) * (1 - soft(0, 0.11, base[i * 3 + 1] - low)); if (d) { pos[i * 3 + 1] -= d; moved[i] = 1; } }
  }
  // Two states are on the card, and she is somewhere between them: 0 the first, 1 the second. All that were worked out for this body are kept.
  const press = { on: null, x: 0, from: 0, to: 0, t: 1, long: 1 }, sides = [null, null]; let known = new Map();
  const stateOf = (on) => { const key = on.join(); if (!known.has(key)) known.set(key, lay(on)); return known.get(key); };
  const send = (q, now) => { if (sides[q] === now) return; sides[q] = now; gl.bindVertexArray(null); for (const k of ["pos", "nor", "fold"]) { gl.bindBuffer(gl.ARRAY_BUFFER, bufs2[q][k]); gl.bufferSubData(gl.ARRAY_BUFFER, 0, now[k]); } };
  const pressing = Object.keys(GARMENTS).filter((k) => GARMENTS[k].presses), wornNow = () => [...pressing.filter((k) => looks?.on[k] !== false), ...others.keys()];
  /** Something else that she has on and that presses on her clothes, such as a strap: a description as in layers.js, or null to take it off. */
  function over(name, garment) { for (const key of [...known.keys()]) if (key.split(",").includes(name)) known.delete(key); if (press.on?.split(",").includes(name)) press.on += ",-"; if (garment) others.set(name, garment); else others.delete(name); }
  function fit() { cut(tightP, tightN, tightNet); measure(tightP, tightNet); known = new Map(); at_once(wornNow()); }
  /** The states one change away from this one, so that nothing waits when it comes. One of them, and whether there are more. */
  function ahead() { const on = press.on ? press.on.split(",") : []; const all = [...pressing, ...others.keys()]; for (const k of all) { const other = all.filter((q) => on.includes(q) !== (q === k)); if (!known.has(other.join())) { stateOf(other); return true; } } return false; }
  function at_once(on) { press.on = on.join(); const now = stateOf(on); send(press.to, now); Object.assign(press, { x: press.to, from: press.to, t: 1 }); cloth.fit(now.net); stale = true; }
  /** Something that presses was put on or taken off: the cloth gives way, or falls back, in its own time. */
  function change(on) {
    const now = press.to, next = 1 - now;
    if (press.t < 1) { const x = press.x, [p, q] = sides, half = {}; for (const k of ["pos", "nor", "fold", "net"]) half[k] = p[k].map((v, i) => v + (q[k][i] - v) * x); send(now, half); }
    const tighter = on.length > press.on.split(",").filter(Boolean).length; send(next, stateOf(on)); Object.assign(press, { on: on.join(), x: now, from: now, to: next, t: 0, long: tighter ? 1.1 : 1.5 }); cloth.toward(sides[now].net, sides[next].net); stale = true;
  }
  const ease = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  /**
   * The same clothes a second time, cut to the body as it is now and standing still, with cloth of their own: for a
   * large picture of them with nobody inside. The bones are used up here: what is left are three parts, the middle
   * and her two feet. bones: 88 rows of 12 numbers.
   */
  function again(E, bones) {
    const own = { ...sheetRoom(), cloth: createCloth(nets, a["net position"], a["net bone"], a["net weight"], E), vao: gl.createVertexArray(), pieces: [] }, P2 = new Float32Array(n * 3), N2 = new Float32Array(n * 3), shift = new Float32Array(cloth.count * 3), all = { place: [], way: [], uv: [], home: [], what: [], bone: [], index: [] };
    { cut(P2, N2, shift); measure(P2, shift); const T_ = lay([], P2, N2, shift); P2.set(T_.pos); N2.set(T_.nor); own.cloth.fit(T_.net); measure(tightP, tightNet); }
    const carried = (v, i, turn, to) => { for (let k = 0; k < 3; k++) { let s = 0; for (let b = 0; b < 4; b++) { const w = a.weight[i * 4 + b] / 255, o = a.bone[i * 4 + b] * 12 + k * 4; if (w) s += w * (bones[o] * v[i * 3] + bones[o + 1] * v[i * 3 + 1] + bones[o + 2] * v[i * 3 + 2] + (turn ? 0 : bones[o + 3])); } to.push(s); } };
    const belts = [], ready_ = [];
    // Nothing pulls at a belt that nobody wears: it is level as it was made, and only as wide as it is on her.
    const waist = (v) => { const p = plan.pieces.find((q) => q.name === "belt"); let s = 0; for (let i = p.first[0]; i < p.first[0] + p.count[0]; i++) { const j = index0[i] * 3; s += Math.hypot(v[j], v[j + 2]); } return s; }, wide = waist(P2) / waist(base);
    const hip = (() => { const v = index0[plan.pieces.find((q) => q.name === "belt").first[0]] * 4; let b = 0; for (let k = 1; k < 4; k++) if (a.weight[v + k] > a.weight[v + b]) b = k; return a.bone[v + b] * 12; })();
    const level = (v, i, turn, to) => { const x = v[i * 3] * (turn ? 1 : wide), y = v[i * 3 + 1], z = v[i * 3 + 2] * (turn ? 1 : wide); for (let k = 0; k < 3; k++) { const o = hip + k * 4; to.push(bones[o] * x + bones[o + 1] * y + bones[o + 2] * z + (turn ? 0 : bones[o + 3])); } };
    for (const piece of plan.pieces) {
      if (piece.of === "Underwear") continue;
      const part = piece.of !== "Boots" ? 0 : piece.name.endsWith("left") ? 1 : 2, seen = new Map(), m = { place: [], way: [], more: [], index: [] };
      for (let i = piece.first[0]; i < piece.first[0] + piece.count[0]; i++) { const v = index0[i]; if (!seen.has(v)) { seen.set(v, seen.size); if (piece.of === "Belt") { level(base, v, false, m.place); level(baseN, v, true, m.way); } else { carried(P2, v, false, m.place); carried(N2, v, true, m.way); } m.more.push(uv[v * 2], uv[v * 2 + 1], home[v * 3], home[v * 3 + 1], home[v * 3 + 2]); } m.index.push(seen.get(v)); }
      if (piece.of === "Boots") rounder(m);
      if (piece.name.startsWith("boot_")) unlid(m); if (piece.of === "Belt") belts.push(m); ready_.push([piece, part, m]);
    }
    roundLoop(belts);
    for (const [piece, part, m] of ready_) {
      const first = all.place.length / 3, from = all.index.length;
      const [stuff, cutter] = what.subarray(piece0(piece) * 2, piece0(piece) * 2 + 2); for (const v of m.place) all.place.push(v); for (const v of m.way) all.way.push(v);
      for (let i = 0; i < m.more.length; i += 5) { all.uv.push(m.more[i], m.more[i + 1]); all.home.push(m.more[i + 2], m.more[i + 3], m.more[i + 4]); all.what.push(stuff, cutter); all.bone.push(part, 0, 0, 0); }
      for (const i of m.index) all.index.push(i + first); own.pieces.push({ of: piece.of, part, first: from, count: m.index.length, at: [first, all.place.length / 3] });
    }
    gl.bindVertexArray(own.vao); link(0, make(new Float32Array(all.place)), 3); link(1, make(new Float32Array(all.way)), 3); link(2, make(new Float32Array(all.uv)), 2); link(3, make(new Uint8Array(all.bone)), 4, gl.UNSIGNED_BYTE, false, true); link(5, make(new Float32Array(all.home)), 3); link(6, make(new Uint8Array(all.what)), 2, gl.UNSIGNED_BYTE, false, true);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(all.index), gl.STATIC_DRAW); gl.bindVertexArray(null);
    /** The box round those that are on, where the three parts are: [least, most]. */
    own.span = (rows, on) => {
      const lo = [9, 9, 9], hi = [-9, -9, -9], take = (v, k) => { if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; };
      for (const q of own.pieces) if (on[q.of]) for (let i = q.at[0] * 3; i < q.at[1] * 3; i += 3) for (let k = 0; k < 3; k++) { const o = q.part * 12 + k * 4; take(rows[o] * all.place[i] + rows[o + 1] * all.place[i + 1] + rows[o + 2] * all.place[i + 2] + rows[o + 3], k); }
      for (const m of nets) if (on[m.of]) for (let i = m.first * 3; i < (m.first + m.rows * m.cols) * 3; i++) take(own.cloth.p[i], i % 3);
      return [lo, hi];
    };
    return own;
  }
  const index0 = a.index0, piece0 = (p) => index0[p.first[0]];
  /** A boot is closed on top, where her leg would be. Here it is cut open just below that, and its edge is as thick as leather is. */
  function unlid(m) {
    const { place: p, way, more, index } = m, high = (i) => more[i * 5 + 3], kept = [], rim = [], cuts = new Map(), lines = new Map(); let top = -9;
    for (let i = 0; i < more.length / 5; i++) top = Math.max(top, high(i)); top -= 0.008;
    const put = (at, n_, from) => { p.push(...at); const l = Math.hypot(...n_) || 1; way.push(...n_.map((v) => v / l)); more.push(...from); return p.length / 3 - 1; };
    /** The point where the edge from i, below, to j, above, is cut. */
    const cut_ = (i, j) => { const key = i * 65536 + j; if (!cuts.has(key)) { const t = (top - high(i)) / (high(j) - high(i)), mix = (v, n_, k) => v[i * n_ + k] * (1 - t) + v[j * n_ + k] * t; cuts.set(key, put([0, 1, 2].map((k) => mix(p, 3, k)), [way[i * 3], way[i * 3 + 1], 0.05], [0, 1, 2, 3, 4].map((k) => mix(more, 5, k)))); } return cuts.get(key); };
    for (let t = 0; t < index.length; t += 3) {
      let q = [index[t], index[t + 1], index[t + 2]]; const over = q.filter((i) => high(i) > top).length; if (over === 3) continue; if (!over) { kept.push(...q); continue; }
      while (high(q[0]) > top || (over === 1 && high(q[1]) > top)) q = [q[1], q[2], q[0]]; // the first is below, and with one above it is the last
      const [i, j, k] = q; if (over === 1) { const x = cut_(j, k), y = cut_(i, k); kept.push(i, j, x, i, x, y); rim.push([x, y]); } else { const x = cut_(i, j), y = cut_(i, k); kept.push(i, x, y); rim.push([x, y]); }
    }
    m.index = kept; if (!rim.length) return; const middle = [0, 1].map((k) => rim.reduce((sum, e) => sum + p[e[0] * 3 + k], 0) / rim.length), spot = (i) => [0, 1, 2].map((k) => Math.round(p[i * 3 + k] * 2e4)).join();
    // Over the edge, rounded, and a little way down inside: how far in, how far up, and where it faces.
    const steps_ = [[0, 0, 1, 0.1], [0.0005, 0.0009, 0.6, 1], [0.0019, 0.0009, -0.6, 1], [0.0024, 0, -1, 0.1], [0.003, -0.03, -1, 0]];
    const line = (i) => { const key = spot(i); if (!lines.has(key)) { const d = [p[i * 3] - middle[0], p[i * 3 + 1] - middle[1]], l = Math.hypot(...d) || 1, x = d[0] / l, y = d[1] / l, at = [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]], from = more.slice(i * 5, i * 5 + 5); lines.set(key, steps_.map(([inward, up, out, z]) => put([at[0] - x * inward, at[1] - y * inward, at[2] + up], [x * out, y * out, z], from))); } return lines.get(key); };
    for (const [i, j] of rim) { const x = line(j), y = line(i); for (let k = 0; k + 1 < x.length; k++) kept.push(x[k], y[k], x[k + 1], y[k], y[k + 1], x[k + 1]); }
  }
  /** A belt is a loop of few corners. Its parts are divided along the even curve that goes through those corners. */
  function roundLoop(list) {
    const lo = [9, 9], hi = [-9, -9], WAVES = 7, wide = WAVES * 2 + 1, { place: q, way: w } = list[0]; // the band itself lies under everything else
    for (let i = 0; i < q.length; i += 3) for (const k of [0, 1]) { lo[k] = Math.min(lo[k], q[i + k]); hi[k] = Math.max(hi[k], q[i + k]); }
    const x = (lo[0] + hi[0]) / 2, y = (lo[1] + hi[1]) / 2, waves = (a_) => Array.from({ length: wide }, (_, k) => (k % 2 ? Math.sin(((k + 1) / 2) * a_) : Math.cos((k / 2) * a_)));
    // The curve: the nearest one of a few waves to the outer side's points.
    const M = Array.from({ length: wide }, () => new Float64Array(wide + 1));
    for (let i = 0; i < q.length; i += 3) { const a_ = Math.atan2(q[i + 1] - y, q[i] - x), r = Math.hypot(q[i] - x, q[i + 1] - y); if (w[i] * Math.cos(a_) + w[i + 1] * Math.sin(a_) < 0.6) continue; const f = waves(a_); for (let j = 0; j < wide; j++) { for (let k = 0; k < wide; k++) M[j][k] += f[j] * f[k]; M[j][wide] += f[j] * r; } }
    for (let j = 0; j < wide; j++) { M[j][j] += 1e-6; for (let k = 0; k < wide; k++) if (k !== j) { const by = M[k][j] / M[j][j]; for (let l = j; l <= wide; l++) M[k][l] -= by * M[j][l]; } }
    const far = (a_, most = wide) => waves(a_).reduce((sum, v, k) => sum + (k < most ? (v * M[k][wide]) / M[k][k] : 0), 0), TURN = Math.PI * 2;
    for (const m of list) {
      const { place: p, way, more } = m;
      for (let i = 0; i < p.length; i += 3) { const a_ = Math.atan2(p[i + 1] - y, p[i] - x), r = Math.hypot(p[i] - x, p[i + 1] - y); p[i] = a_; p[i + 1] = far(a_) - r; }
      for (let times = 0; times < 2; times++) {
        const mids = new Map(), out = [], { index } = m;
        const mid = (i, j) => { const key = i < j ? i * 65536 + j : j * 65536 + i; let v = mids.get(key); if (v === undefined) { v = p.length / 3; mids.set(key, v); const d = p[j * 3] - p[i * 3]; p.push(p[i * 3] + (d - Math.round(d / TURN) * TURN) / 2, (p[i * 3 + 1] + p[j * 3 + 1]) / 2, (p[i * 3 + 2] + p[j * 3 + 2]) / 2); const n_ = [0, 1, 2].map((k) => way[i * 3 + k] + way[j * 3 + k]), L = Math.hypot(...n_) || 1; way.push(...n_.map((c) => c / L)); for (let k = 0; k < 5; k++) more.push((more[i * 5 + k] + more[j * 5 + k]) / 2); } return v; };
        for (let t = 0; t < index.length; t += 3) { const [i, j, k] = [index[t], index[t + 1], index[t + 2]], x_ = mid(i, j), y_ = mid(j, k), z_ = mid(k, i); out.push(i, x_, z_, x_, j, y_, z_, y_, k, x_, y_, z_); }
        m.index = out;
      }
      // Laid down, it no longer has the narrow turns it has at her sides.
      for (let i = 0; i < p.length; i += 3) { const a_ = p[i], r = far(a_, 7) - p[i + 1]; p[i] = x + Math.cos(a_) * r; p[i + 1] = y + Math.sin(a_) * r; }
    }
  }
  /** Four triangles for each. The new points lie on a curve through the edges before and after, so an outline of a few corners becomes round. */
  function rounder(m) {
    const { place: p, way, more, index } = m, spot = new Map(), same = [], next = new Map(), count = p.length / 3, mids = new Map(), moves = new Map(), out = [], at = [];
    for (let i = 0; i < count; i++) { const key = [0, 1, 2].map((k) => Math.round(p[i * 3 + k] * 3e4)).join(); if (!spot.has(key)) { spot.set(key, i); at.push(i); } same.push(spot.get(key)); }
    const near = (i, j) => { if (!next.has(i)) next.set(i, new Set()); next.get(i).add(j); };
    for (let t = 0; t < index.length; t += 3) for (let k = 0; k < 3; k++) { const i = same[index[t + k]], j = same[index[t + ((k + 1) % 3)]]; near(i, j); near(j, i); }
    const P = (i) => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]], less = (x, y) => [x[0] - y[0], x[1] - y[1], x[2] - y[2]], l = (v) => Math.hypot(v[0], v[1], v[2]) || 1e-9;
    /** The point after j, for who comes from i, where the edge goes on: or nothing at a corner. */
    const on = (i, j) => { const d = less(P(j), P(i)), L = l(d); let best = null, most = 0.8; for (const k of next.get(j)) { const e = less(P(k), P(j)), M = l(e), c = (d[0] * e[0] + d[1] * e[1] + d[2] * e[2]) / L / M; if (c > most && M < L * 3 && M > L / 3) { most = c; best = e.map((v) => (v * L) / M); } } return best && [best, d]; };
    const move = (i, j) => { const key = i < j ? i * 65536 + j : j * 65536 + i; let v = moves.get(key); if (!v) { const x = on(i, j), y = on(j, i); v = [0, 1, 2].map((k) => ((x ? x[1][k] - x[0][k] : 0) + (y ? y[1][k] - y[0][k] : 0)) / 16); moves.set(key, v); } return v; };
    const mid = (i, j) => { const key = i < j ? i * 65536 + j : j * 65536 + i; let v = mids.get(key); if (v === undefined) { const d = move(same[i], same[j]), n_ = [0, 1, 2].map((k) => way[i * 3 + k] + way[j * 3 + k]), L = l(n_); v = p.length / 3; mids.set(key, v); for (let k = 0; k < 3; k++) { p.push((p[i * 3 + k] + p[j * 3 + k]) / 2 + d[k]); way.push(n_[k] / L); } for (let k = 0; k < 5; k++) more.push((more[i * 5 + k] + more[j * 5 + k]) / 2); } return v; };
    for (let t = 0; t < index.length; t += 3) { const [i, j, k] = [index[t], index[t + 1], index[t + 2]], x = mid(i, j), y = mid(j, k), z = mid(k, i); out.push(i, x, z, x, j, y, z, y, k, x, y, z); }
    m.index = out;
  }
  let stale = true;
  /** to: whose sheets. at: twelve numbers, row by row, that take every point on to where it is drawn. */
  function sheetOf(points, look, c_ = 1, s_ = 0, to = mine, at = null) {
    if (at) for (const m of nets) for (let r = 0; r < m.rows; r++) for (let c = 0; c < m.cols; c++) { const i = (m.first + r * m.cols + c) * 3, o = ((m.row + r) * WIDE + c) * 4, x = points[i], y = points[i + 1], z = points[i + 2]; for (let k = 0; k < 3; k++) netData[o + k] = at[k * 4] * x + at[k * 4 + 1] * y + at[k * 4 + 2] * z + at[k * 4 + 3]; }
    else for (const m of nets) for (let r = 0; r < m.rows; r++) for (let c = 0; c < m.cols; c++) { const i = (m.first + r * m.cols + c) * 3, o = ((m.row + r) * WIDE + c) * 4; netData[o] = c_ * points[i] + s_ * points[i + 1]; netData[o + 1] = c_ * points[i + 1] - s_ * points[i]; netData[o + 2] = points[i + 2]; }
    gl.activeTexture(gl.TEXTURE0 + settings.unit); gl.bindTexture(gl.TEXTURE_2D, netT); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, WIDE, rows, gl.RGBA, gl.FLOAT, netData);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.enable(gl.SCISSOR_TEST); gl.viewport(0, 0, W, Hh);
    gl.useProgram(round.program); gl.bindFramebuffer(gl.FRAMEBUFFER, to.placesF); bind(gl, round, "net", netT);
    for (const m of nets) { const [x, y, w, h] = m.region, k = h / (1 - m.from) || h; gl.scissor(x, y, w, h); void k;
      // A net that shows only its hem is drawn from part way down.
      const full = (h - 1) / (1 - m.from); gl.uniform4f(round.region, x, y - full * m.from, w, full + 1); gl.uniform4i(round.grid, m.row, m.rows, m.cols, m.closed); gl.uniform4f(round.full, m.wide ? m.wide[0] : 1, m.wide ? m.wide.at(-1) * look.fullness : 1, m.layer ? 17 : 23, look.folds); gl.uniform1f(round.part, m.open); gl.uniform1i(round.layer, m.layer); screen(gl); }
    gl.useProgram(face.program); gl.bindFramebuffer(gl.FRAMEBUFFER, to.facingF); bind(gl, face, "places", to.places); for (const m of nets) { gl.scissor(...m.region); gl.uniform4f(face.region, ...m.region); gl.uniform1i(face.closed, m.closed); screen(gl); }
    gl.disable(gl.SCISSOR_TEST);
  }
  /** Bake the hanging layers into the plain meshes for the middle and far distance. */
  function bake(look) {
    sheetOf(cloth.rest, look); const A = new Float32Array(W * Hh * 4), B = new Float32Array(W * Hh * 4), p = new Float32Array(sheetN * 3), q = new Float32Array(sheetN * 3), rim = new Float32Array(S.rim);
    gl.bindFramebuffer(gl.FRAMEBUFFER, placesF); gl.readPixels(0, 0, W, Hh, gl.RGBA, gl.FLOAT, A); gl.bindFramebuffer(gl.FRAMEBUFFER, facingF); gl.readPixels(0, 0, W, Hh, gl.RGBA, gl.FLOAT, B);
    for (let i = 0; i < sheetN; i++) { const t = (S.cell[i * 2 + 1] * W + S.cell[i * 2]) * 4; for (let k = 0; k < 3; k++) { p[i * 3 + k] = A[t + k]; q[i * 3 + k] = B[t + k]; } rim[i * 3 + 2] = B[t + 3]; }
    gl.bindVertexArray(null); for (const [b, d] of [[stillP, p], [stillN, q], [stillR, rim]]) { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, d); } stale = false;
  }
  const threads = [sew(tailLines), sew(bandLines, { seed: 11 })]; await settings.easy();
  async function sewAll() {
    finish = weaveFinish(art_["upper-vine"].slice(0, 40)); await settings.breath();
    const t = { left: -tailW / 2, top: 0, wide: tailW, tall: tailH }, b = { left: -bandW / 2, top: 0, wide: bandW, tall: bandH };
    sewn = machine([{ stitches: threads[0], ...t }, { stitches: threads[1], ...b }], ...(settings.lean ? [256, 2048] : [512, 4096])); sewn.frames = new Float32Array([t.left, t.top, 1 / t.wide, 1 / t.tall, b.left, b.top, 1 / b.wide, 1 / b.tall]);
  }
  const [dye, making, coat, last] = [0, 0, 0, 0].map(() => new Float32Array(KINDS.length * 4)); let looks = null;
  // Where the first layer covers the skin: distance to its hem, on the picture of the trunk.
  const beneathSkin = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + settings.unit); gl.bindTexture(gl.TEXTURE_2D, beneathSkin); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, plan.hide[0], plan.hide[1], 0, gl.RG, gl.UNSIGNED_BYTE, a.hide); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  for (const [k, w] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, w);
  const SUIT = Object.keys(GARMENTS).filter((k) => GARMENTS[k].sewn); let suited = false;
  const garments = { beneath: beneathSkin,
    plan, nets, cloth, triangles: (l) => ({ pieces: plan.pieces.reduce((s, p) => s + p.count[l], 0) / 3, sheets: nets.reduce((s, m) => s + m.part[l][1], 0) / 3 }), /** For checks: the fitted points in the resting pose, and which of them a piece owns. */
    fitted: () => sides[press.to].pos, /** How the belt and whatever else presses stands: what is on, and how far the cloth has come, 0 to 1. */ get pressed() { return { on: press.on, done: press.t }; }, span: (p) => { const k = plan.pieces.indexOf(p); return [a.piece.indexOf(k), a.piece.lastIndexOf(k) + 1]; }, get stitches() { return sewn?.stitches; }, arrays: a, over, fit, again, sheetOf, /** The fine material is built. */ get fine() { return P.full.hang !== undefined; },
    /** Once all programs are built. */
    async start(cut = true) { await sewAll(); if (cut) fit(); }, /** More to work out before the next change? */ ahead,
    /** One step of time. o: { level, look, bones, limbs, middle, wind, touch } */
    step(dt, o) {
      looks = o.look; if (o.idle) return; const had = suited; suited = SUIT.some((k) => looks.on[k]);
      { const on = wornNow(); if (on.join() !== press.on) { if (!had || !suited || o.level > 0 || !o.look.live) at_once(on); else change(on); } }
      if (press.t < 1) { press.t = o.level > 0 ? 1 : Math.min(1, press.t + dt / press.long); press.x = press.from + (press.to - press.from) * ease(press.t); cloth.turn(Math.abs(press.x - press.from)); }
      else if (o.level === 0 && press.on !== null) ahead();
      if (stale && o.level > 0) bake(o.look); if (o.level > 0) { cloth.again(); return; }
      cloth.step(dt, o.bones, o.limbs, { live: o.look.live, wind: o.wind || [0, 0], touch: o.touch, middle: o.middle, ride: o.ride, loose: o.loose, settle: o.settle, rounds: o.coarse ? 2 : 4 }); if (o.ride?.thrown) cloth.again(); sheetOf(cloth.p, o.look, o.ride?.c ?? 1, o.ride?.s ?? 0);
    },
    /** mode: full, light or mask. o: { level, rig, lens, soil, mudColour, of: those from again(), on: which clothes, for them alone } */
    draw(mode, o, lamps) {
      const u = P[mode], look = o.on ? { ...COSTUME, ...looks, on: o.on } : looks, whose = o.of || mine, level = Math.max(o.level, o.thin || 0), live = o.level === 0; // thin: fewer triangles, the cloth as live as ever
      {
        gl.useProgram(u.program); gl.uniform1i(u.hang, 0); if (u.alone) gl.uniform1f(u.alone, o.of ? 1 : 0); gl.uniform1f(u.turning, whose === mine ? press.x : 0); if (u.rig) bind(gl, u, "rig", o.rig); if (u.lens) gl.uniformMatrix4fv(u.lens, false, o.lens); if (mode !== "mask") {
        KINDS.forEach((k, i) => { const c = CLOTHS[k]; dye.set([...look.colour[k], look.rough?.[k] ?? c.rough], i * 4); making.set([WEAVES.indexOf(c.weave), c.tile, c.depth, c.nap], i * 4); coat.set([c.shine, c.metal || 0, k === "leather" ? 1 : 0.3, c.floats || 0], i * 4); last.set([c.finish ? finishOf(c.finish) : -1, FINISHES[c.finish] || 1, c.tone || 0, c.relief || 0], i * 4); });
        lamps(u); bind(gl, u, "weaves", weaves, gl.TEXTURE_2D_ARRAY); bind(gl, u, "stitches", sewn.texture); bind(gl, u, "finish", finish, gl.TEXTURE_2D_ARRAY); gl.uniform4fv(u.last, last); gl.uniform4fv(u.dye, dye); gl.uniform4fv(u.make, making); gl.uniform4fv(u.coat, coat); gl.uniform4fv(u.frames, sewn.frames); gl.uniform4f(u.thread, ...look.thread, look.shine); gl.uniform4fv(u.soil, o.soil || [0, 0, 0, 0]); gl.uniform3fv(u.mudColour, o.mudColour || [0.27, 0.185, 0.12]); }
      }
      const spans = (list) => { let run = null; for (const [f, c] of [...list, [-1, 0]]) { if (run && run[0] + run[1] === f) run[1] += c; else { if (run && run[1]) gl.drawElements(gl.TRIANGLES, run[1], gl.UNSIGNED_SHORT, run[0] * 2); run = [f, c]; } } };
      gl.bindVertexArray(whose.vao); gl.vertexAttrib3f(7, 1, 1, 0); gl.vertexAttrib2f(10, 0, 0); gl.vertexAttrib2f(11, 0, 0); const only = o.only, shown = (p) => look.on[p.of] && (only ? p.of === only : !BENEATH[p.name] || !look.on[BENEATH[p.name]]);
      if (o.of) { gl.vertexAttrib4f(4, 1, 0, 0, 0); for (const p of whose.pieces) if (look.on[p.of]) gl.drawElements(gl.TRIANGLES, p.count, gl.UNSIGNED_INT, p.first * 4); }
      else spans(plan.pieces.filter((p) => shown(p) && p.count[level]).map((p) => [p.first[level], p.count[level]]));
      const parts = nets.filter((m) => !only && look.on[m.of]).map((m) => [starts[level] + m.part[level][0], m.part[level][1]]);
      if (!live) { gl.uniform1f(u.turning, 0); gl.bindVertexArray(still); spans(parts); } else { gl.uniform1i(u.hang, 1); bind(gl, u, "places", whose.places); bind(gl, u, "facing", whose.facing); gl.bindVertexArray(sheet); spans(parts); }
      gl.bindVertexArray(null);
    },
  };
  return garments;
}
return { COSTUME, clothPrograms, createGarments };
})();
// ---------------------------------------------------------------- character.js
const character_ = (() => {
// One character: everything that can be set about her or him, by name. The
// sliders of the lab only call this, and a game can do the same.
//
//   c.set({ melanin: 0.02, freckles: 0.6 })
//   c.set({ freckleAt: { shoulders: 1, hands: 0.2 } })
//   c.blush(0.8)                             all over the usual places
//   c.blush({ cheeks: 1, ears: 0.6 }, 1.5)   by place, over 1.5 seconds
//   c.look.follow = "point"; c.look.point = [x, y, z]
//   c.wink("left"), c.blink()
//   const saved = c.save(); c.load(saved)
const { FRECKLE_REGIONS, BLUSH_REGIONS } = regions_;
const { IRISES, createGaze } = eyes_;
const { BROW } = brows_;
const { LINES, aged } = ageing_;
const { COSTUME } = garments_;
const FACE = ["face width", "jaw width", "chin length", "chin forward", "nose length", "nose width", "nose forward", "nose bridge", "eye size", "eye width", "eye open", "eye spacing", "eye tilt", "brow height", "mouth width", "lip fullness", "cheeks", "ear size", "ear out"];
const MODES = 22, each = (list, v) => Object.fromEntries(list.map((k) => [k, v]));
const DEFAULTS = {
  seed: 7,
  // skin
  mouth: { border: 0.6, philtrum: 0.45, corners: 0.35 }, sculpt: null, earSet: { low: [0, 0, 0], high: [0, 0, 0], lobe: 0 }, legs: 0, chest: 1, heel: 0, foot: 1, shoulders: 0.16, melanin: 0.019, eu: 0.8, blood: 0.0112, carotene: 0.35, oiliness: 0.55, lipMoist: 0.3, pores: 0.75, age: 0.4, wrinkles: 0.5, definition: 1, down: 0.5, cleft: 0, lidfold: 0.6,
  // years: age 0 is twenty, 1 is eighty. lines: more (or less) of a line than those years bring
  sun: 0.4, sagging: 0.5, greying: 0.5, lines: each(LINES, 0),
  // marks
  freckles: 0, frecklesize: 1, frecklestrength: 1, freckleAt: each(FRECKLE_REGIONS, 1),
  moles: 0, sunspots: 0, melasma: 0, vitiligo: 0, blemishes: 0, bumps: 0, scars: 0, veins: 0.4, circles: 0.3, tan: 0,
  // blood
  blushAt: each(BLUSH_REGIONS, 0), pallor: 0, cold: 0,
  // on the skin
  air: 21, wet: 0, sweat: 0, drops: 0, mud: 0, mudwet: 0.3, soot: 0,
  // a layer of colour over the skin, apart from her own blush
  makeup: { foundation: 0, powder: 0, cheek: 0, cheekColour: [0.62, 0.16, 0.15], lip: 0, lipShine: 0.35, lipColour: [0.36, 0.03, 0.035], shadow: 0, shimmer: 0, shadowColour: [0.12, 0.06, 0.045], liner: 0, mascara: 0, brow: 0, nails: 0, nailColour: [0.06, 0.006, 0.02], smudged: 0 },
  // hair
  hairMelanin: 2.6, hairRed: 0.12, grey: 0, brows: 1, lashes: 1,
  hair: { volume: 1.1, loose: 0.5, curl: 0.5, clump: 0.6, thick: 1, density: 1, shine: 0.4 },
  brow: { ...BROW },
  // eyes
  eyes: { left: "Brown", right: null, contrast: 1, rim: 0.55, flecks: 0, wedge: 0, bloodshot: 0.06, yellowing: 0.1, specks: 0, ageRing: 0, wetness: 1, tired: 0.2, lid: 0.15 },
  // shape
  face: each(FACE, 0), average: 0, build: 0, modes: new Array(MODES).fill(0),
};
/** Pigments of the makeup, linear. */
const TINTS = {
  cheekColour: { Rose: [0.62, 0.16, 0.15], Peach: [0.75, 0.27, 0.15], Berry: [0.4, 0.05, 0.1], Terracotta: [0.48, 0.15, 0.07] },
  lipColour: { Red: [0.36, 0.03, 0.035], Wine: [0.13, 0.012, 0.022], Rose: [0.45, 0.13, 0.13], Brick: [0.27, 0.06, 0.035], Plum: [0.1, 0.018, 0.05], Black: [0.012, 0.008, 0.009] },
  shadowColour: { Umber: [0.12, 0.06, 0.045], Smoke: [0.035, 0.034, 0.038], Bronze: [0.3, 0.14, 0.05], Slate: [0.07, 0.1, 0.15], Moss: [0.09, 0.11, 0.05], Gold: [0.55, 0.36, 0.12] },
};
const AGED = new Set(["age", "sun", "wrinkles", "sagging", "greying", "lines", "melanin"]), BAKED = new Set(["seed", "mouth", "sun", "lines", "melanin", "blood", "oiliness", "pores", "age", "wrinkles", "definition", "cleft", "lidfold", "freckles", "frecklesize", "frecklestrength", "freckleAt", "moles", "sunspots", "melasma", "vitiligo", "blemishes", "bumps", "scars", "veins", "circles", "tan", "air", "wet", "sweat", "drops", "mud", "mudwet", "soot"]), // makeup's shapes are baked once, its colours are live
  TABLE = new Set(["eu", "carotene"]), SHAPE = new Set(["sculpt", "earSet", "legs", "chest", "heel", "foot", "face", "average", "build", "modes"]), LAID = new Set(["brow", "seed"]);
const copy = (v) => JSON.parse(JSON.stringify(v));
/** Hair and brows take their colour from the same two pigments. */
function hairColour({ hairMelanin: m, hairRed: r, grey: g }) {
  // Light crosses many hairs: the darker they are, the less of their warmth is left.
  const s = 0.06 + 0.5 * Math.exp(-1.1 * m), eu = [1 - s, 1, 1 + 1.5 * s], ph = [0.3, 0.9, 1.7];
  const c = eu.map((e, i) => 0.6 * Math.exp(-m * 2.25 * (e * (1 - r) + ph[i] * r)) + [0.0024, 0.002, 0.0017][i]);
  return c.map((v, i) => v + ([0.42, 0.41, 0.4][i] - v) * g * 0.85);
}
/** Brows are a shade of the hair: -1 much lighter, 1 much darker. */
function browColour(v) {
  const k = v.brow.shade, c = hairColour({ hairMelanin: Math.max(0.02, v.hairMelanin * (k < 0 ? 1 + 0.75 * k : 1) + (k > 0 ? 1.4 * k : 0)), hairRed: v.hairRed, grey: v.grey * 0.8 });
  return c;
}
function irisNumbers(e, side) {
  const name = (side === "right" && e.right) || e.left, k = typeof name === "string" ? IRISES[name] : name;
  return { iris: [k.melanin, k.yellow, k.scatter, k.backing ?? 1], ring: [k.ring, k.ringWidth, e.rim * (k.backing === undefined ? 1 : 0.35), e.flecks] };
}
function createCharacter() {
  const v = copy(DEFAULTS), dirty = { bake: true, table: true, shape: true, brows: true }, blushNow = { ...v.blushAt };
  let tween = null, now = null;
  const gaze = createGaze();
  const c = {
    values: v, dirty, costume: { ...copy(COSTUME), dust: 0.25 },
    /** The settings as they show: with her years laid over them. */
    get now() { return (now ||= aged(v)); }, look: gaze.state, gaze, blushNow,
    set(change) {
      for (const [k, x] of Object.entries(change)) {
        if (!(k in v)) throw new Error("unknown setting: " + k);
        if (x && typeof x === "object" && !Array.isArray(x)) {
          for (const q of Object.keys(x)) if (!(q in v[k])) throw new Error(`unknown setting: ${k}.${q}`);
          v[k] = { ...v[k], ...copy(x) };
          if (k === "blushAt") { tween = null; Object.assign(blushNow, v.blushAt); }
        } else v[k] = Array.isArray(x) ? x.slice() : x;
        if (BAKED.has(k) || (k === "makeup" && ("foundation" in x || "smudged" in x))) dirty.bake = true;
        if (TABLE.has(k)) dirty.table = true;
        if (SHAPE.has(k)) dirty.shape = true;
        if (LAID.has(k)) dirty.brows = true;
        if (AGED.has(k)) dirty.bake = dirty.table = dirty.shape = true;
      }
      now = null;
      return c;
    },
    /** Blood rises or falls: 0 to 1 all over or by place, over some seconds. */
    blush(to, seconds = 1.2) {
      const usual = { cheeks: 1, nose: 0.45, ears: 0.8, forehead: 0.35, chin: 0.35, neck: 0.55, chest: 0.6, hands: 0.15, joints: 0.1 };
      const want = typeof to === "number" ? Object.fromEntries(BLUSH_REGIONS.map((k) => [k, usual[k] * to])) : { ...v.blushAt, ...to };
      for (const k of Object.keys(want)) if (!(k in v.blushAt)) throw new Error("unknown place: " + k);
      Object.assign(v.blushAt, want);
      tween = { from: { ...blushNow }, t: 0, seconds: Math.max(0.001, seconds) };
      return c;
    },
    blink: gaze.blink,
    wink(side = "left") { const i = side === "left" ? 0 : 1; gaze.state.lids[i] = 1; setTimeout(() => (gaze.state.lids[i] = 0), 230); },
    step(dt) {
      if (!tween) return;
      tween.t += dt;
      // Ears and chest follow the cheeks a little later.
      const late = { cheeks: 0, nose: 0.05, forehead: 0.15, chin: 0.15, ears: 0.12, neck: 0.25, chest: 0.35, hands: 0.3, joints: 0.3 };
      let done = true;
      for (const k of BLUSH_REGIONS) { const x = Math.min(1, Math.max(0, tween.t / tween.seconds - late[k]) / 1); if (x < 1) done = false; blushNow[k] = tween.from[k] + (v.blushAt[k] - tween.from[k]) * x * x * (3 - 2 * x); }
      if (done) tween = null;
    },
    save: () => copy(v),
    load(saved) { const s = copy(DEFAULTS); for (const [k, x] of Object.entries(copy(saved))) s[k] = x && typeof x === "object" && !Array.isArray(x) ? { ...s[k], ...x } : x; for (const k of Object.keys(s)) if (!(k in v)) delete s[k]; c.set(s); dirty.bake = dirty.table = dirty.shape = dirty.brows = true; return c; },
    shapeWeights() {
      const g = c.now.ageing.sag, w = { ...v.face, "average face": v.average, build: v.build, sag: g, sculpt: v.sculpt, earSet: v.earSet, legs: v.legs, chest: v.chest, foot: v.foot, heel: c.heelNow ?? v.heel, stays: c.laced || 0 };
      w["lip fullness"] = (w["lip fullness"] || 0) - 0.55 * g; w["ear size"] = (w["ear size"] || 0) + 0.3 * g; w["eye open"] = (w["eye open"] || 0) - 0.25 * g;
      v.modes.forEach((x, i) => (w["mode " + i] = x));
      return w;
    },
  };
  return c;
}
// ---------------------------------------------------------------- people
const SABLE = [[0, 1.5655, 0.142, 0.0065, 0, -0.93, -0.18], [0.01, 1.5665, 0.139, 0.0055, -0.37, 0.47, 0.3], [0.018, 1.5635, 0.133, 0.0055, -0.12, -1.18, -1.02], [0.0265, 1.5605, 0.122, 0.0065, 1.33, -0.52, -2.92], [0, 1.5535, 0.14, 0.007, 0, -1.13, -0.06], [0.012, 1.5535, 0.136, 0.006, -0.27, -0.09, -0.23], [0.021, 1.556, 0.128, 0.006, -0.17, 1.63, 0.47], [0, 1.538, 0.135, 0.01, 0, -3.2, -0.55], [0, 1.527, 0.12, 0.011, 0, 0.53, 0.59], [0.017, 1.534, 0.123, 0.011, 0.72, 1.83, -0.67], [0.03, 1.538, 0.108, 0.012, -1.36, 1.92, -1], [0.04, 1.545, 0.088, 0.013, -2.8, 0.33, 0.49], [0.049, 1.555, 0.066, 0.014, -0.91, 1.51, 0.09], [0.056, 1.568, 0.044, 0.015, 0.01, -0.27, -0.08], [0.042, 1.565, 0.098, 0.013, 0.81, -0.12, -1.87], [0.05, 1.585, 0.085, 0.014, 2.56, -0.72, 1.42], [0.055, 1.606, 0.08, 0.013, 0.28, 0.29, -0.29], [0.03, 1.522, 0.085, 0.014, 0.45, 1.31, 0.07], [0, 1.515, 0.095, 0.014, 0, 3.37, 0.21],
  // the jaw climbs to the ear, a hollow behind it
  [0.056, 1.571, 0.030, 0.009, -3.4, 0, 0], [0.054, 1.563, 0.034, 0.009, -4.2, 0, 0], [0.052, 1.554, 0.036, 0.009, -3.8, 0, 0], [0.049, 1.544, 0.042, 0.009, -2.6, 0, 0], [0.056, 1.572, 0.054, 0.007, 1.1, 0, 0], [0.053, 1.560, 0.055, 0.007, 1.5, 0, 0], [0.050, 1.550, 0.058, 0.007, 1.2, 0, 0]];
const face = (o) => ({ ...each(FACE, 0), ...o }), modes = (...m) => Array.from({ length: MODES }, (_, i) => m[i] || 0);
const PEOPLE = {
  Sable: {
    melanin: 0.025,
    // fitted to the picture by pipeline/facefit.py: jaw, chin, lips
    sculpt: SABLE, earSet: { low: [-6, -2.5, 11], high: [-2.5, 0, 3], lobe: 0.45 }, legs: 1.1, foot: 1.7, shoulders: 0.2, mouth: { border: 1, philtrum: 0.75, corners: 0.9 },
    oiliness: 0.5, lipMoist: 0.6, air: 16, cleft: 0.6, lidfold: 1, age: 0.32, wrinkles: 0.4, sun: 0, greying: 0, sagging: 0.3, lines: { ...each(LINES, 0), forehead: 0.13, frown: 0.17, "nose to mouth": 0.16, "crow's feet": -0.1, hands: 0.26, forearms: 0.2 }, circles: 0.04, blushAt: { ...each(BLUSH_REGIONS, 0), cheeks: 0.16, nose: 0.1, ears: 0.05 },
    brow: { density: 1.9, thickness: 7.4, hair: 0.62, stray: 0.02, brushed: 0.3 }, eyes: { left: "Dark hazel", rim: 0.5, bloodshot: 0.05, lid: 0.3 }, face: { "eye size": 0.8, "eye width": 0.8, "eye open": 0.3, "ear size": -0.75, "ear out": -0.35, "lip fullness": -0.3 },
    makeup: { cheek: 0.2, cheekColour: [0.66, 0.2, 0.17], lip: 0.85, lipShine: 0.6, lipColour: [0.25, 0.034, 0.042], shadow: 0.62, shadowColour: [0.115, 0.055, 0.038], liner: 0.62, mascara: 0.8, brow: 0.7 },
  },
  1: { seed: 21, melanin: 0.0055, eu: 0.45, blood: 0.0128, carotene: 0.2, oiliness: 0.4, age: 0.25, freckles: 0.75, hairMelanin: 0.42, hairRed: 0.85, veins: 0.7, circles: 0.35, eyes: { left: "Green", rim: 0.6, flecks: 0.4 }, average: 0.75, modes: modes(0.5, -0.6, 0.4, 0.3, -0.5, 0.2), face: face({ "nose length": -0.4, "lip fullness": 0.2 }), moles: 0.25 },
  2: { seed: 33, melanin: 0.011, eu: 0.65, blood: 0.0122, carotene: 0.25, age: 0.72, wrinkles: 0.6, freckles: 0.15, sunspots: 0.45, hairMelanin: 0.3, hairRed: 0.3, grey: 0.7, eyes: { left: "Blue", rim: 0.5, ageRing: 0.4, yellowing: 0.25 }, average: 0.8, modes: modes(-0.7, 0.5, 0.2, -0.6, 0.4, -0.3, 0.3), face: face({ "cheeks": -0.3 }), moles: 0.3 },
  3: { seed: 5, melanin: 0.024, eu: 0.82, blood: 0.0108, carotene: 0.75, oiliness: 0.5, age: 0.2, hairMelanin: 2.4, hairRed: 0.04, eyes: { left: "Deep brown", rim: 0.4 }, average: 0.85, modes: modes(0.6, 0.7, -0.6, 0.5, 0.3, 0.4, -0.3), face: face({ "nose bridge": -0.7, "face width": 0.35, "eye tilt": 0.5, "nose forward": -0.5 }), circles: 0.2 },
  4: { seed: 48, melanin: 0.037, eu: 0.85, blood: 0.0115, carotene: 0.55, oiliness: 0.62, age: 0.35, hairMelanin: 1.9, hairRed: 0.12, eyes: { left: "Hazel" }, average: 0.8, modes: modes(-0.4, -0.7, 0.6, 0.6, -0.4, -0.2, 0.5), face: face({ "nose length": 0.5, "nose forward": 0.4, "brow height": -0.2 }), moles: 0.35, circles: 0.55 },
  5: { seed: 52, melanin: 0.056, eu: 0.88, blood: 0.012, carotene: 0.5, oiliness: 0.65, age: 0.3, hairMelanin: 2.2, hairRed: 0.1, eyes: { left: "Brown" }, average: 0.85, modes: modes(0.8, -0.3, -0.7, -0.4, 0.5, 0.3, 0.2), face: face({ "lip fullness": 0.45, "nose width": 0.4, "cheeks": 0.4 }), melasma: 0.25 },
  6: { seed: 64, melanin: 0.084, eu: 0.9, blood: 0.0125, carotene: 0.45, oiliness: 0.65, age: 0.5, hairMelanin: 2.5, hairRed: 0.06, eyes: { left: "Brown", yellowing: 0.2 }, average: 0.85, modes: modes(-0.6, 0.4, 0.7, 0.3, 0.6, -0.5, -0.3), face: face({ "nose length": 0.3, "jaw width": 0.3 }), circles: 0.6, moles: 0.2 },
  7: { seed: 71, melanin: 0.125, eu: 0.9, blood: 0.0135, carotene: 0.4, oiliness: 0.7, age: 0.22, hairMelanin: 2.7, hairRed: 0.05, eyes: { left: "Amber" }, average: 0.85, modes: modes(0.3, 0.8, 0.3, -0.7, -0.4, 0.4, 0.4), face: face({ "lip fullness": 0.6, "nose width": 0.5, "nose bridge": -0.3 }), freckles: 0.35 },
  8: { seed: 83, melanin: 0.185, eu: 0.92, blood: 0.014, carotene: 0.35, oiliness: 0.72, age: 0.42, hairMelanin: 2.9, hairRed: 0.03, eyes: { left: "Deep brown", yellowing: 0.22 }, average: 0.85, modes: modes(-0.5, -0.5, -0.4, 0.6, 0.6, 0.6, 0.2), face: face({ "lip fullness": 0.55, "nose width": 0.6, "face width": 0.2 }), moles: 0.3 },
  9: { seed: 95, melanin: 0.265, eu: 0.93, blood: 0.0145, carotene: 0.3, oiliness: 0.75, age: 0.3, hairMelanin: 3, hairRed: 0.02, eyes: { left: "Deep brown", yellowing: 0.25 }, average: 0.85, modes: modes(0.7, 0.2, 0.8, 0.4, -0.6, -0.4, 0.5), face: face({ "lip fullness": 0.7, "nose width": 0.65, "cheeks": 0.5, "nose bridge": -0.4 }) },
  10: { seed: 104, melanin: 0.39, eu: 0.94, blood: 0.015, carotene: 0.3, oiliness: 0.78, age: 0.26, hairMelanin: 3.1, hairRed: 0.02, eyes: { left: "Deep brown", yellowing: 0.28 }, average: 0.85, modes: modes(0.2, 0.9, -0.5, 0.7, 0.3, -0.7, 0.6), face: face({ "lip fullness": 0.65, "nose width": 0.55, "chin length": 0.3 }) },
  Albinism: { seed: 12, melanin: 0.0008, eu: 0.5, blood: 0.0135, carotene: 0.15, oiliness: 0.45, age: 0.2, hairMelanin: 0.07, hairRed: 0.4, eyes: { left: "Albino", rim: 0.1 }, average: 0.85, modes: modes(0.4, 0.6, 0.6, -0.4, 0.3, 0.5, 0.2), face: face({ "lip fullness": 0.45, "nose width": 0.35 }), veins: 0.8, freckles: 0 },
  Vitiligo: { seed: 9, melanin: 0.16, eu: 0.91, blood: 0.0138, carotene: 0.35, oiliness: 0.68, age: 0.3, vitiligo: 0.6, hairMelanin: 2.8, hairRed: 0.04, eyes: { left: "Brown" }, average: 0.85, modes: modes(-0.3, 0.6, 0.5, 0.5, -0.5, 0.4, -0.4), face: face({ "lip fullness": 0.5, "nose width": 0.4 }) },
};
/** A whole new adult from one number. */
function someone(seed) {
  let a = (seed * 2654435761) >>> 0 || 1;
  const r = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; },
    g = () => Math.sqrt(-2 * Math.log(1 - r() * 0.999)) * Math.cos(6.2832 * r()), some = (p, top) => (r() < p ? r() * top : 0);
  const melanin = Math.exp(Math.log(0.0055) + r() * Math.log(0.4 / 0.0055)), dark = Math.min(1, melanin / 0.12), age = 0.08 + 0.85 * r() ** 1.3,
    light = melanin < 0.02, eye = r(), names = light ? ["Blue", "Grey", "Green", "Hazel", "Brown", "Pale blue"] : melanin < 0.06 ? ["Brown", "Hazel", "Amber", "Deep brown", "Green"] : ["Deep brown", "Deep brown", "Brown", "Amber"], left = names[Math.floor(eye * names.length)];
  const red = light && r() < 0.25;
  return {
    seed, melanin, eu: red ? 0.45 : 0.72 + 0.22 * dark, blood: 0.0095 + 0.005 * r(), carotene: 0.15 + 0.6 * r() * (1 - 0.4 * dark), oiliness: 0.3 + 0.5 * r(), pores: 0.5 + 0.45 * r(), age, wrinkles: 0.35 + 0.3 * r(), definition: 0.8 + 0.4 * r(), down: 0.3 + 0.5 * r(),
    freckles: red ? 0.5 + 0.5 * r() : some(light ? 0.5 : 0.25, 0.7), frecklesize: 0.8 + 0.5 * r(), frecklestrength: 0.7 + 0.5 * r(), freckleAt: Object.fromEntries(FRECKLE_REGIONS.map((k) => [k, 0.6 + 0.4 * r()])),
    moles: some(0.6, 0.6), sunspots: some(age, age * 0.9), melasma: some(0.15, 0.7), vitiligo: some(0.02, 0.7), blemishes: some(0.3, 0.45), scars: some(0.12, 0.5), veins: 0.3 + 0.5 * r(), circles: 0.1 + 0.6 * r(), tan: 0,
    blushAt: each(BLUSH_REGIONS, 0), pallor: 0, cold: 0,
    hairMelanin: red ? 0.35 + 0.3 * r() : light ? 0.25 + 2 * r() : 1.8 + 1.3 * r(), hairRed: red ? 0.85 : 0.18 * r(), grey: age > 0.55 ? r() * (age - 0.35) * 1.4 : 0,
    eyes: { left, right: r() < 0.012 ? names[Math.floor(r() * names.length)] : null, rim: 0.25 + 0.5 * r(), flecks: some(0.3, 0.8), wedge: r() < 0.03 ? 0.6 : 0, yellowing: 0.06 + 0.2 * dark, ageRing: age > 0.7 ? r() * 0.6 : 0, bloodshot: 0.03 + 0.12 * r() },
    average: 0.85, build: 0, face: Object.fromEntries(FACE.map((k) => [k, Math.max(-1, Math.min(1, g() * 0.32))])), modes: Array.from({ length: MODES }, () => Math.max(-1.6, Math.min(1.6, g() * 0.6))),
  };
}
return { PEOPLE, browColour, createCharacter, hairColour, irisNumbers };
})();
// ---------------------------------------------------------------- wardrobe.js
const wardrobe_ = (() => {
// What she wears. The dress, the hair and the current model come from a copy of
// the game's own files, unchanged: only the pieces of its lighting that live
// elsewhere in the game are stood in for here.
const { settings, program, bind } = gl_;
const { VIEW, BONES, OUTPUTS } = skin_;
const { LAMPS } = light_;
const { NOISE } = bake_;
const STAND_IN = {
  view: VIEW + `
float footprint(vec3 p){return ahead.w*length(eye.xyz-p);}
vec3 locate(vec2 ndc,float depth){return vec3(0.);}
const float PI=3.14159265;
`,
  airlight: `uniform vec3 labMean; vec3 glow(vec3 p){return labMean*4.4;} const vec3 NIGHT=vec3(0.);`,
  dither: `float grain(){return fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));}
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}`,
  lamplight: LAMPS.replace("uniform samplerCube around;", "") + `float reaches(int s,vec3 v,float b){return 1.;}`,
  portrait: `float blocked(int i,vec3 p,float s,float b,float t){float g;return 1.-lampReach(i,p,normalize(lampDir[i]),g);}`,
};
async function loadGame(gl, base) {
  const [figure, heroine, data] = await Promise.all([
    fetch(base + "figure.js").then((r) => r.text()), fetch(base + "heroine.js").then((r) => r.text()), fetch(base + "figure.gz").then((r) => r.blob()),
  ]);
  const { loadFigure, heroineGPU, figureVertex, figureFragment } = new Function("view", "airlight", "dither", "lamplight", "portrait",
    figure + "\n" + heroine + "\nreturn {loadFigure,heroineGPU,figureVertex,figureFragment};")(...["view", "airlight", "dither", "lamplight", "portrait"].map((k) => STAND_IN[k]));
  const rig = await loadFigure(data), costume = heroineGPU(gl, rig),
    several = figureFragment.replace("layout(location=0) out vec4 pixel;", OUTPUTS + "\nvec4 pixel;").replace("void main(){", "void herself(){") + "\nvoid main(){herself();plain(pixel.rgb);}",
    one = figureFragment;
  const programs = { full: program(gl, figureVertex, several, "#define FULL\n"), light: program(gl, figureVertex, one), mask: program(gl, figureVertex, "void main(){}", "#define MASK\n") };
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const feed = (i, d, wide, kind, normalized, whole) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(i);
    if (whole) gl.vertexAttribIPointer(i, wide, kind, 0, 0);
    else gl.vertexAttribPointer(i, wide, kind, normalized, 0, 0);
  };
  feed(0, rig.mesh.position, 4, gl.SHORT, false);
  feed(1, rig.mesh.normal, 4, gl.BYTE, true);
  feed(2, rig.mesh.bone, 4, gl.UNSIGNED_BYTE, false, true);
  feed(3, rig.mesh.weight, 4, gl.UNSIGNED_BYTE, true);
  feed(4, rig.mesh.detail, 4, gl.UNSIGNED_SHORT, false);
  // Sorted by what each triangle is, so the pieces can be drawn apart.
  const P = rig.mesh.position, D = rig.mesh.detail, I = rig.mesh.index, sets = { dress: [], hair: [], bare: [] };
  for (let t = 0; t < I.length; t += 3) {
    const i = I[t], part = P[i * 4 + 3], y = P[i * 4 + 1] / 8192, tag = D[i * 4 + 3] / 4096;
    const kind = part === 6 ? "hair" : [0, 8, 9, 11].includes(part) || (part === 10 && y > 1.5 && tag < 10) ? "bare" : "dress";
    if (kind === "dress" && y > 1.56) continue; // no earrings
    sets[kind].push(I[t], I[t + 1], I[t + 2]);
  }
  const all = new Uint16Array([...sets.dress, ...sets.hair, ...sets.bare]), n = { dress: sets.dress.length, hair: sets.hair.length, bare: sets.bare.length };
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, all, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  const range = { dress: [0, n.dress], hair: [n.dress, n.hair], bare: [n.dress + n.hair, n.bare], whole: [0, all.length] };
  let fabric;
  const fitted = new Float32Array(rig.joints * 12), lampAt = new Float32Array(20), lampHue = new Float32Array(20), tiles = new Float32Array(4);
  return {
    rig, programs, costume, triangles: Object.fromEntries(Object.entries(n).map(([k, v]) => [k, v / 3])),
    update(f, dt) {
      costume.update(f, dt);
      if (!fabric) { gl.activeTexture(gl.TEXTURE12); fabric = gl.getParameter(gl.TEXTURE_BINDING_2D); gl.activeTexture(gl.TEXTURE0 + settings.unit); }
    },
    /** The dress follows her own, narrower shoulders. */
    fit(shift) { fitted.set(rig.bones); for (const [j, d] of shift) for (let r = 0; r < 3; r++) fitted[j * 12 + r * 4 + 3] += d[r]; },
    draw(u, piece, f, light, own) {
      gl.useProgram(u.program);
      costume.bind(u, (at, tex) => { for (const k of ["dye", "weave"]) if (u[k] === at) bind(gl, u, k, tex); });
      bind(gl, u, "cloth", fabric);
      if (u.cloth) gl.uniform1i(u.cloth, u["#cloth"]);
      gl.uniform4fv(u.bones, own ? fitted : rig.bones);
      gl.uniform4f(u.stand, f.x, f.y, f.z, f.yaw);
      if (u.mirror) gl.uniform1f(u.mirror, -99);
      if (light) {
        lampAt.fill(0); lampHue.fill(0); tiles.fill(-1);
        for (let i = 0; i < light.count; i++) {
          for (let k = 0; k < 3; k++) { lampAt[i * 4 + k] = light.dirs[i][k] * 6 + (k === 2 ? 1.3 : 0); lampHue[i * 4 + k] = (light.hue[i * 3 + k] * 36.35) / 0.9216; }
          lampAt[i * 4 + 3] = 30; lampHue[i * 4 + 3] = -1; tiles[i] = i;
        }
        gl.uniform4fv(u.herLamp, lampAt); gl.uniform4fv(u.herHue, lampHue); gl.uniform4fv(u.herTile, tiles);
        if (u.labMean) gl.uniform3fv(u.labMean, light.mean);
      }
      gl.bindVertexArray(vao);
      gl.drawElements(gl.TRIANGLES, range[piece][1], gl.UNSIGNED_SHORT, range[piece][0] * 2);
    },
  };
}
// The first layer: a plain top and shorts, a thin shell over the body.
const plainVertex = VIEW + BONES + `
uniform mat4 lens; uniform float lift; out vec3 p,normal,home; out vec2 uv;
void main(){skinned(position+direction*lift,direction,p,normal);home=rest;uv=at;
#ifdef MASK
    gl_Position=lens*vec4(p,1.);
#else
    gl_Position=clip*vec4(p,1.);
#endif
}`;
const COVERS = `
float covers(vec3 q){float x=abs(q.x),y=q.y,fr=1./(1.+exp(-q.z/.012)),ry=mix(.075,.100,fr);
    float scoop=(sqrt(x*x/(.074*.074)+(y-1.415)*(y-1.415)/(ry*ry))-1.)*.074,t=clamp((y-1.232)/.17,0.,1.),hole=.106+.062*pow(1.-t,2.2)-x;
    float top=min(min(y-1.128,y<1.415?scoop:x-.074),y>1.232?hole:.05); return max(top,min(1.000-y,y-.742));}
`;
const plainFragment = VIEW + OUTPUTS + LAMPS + NOISE + COVERS + `
in vec3 p,normal,home; in vec2 uv; uniform vec3 dye_; uniform float span;
void main(){
    float c=covers(home); if(c<0.)discard; vec3 N=normalize(normal),V=toward(p); if(dot(N,V)<0.)N=-N;
    float seam=smoothstep(.0095,.0085,c)*smoothstep(.0075,.0085,c),hem=smoothstep(.0085,.0,c); vec2 q=uv*span/.0016; float px=length(fwidth(q)); float rib=(sin(q.x*6.283)*.5+.5)*(1.-smoothstep(.3,.8,px)); 
    N=normalize(N+.0*V); vec3 a=dye_*(.86+.20*rib)*(1.-.45*seam)*(1.+.10*hem); a*=.92+.16*value(home*vec3(420.,300.,420.),5);
    vec3 lit=soft(N)*.95; float ndv=max(.03,dot(N,V)); vec3 s=vec3(0.);
    for(int i=0;i<lamps;i++){float g,nl=dot(N,lampDir[i]); float r=lampReach(i,p,N,g); lit+=lampHue[i]*r*max(0.,nl+.08)/1.08; vec3 H=normalize(lampDir[i]+V); s+=lampHue[i]*r*max(0.,nl)*glint(.5,max(0.,dot(N,H)),max(0.,nl),ndv,0.)*.03;}
    plain(a*lit*mix(.72,1.,smoothstep(.0,.002,c))+s+soft(N)*.05*pow5(1.-ndv)*.6);
}`;
return { loadGame, plainFragment, plainVertex };
})();
// ---------------------------------------------------------------- motion.js
const motion_ = (() => {
// How she moves through the world, for everything that hangs from her: cloth
// and hair. Her place is { x, y, z, yaw }: metres, and radians clockwise seen
// from above, as the game keeps it. Her own directions: x to her right, y
// ahead, z up.
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
function createMotion() {
  let last = null;
  const out = { yaw: 0, c: 1, s: 0, vx: 0, vy: 0, vz: 0, w: 0, thrown: false };
  /** One step. Gives her speed in her own directions and her turning, anticlockwise. */
  out.step = (place, dt) => {
    const at = { x: place?.x || 0, y: place?.y || 0, z: place?.z || 0, yaw: place?.yaw || 0 };
    out.yaw = at.yaw; out.c = Math.cos(at.yaw); out.s = Math.sin(at.yaw);
    if (!last) last = at;
    if (dt > 0) {
      const dx = at.x - last.x, dy = at.y - last.y, turn = wrap(at.yaw - last.yaw);
      out.thrown = Math.hypot(dx, dy, at.z - last.z) > Math.max(0.5, 14 * dt); // carried off: a lift, a jump on the map
      if (out.thrown) out.vx = out.vy = out.vz = out.w = 0;
      else { out.vx = (out.c * dx - out.s * dy) / dt; out.vy = (out.s * dx + out.c * dy) / dt; out.vz = (at.z - last.z) / dt; out.w = Math.max(-16, Math.min(16, -turn / dt)); }
      last = at;
    }
    return out;
  };
  /** Between the world (seen from her feet) and her own directions. */
  out.toWorld = (v) => [out.c * v[0] + out.s * v[1], out.c * v[1] - out.s * v[0], v[2]];
  out.toHer = (v) => [out.c * v[0] - out.s * v[1], out.c * v[1] + out.s * v[0], v[2]];
  /** Bone matrices, rows of 3x4, turned with her into the world. */
  out.turn = (m, to = new Float32Array(m.length)) => {
    for (let i = 0; i < m.length; i += 12) for (let k = 0; k < 4; k++) { const x = m[i + k], y = m[i + 4 + k]; to[i + k] = out.c * x + out.s * y; to[i + 4 + k] = out.c * y - out.s * x; to[i + 8 + k] = m[i + 8 + k]; }
    return to;
  };
  return out;
}
return { createMotion };
})();
// ---------------------------------------------------------------- view.js
const view_ = (() => {
// Draws the character. Full: light is kept apart from colour, spread under the
// skin on the screen, then put together. Light: one pass, light wraps round
// curves by a table.
const { settings, program, bind, texture, target, SCREEN, screen, sub, add, scale, norm, cross, dot, multiply, lookAt, perspective } = gl_;
const S = skin_;
const E = eyes_;
const { plainVertex, plainFragment, loadGame } = wardrobe_;
const { createLight } = light_;
const { createBake, skinPictures } = bake_;
const { SIZE } = biology_;
const { BLUSH_REGIONS } = regions_;
const { hairColour, browColour, irisNumbers } = character_;
const { createHair } = hair_;
const { createBrows } = brows_;
const { toenails } = feet_;
const { climate } = climate_;
const { createMotion } = motion_;
const { createGarments } = garments_;
/** Where warm air brings blood to the skin first. */
const WARMS = { cheeks: 1, nose: 0.6, ears: 0.9, forehead: 0.35, chin: 0.4, neck: 0.5, chest: 0.5, hands: 0.3, joints: 0.1 };
/** options: { rig: the game's own, then nothing of the old figure is loaded; maps: how fine the skin's pictures are, 1, .5 or .25; shade: size of the shadow pictures; base: where data/ and garments/ are } */
async function createView(canvas, body, biology, character, gameBase, options = {}) {
  const base = options.base || "", gl = !canvas.getContext ? canvas : canvas.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "high-performance", preserveDrawingBuffer: false });
  if (!gl) throw new Error("WebGL2 is missing");
  gl.getExtension("EXT_color_buffer_float"); gl.getExtension("OES_texture_float_linear");
  const timer = gl.getExtension("EXT_disjoint_timer_query_webgl2");
  const pictures_ = options.pictures || (await skinPictures(gl, body)), light = createLight(gl, options.shade), game = options.rig ? { rig: options.rig, programs: {}, triangles: {}, update() {}, fit() {}, draw() {} } : await loadGame(gl, gameBase);
  // The table of her colours takes a third of a second: worked out while the card still builds the programs.
  const mixing = async () => { if (!options.rig) return null; character.step(0); const v = { ...character.now }, w = biology.mixing(v); for (;;) { const s = w.next(); if (s.done) return { v, t: s.value }; await settings.easy(); } };
  const FULL = "#define FULL\n", MASK = "#define MASK\n", nothing = "void main(){}",
    both = (v, f) => ({ full: program(gl, v, f, FULL), light: program(gl, v, f) }),
    // a breath after every program that takes long to build, or the game would wait for all of them at once
    skinP = both(S.skinVertex, S.skinFragment), b1 = await settings.breath(), eyeP = both(E.eyeVertex, E.eyeFragment), b2 = await settings.breath(), smallP = both(E.smallVertex, E.smallFragment),
    skinM = program(gl, S.skinVertex, `in vec3 home; uniform vec3 cutA,cutB; uniform float cut; void main(){vec3 q=vec3(abs(home.x),home.yz); if(dot(q-cutA,cutB-cutA)/dot(cutB-cutA,cutB-cutA)<cut)discard;}`, MASK),
    finish = both(SCREEN, S.finish), hair = await createHair(gl, base + "data/hair.gz"), brows = createBrows(gl, body), garments = await createGarments(gl, body, base + "data/apothecary.gz", base + "garments/filigree.svg"), mixed = await mixing(), bake = await createBake(gl, body, options.maps ?? 1, pictures_, character.now); // waits for every program
  await settings.easy(); await garments.start(!options.rig); await settings.breath();
  if (!options.rig) bake.everybody(); // the lab can turn her into anybody
  // ---- buffers
  const vao = gl.createVertexArray(), buffers = {};
  gl.bindVertexArray(vao);
  const feed = (name, at, data, n, kind, unit, use, whole) => {
    const b = (buffers[name] = gl.createBuffer());
    gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, use); gl.enableVertexAttribArray(at);
    whole ? gl.vertexAttribIPointer(at, n, kind, 0, 0) : gl.vertexAttribPointer(at, n, kind, unit, 0, 0);
  };
  feed("position", 0, body.position, 3, gl.FLOAT, false, gl.DYNAMIC_DRAW); feed("normal", 1, body.normal, 3, gl.FLOAT, false, gl.DYNAMIC_DRAW);
  feed("uv", 2, body.uv, 2, gl.UNSIGNED_SHORT, true, gl.STATIC_DRAW); feed("bone", 3, body.bone, 4, gl.UNSIGNED_BYTE, false, gl.STATIC_DRAW, true); feed("weight", 4, body.weight, 4, gl.UNSIGNED_BYTE, true, gl.STATIC_DRAW);
  feed("rest", 5, body.base, 3, gl.FLOAT, false, gl.STATIC_DRAW); feed("restN", 6, body.baseNormal, 3, gl.FLOAT, false, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, body.index, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  // The flesh in the inner corners of the eyes: two small balls.
  const flesh = { vao: gl.createVertexArray(), at: gl.createBuffer(), way: gl.createBuffer(), data: null, count: 0 };
  { const dirs = [], tris = [], R = 8, C_ = 12; for (let r = 0; r <= R; r++) for (let c = 0; c <= C_; c++) { const a = (r / R) * Math.PI, b = (c / C_) * 2 * Math.PI; dirs.push([Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b)]); }
    for (let r = 0; r < R; r++) for (let c = 0; c < C_; c++) { const i = r * (C_ + 1) + c; tris.push(i, i + 1, i + C_ + 1, i + 1, i + C_ + 2, i + C_ + 1); }
    const n = dirs.length; flesh.dirs = dirs; flesh.count = tris.length * 4; flesh.data = new Float32Array(n * 12);
    gl.bindVertexArray(flesh.vao); gl.bindBuffer(gl.ARRAY_BUFFER, flesh.at); gl.bufferData(gl.ARRAY_BUFFER, n * 48, gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, flesh.way); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([...dirs, ...dirs, ...dirs, ...dirs].flat()), gl.STATIC_DRAW); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array([0, 1, 2, 3].flatMap((k) => tris.map((i) => i + n * k))), gl.STATIC_DRAW); gl.bindVertexArray(null); }
  function placeFlesh() {
    const n = flesh.dirs.length;
    for (let e = 0; e < 2; e++) { const at = (i) => [0, 1, 2].map((c) => body.position[i * 3 + c]), l = body.openings.lids[e], a = at(l.up[0]), b = at(l.up[l.up.length - 1]), out = norm(sub(b, a));
      [[a, 0.0012, 0.0030, 0.0017, 0.0017, -0.0014], [b, -0.0010, 0.0026, 0.0018, 0.0016, -0.0018]].forEach(([p, along, rx, ry, rz, dz], k) => { const c = [p[0] + out[0] * along, p[1] + out[1] * along - (k ? 0 : 0.0002), p[2] + out[2] * along + dz];
        flesh.dirs.forEach((d, i) => flesh.data.set([c[0] + d[0] * rx, c[1] + d[1] * ry, c[2] + d[2] * rz], ((e * 2 + k) * n + i) * 3)); }); }
    gl.bindBuffer(gl.ARRAY_BUFFER, flesh.at); gl.bufferSubData(gl.ARRAY_BUFFER, 0, flesh.data);
  }
  const rigT = texture(gl, gl.RGBA32F, 3, 88, { min: gl.NEAREST, mag: gl.NEAREST });
  const cube3 = (data) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_3D, t); gl.texStorage3D(gl.TEXTURE_3D, 1, gl.RGBA16F, SIZE[0], SIZE[1], SIZE[2] * 2); for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_3D, p, gl.LINEAR); for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, p, gl.CLAMP_TO_EDGE); void data; return t; },
    colourT = cube3(); // the colour of skin, and above it how far light travels in it
  const split = (() => { const { S: n, data } = S.splitTable(), t = texture(gl, gl.RG16F, n, n); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, n, n, gl.RG, gl.FLOAT, data); return t; })(),
    scatter = (() => { const { W, H, data } = S.wrapTable(), t = texture(gl, gl.R16F, W, H); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, W, H, gl.RED, gl.FLOAT, data); return t; })(),
    ubo = gl.createBuffer(), block = new Float32Array(16 + 28);
  gl.bindBuffer(gl.UNIFORM_BUFFER, ubo); gl.bufferData(gl.UNIFORM_BUFFER, block.byteLength, gl.DYNAMIC_DRAW); gl.bindBufferBase(gl.UNIFORM_BUFFER, settings.block, ubo);
  const fans = { 12: S.fan(12), 20: S.fan(20), 28: S.fan(28) };
  // ---- where the lids are, for the shade they throw on the eye
  const rims = [[], []];
  { let row = [], last = -1; const { first, count } = body.group.tears, ids = [...new Set(body.index.subarray(first, first + count))].sort((a, b) => a - b), rows = [];
    for (const i of ids) { if (body.uv[i * 2] > 100) continue; if (body.uv[i * 2 + 1] < last) { rows.push(row); row = []; } row.push(i); last = body.uv[i * 2 + 1]; }
    rows.push(row); rows.forEach((r, k) => rims[k >> 1].push(r)); }
  const lidUp = new Float32Array(34), lidLow = new Float32Array(34);
  function lidLines() {
    for (let s = 0; s < 2; s++) rims[s].forEach((row, k) => {
      const c = body.eyes[s], out = s ? -1 : 1, pts = row.map((i) => { const x = body.position[i * 3] - c[0], y = body.position[i * 3 + 1] - c[1], z = body.position[i * 3 + 2] - c[2]; return [Math.atan2(x, z) * out, Math.asin(y / Math.hypot(x, y, z))]; }).sort((a, b) => a[0] - b[0]), to = k ? lidLow : lidUp;
      for (let q = 0; q < 17; q++) { const a = (q / 16) * 2.1 - 1.05; let j = pts.findIndex((p) => p[0] > a); let e; if (j < 0) e = pts[pts.length - 1][1]; else if (j === 0) e = pts[0][1]; else { const [p0, p1] = [pts[j - 1], pts[j]]; e = p0[1] + ((a - p0[0]) / Math.max(1e-6, p1[0] - p0[0])) * (p1[1] - p0[1]); } to[s * 17 + q] = e; }
    });
  }
  // ---- pictures to draw into
  const sets = new Map(), most = () => (many_ ||= Math.min(4, ...gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES).slice(0, 1), 8) || 1); let many_ = 0;
  function pictures(w, h, full, samples = most()) {
    const key = [w, h, full, samples].join();
    if (sets.has(key)) return sets.get(key);
    if (sets.size > (options.rig ? 0 : 5)) { for (const s of sets.values()) s.drop(); sets.clear(); }
    const formats = full ? [gl.RGBA16F, gl.RGBA16F, gl.RGBA16F, gl.RGBA16F] : [gl.RGBA16F], levels = 7, made = [];
    const many = gl.createFramebuffer(); let first = null; gl.bindFramebuffer(gl.FRAMEBUFFER, many);
    formats.forEach((f, i) => { const r = gl.createRenderbuffer(); first ||= r; made.push(() => gl.deleteRenderbuffer(r)); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, f, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.RENDERBUFFER, r); });
    const z = gl.createRenderbuffer(); made.push(() => gl.deleteRenderbuffer(z)); gl.bindRenderbuffer(gl.RENDERBUFFER, z); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, z);
    gl.drawBuffers(formats.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
    const one = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, one); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, first); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, z);
    if (!settings.trust && gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error("the drawing buffer cannot be made");
    const flat = formats.map((f, i) => { const deep = full && i > 1, l = deep ? Math.min(levels, Math.floor(Math.log2(Math.max(w, h))) + 1) : 1, t = texture(gl, f, w, h, { levels: l, aniso: 0, min: deep ? gl.LINEAR_MIPMAP_LINEAR : gl.NEAREST, mag: deep ? gl.LINEAR : gl.NEAREST }), b = target(gl, [t]); made.push(() => { gl.deleteTexture(t); gl.deleteFramebuffer(b); }); return { t, b, deep }; });
    const deepT = full && options.rig ? texture(gl, gl.DEPTH_COMPONENT24, w, h, { min: gl.NEAREST, mag: gl.NEAREST }) : null, deepF = deepT && target(gl, [], deepT); if (deepT) made.push(() => { gl.deleteTexture(deepT); gl.deleteFramebuffer(deepF); });
    const from = formats.map((_, i) => gl.COLOR_ATTACHMENT0 + i), s = { w, h, many, one, flat, from, deepT, deepF, drop: () => { made.forEach((d) => d()); gl.deleteFramebuffer(many); gl.deleteFramebuffer(one); } };
    sets.set(key, s);
    return s;
  }
  // ------------------------------------------------------------ state
  const ride = createMotion(), turned = new Float32Array(88 * 12);
  const stand = { x: 0, y: 0, z: 0, yaw: 0, base: 0, floor: 0, wind: 0, windTime: 0 };
  const headBone = body.plan.dj.indexOf(body.plan.joints.indexOf("head"));
  let headRows = null, eyeState = null, clipNow = null, eyeW = null, first = true;
  const mesh = (g) => { const { first: f, count } = body.group[g]; gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, f * 2); };
  function lamps(u, s = light.state) {
    gl.uniform3fv(u.lampDir, s.dir); if (u.lampHue) gl.uniform3fv(u.lampHue, s.hue); if (u.lampSoft) gl.uniform1fv(u.lampSoft, s.soft); if (u.lampSize) gl.uniform1fv(u.lampSize, s.size); if (u.lamps) gl.uniform1i(u.lamps, s.count);
    if (u.shadeClip) gl.uniformMatrix4fv(u.shadeClip, false, s.clip); if (u.shadeSpan) gl.uniform2fv(u.shadeSpan, s.extent); if (u.sh) gl.uniform3fv(u.sh, s.sh);
    bind(gl, u, "around", s.around, gl.TEXTURE_CUBE_MAP); bind(gl, u, "split", split);
    bind(gl, u, "shades", s.shade, gl.TEXTURE_2D_ARRAY, s.compare); bind(gl, u, "depths_", s.shade, gl.TEXTURE_2D_ARRAY, s.plain); options.dress?.(u);
  }
  const at3 = (a, m) => { const o = []; for (let r = 0; r < 3; r++) o.push(m[r * 4] * a[0] + m[r * 4 + 1] * a[1] + m[r * 4 + 2] * a[2] + m[r * 4 + 3]); return o; };
  // ---- how she stands and where her head turns
  const names = ["neck_01", "Head"].map((n) => game.rig.id[n] ?? game.rig.id[n.toLowerCase()]), held = { yaw: 0, nod: 0, tilt: 0 };
  function nod(j, by, side) { // about the line from ear to ear
    const w = game.rig.world, p = game.rig.spot(j), c = Math.cos(by), s = Math.sin(by), [x, y, z] = side, k = 1 - c, R = [c + x * x * k, x * y * k - z * s, x * z * k + y * s, y * x * k + z * s, c + y * y * k, y * z * k - x * s, z * x * k - y * s, z * y * k + x * s, c + z * z * k];
    for (const i of j === names[0] ? names : [names[1]]) for (let col = 0; col < 4; col++) { const a = i * 12 + col, off = col === 3 ? p : [0, 0, 0], v = [w[a] - off[0], w[a + 4] - off[1], w[a + 8] - off[2]]; for (let r = 0; r < 3; r++) w[a + r * 4] = R[r * 3] * v[0] + R[r * 3 + 1] * v[1] + R[r * 3 + 2] * v[2] + off[r]; }
  }
  const kin = (j) => { const id = game.rig.id, all = Object.entries(id), name = all.find(([, i]) => i === j)[0], tag = name.slice(-2), stem = name.slice(0, -2), chain = { clavicle: 0, upperarm: 1, lowerarm: 2, hand: 3, thigh: 0, calf: 1, foot: 2, ball: 3 }, finger = /^(index|middle|ring|pinky|thumb)_/;
    if (finger.test(stem)) { const f = stem.split("_")[0], n = +stem.split("_")[1]; return all.filter(([s]) => s.endsWith(tag) && s.startsWith(f) && +s.split("_")[1] >= n).map(([, i]) => i); }
    const leg = /thigh|calf|foot|ball/.test(stem); return all.filter(([s]) => { if (!s.endsWith(tag)) return false; const b = s.slice(0, -2).replace("_leaf", ""); if (finger.test(b)) return !leg; return /thigh|calf|foot|ball/.test(b) === leg && chain[b] >= chain[stem]; }).map(([, i]) => i); };
  const kins = {}, family = (j) => (kins[j] ||= kin(j));
  /** Turn a joint and all it carries so that direction a becomes b. */
  function swing(j, a, b) {
    const w = game.rig.world, p = game.rig.spot(j), la = Math.hypot(...a), lb = Math.hypot(...b), v = [(a[1] * b[2] - a[2] * b[1]) / la / lb, (a[2] * b[0] - a[0] * b[2]) / la / lb, (a[0] * b[1] - a[1] * b[0]) / la / lb], c = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / la / lb, k = 1 / (1 + c);
    const R = [v[0] * v[0] * k + c, v[0] * v[1] * k - v[2], v[0] * v[2] * k + v[1], v[0] * v[1] * k + v[2], v[1] * v[1] * k + c, v[1] * v[2] * k - v[0], v[0] * v[2] * k - v[1], v[1] * v[2] * k + v[0], v[2] * v[2] * k + c];
    for (const i of family(j)) for (let col = 0; col < 4; col++) { const at = i * 12 + col, off = col === 3 ? p : [0, 0, 0], q = [w[at] - off[0], w[at + 4] - off[1], w[at + 8] - off[2]]; for (let r = 0; r < 3; r++) w[at + r * 4] = R[r * 3] * q[0] + R[r * 3 + 1] * q[1] + R[r * 3 + 2] * q[2] + off[r]; }
  }
  /** Two bones reach for a point; `out` swings the joint between them round the line to it. The end keeps its own turn. */
  function reachFor(a, b, c, move, out) {
    const rig = game.rig, w = rig.world, S = rig.spot(a), E = rig.spot(b), H = rig.spot(c), hand = family(c), keep = hand.map((i) => w.slice(i * 12, i * 12 + 12)), T = add(H, move), l1 = Math.hypot(...sub(E, S)), l2 = Math.hypot(...sub(H, E)), way = sub(T, S), d = Math.min(Math.hypot(...way), (l1 + l2) * 0.998), u = scale(way, 1 / Math.hypot(...way)), x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), r = Math.sqrt(Math.max(0, l1 * l1 - x * x));
    let q = sub(E, S); const along = q[0] * u[0] + q[1] * u[1] + q[2] * u[2]; q = sub(q, scale(u, along)); const lq = Math.hypot(...q) || 1; q = scale(q, 1 / lq);
    const s = [u[1] * q[2] - u[2] * q[1], u[2] * q[0] - u[0] * q[2], u[0] * q[1] - u[1] * q[0]], pole = add(scale(q, Math.cos(out)), s, Math.sin(out)) /* 0: as animated */, E2 = add(add(S, u, x), pole, r);
    swing(a, sub(E, S), sub(E2, S)); const e = rig.spot(b); swing(b, sub(rig.spot(c), e), sub(add(S, u, d), e));
    const end = rig.spot(c); hand.forEach((i, k) => { for (let m = 0; m < 12; m++) w[i * 12 + m] = keep[k][m]; for (let m = 0; m < 3; m++) w[i * 12 + m * 4 + 3] += end[m] - H[m]; });
  }
  /** Turn a joint and all it carries by an angle about a line through it. */
  function spin(j, by, way) {
    const w = game.rig.world, p = game.rig.spot(j), c = Math.cos(by), s = Math.sin(by), k = 1 - c, l = Math.hypot(...way) || 1, [x, y, z] = scale(way, 1 / l), R = [c + x * x * k, x * y * k - z * s, x * z * k + y * s, y * x * k + z * s, c + y * y * k, y * z * k - x * s, z * x * k - y * s, z * y * k + x * s, c + z * z * k];
    for (const i of family(j)) for (let col = 0; col < 4; col++) { const at = i * 12 + col, off = col === 3 ? p : [0, 0, 0], q = [w[at] - off[0], w[at + 4] - off[1], w[at + 8] - off[2]]; for (let r = 0; r < 3; r++) w[at + r * 4] = R[r * 3] * q[0] + R[r * 3 + 1] * q[1] + R[r * 3 + 2] * q[2] + off[r]; }
  }
  /** The arm hangs: what the clip does to it is kept only as a swing. The hand goes on in the line of the forearm, its back outward, the fingers a little curled. */
  function hang(t, k, r, left, front) {
    const rig = game.rig, { id } = rig, j = (n) => id[n + t], out = scale(left, k), down = [0, 0, -1], a = j("upperarm"), b = j("lowerarm"), h = j("hand"), mixed = (x, y, w) => norm(add(scale(x, 1 - w), y, w)), w = (typeof r.amount === "object" ? r.amount[t === "_l" ? "left" : "right"] : r.amount) ?? 1; if (w < 0.001) return;
    const S = rig.spot(a), E = rig.spot(b), H = rig.spot(h), u = norm(sub(E, S)), f = norm(sub(H, E)), wave = Math.max(-0.7, Math.min(0.7, Math.atan2(dot(u, front), -u[2]) - (r.middle ?? 0))) * r.swing + (r.lean || 0);
    const at = (fore, side) => norm(add(add(scale(down, Math.cos(fore)), front, Math.sin(fore)), out, side)), U = mixed(u, at(wave, r.out), w), bend = r.bend + Math.max(0, wave) * 0.55, F = mixed(f, at(wave + bend, r.out * 0.25), w);
    swing(a, sub(E, S), U); swing(b, sub(rig.spot(h), rig.spot(b)), F);
    const palm = rig.spot(h), mid = rig.spot(j("middle_01")), way = mixed(norm(sub(mid, palm)), norm(add(F, scale(front, 1), r.wrist || 0)), w); swing(h, sub(mid, palm), way);
    const flat = (x) => norm(sub(x, scale(way, dot(x, way)))), have = flat(sub(rig.spot(j("index_01")), rig.spot(j("pinky_01")))), want = flat(add(scale(front, Math.cos(r.turn)), out, -Math.sin(r.turn))), c = cross(have, want); spin(h, Math.atan2(dot(c, way), dot(have, want)) * w, way);
    const knuckles = flat(sub(rig.spot(j("index_01")), rig.spot(j("pinky_01")))), inward = cross(way, knuckles), side = Math.sign(dot(inward, out)) > 0 ? -1 : 1;
    ["index", "middle", "ring", "pinky"].forEach((n, i) => { let sum = 0; [["_01", "_02", 0.16], ["_02", "_03", 0.34], ["_03", "_04_leaf", 0.24]].forEach(([p, q, x]) => { sum += x * (r.curl + i * 0.16); const A = j(n + p), B = j(n + q); if (A === undefined || B === undefined) return; swing(A, sub(rig.spot(B), rig.spot(A)), mixed(norm(sub(rig.spot(B), rig.spot(A))), norm(add(add(scale(way, Math.cos(sum)), inward, side * Math.sin(sum)), knuckles, (1.2 - i) * 0.05)), w)); }); });
  }
  /** An arm that holds something goes down with its shoulder as it was set, not turned. g: how much, 0 to 1. */
  function carry(arm, as, by, g) {
    const w = game.rig.world; arm.forEach((i, k) => { const o = i * 12, m = as[k]; for (let r = 0; r < 3; r++) m[r * 4 + 3] += by[r]; if (g < 1) for (let q = 0; q < 12; q++) m[q] = w[o + q] + (m[q] - w[o + q]) * g;
      if (g < 1) { const col = (c) => [m[c], m[4 + c], m[8 + c]], x = norm(col(0)), z = norm(cross(x, col(1))), y = cross(z, x); for (let r = 0; r < 3; r++) { m[r * 4] = x[r]; m[r * 4 + 1] = y[r]; m[r * 4 + 2] = z[r]; } } w.set(m, o); });
  }
  /** Shoulders let down, hands where they were; in a held pose hands and feet are set too. */
  function bearing(s, look, turn_) {
    const { id } = game.rig, rig = game.rig, still = s.still ?? 1, left = [-Math.cos(turn_), Math.sin(turn_), 0], front = [Math.sin(turn_), Math.cos(turn_), 0];
    for (const [t, k] of [["_l", 1], ["_r", -1]]) {
      const c = id["clavicle" + t], a = id["upperarm" + t], b = id["lowerarm" + t], h = id["hand" + t]; if (c === undefined) return;
      // A shoulder that bears a raised arm is not let down.
      const U = sub(rig.spot(b), rig.spot(a)), high = Math.min(1, Math.max(0, (Math.acos(-U[2] / Math.hypot(...U)) - 0.5) / 0.9)), drop = (character.now.shoulders || 0) * (1 - high * high * (3 - 2 * high)); if (Math.abs(drop) > 1e-4) { const g = s.relax?.held?.[k > 0 ? "left" : "right"] || 0, w = rig.world, arm = g > 0 ? family(a) : [], as = arm.map((i) => w.slice(i * 12, i * 12 + 12)), H = rig.spot(h), S = rig.spot(c), A = rig.spot(a), v = sub(A, S), l = Math.hypot(...v), flat = Math.hypot(v[0], v[1]) || 1, up = Math.asin(v[2] / l) - drop, to = [(v[0] / flat) * Math.cos(up) * l, (v[1] / flat) * Math.cos(up) * l, Math.sin(up) * l]; swing(c, v, to); const by = sub(rig.spot(a), A); if (g < 1) reachFor(a, b, h, sub(add(H, by), rig.spot(h)), 0); if (g > 0) carry(arm, as, by, g); }
      const m = s.arms?.[k > 0 ? "left" : "right"]; if (m) reachFor(a, b, h, add(add(scale(left, m[0] * still), front, m[1] * still), [0, 0, 1], m[2] * still), m[3] * still); // to her left, ahead, up, and how far the elbow swings
      if (s.relax) hang(t, k, s.relax, left, front);
      const g = s.hands?.[k > 0 ? "left" : "right"]; if (g) { // turn of the wrist about her left, ahead and up; then the curl of the fingers
        const v = add(add(scale(left, g[0]), front, g[1]), [0, 0, 1], g[2]); spin(h, Math.hypot(g[0], g[1], g[2]) * still, v);
        for (const f of ["index", "middle", "ring", "pinky"]) for (const n of ["_01", "_02", "_03"]) { const j = id[f + n + t]; if (j !== undefined) spin(j, k * g[3] * still * (n === "_03" ? 0.6 : 1), sub(rig.spot(id["index_01" + t]), rig.spot(id["pinky_01" + t]))); }
      }
      const hl = turn_ + (s.hips || 0), foot = s.feet?.[k > 0 ? "left" : "right"]; if (foot) { reachFor(id["thigh" + t], id["calf" + t], id["foot" + t], add(scale([-Math.cos(hl), Math.sin(hl), 0], foot[0] * still), [Math.sin(hl), Math.cos(hl), 0], foot[1] * still), 0); rig.twist(id["foot" + t], -(foot[2] || 0) * still); }
    }
  }
  function stance(o) {
    const rig = game.rig, look = character.look, s = o.stance || {}, body_ = s.body || 0, root = rig.id.pelvis ?? rig.id.root ?? 0;
    if (body_) rig.twist(root, body_);
    if (s.hips) { rig.twist(root, s.hips); const up_ = rig.id.spine_01; if (up_ !== undefined) rig.twist(up_, -s.hips); }
    bearing(s, look, body_);
    let yaw = s.head || 0, up = s.nod || 0;
    if (look.turn > 0) { // the head takes part of the way to what the eyes follow
      const h = rig.spot(names[1]), to = look.follow === "lamp" ? add(h, ride.toHer(light.state.dirs[0] || [0, 1, 0]), 3) : look.follow === "point" ? ride.toHer(seen(look.point, o)) : look.follow === "you" && o.eye ? ride.toHer(seen(o.eye, o)) : null;
      if (to) { const d = sub(to, [h[0], h[1], h[2] + 0.09]); let a = Math.atan2(d[0], d[1]) - body_; a = Math.atan2(Math.sin(a), Math.cos(a)); if (Math.abs(a) < 2) { yaw += Math.max(-0.95, Math.min(0.95, a)) * look.turn; up += Math.max(-0.4, Math.min(0.4, Math.atan2(d[2], Math.hypot(d[0], d[1])))) * look.turn * 0.8; } }
    }
    const k = o.dt > 0 && !first ? 1 - Math.exp(-o.dt * 5) : o.dt > 0 ? 1 : 0; held.yaw += (yaw - held.yaw) * k; held.nod += (up - held.nod) * k; held.tilt += ((s.tilt || 0) - held.tilt) * k;
    if (Math.abs(held.yaw) + Math.abs(held.nod) + Math.abs(held.tilt) < 1e-4) return;
    names.forEach((j, i) => { rig.twist(j, held.yaw * (i ? 0.58 : 0.42)); const t = body_ + held.yaw * (i ? 1 : 0.42); nod(j, held.nod * (i ? 0.58 : 0.42), [Math.cos(t), -Math.sin(t), 0]); if (held.tilt) nod(j, held.tilt * (i ? 0.55 : 0.45), [Math.sin(t), Math.cos(t), 0]); });
  }
  /** Legs, forearms and hands as rounded bars the cloth keeps off. */
  function limbs() {
    const at = (s) => body.frame(s).at, out = [];
    for (const s of ["left", "right"]) {
      const hip = at(s + "_leg").slice(), knee = at(s + "_knee").slice(), foot = at(s + "_foot"), toe = at(s + "_toe_base"), elbow_ = at(s + "_elbow"), hand_ = at(s + "_hand"), tip = at(s + "_hand_middle_2");
      hip.out = knee.out = true; const f = foot.slice(); f.out = true; out.push([hip, knee, 0.088, 0.066, true], [knee, foot, 0.066, 0.052, true], [f, toe, 0.052, 0.045], [elbow_, hand_, 0.042, 0.032], [hand_, tip, 0.036, 0.022]);
    }
    return out;
  }
  let recut = false, again = false, job = null, growing = false; void recut;
  const table = (v, t = biology.table(v)) => { gl.activeTexture(gl.TEXTURE0 + settings.unit); gl.bindTexture(gl.TEXTURE_3D, colourT); [t.colour, t.travel].forEach((d, k) => gl.texSubImage3D(gl.TEXTURE_3D, 0, 0, 0, k * SIZE[2], ...SIZE, gl.RGBA, gl.FLOAT, d)); character.dirty.table = false; };
  /** Cut body, brows and clothes to the shape that is asked for. */
  const reshape = (v) => {
    const new_ = character.dirty.shape;
    if (new_) { body.shape(character.shapeWeights()); character.dirty.shape = false; garments.fit(); if (!character.dirty.brows) brows.fit(); }
    if (character.dirty.brows) { brows.lay(v.brow, v.seed); character.dirty.brows = false; }
    return new_;
  };
  /** A point of the world, seen from her feet. */
  const seen = (v, o) => { const p = o.place || {}; return [v[0] - (p.x || 0), v[1] - (p.y || 0), v[2] - (p.z || 0)]; };
  /** One step of time: pose, face, eyes, cloth, hair.
   * o: { dt, place: { x, y, z, yaw } where she stands in the world, clips: [[name, seconds, weight]] or rig: the game's own
   * rig already posed, stance: { relax … }, eye (camera), nits (how bright it is), wear, level, wind, touch, loose } */
  function step(o) {
    const { rig } = game;
    character.step(o.dt); const v = character.now;
    if (character.dirty.table) table(v);
    if (options.rig) { if (!growing) { if (character.dirty.bake) { job = bake.work({ ...v }); character.dirty.bake = false; } if (job?.next().done) job = null; } } // in a game one piece a picture
    else if (character.dirty.bake) { bake.run(v); character.dirty.bake = false; } // see paint() for the first time
    let moved = first; if (!o.dressed) { const h = o.wear === "costume" && character.costume.on.Boots ? 0.062 : null; const l = o.wear === "costume" && ["Blouse", "Waistcoat", "Bands", "Belt", "Skirt", "Apron"].some((k) => character.costume.on[k]) ? 1 : 0; if (l !== (character.laced || 0)) { character.laced = l; character.dirty.shape = true; } if (h !== character.heelNow) { character.heelNow = h; character.dirty.shape = true; } }
    if (reshape(v) || again) moved = true; again = false;
    ride.step(o.place, o.dt);
    if (o.rig) rig.world.set(o.rig.world); else { rig.clear(); for (const [name, time, w] of o.clips) rig.mix(name, time, w); rig.settle(); rig.chain(); }
    stance(o); rig.skin();
    const own = body.pose(rig.bones), bones = ride.turn(own, turned); // her own directions, and the world's (from her feet)
    stand.yaw = ride.yaw;
    if (o.turnHead) { /* the lab keeps the head as animated */ }
    game.fit(body.shift); game.update(stand, o.dt); first = false;
    gl.activeTexture(gl.TEXTURE0 + settings.unit); gl.bindTexture(gl.TEXTURE_2D, rigT); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 3, 88, gl.RGBA, gl.FLOAT, bones);
    // The eyes in the world, and where they look.
    const head = body.frame("head"), k = body.plan.dj.indexOf(body.plan.joints.indexOf("head")), m = bones.subarray(k * 12, k * 12 + 12), H = [m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]], col = (i) => [H[i], H[i + 3], H[i + 6]];
    void head; headRows = m; hair.step(m, o.dt, o.place, o.wind ? [o.wind[0], o.wind[1], 0] : undefined, ride.thrown);
    const eyes = body.eyes.map((e) => at3(e, m)), frame = { eyes, right: col(0), up: col(1), front: col(2) }, mid = scale(add(eyes[0], eyes[1]), 0.5), key = light.state.dirs[0] || [0, 1, 0];
    const you = o.eye && seen(o.eye, o); character.gaze.state.rest = v.eyes.lid; eyeState = character.gaze.update(o.dt, frame, { you: you && Math.hypot(...sub(you, mid)) > 0.3 ? you : add(mid, frame.front, 6) /* the camera is in her own head: ahead */, lamp: add(mid, key, 2.5) }, o.nits, 20 + 60 * v.age);
    const G = [0, 1].map((e) => { const y = eyeState.yaw[e], p = eyeState.pitch[e], cy = Math.cos(y), sy = Math.sin(y), cp = Math.cos(p), sp = Math.sin(p); return { z: [sy * cp, sp, cy * cp], x: [cy, 0, -sy], y: [-sy * sp, cp, -cy * sp] }; });
    eyeW = { gaze: new Float32Array(18), to: new Float32Array(18), frame, mid };
    G.forEach((g, e) => { eyeW.gaze.set([...g.x, ...g.y, ...g.z], e * 9);
      // world to eye: rows are the eye's axes in the world
      const w = [g.x, g.y, g.z].map((a) => [0, 1, 2].map((r) => H[r * 3] * a[0] + H[r * 3 + 1] * a[1] + H[r * 3 + 2] * a[2]));
      eyeW.to.set([w[0][0], w[1][0], w[2][0], w[0][1], w[1][1], w[2][1], w[0][2], w[1][2], w[2][2]], e * 9); });
    // Her lids tremble a little in every picture. A step of theirs is worth the work when it shows: up close
    // always, further off when it is a tenth of a point of the picture, and not while she looks away.
    const off = you ? Math.hypot(...sub(you, mid)) : 0, away = options.rig && you && (off < 0.3 || dot(sub(you, mid), frame.front) < -0.3 * off),
      fine = o.fine || !options.rig || (o.far ?? off) < 1.5 ? 1000 : Math.max(8, 120 / (o.far ?? off)), blink = (moved || !away) && body.lids(eyeState.closed, eyeState.squint, fine);
    if (moved || blink) { for (const k of ["position", "normal"]) { gl.bindBuffer(gl.ARRAY_BUFFER, buffers[k]); for (const [from, many] of moved ? [[0, body.count]] : body.lidRuns) gl.bufferSubData(gl.ARRAY_BUFFER, from * 12, body[k], from * 3, many * 3); } lidLines(); placeFlesh(); }
    const hips = body.frame("hips").at;
    if (o.wear === "costume" || o.wear === "plain") garments.step(o.dt, { coarse: o.coarse, idle: o.wear === "plain", level: o.level || 0, look: character.costume, bones: own, limbs: limbs(o.stance), middle: hips, wind: o.wind && ride.toHer([o.wind[0], o.wind[1], 0]), touch: o.touch && { ...o.touch, from: ride.toHer(seen(o.touch.from, o)), way: ride.toHer(o.touch.way), push: ride.toHer(o.touch.push) }, ride, loose: o.loose, settle: o.settle });
    const hw = ride.toWorld(hips); light.aim([hw[0], hw[1], hw[2] - 0.05], add(mid, frame.front, -0.045), !!o.coarse);
    return { head: frame, mid, frameOf: body.frame };
  }
  // -------------------------------------------------------- drawing
  const elbow = body.joint("left_elbow"), hand = body.joint("left_hand"), knee = body.joint("left_knee");
  const toes = toenails(body.plan);
  // Through her own eyes the neck ends in the collar, or bare where it grows out of the shoulders, and is closed there.
  const neckBone = body.plan.dj.indexOf(body.plan.joints.indexOf("neck")), COLLAR = 1.505, BARE = 1.485, rings = Object.fromEntries([COLLAR, BARE].map((y) => { const { first: f, count } = body.group.head; return [y, [...new Set(body.index.subarray(f, f + count))].filter((i) => Math.abs(body.base[i * 3 + 1] - y) < 0.012)]; }));
  function stump(u, o) {
    if (!o.own) { gl.uniform4f(u.stump, 0, 0, 0, 0); return; }
    const y = o.wear === "costume" && character.costume.on.Blouse ? COLLAR : BARE, lo = [9, 9], hi = [-9, -9], P = body.position; let rise = 0;
    for (const i of rings[y]) { rise += P[i * 3 + 1] - body.base[i * 3 + 1]; [0, 2].forEach((c, k) => { lo[k] = Math.min(lo[k], P[i * 3 + c]); hi[k] = Math.max(hi[k], P[i * 3 + c]); }); }
    gl.uniform4f(u.stump, (lo[0] + hi[0]) / 2, y + rise / rings[y].length, (lo[1] + hi[1]) / 2, y); gl.uniform2f(u.round_, (hi[0] - lo[0]) * 0.46, (hi[1] - lo[1]) * 0.46); gl.uniform1i(u.neckBone, neckBone);
    const front = rings[y].reduce((a, i) => (P[i * 3 + 2] > P[a * 3 + 2] ? i : a)); gl.uniform3f(u.plug, body.uv[front * 2] / 65535, body.uv[front * 2 + 1] / 65535, y === BARE ? 1 : 0);
  }
  const covered = (o) => o.wear === "dress" || (o.wear === "costume" && character.costume.on.Blouse && character.costume.on.Skirt), cutOf = (o) => (o.wear === "dress" ? 0.02 : o.wear === "costume" && character.costume.on.Blouse ? 0.3 : -99);
  function eyeUniforms(u) {
    const e = body.plan.eye, r = e.centre;
    gl.uniform3fv(u.restCentre0, r[0]); gl.uniform3fv(u.restCentre1, r[1]); gl.uniform3fv(u.centre, [...body.eyes[0], ...body.eyes[1]]); gl.uniformMatrix3fv(u.gaze, false, eyeW.gaze);
    gl.uniform4f(u.shapeOf, e.ball, e.cornea, 0, 0); gl.uniform3fv(u.cornea, e.offset);
  }
  /** Her outline into the depth buffer that is bound, through any matrix. i: even for all of her, odd for a picture of the head alone. */
  function outline(lens, o, i = 0) {
    const v = character.now;
    if (o.model !== "current" && !o.hollow) {
      gl.useProgram(skinM.program); bind(gl, skinM, "rig", rigT); gl.uniformMatrix4fv(skinM.lens, false, lens); gl.uniform1f(skinM.lift, 0);
      gl.uniform3fv(skinM.cutA, elbow); gl.uniform3fv(skinM.cutB, hand); gl.uniform1f(skinM.cut, -99);
      gl.bindVertexArray(vao); mesh("head"); if (!covered(o)) mesh("body");
      gl.uniform1f(skinM.cut, cutOf(o)); mesh("arms");
    }
    const u = game.programs.mask, put = !u ? () => {} : (piece, own) => { gl.useProgram(u.program); gl.uniformMatrix4fv(u.shadow, false, lens); game.draw(u, piece, stand, null, own); };
    if (o.model === "current") put("whole", false);
    else { if (o.wear === "dress") put("dress", true); if (o.wear === "costume" || o.wear === "plain") garments.draw("mask", { only: o.wear === "plain" ? "Underwear" : null, level: o.level || 0, thin: o.thin, rig: rigT, lens }); if (o.hair === "game") put("hair", true); if (o.hair === "new") hair.draw("mask", headRows, { hair: v.hair, small: i % 2 === 0, count: i % 2 ? (o.thin ? 1200 : 2600) : 0, thick: o.thin ? 0.0024 : 0.0016, segments: o.thin ? 7 : 10, lens }, null); }
  }
  function shadows(o) {
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 3);
    gl.viewport(0, 0, light.size, light.size);
    for (let i = 0; i < light.state.count * 2; i++) {
      if (o.near === false && i % 2 && o.coarse) continue; // from afar one picture of all of her is enough
      gl.bindFramebuffer(gl.FRAMEBUFFER, light.shadeF[i]);
      gl.clearBufferfv(gl.DEPTH, 0, [1]);
      const lens = light.state.clip.subarray(i * 16, i * 16 + 16);
      outline(lens, o, i);
    }
    gl.disable(gl.POLYGON_OFFSET_FILL);
  }
  /** Draw into a part of the canvas, or with `forward: true` straight into the frame buffer that is bound, among what is there:
   * linear light, one colour output, the light material, no clearing, no finishing. For a game that has its own picture.
   * o: { own: without head, face and hair, for a camera between her eyes, at: [x,y,z] where her feet are, x,y,w,h, view, eye, fov, model, wear, hair, full, exposure, raw, furnace } */
  function draw(o) {
    if (o.forward) o.full = false;
    if (o.at) { const [x, y, z] = o.at, m = o.view.slice ? o.view.slice() : [...o.view]; for (let r = 0; r < 4; r++) m[12 + r] += m[r] * x + m[4 + r] * y + m[8 + r] * z; o = { ...o, view: m, eye: sub(o.eye, o.at), at: null }; } // the camera, seen from her feet
    const v = character.now, mode = o.full ? "full" : "light", s = o.forward ? null : pictures(o.w, o.h, o.full, o.samples), hairC = hairColour(v), browC = browColour(v), wet = Math.min(1, v.wet * 1.2), air = climate(v);
    if (o.block) block.set(o.block); else { block.set(multiply(o.proj || perspective(o.fov, o.w / o.h, 0.05, 30), o.view), 0); block.set([...o.eye, 0], 16); block.set([0, 0, 0, (2 * Math.tan(o.fov / 2)) / o.h], 20); block.set([o.w, o.h, 1 / o.w, 1 / o.h], 32); block.set([0, 0, 0, 99], 36); }
    gl.bindBuffer(gl.UNIFORM_BUFFER, ubo); gl.bufferSubData(gl.UNIFORM_BUFFER, 0, block); gl.bindBufferBase(gl.UNIFORM_BUFFER, settings.block, ubo);
    if (!o.forward) { gl.bindFramebuffer(gl.FRAMEBUFFER, s.many); gl.viewport(0, 0, o.w, o.h); }
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); if (o.blend) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); }
    const back = o.furnace ? [1, 1, 1] : o.over ? [0, 0, 0] : light.state.back;
    if (o.forward); else if (o.full) { gl.clearBufferfv(gl.COLOR, 0, [...back, 1]); gl.clearBufferfv(gl.COLOR, 1, [0, 0, 0, 0]); gl.clearBufferfv(gl.COLOR, 2, [0, 0, 0, 0]); gl.clearBufferfv(gl.COLOR, 3, [0, 0, 0, 0]); } else gl.clearBufferfv(gl.COLOR, 0, [...back, 1]);
    if (!o.forward) gl.clearBufferfv(gl.DEPTH, 0, [1]);
    if (o.model === "current") { if (o.full) gl.bindFramebuffer(gl.FRAMEBUFFER, s.one); const u = game.programs[mode]; gl.useProgram(u.program); lamps(u); game.draw(u, "whole", stand, light.state, false); }
    else {
      // Skin comes first, except in the full picture: there it is the only thing that fills all four, so it is laid round what is there already.
      const t = smallP[mode], skin = () => {
      const u = skinP[mode]; gl.bindVertexArray(vao); gl.useProgram(u.program); lamps(u); bind(gl, u, "rig", rigT); bind(gl, u, "tile", bake.tile); bind(gl, u, "hide", bake.hide); bind(gl, u, "beneath", garments.beneath); bind(gl, u, "scatter", scatter);
      bind(gl, u, "skinColour", colourT, gl.TEXTURE_3D); bind(gl, u, "light", bake.pictures.light); bind(gl, u, "form", bake.pictures.form);
      gl.uniform1f(u.lift, 0); stump(u, o); if (u.micro) gl.uniform1f(u.micro, v.pores * 1.1); gl.uniform1f(u.fuzz, v.down); gl.uniform1f(u.hairy, o.hair === "none" ? 0 : 1); gl.uniform1f(u.pallor, air.pallor); gl.uniform1f(u.lipMoist, v.lipMoist); gl.uniform1f(u.cold, air.cold); gl.uniform1f(u.gloss, 0.35 + v.oiliness);
      gl.uniform3fv(u.hairColour, hairC); gl.uniform3fv(u.mudColour, o.mudColour || [0.27, 0.185, 0.12]); gl.uniform1f(u.browAmount, v.brows); gl.uniform1f(u.browPencil, v.makeup.brow); gl.uniform3fv(u.browColour, browC); bind(gl, u, "brows", brows.picture); { const k = v.makeup; gl.uniform3fv(u.cheekColour, k.cheekColour); gl.uniform3fv(u.lipColour, k.lipColour); gl.uniform4f(u.polish, ...k.nailColour, k.nails); gl.uniform3fv(u.shadowColour, k.shadowColour); gl.uniform4f(u.makeupA, k.cheek, k.lip, k.shadow, k.liner); gl.uniform3f(u.makeupB, k.lipShine, k.shimmer, k.powder); }
      gl.uniform1fv(u.blushAt, BLUSH_REGIONS.map((k) => character.blushNow[k] + air.flush * (WARMS[k] ?? 0.4)));
      if (u.worn) { const on = character.costume.on, c = o.wear === "costume", plain = o.wear === "plain"; gl.uniform4f(u.worn, plain || (c && on.Underwear && !on.Blouse) ? 1 : 0, plain || (c && on.Underwear && !on.Skirt) ? 1 : 0, c && on.Blouse ? 1 : 0, o.wear === "dress" || (c && on.Skirt) ? 1 : 0); }
      if (u.shod) gl.uniform1f(u.shod, o.wear === "costume" && character.costume.on.Boots ? 0.2 : 0);
      if (u.nailAt) { gl.uniform3fv(u.nailAt, toes.at); gl.uniform3fv(u.nailWay, toes.way); gl.uniform3fv(u.nailUp, toes.up); gl.uniform2fv(u.nailSize, toes.size); }
      gl.uniform3fv(u.foreA, elbow); gl.uniform3fv(u.foreB, hand); gl.uniform3fv(u.knee, [Math.abs(knee[0]), knee[1], knee[2]]);
      for (const g of covered(o) ? ["head", "arms"] : ["head", "arms", "body"]) { const mp = bake.maps[g]; for (const [n, t] of [["slopes", mp.slope], ["stateA", mp.a], ["stateB", mp.b], ["stateC", mp.c], ["paint", mp.paint]]) bind(gl, u, n, t); gl.uniform1f(u.part, bake.order.indexOf(g)); if (u.span) gl.uniform1f(u.span, mp.span); if (u.cut) gl.uniform1f(u.cut, cutOf(o)); mesh(g); }
      }, eyes = () => {
      gl.bindVertexArray(vao); const e = eyeP[mode], n = v.eyes, L = irisNumbers(n, "left"), R = irisNumbers(n, "right");
      gl.useProgram(e.program); lamps(e); bind(gl, e, "rig", rigT); eyeUniforms(e); gl.uniformMatrix3fv(e.toEye, false, eyeW.to);
      gl.uniform1fv(e.pupil, eyeState.pupil.map((w) => w / 2)); gl.uniform1i(e.eyeSeed, v.seed); gl.uniform4fv(e.iris, [...L.iris, ...R.iris]); gl.uniform4fv(e.ring, [...L.ring, ...R.ring]);
      gl.uniform4fv(e.wedge, [2.2, 0.5, L.iris[0] > 0.3 ? 0.02 : 0.8, n.wedge > 0 ? 1 : 0, 0.6, 0.35, 0.8, 0]); gl.uniform4f(e.white_, n.bloodshot, n.yellowing, Math.max(0, 0.35 - v.age * 0.5), n.ageRing); gl.uniform4f(e.whitePigment, n.specks, n.wetness, n.contrast, n.tired);
      gl.uniform1fv(e.lidUp, lidUp); gl.uniform1fv(e.lidLow, lidLow); mesh("eyes");
      gl.useProgram(t.program); lamps(t); bind(gl, t, "rig", rigT); gl.uniform3fv(t.hairColour, hairC.map((c) => c * 0.7 * (1 - v.makeup.mascara) + 0.003 * v.makeup.mascara)); gl.uniform1f(t.density, Math.min(1, v.lashes * (1 + 0.3 * v.makeup.mascara))); gl.uniform1f(t.damp, n.wetness);
      { const c = biology.look({ melanin: v.melanin, blood: v.blood * 1.6, eu: v.eu, carotene: v.carotene }).rgb; gl.uniform3fv(t.corner, c.map((x) => Math.max(0.004, x))); } gl.uniform1i(t.kind, 3); gl.vertexAttribI4ui(3, headBone, 0, 0, 0); gl.vertexAttrib4f(4, 1, 0, 0, 0); gl.vertexAttrib2f(2, 0, 0.5); gl.bindVertexArray(flesh.vao); gl.drawElements(gl.TRIANGLES, flesh.count, gl.UNSIGNED_SHORT, 0); gl.bindVertexArray(vao);
      gl.uniform1i(t.kind, 1); mesh("dark"); gl.uniform1i(t.kind, 0); if (v.lashes > 0) mesh("lashes");
      }, tears = () => {
      if (o.full) { gl.bindVertexArray(vao); gl.useProgram(t.program); lamps(t); bind(gl, t, "rig", rigT); }
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); gl.uniform1i(t.kind, 2); if (!o.blend) mesh("tears"); gl.disable(gl.BLEND); gl.depthMask(true); if (o.blend) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); }
      }, strands = () => {
      // The fourth number of a hair says how much of the point it covers, and is not kept: what is there then is hers.
      if (o.full) { gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ZERO, gl.ZERO, gl.ZERO); }
      if (v.brows > 0 && o.near) brows.draw(mode, headRows, { colour: browC, grey: v.grey * 0.7, wet, amount: v.brows }, lamps);
      if (o.hair === "new") { const h = v.hair, k = o.hairs ?? (o.full ? 15000 : 3600), t = 0.00078 * Math.sqrt(15000 / k) * h.thick; hair.draw(mode, headRows, { hair: h, colour: hairC, grey: v.grey, wet, small: false, count: k * h.density, thick: t, segments: o.segments || (o.full ? 20 : 11), fill: o.full ? 0.2 : 0.55 }, lamps); }
      if (o.full) gl.disable(gl.BLEND);
      }, into = (f) => o.full && gl.bindFramebuffer(gl.FRAMEBUFFER, f), nobody = o.hollow, face = !nobody && !o.own; // hollow: the clothes with nobody in them. own: she does not see her own face and hair
      into(s?.one);
      if (!nobody && !o.full) skin();
      if (face) { eyes(); if (!o.full) tears(); strands(); }
      if (o.wear === "costume" || o.wear === "plain") garments.draw(mode, { only: o.wear === "plain" ? "Underwear" : null, level: o.level || 0, thin: o.thin, rig: rigT, soil: [wet, v.mud, v.soot, character.costume.dust], mudColour: o.mudColour }, lamps);
      const d = game.programs[mode]; if (d) { gl.useProgram(d.program); lamps(d); }
      if (o.wear === "dress") game.draw(d, "dress", stand, light.state, true);
      if (o.hair === "game") game.draw(d, "hair", stand, light.state, true);
      if (!nobody && o.full) { into(s.many); skin(); into(s.one); if (face) tears(); }
    }
    gl.bindVertexArray(null); if (o.forward) return;
    // ---- one picture out of many samples
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, s.many);
    s.flat.forEach((f, i) => { gl.readBuffer(gl.COLOR_ATTACHMENT0 + i); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, f.b); gl.blitFramebuffer(0, 0, o.w, o.h, 0, 0, o.w, o.h, gl.COLOR_BUFFER_BIT, gl.NEAREST); });
    if (o.over) { gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, s.deepF); gl.blitFramebuffer(0, 0, o.w, o.h, 0, 0, o.w, o.h, gl.DEPTH_BUFFER_BIT, gl.NEAREST); }
    gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [...s.from, gl.DEPTH_ATTACHMENT]);
    gl.activeTexture(gl.TEXTURE0 + settings.unit);
    for (const f of s.flat) if (f.deep) { gl.bindTexture(gl.TEXTURE_2D, f.t); gl.generateMipmap(gl.TEXTURE_2D); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, o.into || null); gl.viewport(o.x, o.y, o.w, o.h); gl.disable(gl.DEPTH_TEST);
    if (o.over) { gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); }
    const u = finish[mode]; gl.useProgram(u.program);
    if (o.full) { ["over", "colour", "lit", "travel"].forEach((n, i) => bind(gl, u, n, s.flat[i].t)); gl.uniform4f(u.frame, o.w, o.h, o.focal || o.h / (2 * Math.tan(o.fov / 2)), o.middle ?? 0); if (o.over) { bind(gl, u, "deep", s.deepT); gl.uniform1f(u.beyond, o.beyond); } const taps = o.taps || 20; gl.uniform1i(u.taps, taps); gl.uniform2fv(u.fan, fans[taps]); } else bind(gl, u, "over", s.flat[0].t);
    gl.uniform1f(u.exposure, (o.exposure || 1) * light.state.exposure); gl.uniform1f(u.raw, o.over ? 2 : o.raw ? 1 : 0); gl.uniform1f(u.vignette, 0.35);
    // The finishing pass reads whole pixels of its own picture.
    if (u.origin) gl.uniform2f(u.origin, o.x, o.y);
    screen(gl);
    // Over a game's picture: where she is skin, the fourth number is left low, so that its film knows.
    if (o.full && o.over) { gl.uniform1f(u.raw, 3); gl.colorMask(false, false, false, true); gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA); screen(gl); gl.colorMask(true, true, true, true); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); }
  }
  /** Everything that takes long, one piece a picture: the table of colours, the shape, the skin's pictures. */
  async function paint() {
    character.step(0); const v = character.now;
    table(v, mixed && ["eu", "carotene", "base"].every((k) => mixed.v[k] === v[k]) ? mixed.t : undefined); await settings.easy();
    if (character.dirty.shape) { body.shape(character.shapeWeights()); character.dirty.shape = false; await settings.easy(); garments.fit(); await settings.easy(); if (!character.dirty.brows) brows.fit(); }
    reshape(v); await settings.breath();
    for (const g of bake.order) await bake.spread(v, g, settings.breath);
    character.dirty.bake = false;
  }
  /** For a change of clothes: heel and lacing first, then the cut, each in a picture of its own. */
  function shapeFor(heel, laced) { character.laced = laced ? 1 : 0; character.heelNow = heel ? 0.062 : null; body.shape(character.shapeWeights()); character.dirty.shape = false; recut = true; again = true; }
  function fitted() { garments.fit(); if (!character.dirty.brows) brows.fit(); recut = false; }
  /** Finer pictures of the skin while a game goes on. */
  async function refine(fine) { growing = true; job = null; try { await bake.grow({ ...character.now }, fine, settings.breath); } finally { growing = false; } }
  // ---- her clothes with nobody in them, for a picture of their own
  const HANGING = { relax: { amount: 1, swing: 0, middle: 0, lean: 0.02, out: 0.34, bend: 0.2, wrist: 0, turn: 0.3, curl: 1 } };
  /** They hang as they would on her: the body takes the shape they are cut for and stands still for a moment, and then everything is as it was. E: an engine() of their own. */
  function hung(E) {
    const { rig } = game, held = [rig.world.slice(), rig.bones.slice()], was = [character.laced, character.heelNow], other = was[0] !== 1 || was[1] !== 0.062;
    const shape = (laced, heel) => { character.laced = laced; character.heelNow = heel; body.shape(character.shapeWeights()); };
    if (other) shape(1, 0.062);
    rig.clear(); rig.mix("Idle_Loop", 0, 1); rig.settle(); rig.chain(); bearing(HANGING, character.look, 0); rig.skin();
    const bones = body.pose(rig.bones).slice(), legs = limbs().filter((l) => l[4]), middle = body.frame("hips").at.slice(), feet = ["left", "right"].map((s) => body.frame(s + "_foot").at.slice()), own = garments.again(E, bones);
    if (other) { shape(...was); again = true; }
    rig.world.set(held[0]); rig.bones.set(held[1]);
    const T = texture(gl, gl.RGBA32F, 3, 3, { min: gl.NEAREST, mag: gl.NEAREST }), rows = new Float32Array(36), look = character.costume, clean = [0, 0, 0, 0], one = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], before = own.cloth.p.slice(),
      fall = (dt, rate, settle) => own.cloth.step(dt, bones, legs, { live: true, wind: [0, 0], middle, ride: { vx: 0, vy: 0, w: rate }, settle, rounds: 4 }),
      onto = (x, y) => [0, 1, 2].flatMap((r) => [0, 1, 2, 3].map((c) => x[r * 4] * y[c] + x[r * 4 + 1] * y[4 + c] + x[r * 4 + 2] * y[8 + c] + (c === 3 ? x[r * 4 + 3] : 0))),
      carry = (at, each) => [one, ...(each || [one, one])].forEach((m, i) => rows.set(onto(at, m), i * 12));
    fall(0, 0, 240);
    return {
      /** Where her feet stood, left and right. */
      feet,
      /** The skirt swings when the whole is turned. rate: radians a second. Answers how far its points went, in metres. */
      swing(dt, rate) { before.set(own.cloth.p); fall(dt, rate); let far = 0; for (let i = 0; i < before.length; i++) far = Math.max(far, Math.abs(before[i] - own.cloth.p[i])); return far; },
      /** The box round some of them as they hang: [least, most]. */
      span(on, each) { carry(one, each); return own.span(rows, on); },
      /** Where they are seen: twelve numbers, row by row, and the same for what belongs to each foot. */
      place(at, each) {
        carry(at, each);
        gl.activeTexture(gl.TEXTURE0 + settings.unit); gl.bindTexture(gl.TEXTURE_2D, T); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 3, 3, gl.RGBA, gl.FLOAT, rows);
        garments.sheetOf(own.cloth.p, look, 1, 0, own, at);
      },
      get fine() { return garments.fine; },
      /** Into the depth buffer that is bound. on: which of the clothes. */
      mask(lens, on) { garments.draw("mask", { on, of: own, level: 0, rig: T, lens }); },
      /** Into the frame buffer that is bound. o: { on, block: as in draw(), light: a state as light.js keeps it, fine } */
      draw(o) {
        gl.bindBuffer(gl.UNIFORM_BUFFER, ubo); gl.bufferSubData(gl.UNIFORM_BUFFER, 0, o.block); gl.bindBufferBase(gl.UNIFORM_BUFFER, settings.block, ubo);
        garments.draw(o.fine && garments.fine ? "full" : "light", { on: o.on, of: own, level: 0, rig: T, soil: clean }, (u) => lamps(u, o.light));
      },
    };
  }
  /** Gives back the memory of the pictures she was drawn into. */
  function release() { for (const s of sets.values()) s.drop(); sets.clear(); }
  return { hung, refine, release, get samples() { return most(); }, outline, shapeFor, fitted, paint, hips: () => ride.toWorld(body.frame("hips").at), brow: () => add(eyeW.mid, eyeW.frame.front, -0.045), headMatrix: () => headRows, garments, hair, brows, gl, timer, light, bake, game, step, shadows, draw, stand, body, triangles: () => ({ now: Object.values(body.plan.counts).reduce((a, b) => a + b, 0), body: body.plan.counts, game: game.triangles }), eyeState: () => eyeState, lookAt, sub, norm, cross, dot };
}
return { createView };
})();
// ---------------------------------------------------------------- pipe.js
const pipe_ = (() => {
// The game's settings of the pipe, kept without ever asking the graphics card
// (a question waits for everything before it, which stops the picture). The
// calls that change them are noted as they pass by.
const CALLS = { viewport: 0, scissor: 0, blendFunc: "blendFuncSeparate", blendFuncSeparate: 0, blendEquation: "blendEquationSeparate", blendEquationSeparate: 0, cullFace: 0, frontFace: 0, depthMask: 0, depthFunc: 0, colorMask: 0, clearColor: 0, polygonOffset: 0, activeTexture: 0 };
function watch(gl, first, own) {
  if (gl.watched_) return gl.watched_;
  const g = (k) => gl.getParameter(k), SWITCHES = [gl.BLEND, gl.CULL_FACE, gl.DEPTH_TEST, gl.SCISSOR_TEST, gl.POLYGON_OFFSET_FILL, gl.SAMPLE_ALPHA_TO_COVERAGE],
    UNPACK = [gl.UNPACK_ALIGNMENT, gl.UNPACK_FLIP_Y_WEBGL, gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, gl.UNPACK_COLORSPACE_CONVERSION_WEBGL];
  // The state as it is now. Calls with numbers: a list each, which is written over and never replaced.
  const on = SWITCHES.map((k) => gl.isEnabled(k)), store = UNPACK.map(g),
    SET = { viewport: [...g(gl.VIEWPORT)], scissor: [...g(gl.SCISSOR_BOX)], blendFuncSeparate: [g(gl.BLEND_SRC_RGB), g(gl.BLEND_DST_RGB), g(gl.BLEND_SRC_ALPHA), g(gl.BLEND_DST_ALPHA)], blendEquationSeparate: [g(gl.BLEND_EQUATION_RGB), g(gl.BLEND_EQUATION_ALPHA)], cullFace: [g(gl.CULL_FACE_MODE)], frontFace: [g(gl.FRONT_FACE)], depthMask: [g(gl.DEPTH_WRITEMASK)], depthFunc: [g(gl.DEPTH_FUNC)], colorMask: [...g(gl.COLOR_WRITEMASK)], clearColor: [...g(gl.COLOR_CLEAR_VALUE)], polygonOffset: [g(gl.POLYGON_OFFSET_FACTOR), g(gl.POLYGON_OFFSET_UNITS)], activeTexture: [g(gl.ACTIVE_TEXTURE)] },
    names = Object.keys(SET), set = Object.values(SET);
  const note = (name, f) => { const go = gl[name].bind(gl); gl[name] = (a, b, c, d) => { f(a, b, c, d); go(a, b, c, d); }; };
  const turn = (to) => (k) => { const i = SWITCHES.indexOf(k); if (i >= 0) on[i] = to; };
  note("enable", turn(true)); note("disable", turn(false)); note("pixelStorei", (k, v) => { const i = UNPACK.indexOf(k); if (i >= 0) store[i] = v; });
  for (const [name, as] of Object.entries(CALLS)) {
    const v = SET[as || name], n = v.length;
    note(name, as === "blendFuncSeparate" ? (a, b) => { v[0] = v[2] = a; v[1] = v[3] = b; } : as ? (a) => { v[0] = v[1] = a; } : (a, b, c, d) => { v[0] = a; if (n > 1) v[1] = b; if (n > 2) { v[2] = c; v[3] = d; } });
  }
  // What is bound the page itself knows; these questions cost nothing.
  const BOUND = [["bindVertexArray", gl.VERTEX_ARRAY_BINDING], ["useProgram", gl.CURRENT_PROGRAM], ["bindBuffer", gl.ARRAY_BUFFER_BINDING, gl.ARRAY_BUFFER], ["bindBuffer", gl.UNIFORM_BUFFER_BINDING, gl.UNIFORM_BUFFER], ["bindBuffer", gl.PIXEL_PACK_BUFFER_BINDING, gl.PIXEL_PACK_BUFFER], ["bindRenderbuffer", gl.RENDERBUFFER_BINDING, gl.RENDERBUFFER], ["bindFramebuffer", gl.DRAW_FRAMEBUFFER_BINDING, gl.DRAW_FRAMEBUFFER], ["bindFramebuffer", gl.READ_FRAMEBUFFER_BINDING, gl.READ_FRAMEBUFFER]];
  // Which samplers she has set since the last time, one bit for each unit of hers.
  let samplers = -1; const sampler = gl.bindSampler.bind(gl);
  gl.bindSampler = (at, s) => { if (s && at >= first) samplers |= 1 << (at - first); sampler(at, s); };
  const blank = () => ({ on: [], store: [], set: set.map(() => []), bound: [] }), copy = (from, to) => { for (let i = 0; i < from.length; i++) to[i] = from[i]; };
  return (gl.watched_ = {
    /** Into `s`, which can be used again and again, or a new one. */
    keep(s = blank()) { copy(on, s.on); copy(store, s.store); for (let i = 0; i < set.length; i++) copy(set[i], s.set[i]); for (let i = 0; i < BOUND.length; i++) s.bound[i] = g(BOUND[i][1]); return s; },
    blank,
    back(s) {
      for (let i = 0; i < on.length; i++) if (on[i] !== s.on[i]) s.on[i] ? gl.enable(SWITCHES[i]) : gl.disable(SWITCHES[i]);
      for (let i = 0; i < store.length; i++) if (store[i] !== s.store[i]) gl.pixelStorei(UNPACK[i], s.store[i]);
      for (let i = 0; i < BOUND.length; i++) { const [f, , to] = BOUND[i]; to ? gl[f](to, s.bound[i]) : gl[f](s.bound[i]); }
      for (let i = 0; i < own; i++) if (samplers & (1 << i)) sampler(first + i, null);
      samplers = 0;
      for (let k = 0; k < set.length; k++) { const v = s.set[k]; for (let i = 0; i < v.length; i++) if (v[i] !== set[k][i]) { gl[names[k]](v[0], v[1], v[2], v[3]); break; } }
    },
  });
}
return { watch };
})();
// ---------------------------------------------------------------- game.js
const game_ = (() => {
// Her, for a game that has a picture of its own. The game keeps its camera,
// its lamps, its shadows and its walking; this puts the new body, the skin,
// the hair and the clothes on them. See README.md for how to call it.
const { settings, program, bind, ready, texture, target, SCREEN, screen } = gl_;
const { loadBody } = body_;
const { loadBiology } = biology_;
const { createCharacter, PEOPLE } = character_;
const { createView } = view_;
const { skinPictures, skinPrograms } = bake_;
const { clothPrograms } = garments_;
const { skinVertex, skinFragment } = skin_;
const { eyeVertex, eyeFragment, smallVertex, smallFragment } = eyes_;
const { files } = files_;
const { watch } = pipe_;
const { engine } = cloth_;
/** The places of the game, and what of the costume each thing is. */
const THINGS = { outfit: ["Blouse", "Waistcoat", "Bands", "Skirt", "Apron"], belt: ["Belt"], shoes: ["Boots"] };
/** How fine. maps: the skin's pictures. shade: her own shadows, in points. lamps: how many throw one. hairs, segments: strands. live: metres within which the cloth is worked out. */
const DETAIL = {
  high: { maps: 1, shade: 2048, lamps: 3, hairs: 9000, segments: 16, live: 18, middle: 18, far: 40 },
  medium: { maps: 0.5, shade: 1024, lamps: 2, hairs: 5000, segments: 11, live: 14, middle: 14, far: 30 },
  low: { maps: 0.25, shade: 512, lamps: 1, hairs: 2400, segments: 8, live: 9, middle: 9, far: 20 },
};
/** As in the lab, for a screen that is about her. */
const WHOLE = { maps: 1, shade: 2048, lamps: 3, hairs: 15000, segments: 20, live: 99, middle: 99, far: 999, full: true };
// ---- what every material gains: its image in a wet floor, and thin hair as dots where the game smooths over time
const HEAD = `
uniform float mirrorAt; uniform sampler2D floorSeen; uniform float dots;
`;
const TAIL = `
void main(){
    float seen=1.;
    if(mirrorAt>-90.){ vec4 f=texelFetch(floorSeen,ivec2(gl_FragCoord.xy*2.),0); float up=p.z-mirrorAt; if(up<.004||f.x<=0.)discard; seen=f.x*exp(-up*(.35+3.*f.y)); if(seen<.004)discard; }
    herself_();
    if(dots>.5&&pixel.a<.995){ float g=fract(52.9829189*fract(dot(gl_FragCoord.xy+5.588238*mod(sideY.w,64.),vec2(.06711056,.00583715)))); if(pixel.a<g)discard; pixel.a=1.; }
    if(mirrorAt>-90.)pixel=vec4(pixel.rgb*seen,seen*.8); else pixel.a=1.-flesh;
}`;
const edit = (s) => (s.includes("lampDir[3]") && s.includes("out vec4 pixel") ? s.replace("void main(){", HEAD + "void herself_(){") + TAIL : s);
// ---- how much a level, polished floor shows at every point of the picture
const FLOOR = `
in vec2 uv; layout(location=0) out vec4 o; uniform sampler2D paints,normals,depths; uniform float height; uniform vec3 eye_,ahead_,side_,up_;
void main(){
    ivec2 at=ivec2(gl_FragCoord.xy); vec4 paint=texelFetch(paints,at,0); vec3 n=texelFetch(normals,at,0).xyz*2.-1.; vec2 q=uv*2.-1.;
    vec3 way=ahead_+side_*q.x+up_*q.y,p=eye_+way*(.09/max(1.0004-(texelFetch(depths,at,0).r*2.-1.),1e-6));
    if(abs(p.z-height)>.06||n.z<.6){o=vec4(0.);return;}
    float g=1.-abs(normalize(way).z); o=vec4((.06+.94*pow(g,4.))*(1.-smoothstep(.12,.62,paint.a)),paint.a,0.,1.);
}`;
// ---- the light of the air round her, from six sides, read back a few pictures later so nothing waits
const AIR = (code) => `${code}
layout(location=0) out vec4 o; uniform vec3 chest;
void main(){int i=int(gl_FragCoord.x); vec3 N=vec3(0.); N[i>>1]=(i&1)==0?1.:-1.; o=vec4(glow(chest+N*.7+vec3(0.,0.,.2))*.15+glow(chest-N*.5+vec3(0.,0.,.6))*.05+NIGHT,1.);}`;
// ---- where the city stands between her and a lamp: written into her own shadow picture of that lamp, as something close to it
const CITY = (code) => `${code}
in vec2 uv; uniform int slot; uniform vec3 at,mid,wide_,tall_;
void main(){ vec2 q=uv*2.-1.; vec3 p=mid+wide_*q.x+tall_*q.y; if(reaches(slot,p-at,.05)>.5)discard; gl_FragDepth=0.; }`;
/**
 * options: base     where character/ is, ending in "/"
 *          rig      the game's own, from loadFigure
 *          airlight the game's GLSL for the light of the air: glow(vec3), NIGHT, and CENTER which it needs
 *          lamplight the game's GLSL for what a lamp sees of the city: reaches(slot, v, bias) on "shades". Without it lamps shine through walls
 *          detail   "high", "medium", "low", or an object like those above
 *          lean     1 where there is little memory for pictures
 *          soon     true where the complete programs will be wanted straight away: they are then built beside the others
 *          person   who, a name in PEOPLE
 */
const UNIT = 13, OWN = 19; // the texture units she uses: 13 to 31. The game keeps 0 to 12.
/** Starts the programs that take longest, before anything of her is loaded, so that they are built while it comes.
 * The same gl, soon and person as for createHeroine, and it may be left out.
 * touch(gl, program): what to do with the one that fills four pictures, see touch() in the renderer of the game.
 */
function begin(gl, { soon = false, person = "Sable", touch = null } = {}) {
  const c = createCharacter(), old = { ...settings }; c.load({ ...PEOPLE[person] });
  Object.assign(settings, { light: true, soon, early: true, later: [], edit });
  for (const [v, f] of skinPrograms(c.now)) program(gl, v, f);
  for (const [v, f] of [[skinVertex, skinFragment], [eyeVertex, eyeFragment], [smallVertex, smallFragment], ...clothPrograms()]) for (const d of soon ? ["#define FULL\n", ""] : [""]) { const u = program(gl, v, f, d); if (touch && d && f === skinFragment) touch(gl, u.program); }
  for (const k of ["light", "soon", "early", "later", "edit"]) settings[k] = old[k];
}
async function createHeroine(gl, { base = "character/", load, rig, airlight, lamplight, detail = "medium", lean = 0, soon = false, person = "Sable", report }) {
  if (gl.isContextLost()) throw new Error("the picture is lost");
  if (!gl.getExtension("EXT_color_buffer_float")) throw new Error("no float pictures");
  gl.getExtension("OES_texture_float_linear"); if (load) files.load = load;
  const street = typeof detail === "string" ? DETAIL[detail] : { ...DETAIL.medium, ...detail }, character = createCharacter();
  character.load({ ...PEOPLE[person] }); character.look.turn = 0; character.look.widest = 4.6; // the game turns her head. Pupils as wide as the dark would have them hide her eyes
  const [body, biology] = await Promise.all([loadBody(base + "data/body.gz"), loadBiology(base + "data/biology.gz")]);
  let D = street;
  // While she loads the game goes on drawing. Before every wait the pipe is put
  // back as it was, and taken up again after it.
  const pipe = watch(gl, UNIT, OWN);
  let kept = pipe.keep(), clock = performance.now(), long = []; const later = [];
  const pause = async (p) => { settings.probe?.(); long.push(Math.round(performance.now() - clock)); pipe.back(kept); try { return await p; } finally { if (gl.isContextLost()) throw new Error("the picture is lost"); kept = pipe.keep(); clock = performance.now(); } };
  /** Work that takes longer than a picture may: the game goes on in every breath. */
  async function aside(how, work) {
    const old = { ...settings }; long = []; kept = pipe.keep(); clock = performance.now();
    // How long one piece may take: more where the game itself is slow, or she would never be done.
    let began = clock, share = 8;
    const breath = async () => { const t = performance.now(); await pause(new Promise((r) => requestAnimationFrame(() => r()))); began = performance.now(); share = Math.min(30, Math.max(8, (began - t) * 0.7)); };
    Object.assign(settings, { pause, breath, easy: async () => { if (performance.now() - began > share) await breath(); } }, how);
    try { return await work(); } finally { pipe.back(kept); long.push(Math.round(performance.now() - clock)); report?.({ slices: long }); for (const k of ["light", "soon", "later", "edit", "pause", "breath", "easy"]) settings[k] = old[k]; }
  }
  const extra = { mirrorAt: -99, dots: 1, floor: null, stock: 1, eyeLight: 0.38 }, blackout = texture(gl, gl.RGBA8, 1, 1);
  const dress = (u) => { if (u.mirrorAt) gl.uniform1f(u.mirrorAt, extra.mirrorAt); if (u.dots) gl.uniform1f(u.dots, extra.dots); if (u.stock) gl.uniform1f(u.stock, extra.stock); if (u.eyeLight) gl.uniform1f(u.eyeLight, extra.eyeLight); bind(gl, u, "floorSeen", extra.floor || blackout); };
  let floorP, overP, airP, cityP, view;
  Object.assign(settings, { unit: UNIT, trust: true, lean }); // whether a frame buffer is whole is never asked: the answer waits for all that the card still has to do
  await aside({ light: true, soon, later, edit }, async () => {
    const pictures = await skinPictures(gl, body);
    floorP = program(gl, SCREEN, FLOOR); overP = program(gl, SCREEN, "in vec2 uv; layout(location=0) out vec4 o; uniform sampler2D seen; void main(){o=texture(seen,uv); if(o.a<=0.)discard;}"); airP = airlight ? program(gl, SCREEN, AIR(airlight)) : null; cityP = lamplight ? program(gl, SCREEN, CITY(lamplight)) : null;
    view = await createView(gl, body, biology, character, "", { rig, maps: D.maps, shade: D.shade, base, dress, pictures });
    await ready(gl); await view.paint(); view.bake.rest();
  });
  kept = pipe.keep();
  const { light, garments } = view, L = light.state, costume = character.costume, worn = { outfit: true, belt: true, shoes: true };
  // ---- the light of the air
  const six = texture(gl, gl.RGBA32F, 6, 1, { min: gl.NEAREST, mag: gl.NEAREST }), sixF = target(gl, [six]), store = gl.createBuffer(), got = new Float32Array(24), air = new Float32Array(27);
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, store); gl.bufferData(gl.PIXEL_PACK_BUFFER, 96, gl.STREAM_READ); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
  let fence = null, since = 1, known = false;
  /** E: light on a wall that faces each way, in the order +x -x +y -y +z -z. */
  function surround(E, ease = 1) {
    for (let c = 0; c < 3; c++) {
      const e = (i) => E[i * 4 + c] * 1.136, X = (e(0) + e(1)) / 2, Y = (e(2) + e(3)) / 2, Z = (e(4) + e(5)) / 2, all = (X + Y + Z) / 3, to = [all, (e(2) - e(3)) / 2, (e(4) - e(5)) / 2, (e(0) - e(1)) / 2, 0, 0, (Z - all) / 2, 0, (X - Y) / 2];
      for (let k = 0; k < 9; k++) air[k * 3 + c] += (to[k] - air[k * 3 + c]) * (known ? ease : 1);
    }
    known = true;
  }
  function breathe(fluence, at, dt) {
    since += dt;
    if (fence) {
      const s = gl.clientWaitSync(fence, 0, 0); if (s !== gl.ALREADY_SIGNALED && s !== gl.CONDITION_SATISFIED) return;
      gl.deleteSync(fence); fence = null; gl.bindBuffer(gl.PIXEL_PACK_BUFFER, store); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, got); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); if (got.every(isFinite)) surround(got, Math.min(1, since * 4)); since = 0;
    }
    if (!airP || !fluence || (known && since < 0.4)) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, sixF); gl.viewport(0, 0, 6, 1); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.disable(gl.SCISSOR_TEST);
    gl.useProgram(airP.program); bind(gl, airP, "fluence", fluence, gl.TEXTURE_3D); gl.uniform3fv(airP.chest, at); screen(gl);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, store); gl.readPixels(0, 0, 6, 1, gl.RGBA, gl.FLOAT, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush();
  }
  // ---- the lamps: the strongest as beams with her own shadow, what is left as light from that side
  const seen = new Map(), beams = [];
  function lamps(at, hue, feet, open, dt) {
    const all = []; beams.length = 0; const now = new Set(); L.sh.set(air); L.hue.fill(0); L.dirs = [];
    for (let i = 0; i * 4 < at.length; i++) {
      const reach = at[i * 4 + 3]; if (!(reach > 0)) continue;
      const d = [at[i * 4] - feet[0], at[i * 4 + 1] - feet[1], at[i * 4 + 2] - feet[2] - 1.15], d2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2, l = Math.sqrt(d2) || 1, k = Math.max(0, 1 - d2 / (reach * reach)) ** 2 / (d2 + 0.35), h = [0, 1, 2].map((c) => hue[i * 4 + c] * k), p = h[0] * 0.25 + h[1] * 0.6 + h[2] * 0.15;
      if (!(p > 1e-5)) continue;
      const key = [0, 1, 2].map((c) => at[i * 4 + c].toFixed(1)).join(), was = seen.get(key), free = open?.[i] ?? 1, v = was === undefined ? free : was + (free - was) * Math.min(1, dt * 6); seen.set(key, v); now.add(key);
      all.push({ d: d.map((v) => v / l), h, p: p * Math.max(0.02, v), l, v, code: hue[i * 4 + 3], at: [at[i * 4] - feet[0], at[i * 4 + 1] - feet[1], at[i * 4 + 2] - feet[2]] });
    }
    for (const k of seen.keys()) if (!now.has(k)) seen.delete(k);
    all.sort((a, b) => b.p - a.p);
    const next = all[D.lamps]?.p || 0; L.count = Math.min(D.lamps, all.length);
    all.forEach((q, i) => {
      const own = i < D.lamps ? 1 - next / q.p : 0; // so that nothing jumps when two change places
      if (i < D.lamps) { beams.push(q); L.dirs.push(q.d); L.dir.set(q.d, i * 3); L.hue.set(q.h.map((v) => v * own), i * 3); L.soft[i] = 0.0045; L.size[i] = Math.min(0.2, 0.12 / q.l); }
      for (let c = 0; c < 3; c++) { const v = q.h[c] * (1 - own) * q.v; L.sh[c] += v * 0.25; L.sh[3 + c] += v * 0.5 * q.d[1]; L.sh[6 + c] += v * 0.5 * q.d[2]; L.sh[9 + c] += v * 0.5 * q.d[0]; }
    });
    L.mean = [L.sh[0], L.sh[1], L.sh[2]];
  }
  function city(shades) {
    if (!cityP || !shades) return; gl.disable(gl.CULL_FACE); gl.depthFunc(gl.ALWAYS); let on = false;
    beams.forEach((q, i) => {
      if (!(q.code >= 0 && q.code % 1 > 0.5)) return; if (!on) { gl.useProgram(cityP.program); bind(gl, cityP, "shades", shades, gl.TEXTURE_2D_ARRAY); on = true; }
      gl.uniform1i(cityP.slot, Math.floor(q.code)); gl.uniform3fv(cityP.at, q.at);
      for (let k = 0; k < (near ? 2 : 1); k++) {
        const m = L.clip.subarray((i * 2 + k) * 16, (i * 2 + k) * 16 + 16), a = [m[0], m[4], m[8]], b = [m[1], m[5], m[9]], c = [m[2], m[6], m[10]], n = (v) => v[0] ** 2 + v[1] ** 2 + v[2] ** 2, A = n(a), B = n(b), Z = n(c); // three ways at right angles
        const hub = k ? view.brow() : [0, 0, 0.95], z = c[0] * hub[0] + c[1] * hub[1] + c[2] * hub[2]; // the plane through her middle
        gl.uniform3fv(cityP.mid, [0, 1, 2].map((j) => (-m[12] * a[j]) / A - (m[13] * b[j]) / B + (z * c[j]) / Z)); gl.uniform3fv(cityP.wide_, a.map((v) => v / A)); gl.uniform3fv(cityP.tall_, b.map((v) => v / B));
        gl.bindFramebuffer(gl.FRAMEBUFFER, light.shadeF[i * 2 + k]); gl.viewport(0, 0, light.size, light.size); screen(gl);
      }
    });
    gl.depthFunc(gl.LEQUAL);
  }
  // ---- state of the pipe: the game keeps its own
  const slate = pipe.blank(), safe = (f) => (...a) => { pipe.keep(slate); try { return f(...a); } finally { pipe.back(slate); } }; // these calls never lie within each other
  let feet = [0, 0, 0], level = 0, near = true, far = 4;
  const wrist = Object.fromEntries([["left", "_l"], ["right", "_r"]].map(([side, t]) => [side, { j: rig.id["hand" + t], at: [0, 0, 0], turn: new Array(9).fill(0) }]));
  /** Where her hands are now, while the skeleton still has all that a step adds to it. */
  function hold(yaw) {
    const c = Math.cos(yaw), s = Math.sin(yaw), w = rig.world, out = (x, y) => [c * x + s * y, c * y - s * x];
    for (const side in wrist) { const h = wrist[side], p = view.body.frame(side + "_hand").at, q = out(p[0], p[1]); h.at = [feet[0] + q[0], feet[1] + q[1], feet[2] + p[2]];
      for (let k = 0; k < 3; k++) { const a = h.j * 12 + k, v = out(w[a], w[a + 4]); h.turn[k] = v[0]; h.turn[3 + k] = v[1]; h.turn[6 + k] = w[a + 8]; } }
  }
  const keepW = new Float32Array(rig.world.length), keepB = new Float32Array(rig.bones.length), relax = { amount: { left: 1, right: 1 }, swing: 0.8, middle: 0.1, lean: 0.04, out: 0.24, bend: 0.2, wrist: 0.06, turn: 0.3, curl: 1 };
  const flags = (o = {}) => ({ x: 0, y: 0, w: 1, h: 1, fov: 1, model: "new", wear: "costume", hair: "new", near, coarse: !near, level, thin: 1, forward: true, full: false, exposure: 1, hairs: Math.round(D.hairs * (level ? 0.5 : 1)), ...o });
  // ---- changing clothes, one piece of the work a picture: off at once, then the body takes its shape, the clothes theirs, and what is new is there
  const wants = () => `${worn.shoes},${worn.outfit || worn.belt}`; // what of it the body takes part in: her heels, and being laced
  let change = -1, stepped = false, cutTo = wants();
  const show = (what) => { for (const [k, on] of Object.entries(what)) for (const p of THINGS[k]) costume.on[p] = on; };
  const has = () => Object.fromEntries(Object.keys(THINGS).map((k) => [k, costume.on[THINGS[k][0]]]));
  function dressing() {
    if (change < 0) return; const now = has();
    if (change === 0) show(Object.fromEntries(Object.keys(THINGS).map((k) => [k, now[k] && worn[k]])));
    if (change === 1) view.shapeFor(worn.shoes, worn.outfit || worn.belt); // the body
    if (change === 2) view.fitted(); // the clothes, cut to it
    if (change === 3) { if (worn.outfit && !now.outfit) garments.cloth.again(); show(worn); change = -1; cutTo = wants(); return; }
    change++;
  }
  let full = null, made = null, wanted = "street", hung = null;
  const her = {
    character, view, light, worn, get level() { return level; }, get pictureOfHer() { return last; }, get detailNow() { return D === street ? "street" : "full"; },
    /** Only the programs of the full level. For behind a title, where nobody sees that the picture waits for them. */
    programs() {
      return (made ||= aside({ light: false, later: null, edit: null }, async () => { for (const make of later.splice(0)) { make(); await settings.easy(); } await ready(gl); }));
    },
    /** Draws her with the programs of the full level, and the street's pictures. For a picture or two behind a title:
     * many drivers finish a program only when it first draws, and that can take seconds. */
    rehearse(on) { if (wanted === "full" || later.length) return; D = on ? WHOLE : street; if (!on) view.release(); },
    /** Makes the full level ready while the game goes on. Ask early; asked again it gives the same promise. */
    prepare() {
      return (full ||= Promise.resolve(made).then(() => aside({ light: false, later: null, edit: null }, async () => {
        for (const make of later.splice(0)) { make(); await settings.breath(); }
        await ready(gl); await settings.breath(); light.resize(WHOLE.shade); await settings.breath(); await view.refine(WHOLE.maps);
      })).catch((e) => { full = null; throw e; }));
    },
    /** "full" for a screen that is about her, "street" for the game. The promise tells when it is so; until then she is as she was. */
    async detail(to) { wanted = to; if (to === "full") { await her.prepare(); if (wanted === "full") D = WHOLE; } else { D = street; view.release(); } },
    /** What she has on, any mix: { outfit, belt, shoes }. What is left out stays as it is. The undergarments always stay on. */
    wear(what) {
      for (const [k, on] of Object.entries(what)) { if (!(k in THINGS)) throw new Error("no such thing: " + k); worn[k] = !!on; }
      // What only lies over the rest, a belt, needs no new cut: the cloth beneath gives way by itself, see layers.js.
      if (!stepped) { show(worn); cutTo = wants(); } else if (change >= 0 || cutTo !== wants()) change = 0; else { if (worn.outfit && !has().outfit) garments.cloth.again(); show(worn); }
      return { ...worn };
    },
    /** One step of time, after walker.update. figure: { x, y, z, yaw }.
     * o: { eye: the camera in the world, far: metres to it, calm: 1 while her arms may hang (0 to 1, or { left, right }), held: 1 for an arm that holds something, likewise: its hand keeps the turn the game gave it, walk: how much she walks, nits, wind: [x, y] metres a second squared, loose } */
    step(dt, figure, o = {}) {
      feet = [figure.x, figure.y, figure.z]; far = o.far ?? (o.eye ? Math.hypot(o.eye[0] - feet[0], o.eye[1] - feet[1], o.eye[2] - feet[2] - 1) : 4);
      // A little slack, so that it does not go to and fro.
      const edge = [0, D.middle, D.far]; while (level < 2 && far > edge[level + 1] * 1.06) level++; while (level > 0 && far < edge[level] * 0.94) level--; near = far < 7;
      dressing(); stepped = true;
      const calm = o.calm ?? 1; relax.amount = typeof calm === "number" ? { left: calm, right: calm } : calm; relax.held = typeof o.held === "number" ? { left: o.held, right: o.held } : o.held; relax.swing = 0.12 + 0.68 * (o.walk ?? 1); relax.out = worn.outfit ? 0.24 : 0.13;
      keepW.set(rig.world); keepB.set(rig.bones);
      view.step({ dt, place: figure, rig, wear: "costume", level, stance: { relax }, eye: o.eye, far: o.far, fine: !!D.full, nits: o.nits ?? 9, wind: o.wind, loose: o.loose, coarse: !near, settle: 14, dressed: change >= 0 });
      hold(figure.yaw); rig.world.set(keepW); rig.bones.set(keepB);
    },
    /** Her wrists after the last step, in the world: { left, right }, each { at: [x, y, z], turn: 9 numbers, row by row }.
     * turn has the axes of hand_l and hand_r in rig.world, so a point q of that joint is at + turn * q. */
    wrists() { const one = (h) => ({ at: h.at.slice(), turn: h.turn.slice() }); return { left: one(wrist.left), right: one(wrist.right) }; },
    /** What lights her. o: { lamps: herLamp, hues: herHue (4 numbers each, as the game keeps them), open: for each lamp 1 if her chest sees it, else 0 (for the weaker ones), shades: its pictures of what the lamps see (the fourth number of a hue says which, as in the game), around: its cube of the surroundings, fluence: its light of the air, or sides: 24 numbers, dt } Draws her own shadows. */
    lit(o) {
      if (o.sides) surround(o.sides); else breathe(o.fluence, [feet[0], feet[1], feet[2] + 1.1], o.dt ?? 0.016);
      lamps(o.lamps, o.hues, feet, o.open, o.dt ?? 0.016); if (o.around) L.around = o.around;
      const hips = view.stand && character ? view.hips() : [0, 0, 0.95]; light.aim([hips[0], hips[1], hips[2] - 0.05], view.brow(), !near);
      view.shadows(flags()); city(o.shades);
    },
    /** Her outline alone into the depth buffer that is bound, through a matrix of the game's. */
    mask(matrix) { const m = Float32Array.from(matrix); for (let r = 0; r < 4; r++) m[12 + r] += m[r] * feet[0] + m[4 + r] * feet[1] + m[8 + r] * feet[2]; gl.disable(gl.CULL_FACE); view.outline(m, flags()); },
    /** Into the frame buffer that is bound. o: { block: the 44 numbers of the game's View, mirror: height of a wet floor or nothing,
     * floor: { paints, normals, depths, w, h } for that, dots: false when the picture has several samples a point,
     * own: true for a camera between her eyes: no head, no neck above the collar, no hair. Her image in the floor stays whole } */
    draw(o) {
      const b = Float32Array.from(o.block), m = b.subarray(0, 16), wet = o.mirror !== undefined && o.mirror !== null && o.mirror > -90, z = wet ? 2 * o.mirror - feet[2] : feet[2];
      if (wet && b[19] > 0) return;
      for (let r = 0; r < 4; r++) { m[12 + r] += m[r] * feet[0] + m[4 + r] * feet[1] + m[8 + r] * z; if (wet) m[8 + r] = -m[8 + r]; }
      if (b[19] > 0) { for (let c = 0; c < 3; c++) b[16 + c] = (c === 2 ? 1 : 0) - b[20 + c] * 1000; b[23] /= 1000; b[19] = 0; } // from above, without perspective: a lens far away
      else { b[16] -= feet[0]; b[17] -= feet[1]; b[18] = wet ? 2 * o.mirror - b[18] - feet[2] : b[18] - feet[2]; }
      const into = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING), box = [0, 0, b[32], b[33]];
      if (wet) { b[32] = Math.ceil(b[32] / 2); b[33] = Math.ceil(b[33] / 2); b[34] = 1 / b[32]; b[35] = 1 / b[33]; b[23] *= 2; }
      extra.mirrorAt = wet ? o.mirror - feet[2] : -99; extra.dots = o.dots === false ? 0 : 1; extra.floor = wet ? polished(o) : null;
      if (wet) { gl.bindFramebuffer(gl.FRAMEBUFFER, half.f); gl.viewport(0, 0, b[32], b[33]); gl.colorMask(true, true, true, true); gl.depthMask(true); gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]); gl.clearBufferfv(gl.DEPTH, 0, [1]); }
      if (D.full && !wet && far < 14) { whole(b, m, into, !!o.own); return; }
      view.draw(flags({ own: !!o.own && !wet, thin: wet ? 1 : 0, block: b, w: b[32], h: b[33], near: near && !wet, hairs: Math.round(flags().hairs * (wet ? 0.35 : 1)), segments: D.segments }));
      if (wet) { gl.bindFramebuffer(gl.FRAMEBUFFER, into); gl.viewport(...box); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.useProgram(overP.program); bind(gl, overP, "seen", half.t); screen(gl); }
    },
    /** Air in degrees (sweat, flush, pallor), how wet she is, and sweat of her own from running, both 0 to 1. The skin is drawn afresh, so not every picture. */
    weather({ air: a, wet, sweat }) { const v = {}; if (sweat !== undefined && Math.abs(sweat - character.values.sweat) >= 0.1) v.sweat = sweat; if (a !== undefined && Math.abs(a - character.values.air) >= 1) v.air = a; if (wet !== undefined && Math.abs(wet - character.values.wet) >= 0.12) v.wet = wet; if (Object.keys(v).length) character.set(v); },
    /** Her clothes with nobody in them, for a picture of their own: see hung() in view.js. Made when first asked for. */
    empty() {
      return (hung ||= engine().then((E) => {
        const h = safe(() => view.hung(E))(), draw = h.draw;
        h.draw = (o) => { extra.mirrorAt = -99; extra.dots = 0; extra.floor = null; draw(o); };
        for (const k of ["place", "mask", "draw"]) h[k] = safe(h[k]);
        return h;
      }));
    },
    /** Where her eyes go: "you" (the camera), "ahead", "around", or a point in the world. */
    look(at) { if (Array.isArray(at)) { character.look.follow = "point"; character.look.point = at; } else character.look.follow = at; },
  };
  // ---- the full picture of her: with four samples a point in a picture of her own, the light spreads under the skin, then it is laid over the game's
  let bw = 0, bh = 0, last = null;
  function whole(b, m, into, own) {
    const W = b[32], H = b[33]; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    const reach = (k) => { const p = view.body.frame(k).at; return Math.hypot(p[0], p[1]) + 0.24; }, wide = Math.max(worn.outfit ? 0.6 : 0.36, reach("left_hand"), reach("right_hand")), tall = Math.max(1.95, view.body.frame("left_hand").at[2] + 0.25, view.body.frame("right_hand").at[2] + 0.25); // a drum round all of her
    for (let i = 0; i < 24; i++) { const x = Math.cos((i * Math.PI) / 6) * wide, y = Math.sin((i * Math.PI) / 6) * wide, z = i < 12 ? tall : -0.06, w = m[3] * x + m[7] * y + m[11] * z + m[15]; if (w < 0.1) { x0 = y0 = 0; x1 = W; y1 = H; break; } const px = ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w * 0.5 + 0.5) * W, py = ((m[1] * x + m[5] * y + m[9] * z + m[13]) / w * 0.5 + 0.5) * H; x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py); }
    x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0)); x1 = Math.min(W, Math.ceil(x1)); y1 = Math.min(H, Math.ceil(y1)); if (x1 <= x0 || y1 <= y0) return;
    const up = (v, most) => Math.min(most, Math.ceil(v / 128) * 128), w0 = up(x1 - x0, W), h0 = up(y1 - y0, H);
    if (w0 > bw || h0 > bh || bw > W || bh > H || w0 * h0 < bw * bh * 0.4) { bw = w0; bh = h0; } // the same size as long as it will do
    const w = bw, h = bh, x = Math.round(Math.min(Math.max(0, (x0 + x1 - w) / 2), W - w)), y = Math.round(Math.min(Math.max(0, (y0 + y1 - h) / 2), H - h)), sx = W / w, sy = H / h, tx = (W - 2 * x - w) / w, ty = (H - 2 * y - h) / h;
    for (let c = 0; c < 4; c++) { m[c * 4] = m[c * 4] * sx + m[c * 4 + 3] * tx; m[c * 4 + 1] = m[c * 4 + 1] * sy + m[c * 4 + 3] * ty; }
    const deepAt = (d) => { const p = [b[20] * d, b[21] * d, 1 + b[22] * d], f = (r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]; return (f(2) / f(3)) * 0.5 + 0.5; };
    b.set([w, h, 1 / w, 1 / h], 32); last = [w, h, w * h > 5.2e6 ? 2 : view.samples];
    view.draw(flags({ forward: false, full: true, own, over: true, into, thin: 0, block: b, x, y, w, h, focal: 1 / b[23], middle: deepAt(0), beyond: deepAt(0.95), samples: w * h > 5.2e6 ? Math.min(2, view.samples) : view.samples, segments: D.segments }));
  }
  for (const k of ["step", "lit", "mask", "draw", "release"].filter((k) => her[k])) her[k] = safe(her[k]);
  pipe.back(kept);
  let half = null, mirrorT = null, mirrorF = null, mw = 0, mh = 0;
  function polished(o) {
    const f = o.floor, b = o.block; if (mw !== f.w || mh !== f.h) { if (mirrorT) { gl.deleteTexture(mirrorT); gl.deleteFramebuffer(mirrorF); } mw = f.w; mh = f.h; mirrorT = texture(gl, gl.RGBA8, mw, mh, { min: gl.NEAREST, mag: gl.NEAREST }); mirrorF = target(gl, [mirrorT]);
      if (half) { gl.deleteTexture(half.t); gl.deleteTexture(half.z); gl.deleteFramebuffer(half.f); } const hw = Math.ceil(mw / 2), hh = Math.ceil(mh / 2), t = texture(gl, gl.RGBA16F, hw, hh), z = texture(gl, gl.DEPTH_COMPONENT24, hw, hh, { min: gl.NEAREST, mag: gl.NEAREST }); half = { t, z, f: target(gl, [t], z) }; }
    gl.bindFramebuffer(gl.FRAMEBUFFER, mirrorF); gl.viewport(0, 0, mw, mh); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.useProgram(floorP.program);
    for (const k of ["paints", "normals", "depths"]) bind(gl, floorP, k, f[k]); gl.uniform1f(floorP.height, o.mirror); gl.uniform3f(floorP.eye_, b[16], b[17], b[18]); gl.uniform3f(floorP.ahead_, b[20], b[21], b[22]); gl.uniform3f(floorP.side_, b[24], b[25], b[26]); gl.uniform3f(floorP.up_, b[28], b[29], b[30]); screen(gl);
    return mirrorT;
  }
  return her;
}
return { DETAIL, begin, createHeroine };
})();
return game_;
})();
