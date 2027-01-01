"use strict";
// Draws the pieces of crates and barrels. One mesh of a bar serves them all: the
// graphics card reads what a piece is from a sheet of numbers and bends the bar into a
// board, a stave or a hoop. The surface is the city's own shader, so wood here is lit,
// wetted and worn as wood is everywhere else.
const CELL_W = 72, CELL_H = 12, CELLS = 7; // the light of a prop as it stood in the bake: six sides of 12 by 12
const FETCH = `
uniform highp sampler2D pieces;
#define PIECE(id,k) texelFetch(pieces,ivec2((id)%${ROW_PIECES}*${TEXELS}+(k),(id)/${ROW_PIECES}),0)
float bitHash(float n){return fract(sin(n*12.9898)*43758.5453);}
/** Where a board has torn, as height over the middle of the break. Both halves use the same line. */
float tornAt(float x,float seed){
    float s=0.;
    for(int i=0;i<3;i++){float w=i==0?.031:i==1?.0113:.0041,c=floor(x/w+seed*3.7+float(i)*9.),f=fract(x/w+seed*3.7+float(i)*9.);
        float a=bitHash(c+seed*17.+float(i)*31.),b=bitHash(c+1.+seed*17.+float(i)*31.);
        s+=(mix(a,b,smoothstep(i==0?.15:.72,1.,f))-.5)*(i==0?.075:i==1?.045:.02);}
    return s;
}
vec3 spin(vec4 r,vec3 v){return v+2.*cross(r.xyz,cross(r.xyz,v)+r.w*v);}
`;
const pieceVertex = `
layout(location=0) in vec4 bar;    // along -1..1, side x, side z, which face
layout(location=1) in vec4 skin;   // bevel x, bevel z, way x, way z
layout(location=2) in float along; // way along, for the ends
layout(location=3) in uint which;
${FETCH}
\${view}
#ifndef DEPTH
out vec3 vWorld,vNormal;out vec2 vUv,vLight;flat out vec3 vTangent;flat out ivec2 vKind;flat out vec4 vPaint;flat out vec2 vCell;
out vec3 bit;flat out ivec2 piece;out float inner;
#endif
void main(){
    int id=int(which);
    vec4 a=PIECE(id,0),turn=PIECE(id,1),size=PIECE(id,2),more=PIECE(id,4),cut=PIECE(id,5);
    int shape=int(a.w);
    float bevel=min(.0028,size.z*.22),T=size.z,W=size.y;
    float lo=cut.x-(cut.z>0.?.06:0.),hi=cut.y+(cut.w>0.?.06:0.);
    float x=bar.y*(W*.5-skin.x*bevel),z=bar.z*(T*.5-skin.y*bevel),y=mix(lo,hi,bar.x*.5+.5);
    vec3 n=vec3(skin.z,along,skin.w),p,t=vec3(1.,0.,0.);
    if(shape==2){
        // A hoop. One that was shot through stands open.
        float R=size.w,k=1.-more.z,o=y/R*k;
        vec2 e=vec2(cos(o),sin(o));
        p=vec3(e*(R+z+more.z*.05*o*o),x);n=vec3(e*n.z+vec2(-e.y,e.x)*n.y,n.x);t=vec3(0.,0.,1.);
    }else if(shape==1){
        float f=2.*y/size.x,R=more.z,r=R-size.w*f*f,slope=-8.*size.w*y/(size.x*size.x);
        x*=r/R;
        p=vec3(x,y,z-size.w*f*f-x*x*.5/R);n=normalize(vec3(n.x+n.z*x/R,n.y-n.z*slope,n.z));
    }else if(shape==4){
        // Turned like an apple: the bar's sides become its girth.
        vec2 g=normalize(bar.yz*(1.-skin.xy*.586));float h=(bar.x*.5+.5)*3.14159;
        n=vec3(g.x*sin(h),-cos(h),g.y*sin(h));p=n*size.x*.5;p.y*=.93-.2*smoothstep(.8,1.,abs(n.y));
    }else p=vec3(x,y,z);
    vec3 w=a.xyz+spin(turn,p);
    gl_Position=clip*vec4(w,1.);
#ifndef DEPTH
    vec4 look=PIECE(id,3),own=PIECE(id,6),at=PIECE(id,7),was=PIECE(id,8),whole=PIECE(id,9);
    vWorld=w;vNormal=spin(turn,n);vTangent=spin(turn,t);
    int face=int(bar.w+.5);
    // The grain runs along the board on every side of it.
    vUv=more.xy+vec2(face==1?-x:face>1&&face<4?z+W*.5:x,(face==1||face==2?1.:-1.)*y);
    if(face>3)vUv=more.xy+vec2(x,z*.6);
    vKind=ivec2(int(look.w)|64,0);vPaint=vec4(look.rgb,0.);vCell=vec2(0.);
    if(look.w==9.)vUv=more.xy+vec2(-y,-x)*vec2(.244/.15,.244/.105)*.9*vec2(1.,1.);
    bit=vec3(x,y,z);piece=ivec2(id,face);
    // Where on the prop this is, for the light it had there.
    vec3 q=at.xyz+spin(was,p),m=spin(was,n),h=whole.xyz;
    vec2 cell=vec2(mod(own.x,${CELLS}.)*${CELL_W}.,floor(own.x/${CELLS}.)*${CELL_H}.),uv;float tile;
    vec3 c=q-vec3(0.,0.,h.z*.5);
    if(whole.w>.5){
        // Round: the four sides unrolled into one strip.
        vec3 o=spin(was,vec3(0.,0.,1.));vec2 mid=shape==2?normalize(q.xy):normalize(at.xy+1e-4);
        inner=shape==3?sign(at.z-h.z*.5)*m.z:dot(m.xy,normalize(q.xy+1e-4));
        if(shape==3){tile=4.;uv=q.xy/h.xy+.5;}
        else{float u=atan(q.y,q.x)/6.283185;float u0=atan(mid.y,mid.x)/6.283185;if(u-u0>.5)u-=1.;if(u0-u>.5)u+=1.;u=u<0.?u+1.:u;tile=0.;uv=vec2(clamp(u*4.,.05,3.95),q.z/h.z);}
    }else{
        vec3 g=abs(m);
        inner=dot(m,c/h)*4.;
        if(g.z>g.x&&g.z>g.y){tile=4.;uv=q.xy/h.xy+.5;inner=m.z>0.&&q.z>h.z*.5?1.:-1.;}
        else if(g.x>g.y){tile=m.x>0.?0.:1.;uv=vec2(q.y/h.y+.5,q.z/h.z);if(c.x*m.x<0.)inner=-1.;}
        else{tile=m.y>0.?2.:3.;uv=vec2(q.x/h.x+.5,q.z/h.z);if(c.y*m.y<0.)inner=-1.;}
    }
    vLight=(cell+vec2(tile*12.,0.)+vec2(whole.w>.5&&tile<4.?clamp(uv.x*12.,.6,47.4):clamp(uv.x,.05,.95)*12.,clamp(uv.y,.05,.95)*12.))/vec2(${CELL_W * CELLS}.,${CELL_H * 16}.);
#endif
}`;
const INTO_PIECE = {
  head: `
${FETCH}
in vec3 bit;flat in ivec2 piece;in float inner;
uniform highp sampler2D lit;
#ifndef LITE
${SCAR_GLSL}
uniform highp sampler2D marks;uniform int mark;
\${DELVE}
vec4 biscuits[7];
void wounds(float px){
    int id=piece.x,face=piece.y;
    if(face>1)return;
    int n=min(${HOLES},int(PIECE(id,6).z));
    float up=face==0?1.:-1.;
    for(int i=0;i<n;i++){
        vec4 h=PIECE(id,10+i);
        float s=abs(h.z);vec2 u=(bit.xy-h.xy)/s;
        // The same hole seen from the other side.
        if(h.z*up<0.)continue;
        if(dot(u,u)>=1.)continue;
        markAt[markCount]=u;markBy[markCount]=mat2(1./s,0.,0.,up/s);
        int row=int(h.w)/${"${SCAR_KINDS}"};
        float deep=row==6?.008:row==4?.017:.0165;
        markIs[markCount]=vec4(h.w,deep,1.,float(row));markDeep=max(markDeep,deep);markLip=max(markLip,row==6?.0008:row==4?.011:.005);markNear=1.;
        markLod=max(0.,log2(px/s*scarSize*.5));markCount++;
    }
}
#endif`,
  place: `
    vec4 bitSize=PIECE(piece.x,2),bitCut=PIECE(piece.x,5),bitOwn=PIECE(piece.x,6),bitMore=PIECE(piece.x,4);
    float raw=0.,bitPx=footprint(vWorld);
    if(bitCut.w>0.){float e=bitCut.y+tornAt(bit.x+bit.z*.25,bitCut.w)-bit.y;if(e<0.)discard;raw=max(raw,1.-smoothstep(.0,.016+.03*bitHash(floor(bit.x*140.)+bitCut.w),e));}
    if(bitCut.z>0.){float e=bit.y-bitCut.x-tornAt(bit.x+bit.z*.25,bitCut.z);if(e<0.)discard;raw=max(raw,1.-smoothstep(.0,.016+.03*bitHash(floor(bit.x*140.)+bitCut.z),e));}
    if(bitSize.w>0.&&PIECE(piece.x,0).w==3.&&length(vec2(bit.x+bitMore.z,bit.y))>bitSize.w)discard;
    if(bitMore.w>0.&&stipple(gl_FragCoord.xy)<bitMore.w)discard;
    // Through a break one sees the torn wood behind it.
    if(!gl_FrontFacing){s.N=-s.N;s.B=cross(s.N,s.T);if(bitCut.z>0.||bitCut.w>0.)raw=1.;}
    vec2 markDown=vec2(0.);float markOwn=0.;`,
  relief: `
#ifndef LITE
    {
        vec4 d=texture(lit,vLight);vec3 l=d.xyz*2.-1.;
        tilt=vec2(dot(l,s.T),dot(l,s.B))*step(.02,d.a);
        // Off its place, or on its inside, a board has the light of the air round it and of the lamps it can see.
        float own=max(bitOwn.y,1.-smoothstep(-.35,.05,inner)),shut=bitOwn.y>0.?mix(.3,1.,bitOwn.y):.16;
        if(own>0.){
            vec3 g=glow(vWorld+s.N*.3)*.34*(.75+.25*s.N.z)+NIGHT,key=vec3(0.),way=vec3(0.);
            for(int k=0;k<SLOTS;k++){
                if(lampAt[k].w<=0.)continue;
                vec3 at=lampAt[k].xyz,D=lampHue[k]*falls(vWorld-at,s.N,lampAt[k].w);
                if(D.r+D.g+D.b<.0004)continue;
                D*=(1.+KEY)*reaches(k,lift(vWorld,s.N,at)+normalize(at-vWorld)*.02-at,.045);
                key+=D;way+=normalize(at-vWorld)*luma(D);
            }
            vec3 free=g*shut+key;
            way/=max(luma(free),1e-5);
            E=mix(E,free,own);tilt=mix(tilt,vec2(dot(way,s.T),dot(way,s.B)),own);
        }
    }
    wounds(px);
    if(markCount>0){
        spotDeep=0.;
        markDown=delve(V,s.N,s.T,s.B,tilt,px,n,s.lit,s.cavity,markOwn);
        // The bullet went through, so there is a hole to look through.
        if(pierced(markDown))discard;
        if(markOwn>0.)st+=vec2(markDown.x,-markDown.y)/metres;
    }
    float crumb=texture(maps,vec3(st*5.3+.17,layer)).a;
#endif`,
  dress: `
    {
        // Edges are rubbed pale, the hollows between boards keep the dirt.
        float edge=min(bitSize.y*.5-abs(bit.x),min(bit.y-bitCut.x,bitCut.y-bit.y));
        int flags=int(bitOwn.w+.5);
        bool wood=kind==4;
        if(wood&&piece.y<2)base*=mix(.62,1.,smoothstep(.0,.012,edge))*(1.+.35*smoothstep(.0035,.001,edge));
        if(wood&&piece.y>3)base*=vec3(.62,.58,.55)*(.7+.5*fract(bit.z*170.+sin(bit.x*60.)*.8));
        float inset=PIECE(piece.x,7).w;
        if(inset>0.&&piece.y==0&&flags!=4){
            // Two nails at each end, a little sunk, with rust run down from them.
            vec2 c=vec2(sign(bit.x)*bitSize.y*.27,bit.y>0.?bitSize.x*.5-inset:-bitSize.x*.5+inset),d=bit.xy-c;float r=length(d);
            if(max(-c.y,c.y)<max(-bitCut.x,bitCut.y)+.001){
                float in_=smoothstep(.0048,.0040,r);
                base*=mix(.45,1.,smoothstep(.0045,.009,r));base=mix(base,base*vec3(.5,.33,.22),smoothstep(.02,.0,abs(d.x)*2.6+max(0.,-d.y*(1.))*.25+max(0.,d.y)*3.)*.6);
                base=mix(base,vec3(.09,.075,.065)*(.6+.9*crumbOr),in_);metal=mix(metal,.7,in_);rough=mix(rough,.5,in_);n=normalize(n+(s.T*d.x+s.B*d.y)*in_*95.);
            }
        }
        if(flags==4&&inset>=0.){
            // Rivets hold a hoop or a strap, and rust gathers beside them.
            float far=PIECE(piece.x,0).w==2.?abs(abs(bit.y)-.022):min(abs(bit.y-bitSize.x*.5+.02),abs(bit.y+bitSize.x*.5-.02));vec2 d=vec2(bit.x,far);float r=length(d),in_=smoothstep(.0078,.0066,r);
            if(piece.y==0){n=normalize(n+(s.T*d.x)*in_*70.);base=mix(base*mix(.55,1.,smoothstep(.007,.012,r)),base*1.5+.02,in_);
            if(PIECE(piece.x,0).w==2.)base*=mix(.35,1.,smoothstep(.0,.002,abs(abs(bit.y)-.048)));}
        }
        if(flags==2){float r=length(bit.xy-vec2(0.,.02)),in_=smoothstep(.0275,.026,r);if(piece.y==0){base=mix(base,base*vec3(.5,.45,.42),in_);base*=mix(.25,1.,smoothstep(.0,.0022,abs(r-.0275)));n=normalize(n+(s.T*bit.x+s.B*(bit.y-.02))*smoothstep(.0275,.024,r)*smoothstep(.018,.026,r)*30.);}}
#ifndef LITE
        vec3 clean=dye*dye*(.35+.65*dye);
        if(markCount>0)repaint(markDown,s.wet,clean,crumb,vec3(.1),base,rough,metal);
        if(markOwn>0.&&metal<.3){float m=1./900.;n=normalize(n-markOwn*.5*(s.T*(texture(maps,vec3(st*5.3+vec2(.17+m,.17),layer)).a-crumb)-s.B*(texture(maps,vec3(st*5.3+vec2(.17,.17+m),layer)).a-crumb))*min(9.,.02/m));}
        vec3 raws=vec3(.56,.335,.155)*(.42+.8*crumb)*(.75+.5*fract(bit.x*190.+sin(bit.y*40.)));
#else
        vec3 raws=vec3(.4,.24,.11);
#endif
        if(wood){base=mix(base,raws,raw*.94);rough=mix(rough,.85,raw);}
        if(!gl_FrontFacing)base*=.8;
    }`,
};
/** The same light the bake gave the old faces, seen from the six sides of the prop. */
const cellVertex = `
precision highp isampler2D;
layout(location=0) in ivec2 what; // face, prop
uniform isampler2D faces;
uniform highp sampler2D props;
uniform vec2 atlasSize;uniform float grow;
out vec2 vLight;flat out vec3 T,B,N;
void main(){
    int face=what.x,corner=int[6](0,1,2,0,2,3)[gl_VertexID%6];
    ivec2 at=ivec2(face%\${FACES_ROW}*\${FACE_TEXELS},face/\${FACES_ROW});
    ivec2 q=ivec2(corner==1||corner==2,corner>1);
    ivec4 o=texelFetch(faces,at,0),U=texelFetch(faces,at+ivec2(1,0),0),V=texelFetch(faces,at+ivec2(2,0),0),rect=texelFetch(faces,at+ivec2(4,0),0);
    ivec3 spot=o.xyz+q.x*U.xyz+q.y*V.xyz;if(corner==2)spot+=texelFetch(faces,at+ivec2(3,0),0).xyz;
    vec4 a=texelFetch(props,ivec2(0,what.y),0),s=texelFetch(props,ivec2(1,what.y),0);
    float c=cos(a.w),n=sin(a.w);
    mat3 M=mat3(c,-n,0.,n,c,0.,0.,0.,1.);
    vec3 p=M*(vec3(spot)/390.+vec3(7.85,11.55,0.)-a.xyz);
    vec3 u=normalize(vec3(U.xyz)),v=vec3(V.xyz);N=normalize(cross(u,v));T=u;B=cross(N,T);
    vec3 m=M*N,g=abs(m),mid=M*((vec3(o.xyz)+.5*vec3(U.xyz+V.xyz))/390.+vec3(7.85,11.55,0.)-a.xyz);
    vec2 uv;float tile,deep;
    if(g.z>.8){tile=m.z>0.?4.:5.;uv=p.xy/s.xy+.5;deep=p.z*sign(m.z);uv.x+=tile;}
    else if(s.w>.5){float x=atan(p.y,p.x)/6.283185,x0=atan(mid.y,mid.x)/6.283185;if(x-x0>.5)x-=1.;if(x0-x>.5)x+=1.;uv=vec2((x<0.&&x0<0.?x+1.:x)*4.,p.z/s.z);deep=length(p.xy);if(x0<0.&&x>=0.)uv.x+=4.;}
    else if(g.x>g.y){tile=m.x>0.?0.:1.;uv=vec2(p.y/s.y+.5+tile,p.z/s.z);deep=abs(p.x);}
    else{tile=m.y>0.?2.:3.;uv=vec2(p.x/s.x+.5+tile,p.z/s.z);deep=abs(p.y);}
    vec2 cell=vec2(float(what.y%${CELLS}),float(what.y/${CELLS}));
    vec2 px=(cell*vec2(${CELL_W}.,${CELL_H}.)+uv*12.)/vec2(${CELL_W * CELLS}.,${CELL_H * 16}.);
    vLight=(vec2(rect.xy+q*(rect.zw-1))+.5)/atlasSize;
    gl_Position=vec4(px*2.-1.,.5-deep*.4-grow,1.);
}`;
const cellFragment = `
in vec2 vLight;flat in vec3 T,B,N;
uniform sampler2D lightmap,heading;
layout(location=0) out vec4 light;
layout(location=1) out vec4 way;
void main(){light=vec4(texture(lightmap,vLight).rgb,1.);vec2 t=texture(heading,vLight).rg*2.-1.;way=vec4((T*t.x+B*t.y+N*sqrt(max(0.,1.-dot(t,t))))*.5+.5,1.);}`;

