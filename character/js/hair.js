// Hair. A style is a list of locks: a centre line with a frame, a width and a
// height at every step. The solid shape underneath fills the depth and throws
// the shadow; the hairs are grown along the locks by the graphics card, so
// volume, looseness, thickness and number can change while she moves.
import { settings, program, bind, texture } from "./gl.js";
import { unpack } from "./files.js";
import { VIEW, OUTPUTS } from "./skin.js";
import { LAMPS } from "./light.js";
const KIND = { i2: Int16Array, u2: Uint16Array, i1: Int8Array, u1: Uint8Array };
/** Light on one hair: the shine off its scales, the light through it and the
    coloured shine from its back wall. After Marschner 2003 in the short form
    of Karis 2016. T runs to the tip. `c` is the colour of a mass of hair. */
export const STRAND = `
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
export const MOVE = `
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
    cover=min(1.,w/(least*px)); w=max(w,least*px); width_=w/px; p+=x*side*w*.5+V*.0003; across=side; shade=dk;
#ifdef MASK
    gl_Position=lens*vec4(p,1.);
#else
    gl_Position=clip*vec4(p,1.);
#endif
    if(dk<.015)gl_Position=vec4(2.,2.,2.,1.);
#ifdef MASK
    if(kind>1.5)gl_Position=vec4(2.,2.,2.,1.); // loose hairs are too fine to throw a clear shadow
#endif
}`.replace("sideScale()", "ahead.w").replace(",far=size.y>0.?0.:1.", "");
export const hairFragment = VIEW + OUTPUTS + LAMPS + STRAND + `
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
export async function createHair(gl, url) {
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
