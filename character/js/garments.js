// Garments: a pattern cut and sewn once by the tailoring scripts, then fitted
// here to whatever body wears it. Near: hanging layers are live cloth. Middle
// and far: the same clothes as one plain mesh that only follows the bones.
import { settings, program, bind, texture, target, SCREEN, screen } from "./gl.js";
import { unpack, text } from "./files.js";
import { VIEW } from "./skin.js";
import { NOISE } from "./bake.js";
import { CLOTHS, CUTS, WEAVES, clothFragment, weaveTiles } from "./fabric.js";
import { createMachine, readLines, sew } from "./embroidery.js";
import { createCloth, engine } from "./cloth.js";
import { FINISHES, createFinish, finishOf } from "./finish.js";
import { GARMENTS, SEWN, HARD, RIDES, slackOf, pressOf, laid, hidden, angle, soft, clamp, AXIS } from "./layers.js";
const KINDS = ["cotton", "worsted", "umber", "leather", "brass", "satin", "wool", "drill", "horn", "bronze", "sole", "bootleather", "lining", "cord", "jersey", "elastic"], KIND = { i2: Int16Array, u2: Uint16Array, i1: Int8Array, u1: Uint8Array, f4: Float32Array, i4: Int32Array };
/** What each net is made of, and how it is cut. */
const NETS = { under: ["lining", "under"], skirt: ["wool", "skirt"], apron: ["drill", "apron"], flap: ["drill", "flap"], tail_left: ["umber", "tail"], tail_right: ["umber", "tail"] };
/** The clothes one can take off or put on: names of the pieces they are made of. */
export const WARDROBE = {
  Blouse: ["blouse", "sleeve", "cuff", "collar", "tab", "brass_clasp", "brass_pin", "button_blouse"], Waistcoat: ["waistcoat", "piping_coat", "button_coat"], Bands: ["band", "piping_band", "tail"],
  Belt: ["belt", "strap", "brass_buckle"], Skirt: ["skirt", "under"], Apron: ["apron", "flap"], Boots: ["boot", "sole", "lace", "eyelet"],
  Underwear: ["bra", "briefs", "edging"],
};
/** The first layer is drawn only where nothing lies over it. */
const BENEATH = { bra: "Blouse", edging_top: "Blouse", briefs: "Skirt", edging_low: "Skirt" };
/** Settings of a costume. Colours are linear. */
export const COSTUME = {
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
export const clothPrograms = () => [[PIECE, clothFragment]];
export async function createGarments(gl, body, url, art) {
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