const own = (t) => t.replace("${view}", view).replaceAll("${FACES_ROW}", ROW).replaceAll("${FACE_TEXELS}", 7);
/** The programs of the pieces, as [vertex, fragment, defines]: the full one, in parts where the driver wants that, the lite one, and for depth. */
function pieceTexts(split) {
  // Only the reading and carving of CARVE is wanted here, not how marks on walls are gathered.
  const vertex = own(pieceVertex), delve = "uniform float scarSize;\nvec2 spotAt=vec2(0.),spotTile=vec2(1.);float spotLayer=0.,spotDeep=0.,spotLod=0.,markDeep=0.,markLip=0.,markNear=0.;\n" + CARVE.slice(CARVE.indexOf("float wallAt("));
  const parts = Object.fromEntries(Object.entries(INTO_PIECE).map(([k, t]) => [k, t.replace("${DELVE}", () => delve).replace("${SCAR_KINDS}", SCAR_KINDS).replaceAll("crumbOr", "tex.a")]));
  // Two things the shader of the city does not have by itself.
  const text = insert(solidFragment.replace("precision highp sampler3D;", "precision highp sampler3D;\n#define HAS_GLOW\n"), parts).replace("//@mark head", "").replace(FETCH, () => airGlow() + FETCH);
  return { full: split ? [0, 1, 2, 3].map((k) => [vertex, apart(text, k)]) : [[vertex, text]], lite: [vertex, text, "#define LITE\n"], depth: [vertex, "void main(){}", "#define DEPTH\n"] };
}
class Things {
  constructor(gl, city, lent, props, small) {
    Object.assign(this, { gl, city, lent, props, small, drawn: 0 });
    this.sheet = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.sheet); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, ROW_PIECES * TEXELS, PIECE_ROWS);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
    this.ids = gl.createBuffer(); this.list = new Uint16Array(MOST_PIECES * 2);
    // Fine, common and coarse bars: [parts along, bevelled].
    this.bars = [[1, true], [10, true], [40, true], [1, false], [5, false], [18, false]].map(([n, bevel]) => this.bar(n, bevel));
  }
  bar(n, bevel) {
    const { gl } = this, v = [], quad = (a, b, c, d) => v.push(...a, ...b, ...c, ...a, ...c, ...d), k = Math.SQRT1_2;
    // Round the bar: [x, z, bevel x, bevel z] and which way each strip looks.
    const ring = bevel ? [[-1, 1, 1, 0], [1, 1, 1, 0], [1, 1, 0, 1], [1, -1, 0, 1], [1, -1, 1, 0], [-1, -1, 1, 0], [-1, -1, 0, 1], [-1, 1, 0, 1]] : [[-1, 1, 0, 0], [1, 1, 0, 0], [1, -1, 0, 0], [-1, -1, 0, 0]];
    const ways = bevel ? [[0, 1, 0], [k, k, 0], [1, 0, 2], [k, -k, 1], [0, -1, 1], [-k, -k, 1], [-1, 0, 3], [-k, k, 0]] : [[0, 1, 0], [1, 0, 2], [0, -1, 1], [-1, 0, 3]];
    const at = (a, p, w, face, along = 0) => [a, p[0], p[1], face, p[2], p[3], w[0], w[1], along];
    ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length], w = ways[i]; for (let s = 0; s < n; s++) { const a = (s / n) * 2 - 1, b = ((s + 1) / n) * 2 - 1; quad(at(b, p, w, w[2]), at(a, p, w, w[2]), at(a, q, w, w[2]), at(b, q, w, w[2])); } });
    for (const e of [-1, 1]) for (let i = 1; i < ring.length - 1; i++) { const t = [ring[0], ring[i], ring[i + 1]].map((p) => at(e, p, [0, 0], 4, e)); if (e > 0) t.reverse(); v.push(...t.flat()); }
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    for (const [i, size, from] of [[0, 4, 0], [1, 4, 16], [2, 1, 32]]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, size, gl.FLOAT, false, 36, from); }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.ids); gl.enableVertexAttribArray(3); gl.vertexAttribIPointer(3, 1, gl.UNSIGNED_SHORT, 0, 0); gl.vertexAttribDivisor(3, 1);
    gl.bindVertexArray(null);
    return { vao, n: v.length / 9 };
  }
  /** Finds the faces the props had in the mesh, and takes them out of the picture. */
  async old(breathe) {
    const { city, props } = this, out = (this.was = []), iron = new Set([0x5c4031, 0x65635d, 0x91603b, 0xc6b693, 0x494540]);
    let k = -1;
    for (const p of props.list) {
      k++; await breathe();
      const [w, d, h] = p.size, c = Math.cos(p.q[2] === 0 ? 0 : 2 * Math.atan2(p.q[2], p.q[3])), s = Math.sin(2 * Math.atan2(p.q[2], p.q[3])), r = Math.hypot(w, d) / 2 + 0.12;
      for (const f of city.near([p.at[0] - r, p.at[1] - r, p.at[2] - 0.03], [p.at[0] + r, p.at[1] + r, p.at[2] + h + 0.05])) {
        const look = city.look(f), t = hex(look.tint);
        if (![0, 4, 9].includes(look.layer) || !iron.has(t) || (p.kind === "barrel") !== (t === 0x494540) && !(p.kind === "barrel" && t === 0x91603b)) continue;
        const [a, u, v, e] = city.shape(f), inside = [a, V.add(a, u), V.add(V.add(V.add(a, u), v), e), V.add(a, v)].every((q) => { const x = q[0] - p.at[0], y = q[1] - p.at[1], lx = c * x + s * y, ly = -s * x + c * y, z = q[2] - p.at[2]; return p.kind === "barrel" ? Math.hypot(lx, ly) < 0.37 && z > -0.02 && z < 0.86 : Math.abs(lx) < w / 2 + 0.03 && Math.abs(ly) < d / 2 + 0.08 && z > -0.02 && z < h + 0.035; });
        if (inside) out.push([f, k]);
      }
    }
    for (const [f] of out) city.gone.add(f);
  }
  /** What lies on a crate: [[place, tint]], and its faces go out of the mesh. */
  load(prop) {
    const { city, gl } = this, [x, y, z] = prop.at, h = prop.size[2], yaw = 2 * Math.atan2(prop.q[2], prop.q[3]), c = Math.cos(yaw), s = Math.sin(yaw), found = new Map();
    if (prop.kind === "barrel" || prop.loaded) return [];
    prop.loaded = [];
    for (const f of city.near([x - 0.45, y - 0.45, z + h - 0.05], [x + 0.45, y + 0.45, z + h + 0.17])) {
      const look = city.look(f);
      if (look.layer !== 3 || !FRUIT_TINTS.has(hex(look.tint))) continue;
      const [a, u, v] = city.shape(f), m = V.mad(V.mad(a, u, 0.5), v, 0.5), dx = m[0] - x, dy = m[1] - y, i = Math.round((c * dx + s * dy + 0.26) / 0.13), j = Math.round((c * dy - s * dx + 0.19) / 0.125);
      if (i < 0 || i > 4 || j < 0 || j > 3) continue;
      const lx = i * 0.13 - 0.26, ly = j * 0.125 - 0.19;
      prop.loaded.push(f); found.set(i * 4 + j, [[x + c * lx - s * ly, y + s * lx + c * ly, z + h - 0.008], look.tint]);
    }
    gl.activeTexture(gl.TEXTURE12);
    for (const f of prop.loaded) { city.gone.add(f); gl.texSubImage2D(gl.TEXTURE_2D, 0, (f % ROW) * 7 + 1, Math.floor(f / ROW), 2, 1, gl.RGBA_INTEGER, gl.SHORT, new Int16Array(8)); }
    return [...found].sort((a, b) => a[0] - b[0]).map((e) => e[1]);
  }
  /** Before the props are made anew. */
  unload() {
    const { city, gl } = this;
    gl.activeTexture(gl.TEXTURE12);
    for (const p of this.props.list) for (const f of p.loaded || []) { city.gone.delete(f); gl.texSubImage2D(gl.TEXTURE_2D, 0, (f % ROW) * 7 + 1, Math.floor(f / ROW), 2, 1, gl.RGBA_INTEGER, gl.SHORT, city.data, city.place(f) + 4); }
  }
  /** Shrinks the old faces to nothing. Their light is read first. */
  clear() {
    const { gl, lent } = this;
    gl.activeTexture(gl.TEXTURE12);
    for (const [f] of this.was) gl.texSubImage2D(gl.TEXTURE_2D, 0, (f % ROW) * 7 + 1, Math.floor(f / ROW), 2, 1, gl.RGBA_INTEGER, gl.SHORT, new Int16Array(8));
    void lent;
  }
  async start(shaders, book) {
    const { gl, lent } = this, texts = pieceTexts(lent.apart);
    this.book = book;
    const [full, lite, depth, cells] = await Promise.all([Promise.all(texts.full.map((t) => shaders.make(...t))), shaders.make(...texts.lite), shaders.make(...texts.depth), shaders.make(own(cellVertex), cellFragment)]);
    Object.assign(this, { full, lite, depth, cells });
    await this.old(() => new Promise((ok) => setTimeout(ok)));
    for (const p of [...full, lite]) { const u = p.use(); gl.uniform4fv(u.surface, lent.props); if (u.metals) gl.uniform1fv(u.metals, lent.metal); if (u.scarSize) gl.uniform1f(u.scarSize, book.size); }
    this.light();
    this.clear();
    this.there = true;
  }
  /** The light of every prop, from the faces it had. Asked for again when finer light arrives. */
  light() {
    const { gl, lent, props } = this, w = CELL_W * CELLS, h = CELL_H * 16;
    if (!this.cell) {
      this.cell = [0, 1].map(() => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; });
      this.frame = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.frame);
      this.cell.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0)); gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
      const z = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, z); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, z);
      this.table = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.table); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, 2, Math.max(1, props.list.length));
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
      if (props.list.length) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 2, props.list.length, gl.RGBA, gl.FLOAT, new Float32Array(props.list.flatMap((p) => [...p.at, 2 * Math.atan2(p.q[2], p.q[3]), ...p.size, p.kind === "barrel" ? 1 : 0])));
      this.cellShape = gl.createVertexArray(); gl.bindVertexArray(this.cellShape); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Int32Array(this.was.flat()), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribIPointer(0, 2, gl.INT, 0, 0); gl.vertexAttribDivisor(0, 1);
      // The old faces are gone from the mesh by the time finer light comes, so their numbers are kept.
      this.kept = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.kept); const rows = Math.ceil(this.was.length / ROW) || 1; gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16I, 4096, rows); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
      const copy = new Int16Array(rows * WIDTH); this.was.forEach(([f], i) => { const o = this.city.place(f), t = Math.floor(i / ROW) * WIDTH + (i % ROW) * FACE; copy.set(this.city.data.subarray(o, o + FACE), t); }); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 4096, rows, gl.RGBA_INTEGER, gl.SHORT, copy);
      gl.bindVertexArray(this.cellShape); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Int32Array(this.was.flatMap(([, k], i) => [i, k])), gl.STATIC_DRAW); gl.vertexAttribIPointer(0, 2, gl.INT, 0, 0);
    }
    const u = this.cells.use();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.frame); gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clearDepth(1); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const bind = (i, l, t) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(l, i); };
    bind(0, u.lightmap, lent.lightmap); bind(1, u.heading, lent.heading); bind(2, u.props, this.table); bind(3, u.faces, this.kept);
    gl.uniform2f(u.atlasSize, ...lent.atlas); gl.uniform1f(u.grow, 0);
    gl.bindVertexArray(this.cellShape); if (this.was.length) gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.was.length);
    this.from = [lent.lightmap, lent.heading];
  }
  /** The old faces near some lamps, for relight.js: [number among those kept, place in its sheet]. */
  lit(lamps) {
    if (!this.there) return null;
    const { city, props } = this, out = []; let x = 0, y = 0, row = 0;
    this.was.forEach(([f, k], i) => {
      const p = props.list[k];
      if (!lamps.some((l) => V.len(V.sub(l.at, p.at)) < l.reach + 0.8)) return;
      const o = city.place(f), w = city.data[o + 18] & 65535, h = city.data[o + 19] & 65535;
      if (x + w > 1024) { x = 0; y += row; row = 0; }
      if (y + h > 1024) return;
      out.push(i, x | (y << 16)); x += w; row = Math.max(row, h);
    });
    return out.length ? out : null;
  }
  /** New numbers to the graphics card, a row at a time. */
  send() {
    const { gl, props, lent } = this;
    if (this.there && (this.again || this.from[0] !== lent.lightmap || this.from[1] !== lent.heading)) { this.again = false; this.light(); }
    if (!props.dirty.size) return false;
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.sheet);
    const n = ROW_PIECES * TEXELS;
    for (const r of props.dirty) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, r, n, 1, gl.RGBA, gl.FLOAT, props.data, r * n * 4);
    props.dirty.clear();
    return true;
  }
  /** The pieces in this picture, sorted by the bar they need. */
  choose(coarse, only = null) {
    const { lent, props } = this, b = lent.block, rows = [[], [], [], [], [], []], eye = [b[16], b[17], b[18]], flat = b[19] > 0, kx = Math.hypot(b[0], b[4], b[8]), ky = Math.hypot(b[1], b[5], b[9]);
    let any = false;
    for (const o of props.bodies.list) {
      if (!o.tag || (only && !only(o))) continue;
      const [x, y, z] = o.p, w = b[3] * x + b[7] * y + b[11] * z + b[15];
      if (!flat && w < -o.r) continue;
      if (Math.abs(b[0] * x + b[4] * y + b[8] * z + b[12]) > Math.abs(w) + o.r * (kx + 1) || Math.abs(b[1] * x + b[5] * y + b[9] * z + b[13]) > Math.abs(w) + o.r * (ky + 1)) continue;
      const far = flat ? 20 : Math.hypot(x - eye[0], y - eye[1], z - eye[2]);
      if (far > (coarse ? 26 : 60)) continue;
      const fine = !coarse && far < (this.small ? 3 : 8);
      any = true;
      for (const p of o.tag) rows[p.shape === BALL ? (coarse ? 4 : 1) : p.shape === RING ? (fine ? 2 : 5) : p.shape === STAVE ? (fine ? 1 : 4) : fine ? 0 : 3].push(p.id);
    }
    return any && rows;
  }
  /** `kind`: full, lite or depth. */
  draw(kind, mirror, polished, only) {
    if (!this.there || (kind === "full" && this.book.left)) return;
    const { gl, lent } = this;
    const rows = this.choose(kind !== "full", only);
    if (!rows) return;
    const begin = (made) => {
      const u = made.use();
      if (kind !== "depth") {
        lent.inputs(u, mirror, polished);
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.cell[0]); // its own light in place of the city's
        const bind = (i, l, t, k = gl.TEXTURE_2D) => { if (!l) return; gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(k, t); gl.uniform1i(l, i); };
        bind(6, u.scars, this.book.sheet, gl.TEXTURE_2D_ARRAY); bind(8, u.lit, this.cell[1]); bind(9, u.fluence, lent.fluence, gl.TEXTURE_3D);
      }
      gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, this.sheet); gl.uniform1i(u.pieces, 7);
    };
    gl.disable(gl.CULL_FACE); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL);
    const total = rows.reduce((n, r) => n + r.length, 0); let at = 0;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.ids);
    gl.bufferData(gl.ARRAY_BUFFER, total * 2, gl.STREAM_DRAW);
    for (const r of rows) for (const id of r) this.list[at++] = id;
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.list.subarray(0, total));
    const all = () => { at = 0; rows.forEach((r, i) => { if (!r.length) return; const { vao, n } = this.bars[i]; gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.ids); gl.vertexAttribIPointer(3, 1, gl.UNSIGNED_SHORT, 0, at * 2); gl.drawArraysInstanced(gl.TRIANGLES, 0, n, r.length); at += r.length; }); };
    if (kind !== "full") { begin(this[kind]); all(); }
    else {
      this.full.forEach((made, i) => { if (lent.apart) gl.bindFramebuffer(gl.FRAMEBUFFER, lent.scene.parts[i]); begin(made); all(); });
      if (lent.apart) gl.bindFramebuffer(gl.FRAMEBUFFER, lent.scene.buffer);
    }
    this.drawn = total;
    gl.enable(gl.CULL_FACE);
  }
}
/** glow() and what it needs, taken from the city's own text. */
const airGlow = () => airlight;
