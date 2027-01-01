"use strict";
// Marks on the city. A mark is no picture laid over a wall: the very faces it
// touches are drawn once more, by the city's own shader, with the mark carved into
// their relief. So it lies in the wall, ends where the wall ends, has the wall's
// light, wet and dirt, and cannot float or flicker. Only the spot itself is drawn.
const CARVE = `
${SCAR_GLSL}
uniform highp sampler2D marks;
uniform int mark;
uniform float scarSize;
vec2 spotAt,spotTile;float spotLayer,spotDeep,spotLod,markDeep=0.,markLip=0.,markNear=0.;
/** Which marks lie here. False: none, or another one draws this spot. */
bool gather(vec3 p,vec3 T,vec3 B,vec2 behind,float px){
    for(int i=-1;i<16;i++){
        int j=i<0?mark:int(texelFetch(marks,ivec2(4+i/4,mark),0)[i%4]);
        if(j<0||markCount>7)break;
        vec4 c=texelFetch(marks,ivec2(0,j),0),X=texelFetch(marks,ivec2(1,j),0),Y=texelFetch(marks,ivec2(2,j),0),Z=texelFetch(marks,ivec2(3,j),0);
        vec3 d=p-c.xyz;
        mat2 by=mat2(dot(T,X.xyz),dot(T,Y.xyz),dot(B,X.xyz),dot(B,Y.xyz));
        vec2 u=vec2(dot(d,X.xyz),dot(d,Y.xyz));
        if(Z.w>7.5&&Z.w<9.)u+=by*behind;else if(Z.w<0.)u=(u+by*behind)*.70711;
        float r=dot(u,u);
        if(Z.w<0.)r=max(abs(u.x),abs(u.y))*1.41421;
        if(r>=1.){if(i<0)return false;continue;}
        if(j<mark)return false;
        markAt[markCount]=u;markBy[markCount]=by;markIs[markCount]=vec4(c.w,Y.w,X.w,Z.w);markCount++;
        markDeep=max(markDeep,Y.w);markLip=max(markLip,texelFetch(marks,ivec2(8,j),0).x);markNear=max(markNear,(1.-smoothstep(.55,1.,sqrt(r)))*X.w);
        if(i<0)markLod=max(0.,log2(px*length(X.xyz)*scarSize*.5));
    }
    return markCount>0;
}
float wallAt(vec2 d){return spotDeep>0.?(textureLod(maps,vec3(spotAt+vec2(d.x,-d.y)/spotTile,spotLayer),spotLod).a-1.)*spotDeep:0.;}
float ground(vec2 d){return marked(d,wallAt(d));}
/** Looks down into the relief. Gives where the eye meets it, along the wall, and how much of it is the marks' doing. */
vec2 delve(vec3 V,vec3 N,vec3 T,vec3 B,vec2 tilt,float px,inout vec3 n,inout float lit,inout float cavity,out float own){
    float bottom=spotDeep;
    for(int i=0;i<markCount;i++){
        vec2 c=-inverse(markBy[i])*markAt[i];
        markBase[i]=spotDeep>0.?(textureLod(maps,vec3(spotAt+vec2(c.x,-c.y)/spotTile,spotLayer),4.5).a-1.)*spotDeep:0.;
        bottom=max(bottom,markIs[i].y-markBase[i]);
    }
    bottom*=1.01;
    vec2 slide=-vec2(dot(V,T),dot(V,B))/max(.2,dot(V,N));
    float top=-markLip,dt=(bottom-top)/22.,t=top+dt*grain(),last=top;
    // First down the line of sight in even steps, then closer by halves, then the slope, then what stands between here
    // and the light. One loop for all of it: every further place that asks for the ground costs the driver a second.
    vec2 d=vec2(0.),run=vec2(0.);
    vec3 l=vec3(tilt,sqrt(max(.03,1.-dot(tilt,tilt))));
    float e=max(px*.75,.00042),g=0.,w=0.,gx=0.,gy=0.,rise=0.,dark=0.,j=grain(),m=0.,f=0.;
    int part=0,n_=0;
    for(int i=0;i<41+none;i++){
        if(part==1)m=.5*(last+t);
        if(part==5)f=(float(n_)+.25+.7*j)/10.;
        float h=ground(part==0?slide*t:part==1?slide*m:part==2?d:part==3?d+vec2(e,0.):part==4?d+vec2(0.,e):d+run*f);
        n_++;
        if(part==0){
            bool met=h>=-t||t>=bottom;
            if(!met){last=t;t+=dt;}
            if(met||n_==23){t=min(t,bottom);part=1;n_=0;}
        }else if(part==1){
            if(h>=-m)t=m;else last=m;
            if(n_==5){d=slide*t;part=2;}
        }else if(part==2){g=h;part=3;}
        else if(part==3){gx=h-g;part=4;}
        else if(part==4){gy=h-g;rise=-g+markLip+.0004;run=l.xy/max(l.z,.16)*rise;part=5;n_=0;}
        else{
            dark=max(dark,(h-(g+rise*f))/(.00035+.14*rise*f));
            if(n_==10)break;
        }
    }
    w=wallAt(d);
    own=smoothstep(.00004,.0005,abs(g-w));
    vec2 slope=clamp(vec2(gx,gy)/e,-2.8,2.8);
    float k=max(own,smoothstep(.12,.5,length(slope-vec2(wallAt(d+vec2(e,0.))-w,wallAt(d+vec2(0.,e))-w)/e)));
    n=normalize(mix(n,normalize(N-T*slope.x-B*slope.y),k));
    float shade=1.-clamp(dark,0.,1.)*min(1.,length(tilt)*1.7);
    lit=min(mix(lit,1.,k),shade);
    cavity=mix(cavity,clamp(1.05+.7*(g-markBase[0])/max(markDeep,.001),.32,1.),own);
    return d;
}
`;
const INTO_SOLID = {
  head: CARVE,
  place: `
    if(!gather(vWorld,s.T,s.B,vec2(0.),footprint(vWorld)))discard;
    vec2 markDown=vec2(0.);float markOwn=0.;
    spotAt=st;spotTile=metres;spotLayer=layer;`,
  relief: `
    spotDeep=relief?props.z*close*(bent?0.:1.):0.;spotLod=max(0.,log2(max(length(gx),length(gy))*1024.));
    tilt=mix(tilt,leaning(vWorld,s.N,s.T,s.B,dot(E,vec3(.25,.6,.15)),tilt),markNear);
    markDown=delve(V,s.N,s.T,s.B,tilt,px,n,s.lit,s.cavity,markOwn);
    if(markOwn>0.)st=spotAt+vec2(markDown.x,-markDown.y)/metres;
    // Broken ground is rough all the way down.
    float crumb=texture(maps,vec3(st*5.3+.17,layer)).a;
    if(markOwn>0.&&metal<.3){float m=1./900.;n=normalize(n-markOwn*.55*(s.T*(texture(maps,vec3(st*5.3+vec2(.17+m,.17),layer)).a-crumb)-s.B*(texture(maps,vec3(st*5.3+vec2(.17,.17+m),layer)).a-crumb))*min(9.,.02/m));}`,
  dress: `
    {
        vec3 clean=dye*dye*(.35+.65*dye),under=texture(maps,vec3((vUv+vec2(markDown.x,-markDown.y))/3.,2.)).rgb*vec3(.72,.55,.44);
        repaint(markDown,s.wet,clean,crumb,under*under*(.5+under),base,rough,metal);
        s.wet*=1.-markOwn*.8;
        for(int i=0;i<markCount;i++)if(abs(markIs[i].w-8.)<.5){vec2 u=markAt[i]+markBy[i]*markDown;if(dot(u,u)<1.){float a=textureLod(scars,vec3(u*.5+.5,markIs[i].x),0.).g*markIs[i].z;n=normalize(n+(s.T*sin(a*41.)+s.B*cos(a*57.))*.085*min(1.,a*20.));}}
        if(pierced(markDown)){base=vec3(.0006);rough=1.;metal=0.;emission*=.02;s.sheen=0.;s.lit=0.;}
    }`,
};
const INTO_WINDOW = {
  head: CARVE,
  place: `
    float recess=kind==SLOT?.3:kind==GLASS?.045:.2;
    if(!gather(vWorld,s.T,s.B,ray.xy*recess,footprint(vWorld)))discard;`,
  wall: `
        {
            float own;spotDeep=0.;
            tilt=mix(tilt,leaning(vWorld,s.N,s.T,s.B,dot(E,vec3(.25,.6,.15)),tilt),markNear);
            vec2 d=delve(V,s.N,s.T,s.B,tilt,px,s.n,s.lit,s.cavity,own);
            float crumb=texture(maps,vec3(st*5.3+.17,float(stuff))).a;
            vec3 under=vec3(.62,.44,.34)*texture(maps,vec3((p+d)/3.,2.)).rgb;
            repaint(d,0.,dye*dye*(.35+.65*dye),crumb,under*under*(.5+under),albedo,rough,s.metal);
            if(pierced(d)){albedo=vec3(.0006);s.lit=0.;}
            s.albedo=albedo;s.rough=rough;
        }`,
  glass: `
            for(int i=0;i<markCount;i++){
                vec2 u=markAt[i];
                if(markIs[i].w<0.){
                    // A pane that has fallen out, but for what sticks in the putty: long teeth with clean edges.
                    vec2 q=abs(u);bool side=q.x>q.y;
                    vec2 len=vec2(1./length(vec2(markBy[i][0].x,markBy[i][1].x)),1./length(vec2(markBy[i][0].y,markBy[i][1].y)))*.70711;
                    float e=min((.70711-q.x)*len.x,(.70711-q.y)*len.y)*1.41421,t=(side?u.y*len.y:u.x*len.x)*1.41421+(side?sign(u.x)*3.1:sign(u.y)*7.7)+markIs[i].x,tooth=0.;
                    for(int o=0;o<2;o++){
                        float w=o==0?.13:.047,c=floor(t/w),f=fract(t/w),k=fract(sin(c*91.7+float(o)*17.)*4375.5),m=.2+.6*fract(k*7.3);
                        tooth=max(tooth,min(f/m,(1.-f)/(1.-m))*(k*k*k*(o==0?.21:.07)+.004));
                    }
                    float aa=footprint(vWorld),gone=smoothstep(-aa,aa,e-tooth)*markIs[i].z;
                    glass=mix(glass,interior,gone);
                    glass+=E*.32*smoothstep(aa+.0016,0.,abs(e-tooth-.001))*markIs[i].z;
                }else if(abs(markIs[i].w-8.)<.5&&dot(u,u)<1.){
                    vec4 a=textureLod(scars,vec3(u*.5+.5,markIs[i].x),markLod)*markIs[i].z;
                    vec3 lean=normalize(s.n+(s.T*sin(a.g*41.)+s.B*cos(a.g*57.))*.085*min(1.,a.g*20.));
                    float hole=smoothstep(.35,.75,a.a),line=smoothstep(.62,1.,-a.a)*(.12+.95*a.g*a.g);
                    glass+=(environment(reflect(-V,lean),.05)-environment(R,.05))*F*1.2*(1.-hole);
                    glass=mix(glass,E*vec3(.30,.33,.32)+interior*.4,max(line*.75,a.b*.65)*(1.-hole));
                    glass=mix(glass,interior,hole);
                }
            }`,
};
const insert = (text, parts) => Object.entries(parts).reduce((t, [name, code]) => { const at = `//@mark ${name}\n`; if (!t.includes(at)) throw Error("The city's shader has no place for: " + name); return t.replace(at, () => code + "\n"); }, text);

