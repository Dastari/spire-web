"use strict";
// Takes light out of the bake, or lets it in, while the game runs. The bake holds the
// sum of all lamps. It says of each lamp where it is, how strong and how far it
// reaches, so the share of one can be worked out again, by the very formula of
// pipeline/bake.cpp, for every point of light it falls on, with pictures of what the
// lamp sees for the shadows. A lamp that goes out is subtracted. Where a crate or
// barrel stood, the light it kept away is added.
//
// All of it happens on the graphics card, on the faces within reach only, in a sheet of
// their own; then the light map gets the result. Nothing needs to be baked again.
const SHEET = 1024, CUBE = 384, MOST_BOXES = 8;
const CUBE_SIDES = [[[1, 0, 0], [0, 0, -1], [0, -1, 0]], [[-1, 0, 0], [0, 0, 1], [0, -1, 0]], [[0, 1, 0], [1, 0, 0], [0, 0, 1]], [[0, -1, 0], [1, 0, 0], [0, 0, -1]], [[0, 0, 1], [1, 0, 0], [0, -1, 0]], [[0, 0, -1], [-1, 0, 0], [0, -1, 0]]]; // looking, right, up, as graphics cards count them
const REL_NEAR = 0.03, REL_FAR = 40;
const reFaces = `
precision highp isampler2D;
precision highp sampler3D;
precision highp samplerCubeShadow;
uniform isampler2D faces;
#define TEXEL(f,k) texelFetch(faces,ivec2((f)%${ROW}*7+(k),(f)/${ROW}),0)
const vec3 MID=vec3(${CX},${CY},0.);
`;
const reCast = `${reFaces}
uniform mat4 lens;uniform float units;
void main(){
    int f=gl_VertexID>>2,c=gl_VertexID&3;
    ivec4 o=TEXEL(f,0);ivec3 p=o.xyz;
    if(c==1||c==2)p+=TEXEL(f,1).xyz;
    if(c>1)p+=TEXEL(f,2).xyz;
    if(c==2)p+=TEXEL(f,3).xyz;
    // Leaves let the light by, as in the bake.
    gl_Position=(o.w&63)==16?vec4(2.,2.,2.,1.):lens*vec4(vec3(p)/units+MID,1.);
}`;
/** Lays the light of each face out in the sheet, or back into the map. */
const reSpread = `${reFaces}
layout(location=0) in ivec2 what; // face, place in the sheet
uniform vec2 whole;uniform bool back;uniform float units;
flat out int face;flat out ivec4 rect;flat out ivec2 home;flat out float own;out vec2 at;
void main(){
    int c=int[6](0,1,2,0,2,3)[gl_VertexID%6];
    ivec2 q=ivec2(c==1||c==2,c>1);
    face=what.x&0x3fffffff;own=what.x>face?1.:0.;rect=TEXEL(face,4)&65535;home=ivec2(what.y&65535,what.y>>16);
    at=vec2(q*rect.zw);
    gl_Position=vec4((vec2((back?rect.xy:home)+q*rect.zw))/whole*2.-1.,0.,1.);
}`;
const reLamp = `${reFaces}
flat in int face;flat in ivec4 rect;in vec2 at;
layout(location=0) out vec4 light;
layout(location=1) out vec4 way;
uniform float units;
uniform vec4 lamp;     // w: reach
uniform vec3 hue;
uniform vec3 from;     // the lamp again, a little beside itself: a flame is no point
uniform samplerCubeShadow seen;
uniform vec4 boxAt[${MOST_BOXES}],boxSize[${MOST_BOXES}]; // things that stand about: place and turn; size, 1 for a round one
uniform int boxes;
uniform bool opens;    // the first box is no longer there: only the light it kept away counts
float sees(vec3 p){
    vec3 d=p-from,a=abs(d);float m=max(a.x,max(a.y,a.z)),n=${REL_NEAR},f=${REL_FAR.toFixed(1)};
    m=max(n*1.01,m*.9985-.008);
    return texture(seen,vec4(d,((f+n)/(f-n)-2.*f*n/((f-n)*m))*.5+.5));
}
bool stops(int i,vec3 p,vec3 to){
    float c=cos(boxAt[i].w),s=sin(boxAt[i].w);
    mat3 M=mat3(c,-s,0.,s,c,0.,0.,0.,1.);
    vec3 o=M*(p-boxAt[i].xyz),d=M*(to-p),h=boxSize[i].xyz;
    float z0=-o.z/(abs(d.z)<1e-6?1e-6:d.z),z1=(h.z-o.z)/(abs(d.z)<1e-6?1e-6:d.z),lo=max(0.,min(z0,z1)),hi=min(1.,max(z0,z1));
    if(boxSize[i].w>.5){
        float r=h.x*.482,A=dot(d.xy,d.xy),B=dot(o.xy,d.xy),C=dot(o.xy,o.xy)-r*r,D=B*B-A*C;
        if(D<0.)return false;
        D=sqrt(D);lo=max(lo,(-B-D)/max(A,1e-9));hi=min(hi,(-B+D)/max(A,1e-9));
    }else{
        vec2 e=vec2(abs(d.x)<1e-6?1e-6:d.x,abs(d.y)<1e-6?1e-6:d.y),a=(-h.xy*.5-o.xy)/e,b=(h.xy*.5-o.xy)/e;
        lo=max(lo,max(min(a.x,b.x),min(a.y,b.y)));hi=min(hi,min(max(a.x,b.x),max(a.y,b.y)));
    }
    return hi>lo+1e-4;
}
void main(){
    vec2 k=(floor(at)+.5)/vec2(rect.zw);
    ivec4 o=TEXEL(face,0),U=TEXEL(face,1),W=TEXEL(face,2);
    vec3 u=vec3(U.xyz),v=vec3(W.xyz),p=(vec3(o.xyz)+k.x*u+k.y*v+k.x*k.y*vec3(TEXEL(face,3).xyz))/units+MID;
    vec3 x=normalize(u),N=normalize(cross(u,v)),y=cross(N,x);
    int kind=o.w&63;
    vec3 d=lamp.xyz-p;float d2=dot(d,d);
    light=vec4(0.);way=vec4(0.);
    if(d2>lamp.w*lamp.w*1.7)return;
    float ndl=dot(N,d)/sqrt(d2+.001),fade=max(0.,1.-d2/(lamp.w*lamp.w)),side=1.,pass=1.;
    vec3 tint=vec3(1.);
    if(ndl<=0.&&kind==6){side=-1.;pass=.34;vec3 a=vec3(U.w&255,U.w>>8&255,W.w&255)/255.;tint=a*a*.85+.06;}
    else if(ndl<=0.)pass=0.;
    vec3 q=p+N*(.009*side);
    float open=1.;
    if(opens){if(!stops(0,q,from))return;}
    for(int i=opens?1:0;i<boxes;i++)if(stops(i,q,from)){open=0.;break;}
    float power=abs(ndl)*fade*fade*pass/(d2+.12);
    if(power>0.)power*=open*sees(q);
    light.rgb=hue*tint*power;
    vec3 l=side<0.?N:d/sqrt(d2+.001);
    way.xy=vec2(dot(l,x),dot(l,y))*dot(light.rgb,vec3(.3,.55,.15));
    // What it gave to the air near by. The light that came off other walls goes with it.
    vec3 b=p+N*.45;vec3 e=lamp.xyz-b;float b2=dot(e,e),r=lamp.w*1.35,t=max(0.,1.-b2/(r*r));
    light.a=opens?0.:dot(hue,vec3(.3,.55,.15))*t*t/(b2+1.1)*(.3+.7*sees(b))*open;
}`;
const reOld = `${reFaces}
flat in int face;flat in ivec4 rect;in vec2 at;
layout(location=0) out vec4 light;
layout(location=1) out vec4 way;
uniform sampler2D lightmap,heading;uniform bool flat_;
void main(){
    ivec2 t=rect.xy+ivec2(at);
    light=vec4((exp2(texelFetch(lightmap,t,0).rgb*10.2)-1.)/64.,1.);
    way=vec4(flat_?vec2(0.):texelFetch(heading,t,0).rg*2.-1.,0.,1.);
}`;
const reNew = `${reFaces}
flat in int face;flat in ivec4 rect;flat in ivec2 home;flat in float own;in vec2 at;
layout(location=0) out vec4 pixel;
uniform float units;
uniform sampler2D light,way,add,ways;
uniform sampler3D fluence;
uniform vec4 boxAt[${MOST_BOXES}],boxSize[${MOST_BOXES}];
uniform int boxes;
uniform bool opens,turns;uniform vec3 hue;uniform vec2 bounce; // of the air's light, how much comes back from walls
vec3 air(vec3 p){return textureLod(fluence,vec3((p.xy-MID.xy+80.)/160.,(p.z+3.)/64.),0.).rgb;}
bool stops(int i,vec3 p,vec3 d){
    float c=cos(boxAt[i].w),s=sin(boxAt[i].w);
    mat3 M=mat3(c,-s,0.,s,c,0.,0.,0.,1.);
    vec3 o=M*(p-boxAt[i].xyz),h=boxSize[i].xyz;d=M*d;d+=vec3(lessThan(abs(d),vec3(1e-6)))*1e-6;
    vec3 a=(vec3(-h.xy*.5,0.)-o)/d,b=(vec3(h.xy*.5,h.z)-o)/d,l=min(a,b),m=max(a,b);
    return min(m.x,min(m.y,m.z))>max(0.,max(l.x,max(l.y,l.z)));
}
void main(){
    ivec2 t=home+ivec2(at);
    vec4 was=texelFetch(light,t,0),more=texelFetch(add,t,0);
    vec2 w0=texelFetch(way,t,0).xy,w1=texelFetch(ways,t,0).xy;
    vec3 now;float l0=dot(was.rgb,vec3(.3,.55,.15));vec2 lean;
    if(opens){
        vec2 k=(floor(at)+.5)/vec2(rect.zw);
        vec3 u=vec3(TEXEL(face,1).xyz),v=vec3(TEXEL(face,2).xyz),p=(vec3(TEXEL(face,0).xyz)+k.x*u+k.y*v+k.x*k.y*vec3(TEXEL(face,3).xyz))/units+MID,x=normalize(u),N=normalize(cross(u,v)),y=cross(N,x);
        // How much of the sky of this point the box took up.
        float shut=0.;
        for(int i=0;i<40;i++){float r=(float(i)+.5)/40.,a=float(i)*2.39996;vec3 d=(x*cos(a)+y*sin(a))*sqrt(r)+N*sqrt(1.-r);if(stops(0,p+N*.004,d)){bool other=false;for(int j=1;j<boxes;j++)if(stops(j,p+N*.004,d))other=true;if(!other)shut+=.025;}}
        now=was.rgb+more.rgb+shut*(air(p+N*.45)*bounce.x+vec3(.0065,.0098,.0145)*.5);
        lean=w0*l0*(1.-shut)+w1;
    }else{
        // First what came straight from the lamp, then what other walls gave back of it.
        now=max(was.rgb-more.rgb,vec3(0.));
        vec3 back=hue*more.a*bounce.y;
        now=max(now-back,now*.06);
        // Where nearly all of the light was this lamp's, little is left but the errors of the sum, and those
        // have a colour of their own. There the light has the colour of the air, and never more than it.
        vec2 k=(floor(at)+.5)/vec2(rect.zw);
        vec3 u=vec3(TEXEL(face,1).xyz),v=vec3(TEXEL(face,2).xyz),p=(vec3(TEXEL(face,0).xyz)+k.x*u+k.y*v)/units+MID,N=normalize(cross(u,v)),a=air(p+N*.6)*.5+vec3(.0065,.0098,.0145)*.4;
        float left=dot(now,vec3(.3,.55,.15))/max(l0,1e-5),doubt=max(own,1.-smoothstep(.04,.22,left));
        vec3 part=now/a;
        // Red neon takes nearly all the red and leaves the green and blue of others. What little red they
        // brought is lost in the errors of the sum, so it comes back in the colour of the air.
        float most=max(hue.r,max(hue.g,hue.b)),pure=smoothstep(.7,.9,1.-min(hue.r,min(hue.g,hue.b))/max(most,1e-5));
        vec3 sure=smoothstep(vec3(.05),vec3(.4),now/max(was.rgb,vec3(1e-5)));float sum=dot(sure,vec3(1.));
        if(pure>0.&&sum>.3){now=max(now,a*(dot(sure,part)/sum)*.85*pure*(1.-sure));now=min(now,was.rgb);part=now/a;}
        now=mix(now,a*min(own>0.?.8:4.,min(part.x,min(part.y,part.z))),doubt);
        lean=w0*l0-w1;
    }
    float l1=dot(now,vec3(.3,.55,.15));
    lean/=max(l1,1e-4);lean/=max(1.,length(lean)/.97);
    pixel=turns?vec4(lean*.5+.5,0.,1.):vec4(log2(1.+now*64.)/10.2,1.);
}`;
/** One layer of the air, less the lamp. */
const reAir = `
precision highp sampler3D;precision highp samplerCubeShadow;
in vec2 uv;
layout(location=0) out vec4 pixel;
uniform sampler2D before;uniform samplerCubeShadow seen;
uniform vec4 lamp;uniform vec3 hue,from;uniform float level;
void main(){
    ivec2 t=ivec2(gl_FragCoord.xy);
    vec3 p=vec3((gl_FragCoord.xy/128.)*160.-80.+vec2(${CX},${CY}),(level+.5)/40.*64.-3.),d=lamp.xyz-p,e=p-from,a=abs(e);
    float d2=dot(d,d),r=lamp.w*1.35,k=max(0.,1.-d2/(r*r)),m=max(a.x,max(a.y,a.z)),n=${REL_NEAR},f=${REL_FAR.toFixed(1)};
    m=max(n*1.01,m*.995-.02);
    float v=texture(seen,vec4(e,((f+n)/(f-n)-2.*f*n/((f-n)*m))*.5+.5));
    vec3 was=texelFetch(before,t,0).rgb;
    pixel=vec4(max(was-hue*k*k*v/(d2+1.1),was*.02),1.);
}`;

