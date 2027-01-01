"use strict";
// What flies off: dust, chips, splinters, shards, drops, sparks. Many and small, so
// each knows only the floor under the place where it was struck off.
const STUFF = {
  // colour, roughness, metal, length to width to thickness, glass
  stone: { hue: [0.33, 0.32, 0.3], rough: 0.9, metal: 0, shape: [1, 0.75, 0.5] },
  brick: { hue: [0.36, 0.13, 0.07], rough: 0.95, metal: 0, shape: [1, 0.75, 0.6] },
  plaster: { hue: [0.52, 0.49, 0.43], rough: 0.95, metal: 0, shape: [1, 0.8, 0.2] },
  wood: { hue: [0.5, 0.31, 0.15], rough: 0.8, metal: 0, shape: [1, 0.1, 0.06] },
  paint: { hue: [0.16, 0.05, 0.04], rough: 0.5, metal: 0, shape: [1, 0.7, 0.05] },
  iron: { hue: [0.3, 0.28, 0.26], rough: 0.5, metal: 0.8, shape: [1, 0.6, 0.25] },
  glass: { hue: [0.05, 0.06, 0.06], rough: 0.05, metal: 0, shape: [1, 0.62, 0.05], clear: 1 },
  cloth: { hue: [0.2, 0.08, 0.06], rough: 1, metal: 0, shape: [1, 0.25, 0.04] },
  paper: { hue: [0.5, 0.47, 0.4], rough: 0.95, metal: 0, shape: [1, 0.7, 0.03] },
};
const bitLight = `
precision highp sampler3D;
precision highp sampler2DArrayShadow;
\${view}
\${airlight}
\${lamplight}
uniform samplerCube around;
uniform vec4 flash[2];uniform vec3 flashHue[2];
`;
const chipVertex = `
layout(location=0) in vec3 corner;
layout(location=1) in vec4 place; // w: length
layout(location=2) in vec4 turn;
layout(location=3) in vec4 hue;   // w: roughness
layout(location=4) in vec4 kind;  // width, thickness, metal, clear
\${LIGHT}
out vec3 p,q;flat out vec4 paint;flat out vec4 what;
vec3 spin(vec4 r,vec3 v){return v+2.*cross(r.xyz,cross(r.xyz,v)+r.w*v);}
void main(){
    // No two alike: the corners are pushed about by the piece's own turn.
    vec3 c=corner*(1.+.45*sin(turn.wxy*17.+corner.zxy*3.+place.w*900.));
    // Glass breaks into long triangles.
    if(kind.w>0.){c.x=c.x*mix(.06,1.,c.y*.5+.5)+.5*sin(place.w*500.)*c.y;}
    p=place.xyz+spin(turn,c*place.w*vec3(.5,.5*kind.x,.5*kind.y));q=c;
    paint=hue;what=kind;gl_Position=clip*vec4(p,1.);
}`;
const chipFragment = `
in vec3 p,q;flat in vec4 paint,what;
layout(location=0) out vec4 pixel;
\${LIGHT}
void main(){
    vec3 n=normalize(cross(dFdx(p),dFdy(p))),V=toward(p);
    if(dot(n,V)<0.)n=-n;
    if(stipple(gl_FragCoord.xy)<veil(p))discard;
    vec3 E=glow(p+n*.5)*.8+glow(p+vec3(0.,0.,.8))*.25+NIGHT,spec=vec3(0.);
    float a=max(.04,paint.w*paint.w);
    vec3 F0=mix(vec3(.04),paint.rgb,what.z);
    for(int k=0;k<SLOTS+2;k++){
        vec3 at,D;float vis=1.;
        if(k<SLOTS){if(lampAt[k].w<=0.)continue;at=lampAt[k].xyz;D=lampHue[k]*falls(p-at,n,lampAt[k].w);if(D.r+D.g+D.b<.0005)continue;vis=reaches(k,p+vec3(0.,0.,.012)+normalize(at-p)*.03-at,.05);}
        else{if(flash[k-SLOTS].w<=0.)continue;at=flash[k-SLOTS].xyz;D=flashHue[k-SLOTS]*falls(p-at,n,flash[k-SLOTS].w);}
        D*=vis;E+=D;
        vec3 L=normalize(at-p),H=normalize(L+V);float nh=max(0.,dot(n,H)),d=nh*nh*(a*a-1.)+1.;
        spec+=D*F0*min(40.,a*a/(4.*d*d*max(.1,dot(L,H)*dot(L,H))*(paint.w+.5)));
    }
    vec3 R=reflect(-V,n);float ndv=max(.02,dot(n,V)),F=pow(1.-ndv,5.);
    vec3 room=textureLod(around,R,paint.w*6.).rgb;
    vec3 c=paint.rgb*(1.-what.z)*E*(.75+.25*sin(q.x*9.+q.y*13.))+spec+room*(F0+(1.-F0)*F*(1.-paint.w));
    if(what.w>0.)c=c*.9+textureLod(around,-V+n*.18,1.).rgb*.55+room*.08;
    pixel=vec4(c,1.);
}`;
const puffVertex = `
layout(location=0) in vec4 place; // w: radius
layout(location=1) in vec4 hue;   // w: how dense
layout(location=2) in vec2 more;  // its own turn, 1 for a spark
layout(location=3) in vec3 pull;  // a spark is drawn out along its way
\${LIGHT}
out vec2 q;out vec3 tone,at;flat out vec4 what;
void main(){
    q=vec2(gl_VertexID%2,gl_VertexID/2)*2.-1.;
    vec3 c=place.xyz,x=normalize(sideX.xyz),y=normalize(sideY.xyz);
    if(more.y>.5){
        float px=footprint(c),w=max(place.w,px*.8);y=pull;x=normalize(cross(pull+vec3(0.,0.,1e-5),toward(c)));
        c+=x*q.x*w+y*(q.y*.5+.5);tone=hue.rgb*min(1.,place.w/w);
    }else{
        c+=(x*q.x+y*q.y)*place.w;
        vec3 E=glow(place.xyz)*.9+NIGHT*1.3;
        for(int k=0;k<SLOTS;k++)if(lampAt[k].w>0.){vec3 v=place.xyz-lampAt[k].xyz;float d2=dot(v,v),f=max(0.,1.-d2/(lampAt[k].w*lampAt[k].w));if(f>0.)E+=lampHue[k]*f*f/(d2+.2)*.45*reaches(k,v,.05);}
        for(int k=0;k<2;k++)if(flash[k].w>0.){vec3 v=place.xyz-flash[k].xyz;float d2=dot(v,v),f=max(0.,1.-d2/(flash[k].w*flash[k].w));E+=flashHue[k]*f*f/(d2+.2)*.4;}
        tone=hue.rgb*E;
    }
    what=vec4(more,hue.w,place.w);at=c;
    gl_Position=clip*vec4(c,1.);
}`;
const puffFragment = `
in vec2 q;in vec3 tone,at;flat in vec4 what;
uniform highp sampler2D depths;
out vec4 pixel;
\${view}
float h1(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p),u=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),u.x),mix(h1(i+vec2(0,1)),h1(i+1.),u.x),u.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*vn(p);p=mat2(1.6,1.2,-1.2,1.6)*p+7.3;a*=.5;}return s;}
void main(){
    if(what.y>.5){float a=smoothstep(1.,.2,abs(q.x))*smoothstep(-1.,.6,q.y);pixel=vec4(tone*a*what.z,0.);return;}
    float r=dot(q,q);if(r>1.)discard;
    float c=cos(what.x),s=sin(what.x);vec2 g=mat2(c,s,-s,c)*q;
    float f=fbm(g*1.7+what.x*9.)*1.25;
    float a=min(.9,what.z*1.15*(1.-r)*smoothstep(.34,1.05,f+.4*(1.-r)));
    // It thins out where it meets a wall, so no edge shows.
    vec2 uv=gl_FragCoord.xy*size.zw;vec3 there=locate(uv*2.-1.,texelFetch(depths,ivec2(gl_FragCoord.xy),0).r);
    a*=smoothstep(0.,1.,dot(at-there,toward(at))/(.7*what.w)+.12)*smoothstep(.05,.35,distance(at,eye.xyz));
    pixel=vec4(tone*a,a);
}`;
const ringVertex = `
layout(location=0) in vec4 place; // w: radius
layout(location=1) in vec4 age;   // seconds, strength
\${view}
out vec2 q;out vec3 p;flat out vec4 how;
void main(){q=vec2(gl_VertexID%2,gl_VertexID/2)*2.-1.;p=place.xyz+vec3(q*place.w,0.);how=vec4(age.xy,place.w,0.);gl_Position=clip*vec4(p,1.);}`;
const ringFragment = `
in vec2 q;in vec3 p;flat in vec4 how;
uniform samplerCube around;
out vec4 pixel;
\${view}
void main(){
    float r=length(q)*how.z,front=how.x*.62;
    if(r>how.z)discard;
    // Short waves run out from the middle and die.
    float w=exp(-pow((r-front*.72)/(.05+.2*front),2.))*how.y*exp(-how.x*1.5)*smoothstep(how.z,how.z*.7,r),s=cos((r-front)*62.)*w*.42;
    vec3 V=toward(p),n=normalize(vec3(-q/max(length(q),1e-3)*s,1.));
    float F=.03+.97*pow(1.-max(.02,dot(n,V)),5.);
    vec3 c=textureLod(around,reflect(-V,n),1.).rgb*F*1.3+textureLod(around,vec3(n.xy*3.,1.),2.).rgb*abs(s)*.25;
    float a=clamp(abs(s)*3.4,0.,.75);
    pixel=vec4(c*a,a*.55);
}`;