// The pictures of the city, in the order its shader has them: the light, the colour with how rough it is, the way it faces, how bright the bake is there.
const PICTURES = ["vec4 pixel", "vec4 gAlbedo", "vec4 gNormal", "float gLight"];
/** The same shader for one of those pictures. What it works out for the others falls away. */
const apart = (text, k) => PICTURES.reduce((t, name, i) => {
  const at = `layout(location=${i}) out ${name};`;
  if (!t.includes(at)) throw Error("The city's shader has no picture: " + name);
  return t.replace(at, i === k ? `layout(location=0) out ${name};` : name + ";");
}, text);

const DEBUG = (typeof lab !== "undefined" && lab.debug) || ""; // GLSL for the last line of the solid shader, for looking at one part alone
/** The two programs of the marks, on walls and on facades, as [vertex, fragment, defines]. */
const markTexts = (split) => [insert(solidFragment, INTO_SOLID).replace(/\}\s*$/, DEBUG + "}"), insert(windowFragment, INTO_WINDOW)]
  // How bright the bake is hardly changes in a hole, so that stays what the wall had.
  .map((t) => (split ? [0, 1, 2] : [-1]).map((k) => [solidVertex, k < 0 ? t : apart(t, k), "#define MARKS\n"]));
class Marks {
  constructor(gl, city, lent, most, chance) {
    Object.assign(this, { gl, city, lent, most, chance, list: [], free: Array.from({ length: most }, (_, i) => most - 1 - i), slots: Array(most).fill(null), changed: false, moved: false });
    this.data = new Float32Array(most * 36);
    this.sheet = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.sheet); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, 9, most);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  }
  async start(shaders, book) {
    this.book = book;
    const gl = this.gl, both = await Promise.all(markTexts(this.lent.apart).map((list) => Promise.all(list.map((t) => shaders.make(...t)))));
    for (const p of both.flat()) { const u = p.use(); gl.uniform4fv(u.surface, this.lent.props); if (u.metals) gl.uniform1fv(u.metals, this.lent.metal); gl.uniform2f(u.atlasSize, ...this.lent.atlas); gl.uniform1f(u.scarSize, book.size); }
    this.programs = both;
  }
  /** Which picture suits a shot on this material. A shot that hardly touches leaves a groove. */
  static kind(on, slant) {
    const graze = slant < 0.3;
    switch (on) {
      case "stone": return graze ? "stonegroove" : "stone";
      case "brick": return graze ? "stonegroove" : "brick";
      case "plaster": return "plaster";
      case "wood": return graze ? "woodgroove" : "wood";
      case "iron": return graze ? "irongroove" : "iron";
      case "painted": return graze ? "irongroove" : "painted";
      case "brass": case "chrome": return graze ? "irongroove" : "brass";
      default: return on in SCARS ? on : "stone";
    }
  }
  /** `hit` as City.trace gives it, with `on`. `way`: how the bullet came. */
  add(hit, way, kind = Marks.kind(hit.on, -V.dot(way, hit.normal)), scale = 1) {
    const { gl, city, chance } = this, spec = SCARS[kind], n = hit.normal, pane = hit.pane && spec.row === 8, size = spec.size * scale * chance.in(0.82, 1.2), at = pane ? V.mad(hit.through, n, hit.deep) : hit.at;
    let along;
    const [, U, W] = city.shape(hit.face), { layer } = city.look(hit.face);
    if (spec.along) along = V.unit(V.flat(way, n));
    else if (spec.grain) { const g = layer === 4 || layer === 6 || layer === 20 || V.len(W) > V.len(U) ? W : U; along = V.cross(V.unit(V.flat(g, n)), n); }
    else { const a = V.side(n), b = V.cross(n, a), r = chance.in(0, 6.2832); along = V.add(V.mul(a, Math.cos(r)), V.mul(b, Math.sin(r))); }
    let across = V.cross(n, along);
    if (chance.one() < 0.5) across = V.mul(across, -1);
    if (!spec.along && chance.one() < 0.5) along = V.mul(along, -1);
    const m = { at, n, on: hit.on, kind, size, row: spec.row, x: V.mul(along, 1 / size), y: V.mul(across, 1 / size), deep: spec.deep * Math.sqrt(size / spec.size) * chance.in(0.85, 1.15), lip: 0, layer: ScarBook.layer(spec.row, Math.floor(chance.one() * SCAR_KINDS)), fade: 1, born: performance.now(), near: [] };
    m.lip = spec.lip * m.deep;
    return this.put(m, hit);
  }
  /** A pane of a facade that has lost its glass: a frame of `half` widths round `at`. */
  empty(hit, at, x, y, half) { return this.put({ at, n: hit.normal, on: "glass", kind: "empty", size: Math.hypot(...half), row: -2, x: V.mul(x, 1 / half[0]), y: V.mul(y, 1 / half[1]), deep: 0.001, lip: 0, layer: this.chance.in(0, 9), fade: 1, born: performance.now(), near: [] }, hit); }
  put(m, hit) {
    const { city } = this, r = m.size * 1.05, facade = city.look(hit.face).layer === WINDOWS;
    m.window = facade;
    m.faces = city.near(m.at.map((v) => v - r), m.at.map((v) => v + r)).filter((f) => {
      if (f === hit.face) return true;
      const look = city.look(f);
      if ((look.layer === WINDOWS) !== facade) return false;
      const [a] = city.shape(f), k = city.normal(f);
      if (V.dot(k, m.n) < 0.55 || Math.abs(V.dot(V.sub(hit.at, a), k)) > (look.bent ? 0.06 : 0.012)) return false;
      return facade || material(city, f, k).on === hit.on;
    }).slice(0, 12);
    const near = this.list.filter((o) => V.dot(o.n, m.n) > 0.4 && o.window === m.window && Math.abs(V.dot(V.sub(o.at, m.at), m.n)) < (hit.bent ? 0.05 : 0.012) && V.len(V.sub(o.at, m.at)) < o.size + m.size);
    // Sixteen may touch one another. Then the oldest there goes.
    while (near.length > 16) { this.remove(near[0]); near.shift(); }
    for (const o of near) if (o.slot >= 0 && o.near.length > 15) { const old = o.near.reduce((a, b) => (a.born < b.born ? a : b)); this.remove(old); if (near.includes(old)) near.splice(near.indexOf(old), 1); }
    if (!this.free.length) this.remove(this.list[0]);
    m.slot = this.free.pop();
    this.slots[m.slot] = m;
    for (const o of near) if (o.slot >= 0) { m.near.push(o); o.near.push(m); }
    this.list.push(m);
    this.changed = true;
    return m;
  }
  remove(m) {
    const i = this.list.indexOf(m);
    if (i < 0) return;
    this.list.splice(i, 1); this.slots[m.slot] = null; this.free.push(m.slot); m.slot = -1;
    for (const o of m.near) o.near.splice(o.near.indexOf(m), 1);
    m.near = [];
    this.changed = true;
  }
  clear() { while (this.list.length) this.remove(this.list[0]); }
  step(dt) {
    // The oldest go quietly while there is still room for new ones.
    for (let i = 0; i < this.list.length - this.most * 0.85; i++) this.list[i].leaving = true;
    for (const m of [...this.list]) if (m.leaving) { m.fade -= dt / 1.6; this.changed = true; if (m.fade <= 0) this.remove(m); }
    if (!this.changed) return;
    this.changed = false; this.moved = true;
    const d = this.data, gl = this.gl;
    for (const m of this.list) {
      const near = m.near.map((o) => o.slot).sort((a, b) => a - b);
      while (near.length < 16) near.push(-1);
      d.set([...m.at, m.layer, ...m.x, smooth(0, 1, m.fade), ...m.y, m.deep, ...m.n, m.row, ...near, m.lip, 0, 0, 0], m.slot * 36);
    }
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.sheet); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 9, this.most, gl.RGBA, gl.FLOAT, d);
  }
  /** Where a ball lies in the picture, as a box in points, or null. */
  frame(at, r, w, h) {
    const b = this.lent.block, x = b[0] * at[0] + b[4] * at[1] + b[8] * at[2] + b[12], y = b[1] * at[0] + b[5] * at[1] + b[9] * at[2] + b[13], k = b[3] * at[0] + b[7] * at[1] + b[11] * at[2] + b[15];
    const flat = b[19] > 0, far = Math.hypot(at[0] - b[16], at[1] - b[17], at[2] - b[18]);
    if (!flat && far < r * 1.5) return [0, 0, w, h, 999];
    if (!flat && k < 0.05) return null;
    const px = r / (flat ? b[23] : b[23] * Math.max(k, 0.05)), cx = (x / k * 0.5 + 0.5) * w, cy = (y / k * 0.5 + 0.5) * h, e = px * 1.25 + 3;
    const x0 = Math.max(0, Math.floor(cx - e)), y0 = Math.max(0, Math.floor(cy - e)), x1 = Math.min(w, Math.ceil(cx + e)), y1 = Math.min(h, Math.ceil(cy + e));
    return x1 > x0 && y1 > y0 ? [x0, y0, x1 - x0, y1 - y0, px] : null;
  }
  /** After the city's own faces, while only what lies exactly on them passes. */
  draw(mirror, polished, rehearsing = false) {
    if (!this.programs || this.book.left || !(this.list.length || rehearsing)) return;
    const { gl, lent } = this, [w, h] = lent.size;
    this.drawn = 0;
    for (const kind of [0, 1]) this.programs[kind].forEach((made, i) => {
      if (lent.apart) gl.bindFramebuffer(gl.FRAMEBUFFER, lent.scene.parts[i]);
      let u = null;
      const begin = () => {
        u = made.use();
        lent.inputs(u, mirror, polished);
        gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.book.sheet); gl.uniform1i(u.scars, 6);
        gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, this.sheet); gl.uniform1i(u.marks, 7);
        gl.bindVertexArray(lent.index); gl.enable(gl.SCISSOR_TEST);
      };
      // There may be no window in sight to put a mark on. A corner of any face will do.
      if (rehearsing) { begin(); gl.uniform1i(u.mark, 0); gl.scissor(0, 0, 1, 1); gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_INT, 0); }
      for (const m of this.list) {
        if (m.window !== !!kind) continue;
        const box = this.frame(m.at, m.size + (m.window ? 0.25 : 0), w, h);
        if (!box || box[4] < 1.2) continue;
        if (!u) begin();
        gl.uniform1i(u.mark, m.slot);
        gl.scissor(box[0], box[1], box[2], box[3]);
        for (const f of m.faces) gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_INT, f * 24);
        if (!i) this.drawn++;
      }
    });
    if (lent.apart) gl.bindFramebuffer(gl.FRAMEBUFFER, lent.scene.buffer);
    gl.disable(gl.SCISSOR_TEST);
  }
}