class Relight {
  constructor(gl, city, lent, small) {
    Object.assign(this, { gl, city, lent, small, jobs: [], spent: 0 });
    this.lamps = lent.lights.map((l, i) => ({ i, at: l.slice(0, 3), hue: l.slice(3, 6), size: l[6], reach: l[7], power: 0.3 * l[3] + 0.55 * l[4] + 0.15 * l[5], out: false }));
  }
  async start(shaders) {
    const { gl } = this, plain = "void main(){}", text = "precision highp sampler2D;\n";
    [this.cast, this.old, this.lamp, this.fresh, this.airs] = await Promise.all([shaders.make(reCast, plain), shaders.make(reSpread, text + reOld), shaders.make(reSpread, text + reLamp), shaders.make(reSpread, text + reNew), shaders.make(screenful, text + reAir)]);
    const flat = (format, size) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, format, size, size); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST); return t; };
    this.make = (size = SHEET, cube = CUBE) => {
      if (this.sheets) return;
      this.sheets = [0, 1, 2, 3].map(() => flat(gl.RGBA16F, size)); // light, way, add, ways
      this.frames = [0, 1, 2].map(() => gl.createFramebuffer());
      for (const i of [0, 1]) { gl.bindFramebuffer(gl.FRAMEBUFFER, this.frames[i]); for (const k of [0, 1]) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + k, gl.TEXTURE_2D, this.sheets[i * 2 + k], 0); gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]); }
      this.cube = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_CUBE_MAP, this.cube); gl.texStorage2D(gl.TEXTURE_CUBE_MAP, 1, gl.DEPTH_COMPONENT24, cube, cube);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_CUBE_MAP, k, v);
      this.dark = gl.createFramebuffer();
      this.list = gl.createVertexArray(); this.rows = gl.createBuffer(); gl.bindVertexArray(this.list); gl.bindBuffer(gl.ARRAY_BUFFER, this.rows); gl.enableVertexAttribArray(0); gl.vertexAttribIPointer(0, 2, gl.INT, 0, 0); gl.vertexAttribDivisor(0, 1); gl.bindVertexArray(null);
      this.level = flat(gl.RGBA16F, Math.max(size, 128));
    };
  }
  /** Many drivers finish a program only when it first draws, and five of them would hold up the picture when the
   * first lamp is shot. So each draws once behind the title, into small sheets that are thrown away again. What
   * belongs to the city is touched in a single point, and that one keeps its value: the lamp has no light. */
  rehearse() {
    if (!this.cast || this.sheets) return;
    const { gl, lent } = this, l = this.lamps[0], lamp = { ...l, hue: [0, 0, 0] }, [w, h] = lent.atlas;
    this.make(16, 16); this.reach = 1;
    const size = (u, w, h) => { gl.uniform2f(u.whole, w, h); gl.uniform1f(u.units, this.city.units); };
    const target = (i) => { gl.bindFramebuffer(gl.FRAMEBUFFER, this.frames[i]); gl.viewport(0, 0, 16, 16); };
    gl.disable(gl.SCISSOR_TEST); gl.colorMask(true, true, true, true);
    gl.bindVertexArray(this.list); gl.bindBuffer(gl.ARRAY_BUFFER, this.rows); gl.bufferData(gl.ARRAY_BUFFER, new Int32Array([0, 0]), gl.STREAM_DRAW);
    const one = () => { gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.disable(gl.CULL_FACE); gl.bindVertexArray(this.list); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, 1); };
    let u = this.old.use(); target(0); size(u, 16, 16); gl.disable(gl.BLEND); gl.uniform1i(u.back, 0); gl.uniform1i(u.flat_, lent.fine() ? 0 : 1);
    this.bind(0, u.lightmap, lent.lightmap); this.bind(1, u.heading, lent.heading); one();
    this.shadow(l.at, null, 16);
    u = this.lamp.use(); target(1); size(u, 16, 16); gl.uniform1i(u.back, 0); gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE);
    gl.uniform4f(u.lamp, ...l.at, l.reach); gl.uniform3f(u.hue, 0, 0, 0); gl.uniform3f(u.from, ...l.at); this.boxes(u, []); this.bind(0, u.seen, this.cube, gl.TEXTURE_CUBE_MAP); one();
    gl.disable(gl.BLEND);
    u = this.fresh.use(); gl.uniform1i(u.back, 1); gl.uniform3f(u.hue, 1, 1, 1); gl.uniform2f(u.bounce, ...BOUNCE); this.boxes(u, []);
    this.bind(0, u.light, this.sheets[0]); this.bind(1, u.way, this.sheets[1]); this.bind(2, u.add, this.sheets[2]); this.bind(3, u.ways, this.sheets[3]); this.bind(4, u.fluence, lent.fluence, gl.TEXTURE_3D);
    // The last point of the sheet. The face that is drawn does not reach it.
    gl.enable(gl.SCISSOR_TEST); gl.scissor(w - 1, h - 1, 1, 1);
    for (const turns of lent.fine() ? [0, 1] : [0]) { gl.uniform1i(u.turns, turns); size(u, w, h); gl.bindFramebuffer(gl.FRAMEBUFFER, this.frames[2]); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, turns ? lent.heading : lent.lightmap, 0); gl.drawBuffers([gl.COLOR_ATTACHMENT0]); gl.viewport(0, 0, w, h); one(); }
    gl.disable(gl.SCISSOR_TEST);
    this.thin(lamp, l.at);
    for (const t of [...this.sheets, this.cube, this.level, this.kept]) gl.deleteTexture(t);
    for (const f of [...this.frames, this.dark]) gl.deleteFramebuffer(f);
    gl.deleteVertexArray(this.list); gl.deleteBuffer(this.rows);
    this.sheets = this.kept = this.box = null;
    gl.depthMask(true); gl.enable(gl.DEPTH_TEST); gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  /** The faces some light can fall on, each with a place in the sheet. Several lists if one sheet is too small. */
  faces(lamps, near = null, own = null) {
    const { city } = this, d = city.data, found = [], lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (const l of lamps) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], l.at[k] - l.reach); hi[k] = Math.max(hi[k], l.at[k] + l.reach); }
    if (near) for (let k = 0; k < 3; k++) { lo[k] = Math.max(lo[k], near.at[k] - near.r); hi[k] = Math.min(hi[k], near.at[k] + near.r); }
    // A city has hundreds of thousands of faces, so they are weighed in its own whole numbers and without a single new array.
    const U = city.units, lx = (lo[0] - CX) * U, ly = (lo[1] - CY) * U, lz = lo[2] * U, hx = (hi[0] - CX) * U, hy = (hi[1] - CY) * U, hz = hi[2] * U, n_ = lamps.length,
      spots = new Float64Array(n_ * 4); // place and reach of the lamps, in the same numbers
    lamps.forEach((l, i) => spots.set([(l.at[0] - CX) * U, (l.at[1] - CY) * U, l.at[2] * U, l.reach * U], i * 4));
    for (const b of city.still) {
      if (b.x - b.ex > hi[0] || b.x + b.ex < lo[0] || b.y - b.ey > hi[1] || b.y + b.ey < lo[1] || b.z - b.ez > hi[2] || b.z + b.ez < lo[2]) continue;
      for (const [from, n] of b.ranges[0]) for (let f = from / 6, e = f + n / 6; f < e; f++) {
        const o = Math.floor(f / ROW) * WIDTH + (f % ROW) * FACE;
        let a = d[o], u = d[o + 4], v = d[o + 8], w = u + v + d[o + 12], x = Math.min(0, u, v, w), y = Math.max(0, u, v, w);
        if (a + x > hx || a + y < lx) continue;
        const m0 = a + (x + y) / 2; let r = (y - x) * (y - x);
        a = d[o + 1]; u = d[o + 5]; v = d[o + 9]; w = u + v + d[o + 13]; x = Math.min(0, u, v, w); y = Math.max(0, u, v, w);
        if (a + x > hy || a + y < ly) continue;
        const m1 = a + (x + y) / 2; r += (y - x) * (y - x);
        a = d[o + 2]; u = d[o + 6]; v = d[o + 10]; w = u + v + d[o + 14]; x = Math.min(0, u, v, w); y = Math.max(0, u, v, w);
        if (a + x > hz || a + y < lz) continue;
        const m2 = a + (x + y) / 2; r += (y - x) * (y - x);
        if ((d[o + 3] & 63) === 16 || city.gone.has(f)) continue;
        r = Math.sqrt(r) / 2;
        for (let i = 0; i < n_ * 4; i += 4) {
          const p = spots[i] - m0, q = spots[i + 1] - m1, t = spots[i + 2] - m2, far = spots[i + 3] + r;
          if (p * p + q * q + t * t < far * far) { found.push([f, d[o + 18] & 65535, d[o + 19] & 65535]); break; }
        }
      }
    }
    found.sort((a, b) => b[2] - a[2]);
    const lists = []; let now = [], x = 0, y = 0, row = 0;
    for (const [f, w, h] of found) {
      if (w > SHEET || h > SHEET) continue;
      if (x + w > SHEET) { x = 0; y += row; row = 0; }
      if (y + h > SHEET) { lists.push(now); now = []; x = y = row = 0; }
      now.push(own?.has(f) ? f | (1 << 30) : f, x | (y << 16)); x += w; row = Math.max(row, h);
    }
    if (now.length) lists.push(now);
    return lists;
  }
  bind(i, l, t, kind = this.gl.TEXTURE_2D) { const { gl } = this; if (!l) return; gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(kind, t); gl.uniform1i(l, i); }
  /** What can be seen from one spot, on the sides that are asked for. */
  shadow(at, only = null, side = CUBE) {
    const { gl, lent } = this, u = this.cast.use(), a = (REL_FAR + REL_NEAR) / (REL_FAR - REL_NEAR), b = (-2 * REL_FAR * REL_NEAR) / (REL_FAR - REL_NEAR);
    gl.uniform1i(u.faces, 5); gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, lent.sheet);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.dark); gl.viewport(0, 0, side, side); gl.bindVertexArray(lent.index); gl.uniform1f(u.units, this.city.units);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND); gl.clearDepth(1);
    // The blocks within reach are the same for all six sides.
    const near = (this.nearby ||= []), { reach } = this, [px, py, pz] = at; near.length = 0;
    for (const o of this.city.still) { const p = Math.max(0, Math.abs(o.x - px) - o.ex), q = Math.max(0, Math.abs(o.y - py) - o.ey), t = Math.max(0, Math.abs(o.z - pz) - o.ez); if (p * p + q * q + t * t <= reach * reach) near.push(o); }
    CUBE_SIDES.forEach(([z, x, y], i) => {
      if (only && !only(z)) return;
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, this.cube, 0);
      gl.drawBuffers([gl.NONE]); gl.clear(gl.DEPTH_BUFFER_BIT);
      const m = new Float32Array(16);
      for (let k = 0; k < 3; k++) { m[k * 4] = x[k]; m[k * 4 + 1] = y[k]; m[k * 4 + 2] = z[k] * a; m[k * 4 + 3] = z[k]; }
      m[12] = -V.dot(x, at); m[13] = -V.dot(y, at); m[14] = -V.dot(z, at) * a + b; m[15] = -V.dot(z, at);
      gl.uniformMatrix4fv(u.lens, false, m);
      const [x0, x1, x2] = x, [y0, y1, y2] = y, [z0, z1, z2] = z;
      for (const o of near) {
        const p = o.x - px, q = o.y - py, t = o.z - pz, { ex, ey, ez } = o, edge = p * z0 + q * z1 + t * z2 + Math.abs(z0) * ex + Math.abs(z1) * ey + Math.abs(z2) * ez;
        if (edge < 0 || Math.abs(p * x0 + q * x1 + t * x2) - (Math.abs(x0) * ex + Math.abs(x1) * ey + Math.abs(x2) * ez) > edge || Math.abs(p * y0 + q * y1 + t * y2) - (Math.abs(y0) * ex + Math.abs(y1) * ey + Math.abs(y2) * ez) > edge) continue;
        for (const [from, n] of o.ranges[0]) if (n) gl.drawElements(gl.TRIANGLES, n, gl.UNSIGNED_INT, from * 4);
      }
    });
  }
  boxes(u, list) {
    const { gl } = this, at = new Float32Array(MOST_BOXES * 4), size = new Float32Array(MOST_BOXES * 4);
    list.slice(0, MOST_BOXES).forEach((p, i) => { at.set([...p.at, 2 * Math.atan2(p.q[2], p.q[3])], i * 4); size.set([p.size[0] - 0.05, p.size[1] - 0.05, p.size[2] - 0.025, p.kind === "barrel" ? 1 : 0], i * 4); });
    gl.uniform4fv(u.boxAt, at); gl.uniform4fv(u.boxSize, size); gl.uniform1i(u.boxes, Math.min(list.length, MOST_BOXES));
  }
  /** Lamps that go out all at once. `stand`: crates and barrels still in place. */
  dim(lamps, stand, own = null) {
    lamps = lamps.filter((l) => !l.out);
    if (!lamps.length) return;
    for (const l of lamps) l.out = true;
    const reach = Math.max(...lamps.map((l) => l.reach)), mid = V.mul(lamps.reduce((s, l) => V.add(s, l.at), [0, 0, 0]), 1 / lamps.length);
    const near = stand.map((p) => [V.len(V.sub(p.at, mid)), p]).filter(([d]) => d < reach + 1).sort((a, b) => a[0] - b[0]).slice(0, MOST_BOXES).map(([, p]) => p), power = lamps.reduce((s, l) => s + l.power, 0), hue = lamps.reduce((s, l) => V.add(s, l.hue), [0, 0, 0]);
    const each = Math.max(this.small ? 3 : 4, Math.round((this.small ? 4 : 12) / lamps.length));
    this.work(this.faces(lamps, null, own), lamps.map((l) => [l, each]), near, false, V.mul(hue, 1 / Math.max(power, 1e-6)));
    // The boards of crates and barrels keep their light in the places of the faces they replace.
    const boards = this.things?.lit(lamps);
    if (boards) { this.gl.activeTexture(this.gl.TEXTURE12); this.gl.bindTexture(this.gl.TEXTURE_2D, this.things.kept); this.work([boards], lamps.map((l) => [l, 2]), near, false, V.mul(hue, 1 / Math.max(power, 1e-6)), undefined, false); this.gl.activeTexture(this.gl.TEXTURE12); this.gl.bindTexture(this.gl.TEXTURE_2D, this.lent.sheet); this.things.again = true; }
  }
  /** A thing that stood in the light since the bake is gone. */
  open(prop, stand) {
    const top = V.add(prop.at, [0, 0, prop.size[2] / 2]), r = prop.r;
    const lamps = this.lamps.filter((l) => !l.out).map((l) => { const d = Math.max(0.2, V.len(V.sub(l.at, top)) - r * 0.6); return [d < l.reach ? (l.power * (1 - (d / l.reach) ** 2) ** 2) / (d * d + 0.12) : 0, l]; }).filter(([k]) => k > 0.004).sort((a, b) => b[0] - a[0]).slice(0, this.small ? 4 : 10).map(([, l]) => l);
    const boxes = [prop, ...stand.filter((p) => p !== prop && V.len(V.sub(p.at, prop.at)) < 6).sort((a, b) => V.len(V.sub(a.at, prop.at)) - V.len(V.sub(b.at, prop.at))).slice(0, MOST_BOXES - 1)];
    this.work(this.faces(lamps.length ? lamps : [{ at: top, reach: 1.5 }], { at: top, r: 4.5 }), lamps.map((l) => [l, this.small ? 2 : 5]), boxes, true, [1, 1, 1], (l) => (z) => { const d = V.sub(top, l.at), a = V.dot(d, z), o = V.len(V.sub(d, V.mul(z, a))); return a + r > 0 && o - r * 1.6 < a + r; });
  }
  work(lists, lamps, boxes, opens, hue, only = () => null, air = true) {
    if (!this.cast) return;
    this.make();
    this.changed = true;
    const { gl, lent } = this, was = performance.now(), chance = new Chance(5), size = (u, w, h) => { gl.uniform2f(u.whole, w, h); gl.uniform1f(u.units, this.city.units); };
    const target = (i) => { gl.bindFramebuffer(gl.FRAMEBUFFER, this.frames[i]); gl.viewport(0, 0, SHEET, SHEET); };
    gl.disable(gl.SCISSOR_TEST); gl.colorMask(true, true, true, true);
    this.count = 0;
    lists.forEach((list, part) => {
      const n = list.length / 2; this.count += n;
      gl.bindVertexArray(this.list); gl.bindBuffer(gl.ARRAY_BUFFER, this.rows); gl.bufferData(gl.ARRAY_BUFFER, new Int32Array(list), gl.STREAM_DRAW);
      const all = () => { gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.disable(gl.CULL_FACE); gl.bindVertexArray(this.list); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, n); };
      let u = this.old.use(); target(0); size(u, SHEET, SHEET); gl.disable(gl.BLEND); gl.uniform1i(u.back, 0); gl.uniform1i(u.flat_, lent.fine() ? 0 : 1);
      this.bind(0, u.lightmap, lent.lightmap); this.bind(1, u.heading, lent.heading); all();
      target(1); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      for (const [l, each] of lamps) {
        this.reach = l.reach * 1.35;
        for (let k = 0; k < each; k++) {
          const off = l.size * (each > 1 ? 1 : 0), from = V.add(l.at, [chance.in(-0.5, 0.5) * off, chance.in(-0.5, 0.5) * off, chance.in(-0.5, 0.5) * off]);
          this.shadow(from, only(l));
          u = this.lamp.use(); target(1); size(u, SHEET, SHEET); gl.uniform1i(u.back, 0); gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE);
          gl.uniform4f(u.lamp, ...l.at, l.reach); gl.uniform3f(u.hue, ...V.mul(l.hue, 1 / each)); gl.uniform3f(u.from, ...from); gl.uniform1i(u.opens, +opens); this.boxes(u, boxes); this.bind(0, u.seen, this.cube, gl.TEXTURE_CUBE_MAP); all();
          if (air && !opens && k === each - 1 && part === lists.length - 1) this.thin(l, from);
        }
      }
      gl.disable(gl.BLEND);
      u = this.fresh.use(); gl.uniform1i(u.back, 1); gl.uniform1i(u.opens, +opens); gl.uniform3f(u.hue, ...hue); gl.uniform2f(u.bounce, ...BOUNCE); this.boxes(u, boxes);
      this.bind(0, u.light, this.sheets[0]); this.bind(1, u.way, this.sheets[1]); this.bind(2, u.add, this.sheets[2]); this.bind(3, u.ways, this.sheets[3]); this.bind(4, u.fluence, lent.fluence, gl.TEXTURE_3D);
      for (const turns of lent.fine() ? [0, 1] : [0]) { gl.uniform1i(u.turns, turns); size(u, ...lent.atlas); gl.bindFramebuffer(gl.FRAMEBUFFER, this.frames[2]); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, turns ? lent.heading : lent.lightmap, 0); gl.drawBuffers([gl.COLOR_ATTACHMENT0]); gl.viewport(0, 0, ...lent.atlas); all(); }
    });
    gl.depthMask(true); gl.enable(gl.DEPTH_TEST); gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    lent.refresh();
    this.spent = performance.now() - was;
  }
  /** Takes a lamp out of the air, for haze, smoke and whatever moves. */
  thin(l, from) {
    const { gl, lent } = this, r = l.reach * 1.35, cell = (v, k) => (k === 2 ? ((v + 3) / 64) * 40 : ((v - (k ? CY : CX) + 80) / 160) * 128), a = l.at.map((v, k) => Math.floor(cell(v - r, k))), b = l.at.map((v, k) => Math.ceil(cell(v + r, k)));
    const x = clamp(a[0], 0, 127), y = clamp(a[1], 0, 127), w = clamp(b[0], 1, 128) - x, h = clamp(b[1], 1, 128) - y;
    if (w <= 0 || h <= 0) return;
    this.keep();
    const u = this.airs.use(); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
    gl.uniform4f(u.lamp, ...l.at, l.reach); gl.uniform3f(u.hue, ...l.hue); gl.uniform3f(u.from, ...from); this.bind(0, u.seen, this.cube, gl.TEXTURE_CUBE_MAP);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.frames[2]); gl.bindVertexArray(this.list); gl.enable(gl.SCISSOR_TEST); gl.scissor(x, y, w, h); gl.viewport(0, 0, 128, 128);
    for (let k = clamp(a[2], 0, 39); k < clamp(b[2], 0, 40); k++) {
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, lent.fluence, 0, k); gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.level); gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, x, y, x, y, w, h); gl.uniform1i(u.before, 1);
      gl.uniform1f(u.level, k); gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.disable(gl.SCISSOR_TEST);
    a[0] = x; a[1] = y; a[2] = clamp(a[2], 0, 39); b[0] = x + w; b[1] = y + h; b[2] = clamp(b[2], 1, 40);
    this.box = this.box ? [0, 1, 2].map((k) => [Math.min(this.box[k][0], a[k]), Math.max(this.box[k][1], b[k])]) : a.map((v, k) => [v, b[k]]);
  }
  /** The air as the bake has it, kept aside before the first change. */
  keep() {
    if (this.kept) return;
    const { gl, lent } = this, t = (this.kept = gl.createTexture());
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_3D, t); gl.texStorage3D(gl.TEXTURE_3D, 1, gl.RGBA16F, 128, 128, 40);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.frames[2]);
    for (let k = 0; k < 40; k++) { gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, lent.fluence, 0, k); gl.copyTexSubImage3D(gl.TEXTURE_3D, 0, 0, 0, k, 0, 0, 128, 128); }
    this.airy = lent.airy.slice();
  }
  /** The processor has the air's light too, for what it draws by itself. It is told a few pictures later, so nobody waits. */
  tell() {
    const { gl, lent } = this;
    if (this.asked) {
      const { box: [[x0, x1], [y0, y1], [z0, z1]], fence, buffer, frames } = this.asked;
      if (frames < 2 || gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED) { this.asked.frames++; return; }
      const w = x1 - x0, h = y1 - y0, got = new Float32Array(w * h * (z1 - z0) * 4);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, got); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); gl.deleteBuffer(buffer); gl.deleteSync(fence);
      for (let k = z0, i = 0; k < z1; k++) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++, i += 4) { const p = (((k >> 3) * 128 + y) * lent.airyRow + (k % 8) * 128 + x) * 4; for (let c = 0; c < 3; c++) lent.airy[p + c] = Math.min(255, (Math.log2(1 + got[i + c] * 64) / 10.2) * 255); }
      this.asked = null;
    }
    if (!this.box) return;
    const box = this.box, [[x0, x1], [y0, y1], [z0, z1]] = box, w = x1 - x0, h = y1 - y0, buffer = gl.createBuffer(); this.box = null;
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer); gl.bufferData(gl.PIXEL_PACK_BUFFER, w * h * (z1 - z0) * 16, gl.STREAM_READ); gl.bindFramebuffer(gl.FRAMEBUFFER, this.frames[2]);
    for (let k = z0; k < z1; k++) { gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, lent.fluence, 0, k); gl.readPixels(x0, y0, w, h, gl.RGBA, gl.FLOAT, (k - z0) * w * h * 16); }
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.asked = { box, fence: gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), buffer, frames: 0 };
  }
  /** The bake as it was. Resolves when all of it is back. */
  reset() {
    const { gl, lent } = this;
    this.asked = this.box = null;
    for (const l of this.lamps) l.out = false;
    if (this.kept) {
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_3D, lent.fluence); gl.bindFramebuffer(gl.FRAMEBUFFER, this.frames[2]);
      for (let k = 0; k < 40; k++) { gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, this.kept, 0, k); gl.copyTexSubImage3D(gl.TEXTURE_3D, 0, 0, 0, k, 0, 0, 128, 128); }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); lent.airy.set(this.airy);
    }
    const was = this.changed; this.changed = false;
    return was ? lent.again() : Promise.resolve();
  }
}
// Light that comes back from other walls: when a thing no longer hides them, and of a lamp. Fitted to the baker, see tests/truth.py.
const BOUNCE = [0.1, 0.012];