class Bits {
  constructor(gl, lent, chance, small) {
    Object.assign(this, { gl, lent, chance, chips: [], puffs: [], rings: [], flashes: [], mostChips: small ? 90 : 420, mostPuffs: small ? 60 : 180, share: small ? 0.4 : 1 });
    this.chipData = new Float32Array(this.mostChips * 16); this.puffData = new Float32Array(this.mostPuffs * 13);
    const attr = (vao, buffer, widths, stride) => { gl.bindBuffer(gl.ARRAY_BUFFER, buffer); let at = 0; widths.forEach(([i, n]) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, stride * 4, at * 4); gl.vertexAttribDivisor(i, 1); at += n; }); };
    // A lump with eight corners.
    const cube = [], c = [-1, 1];
    for (const [a, b, e] of [[0, 1, 2], [1, 2, 0], [2, 0, 1]]) for (const s of c) { const v = (x, y) => { const p = [0, 0, 0]; p[a] = s; p[b] = x * s; p[e] = y; return p; }; for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) cube.push(...v(x, y)); }
    this.chipShape = gl.createVertexArray(); gl.bindVertexArray(this.chipShape);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(cube), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    this.chipBuffer = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.chipBuffer); gl.bufferData(gl.ARRAY_BUFFER, this.chipData.byteLength, gl.DYNAMIC_DRAW);
    attr(0, this.chipBuffer, [[1, 4], [2, 4], [3, 4], [4, 4]], 16);
    this.puffShape = gl.createVertexArray(); gl.bindVertexArray(this.puffShape);
    this.puffBuffer = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.puffBuffer); gl.bufferData(gl.ARRAY_BUFFER, this.puffData.byteLength, gl.DYNAMIC_DRAW);
    attr(0, this.puffBuffer, [[0, 4], [1, 4], [2, 2], [3, 3]], 13);
    this.ringShape = gl.createVertexArray(); gl.bindVertexArray(this.ringShape);
    this.ringBuffer = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.ringBuffer); gl.bufferData(gl.ARRAY_BUFFER, 12 * 32, gl.DYNAMIC_DRAW);
    attr(0, this.ringBuffer, [[0, 4], [1, 4]], 8);
    gl.bindVertexArray(null);
  }
  async start(shaders) {
    // The site's own pieces of shader go in here, once they are there.
    const own = (t) => t.replace("${LIGHT}", bitLight).replace("${view}", view).replace("${airlight}", airlight).replace("${lamplight}", lamplight);
    [this.chip, this.puff, this.ring] = await Promise.all([[chipVertex, chipFragment], [puffVertex, puffFragment], [ringVertex, ringFragment]].map(([v, f]) => shaders.make(own(v), own(f))));
  }
  /** One chip. `floor` is where it will come to lie. */
  chipOff(stuff, at, v, size, floor, hue = null, life = 45) {
    if (this.chips.length >= this.mostChips) this.chips.shift();
    const c = this.chance, s = STUFF[stuff];
    this.chips.push({ s, at: [...at], v: [...v], q: Q.unit([c.in(-1, 1), c.in(-1, 1), c.in(-1, 1), c.in(-1, 1)]), w: c.ball(stuff === "wood" ? 22 : 34), size, floor, hue: hue || s.hue.map((h) => h * c.in(0.75, 1.2)), age: 0, life: life * c.in(0.8, 1.2), still: false, half: size * s.shape[2] * 0.5 });
  }
  smoke(at, v, size, dense, life, grow, hue) {
    if (this.puffs.length >= this.mostPuffs) this.puffs.shift();
    this.puffs.push({ at: [...at], v: [...v], size, dense, life, grow, hue, age: 0, turn: this.chance.in(0, 6.28), spark: 0 });
  }
  spark(at, v, life = 0.35, hue = [9, 4.6, 1.5], floor = -99) {
    if (this.puffs.length >= this.mostPuffs) this.puffs.shift();
    this.puffs.push({ at: [...at], v: [...v], size: 0.0011, dense: 1, life, grow: 0, hue, age: 0, turn: 0, spark: 1, floor });
  }
  ripple(at, strength = 1) { if (this.rings.length > 11) this.rings.shift(); this.rings.push({ at: [...at], age: 0, strength }); }
  /** A short light. It is drawn on the city by the lamps of the renderer. */
  flash(at, hue, reach, life = 0.07) { this.flashes.push({ at: [...at], hue, reach, life, age: 0 }); if (this.flashes.length > 2) this.flashes.shift(); }
  clear() { this.chips = []; this.puffs = []; this.rings = []; this.flashes = []; }
  step(dt) {
    const g = 9.81;
    for (const c of this.chips) {
      c.age += dt;
      if (c.still) continue;
      const drag = c.s.shape[2] < 0.07 ? 1.6 : 0.4, k = Math.exp(-dt * drag);
      c.v = [c.v[0] * k, c.v[1] * k, c.v[2] * k - g * dt]; c.at = V.mad(c.at, c.v, dt);
      const w = V.len(c.w); if (w > 0.01) c.q = Q.unit(Q.mul(Q.axis(V.mul(c.w, 1 / w), w * dt), c.q));
      const low = c.floor + c.half + 0.001;
      if (c.at[2] < low && c.v[2] < 0) {
        c.at[2] = low;
        const hard = -c.v[2]; c.v = [c.v[0] * 0.55, c.v[1] * 0.55, hard * (c.s === STUFF.wood ? 0.18 : 0.3)]; c.w = V.mul(c.w, 0.5);
        if (hard > 0.8 && c.size > 0.012) this.lands?.(c, hard);
        if (hard < 0.55) {
          // It comes to lie on its broad side.
          const up = Q.turn(c.q, [0, 0, 1]), axis = V.cross(up, [0, 0, up[2] < 0 ? -1 : 1]), l = V.len(axis);
          if (l > 1e-3) c.q = Q.unit(Q.mul(Q.axis(V.mul(axis, 1 / l), Math.asin(Math.min(1, l))), c.q));
          c.still = true;
        }
      }
    }
    if (this.chips.length && this.chips[0].age > this.chips[0].life) this.chips.shift();
    for (const p of this.puffs) {
      p.age += dt;
      if (p.spark) { p.v[2] -= g * dt * 0.8; p.at = V.mad(p.at, p.v, dt); if (p.at[2] < p.floor + 0.004 && p.v[2] < 0) { p.at[2] = p.floor + 0.004; p.v = [p.v[0] * 0.6, p.v[1] * 0.6, -p.v[2] * 0.42]; } continue; }
      const k = Math.exp(-dt * 4.5); p.v = V.mul(p.v, k); p.v[2] -= dt * 0.25; p.at = V.mad(p.at, p.v, dt); p.size += p.grow * dt * Math.exp(-p.age * 1.6);
    }
    this.puffs = this.puffs.filter((p) => p.age < p.life);
    for (const r of this.rings) r.age += dt;
    this.rings = this.rings.filter((r) => r.age < 3);
    for (const f of this.flashes) f.age += dt;
    this.flashes = this.flashes.filter((f) => f.age < f.life);
  }
  light(u, from) {
    const { gl, lent } = this;
    const bind = (loc, t, kind) => { if (!loc) return; gl.activeTexture(gl.TEXTURE0 + from); gl.bindTexture(kind, t); gl.uniform1i(loc, from++); };
    bind(u.fluence, lent.fluence, gl.TEXTURE_3D); bind(u.shades, lent.shades, gl.TEXTURE_2D_ARRAY); bind(u.around, lent.probe.color, gl.TEXTURE_CUBE_MAP); bind(u.maps, lent.maps, gl.TEXTURE_2D_ARRAY); bind(u.depths, lent.depths, gl.TEXTURE_2D);
    if (u.lampAt) { gl.uniform4fv(u.lampAt, lent.sharpAt); gl.uniform3fv(u.lampHue, lent.sharpHue); }
    if (u.flash) { const at = new Float32Array(8), hue = new Float32Array(6); this.flashes.forEach((f, i) => { at.set([...f.at, f.reach], i * 4); hue.set(V.mul(f.hue, 1 - f.age / f.life), i * 3); }); gl.uniform4fv(u.flash, at); gl.uniform3fv(u.flashHue, hue); }
    return from;
  }
  /** Chips, with the things that move. */
  draw() {
    const { gl, chips, chipData: d } = this;
    if (!this.chip || !chips.length) return;
    chips.forEach((c, i) => { const f = Math.min(1, (c.life - c.age) * 1.2); d.set([...c.at, c.size * Math.max(0, f), ...c.q, ...c.hue, c.s.rough, c.s.shape[1], c.s.shape[2], c.s.metal, c.s.clear || 0], i * 16); });
    gl.bindBuffer(gl.ARRAY_BUFFER, this.chipBuffer); gl.bufferSubData(gl.ARRAY_BUFFER, 0, d.subarray(0, chips.length * 16));
    this.light(this.chip.use(), 0);
    gl.bindVertexArray(this.chipShape); gl.disable(gl.CULL_FACE); gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, chips.length);
  }
  /** Dust, sparks and rings on the water, after everything solid. */
  air() {
    const { gl, puffs, puffData: d } = this;
    if (!this.puff) return;
    gl.enable(gl.DEPTH_TEST); gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.disable(gl.CULL_FACE);
    if (this.rings.length) {
      const r = new Float32Array(this.rings.flatMap((o) => [...o.at, 0.25 + o.age * 0.75, o.age, o.strength, 0, 0]));
      gl.bindBuffer(gl.ARRAY_BUFFER, this.ringBuffer); gl.bufferSubData(gl.ARRAY_BUFFER, 0, r);
      this.light(this.ring.use(), 0); gl.bindVertexArray(this.ringShape); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.rings.length);
    }
    if (!puffs.length) return;
    puffs.forEach((p, i) => {
      const t = p.age / p.life, a = p.spark ? (1 - t) ** 1.5 : p.dense * Math.min(1, p.age * 60) * (1 - t) ** 1.7;
      d.set([...p.at, p.size, ...p.hue, a, p.turn, p.spark, ...(p.spark ? V.mul(p.v, -0.013) : [0, 0, 0])], i * 13);
    });
    gl.bindBuffer(gl.ARRAY_BUFFER, this.puffBuffer); gl.bufferSubData(gl.ARRAY_BUFFER, 0, d.subarray(0, puffs.length * 13));
    this.light(this.puff.use(), 0);
    gl.bindVertexArray(this.puffShape); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, puffs.length);
  }
}
