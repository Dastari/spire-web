// All shading programs. The camera block is shared by every pass.
const view = `
layout(std140) uniform View {
    mat4 clip;
    vec4 eye;      // w: half the picture height in metres, 0 in first person
    vec4 ahead;    // w: metres per pixel, times distance in first person
    vec4 sideX;    // picture half extents. w: time
    vec4 sideY;    // w: frame number
    vec4 size;     // pixels and their reciprocals
    vec4 focus;    // point of interest. w: clip plane height
    vec4 hero;     // floor under the player. w: radius of the view kept clear, 0 for none
};
vec3 toward(vec3 p){return eye.w>0.?-ahead.xyz:normalize(eye.xyz-p);}
float footprint(vec3 p){return eye.w>0.?ahead.w:ahead.w*length(eye.xyz-p);}
vec3 locate(vec2 ndc,float depth){
    float n=depth*2.-1.;
    if(eye.w>0.)return eye.xyz+ahead.xyz*(n+1.)*210.+sideX.xyz*ndc.x+sideY.xyz*ndc.y;
    return eye.xyz+(ahead.xyz+sideX.xyz*ndc.x+sideY.xyz*ndc.y)*(.09/max(1.0004-n,1e-6));
}
const vec2 CENTER=vec2(7.85,11.55);
const float PI=3.14159265;
/** How much is cut from things between the lens and the player, 0 to 1. What
    the lens nearly touches goes altogether, a sign or a stair is stippled.
    Floors, kerbs and railings stay. Houses are dealt with whole. */
float veil(vec3 p){
    if(hero.w<=0.)return 0.;
    vec3 c=vec3(hero.xy,hero.z+1.),V=toward(c),d=p-c;
    float along=dot(d,V),across=length(d-V*along),open=0.;
    if(eye.w<=0.){
        float far=distance(eye.xyz,c);
        across/=max(.08,1.-along/far);
        open=1.-smoothstep(far*.2,far*.34,distance(eye.xyz,p));
    }
    float front=dot(d.xy,normalize(V.xy+1e-5));
    open=max(open,.78*(1.-smoothstep(hero.w*.62,hero.w,across)));
    return smoothstep(.85,1.1,p.z-hero.z)*smoothstep(.12,.45,front)*open;
}
/** A fixed grid of dots, coarser on dense screens. */
float stipple(vec2 at){
    ivec2 q=ivec2(at/max(1.,floor(size.y/640.)))&3,r=q^q.yx;
    return (float((r.x&1)<<3|(q.y&1)<<2|(r.x&2)|(q.y&2)>>1)+.5)/16.;
}
`;

// Interleaved gradient noise, shifted every frame so the resolve averages it out.
const dither = `
float grain(){
    vec2 p=gl_FragCoord.xy+5.588238*mod(sideY.w,64.);
    return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));
}
float hash(vec2 p){
    vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
    q+=dot(q,q.yzx+33.33);
    return fract((q.x+q.y)*q.z);
}
`;

// Lamp light stored for the air. Unlit things in motion are shaded with it too.
const airlight = `
uniform sampler3D fluence;
vec3 glow(vec3 p){
    vec3 q=vec3((p.xy-CENTER+80.)/160.,(p.z+3.)/64.);
    return textureLod(fluence,q,0.).rgb;
}
const vec3 NIGHT=vec3(.0065,.0098,.0145);
`;

const solidVertex = `
// The mesh holds every face once, in a texture. See mesh.js for the layout.
precision highp isampler2D;
uniform isampler2D faces;
vec3 unfold(int n){
    vec2 e=max(vec2(ivec2(n<<24,n<<16)>>24)/127.,-1.);
    vec3 v=vec3(e,1.-abs(e.x)-abs(e.y));
    if(v.z<0.)v.xy=(1.-abs(e.yx))*vec2(e.x<0.?-1.:1.,e.y<0.?-1.:1.);
    return normalize(v);
}
uniform vec4 motion; // turn, lift, 0, fade
uniform vec2 atlasSize;
#ifndef DEPTH
out vec3 vWorld,vNormal;
out vec2 vLight;
flat out vec3 vTangent;
flat out vec4 vPaint;
flat out vec2 vCell;
#endif
out vec2 vUv;
flat out ivec2 vKind;
#ifdef HOLES
uniform sampler2D houses; // how far every house has stepped aside
flat out float vAway;
#endif
${view}
invariant gl_Position;
void main(){
    int face=gl_VertexID>>2,corner=gl_VertexID&3;
    ivec2 at=ivec2(face%${FACES_ROW}*${FACE_TEXELS},face/${FACES_ROW});
#define TEXEL(k) texelFetch(faces,at+ivec2(k,0),0)
    // Where on the face this corner lies.
    ivec2 q=ivec2(corner==1||corner==2,corner>1);
    ivec4 origin=TEXEL(0),U=TEXEL(1),V=TEXEL(2),skin=TEXEL(5);
    ivec3 spot=origin.xyz+q.x*U.xyz+q.y*V.xyz;
    if(corner==2)spot+=TEXEL(3).xyz;
    vKind=ivec2(origin.w&255,origin.w>>8&255);
#ifdef HOLES
    int owner=TEXEL(3).w;
    vAway=texelFetch(houses,ivec2(owner&255,owner>>8),0).r;
#endif
    bool facade=(vKind.x&63)==40;
    // Rings carry their own measures there instead of a second corner.
    vUv=vec2(skin.xy+(vKind.y!=0&&!facade?ivec2(0):ivec2(q.x,1-q.y)*skin.zw))*.00390625;
    const float METRE=${(1 / 390).toFixed(12)};
    vec3 p=vec3(spot)*METRE;
    mat2 turn=mat2(1.);
    if(motion.x!=0.){
        turn=mat2(cos(motion.x),sin(motion.x),-sin(motion.x),cos(motion.x));
        p.xy=turn*p.xy;
    }
    p+=vec3(CENTER,motion.y);
    gl_Position=clip*vec4(p,1.);
#ifndef DEPTH
    vWorld=p;
    vec3 along=vec3(U.xyz),up=vec3(V.xyz);
    vNormal=(vKind.x&64)!=0?unfold(TEXEL(6)[corner]):normalize(cross(along,up));
    vTangent=normalize(along);
    vNormal.xy=turn*vNormal.xy;
    vTangent.xy=turn*vTangent.xy;
    ivec4 rect=TEXEL(4);
    vLight=(vec2(rect.xy+q*(rect.zw-1))+.5)/atlasSize;
    vPaint=vec4(U.w&255,U.w>>8&255,V.w&255,0)/255.;
    vPaint.a=float(V.w>>8&255)*.0625;
    // Facades carry the size of one bay, lit panes their own size.
    vCell=vec2(0);
    if(facade||(vKind.x&63)==7){
        vCell=vec2(length(along),length(up))*METRE;
        if(facade)vCell/=vec2(skin.zw)*.00390625;
        vCell=min(vCell,7.96875);
    }
#endif
}`;

// Houses are cut this far above the floor the player stands on. The bake knows
// their plans at this height. See mesh.py.
const CUT = "0.95";

// The section through a house that has stepped aside.
const capVertex = `
layout(location=0) in vec2 corner;
uniform float level;
${view}
out vec3 p;
void main(){
    p=vec3(corner,level);
    gl_Position=clip*vec4(p,1.);
}`;
const capFragment = `
in vec3 p;
layout(location=0) out vec4 pixel;
layout(location=1) out vec4 gAlbedo;
layout(location=2) out vec4 gNormal;
void main(){
    // Hatched the way an architect draws whatever the section cuts through.
    float at=(p.x+p.y)*1.55,wide=max(fwidth(at),.001);
    float line=smoothstep(.07+wide,.07,abs(fract(at)-.5))*clamp(.6/wide-.4,0.,1.);
    pixel=vec4(vec3(.0052,.0053,.0045)+vec3(.0078,.0076,.006)*line,1.);
    gAlbedo=vec4(.06,.06,.06,1.);
    gNormal=vec4(.5,.5,1.,0.);
}`;

const depthFragment = `
precision highp sampler2DArray;
in vec2 vUv;
flat in ivec2 vKind;
#ifdef HOLES
flat in float vAway;
#endif
uniform sampler2DArray maps;
uniform vec4 motion;
${view}
void main(){
#ifdef HOLES
    if(vKind.x==16&&texture(maps,vec3(vUv,16.)).a<.4)discard;
    vec3 p=locate(gl_FragCoord.xy*size.zw*2.-1.,gl_FragCoord.z);
    float gone=max(motion.w,veil(p));
    if(p.z>hero.z+${CUT})gone=max(gone,vAway);
    if(gone>0.&&stipple(gl_FragCoord.xy)<gone)discard;
#endif
}`;

// Everything a lit surface needs: the light atlas, probes and one highlight.
const lighting = `
precision highp sampler2DArray;
precision highp sampler3D;
in vec3 vWorld,vNormal;
in vec2 vUv,vLight;
flat in vec3 vTangent;
flat in ivec2 vKind;
flat in vec4 vPaint;
flat in vec2 vCell;
uniform sampler2DArray maps;
uniform sampler2D lightmap,heading,mirror;
uniform samplerCube around;
uniform vec4 surface[21]; // tile width, tile height, relief in metres, roughness
uniform float metals[21];
uniform vec4 motion;
uniform float power;      // unsteady supply of the tubes being drawn
uniform float polished;   // height of the floor with a mirror image, or -99
layout(location=0) out vec4 pixel;
layout(location=1) out vec4 gAlbedo;
layout(location=2) out vec4 gNormal;
${view}
${dither}
struct Spot{
    vec3 albedo,n,N,T,B;
    float rough,metal,cavity,lit,wet,sheen;
};
vec3 irradiance(){
    vec3 E=(exp2(texture(lightmap,vLight).rgb*10.2)-1.)*.015625;
    // A little moon finds its way through the vapour and edges the towers.
    float high=smoothstep(4.,34.,vWorld.z);
    float face=max(0.,dot(normalize(vNormal),vec3(-.62,-.33,.71)));
    // Walls laid bare by a neighbour that stepped aside never saw a lamp. A
    // breath of light about the player keeps them from being plain black.
    if(hero.w>0.){
        vec3 d=vWorld-hero.xyz-vec3(0.,0.,1.5);
        float bare=1.-smoothstep(.004,.05,dot(E,vec3(.33)));
        E+=vec3(.36,.35,.27)*bare*exp(dot(d,d)*-.009)*(.35+.65*abs(dot(normalize(vNormal),toward(vWorld))));
    }
    return E+vec3(.05,.078,.1)*high*(face*face+.12);
}
float luma(vec3 c){return dot(c,vec3(.25,.6,.15));}
vec3 environment(vec3 R,float rough){return textureLod(around,R,rough*6.5).rgb;}
vec3 fresnel(vec3 F0,float rough,float ndv){
    vec4 r=rough*vec4(-1.,-.0275,-.572,.022)+vec4(1.,.0425,1.04,-.04);
    float a=min(r.x*r.x,exp2(-9.28*ndv))*r.x+r.y;
    vec2 ab=vec2(-1.04,1.04)*a+r.zw;
    return F0*ab.x+ab.y;
}
vec3 shade(Spot s,vec3 V,vec3 E,vec2 tilt){
    float away=min(1.,dot(tilt,tilt));
    vec3 L=normalize(s.T*tilt.x+s.B*tilt.y+s.N*sqrt(1.-away*.98));
    float base=max(.24,dot(s.N,L)),facing=max(0.,dot(s.n,L));
    float relief=mix(1.,min(2.2,facing/base),.82);
    vec3 diffuse=E*relief*s.cavity*mix(1.,s.lit,.72);
    float ndv=clamp(dot(s.n,V),.02,1.);
    vec3 F0=mix(vec3(.04),s.albedo,s.metal);
    vec3 F=fresnel(F0,s.rough,ndv);
    vec3 color=s.albedo*(1.-s.metal)*diffuse;
    // The baked light arrives mostly from one side, which gives its highlight.
    vec3 H=normalize(L+V);
    float a=max(.045,s.rough*s.rough),nh=max(0.,dot(s.n,H)),lh=max(.1,dot(L,H));
    float d=nh*nh*(a*a-1.)+1.;
    float ggx=min(24.,a*a/(4.*d*d*lh*lh*(s.rough+.5)+1e-5));
    color+=E*s.lit*F*ggx*step(.0001,facing)*min(1.5,facing/base);
    vec3 R=reflect(-V,s.n);
    R=normalize(mix(R,s.N,s.rough*s.rough*.4));
    vec3 room=environment(R,s.rough);
    float local=luma(E)+.004,far=luma(textureLod(around,s.N,7.).rgb)+.004;
    room*=clamp(sqrt(local/far),.12,1.7);
    color+=room*F*mix(1.,s.cavity,.7);
    // Fibres catch light at the edge of cloth and moss.
    color+=s.albedo*E*s.sheen*pow(1.-ndv,3.);
    return color;
}
`;

const solidFragment = `
${lighting}
vec4 fine(vec2 st,vec2 gx,vec2 gy,float layer){return textureGrad(maps,vec3(st,layer),gx,gy);}
#ifndef LITE
// March the view ray through the height field, then refine the crossing.
vec2 dive(vec2 st,vec3 d,vec2 scale,float layer,float lod,out float h){
    vec2 run=-d.xy/max(d.z,.2)*scale;
    float n=floor(mix(26.,9.,d.z)),dt=1./n,t=dt*grain(),last=0.,before=textureLod(maps,vec3(st,layer),lod).a;
    h=before;
    for(int i=0;i<27;i++){
        h=textureLod(maps,vec3(st+run*t,layer),lod).a;
        if(h>=1.-t||t>=1.)break;
        last=t;before=h;t=min(1.,t+dt);
    }
    for(int i=0;i<2;i++){
        float a=1.-last-before,b=h-1.+t;
        float m=mix(last,t,clamp(a/(a+b+1e-4),0.,1.));
        float k=textureLod(maps,vec3(st+run*m,layer),lod).a;
        if(k>=1.-m){t=m;h=k;}else{last=m;before=k;}
    }
    return st+run*t;
}
float shadowed(vec2 st,vec3 l,vec2 scale,float layer,float lod,float h){
    vec2 run=l.xy/max(l.z,.22)*scale;
    float gain=0.,room=1.-h;
    for(int i=0;i<7;i++){
        float t=room*(float(i)+.35+.65*grain())/7.;
        gain=max(gain,(textureLod(maps,vec3(st+run*t,layer),lod).a-h-t)/(t+.12));
    }
    return 1.-smoothstep(0.,.62,gain);
}
#endif
void main(){
    if(vWorld.z<focus.w)discard;
    if(motion.z>0.&&stipple(gl_FragCoord.xy)<veil(vWorld))discard;
#ifdef LITE
    if(vKind.x==16&&texture(maps,vec3(vUv,16.)).a<.4)discard;
#endif
    int kind=vKind.x&63;
    bool bent=(vKind.x&64)!=0;
    float layer=float(kind);
    vec4 props=surface[kind];
    float metal=metals[kind],emission=vPaint.a;
    vec3 V=toward(vWorld);
    Spot s;
    s.N=normalize(vNormal);
    if(!gl_FrontFacing&&(kind==16||kind==6))s.N=-s.N;
    s.T=normalize(vTangent-s.N*dot(s.N,vTangent));
    s.B=cross(s.N,s.T);
    vec2 st=vUv/props.xy,gx=dFdx(st),gy=dFdy(st);
    vec2 metres=props.xy;
    if(vKind.y!=0&&kind!=40){
        // Polar masonry. Angles are worked out per pixel, so the bond runs
        // round the whole ring without a seam between segments.
        vec2 q=vWorld.xy-CENTER,dx=dFdx(vWorld.xy),dy=dFdy(vWorld.xy);
        float r=length(q),round=vUv.x*4.;
        vec2 e=q/r;
        vec3 side=vec3(-e.y,e.x,0.);
        float around=atan(q.y,q.x)/(2.*PI)*round,rate=round/(2.*PI*r);
        gx.x=dot(dx,side.xy)*rate;gy.x=dot(dy,side.xy)*rate;
        metres.x=1./rate;
        if(vKind.y==1){
            st=vec2(around,(r-vUv.y)/props.y);
            gx.y=dot(dx,e)/props.y;gy.y=dot(dy,e)/props.y;
            s.T=side;
        }else{
            float out_=sign(dot(s.N.xy,e));
            s.T=side*out_;
            st=vec2(around*out_,-vWorld.z/props.y);
            gx.x*=out_;gy.x*=out_;
            gx.y=-dFdx(vWorld.z)/props.y;gy.y=-dFdy(vWorld.z)/props.y;
        }
        s.B=cross(s.N,s.T);
    }
    gx*=.72;gy*=.72;
    vec2 tilt=texture(heading,vLight).rg*2.-1.;
    vec3 E=irradiance();
    float px=footprint(vWorld);
    s.lit=1.;s.cavity=1.;s.wet=0.;s.sheen=0.;
    vec3 n=s.N;
    float h=.5;
    float rough=props.w;
    bool relief=props.z>.002&&emission<4.;
#ifndef LITE
    float close=1.-smoothstep(.007,.022,px);
    vec2 scale=props.z/metres;
    if(relief){
        float lod=max(0.,log2(max(length(gx),length(gy))*1024.));
        if(close>0.&&!bent&&props.z>.004)
            st=dive(st,vec3(dot(V,s.T),-dot(V,s.B),max(.05,dot(V,s.N))),scale*close,layer,lod,h);
        else h=textureLod(maps,vec3(st,layer),lod).a;
        vec2 e=vec2(max(1./1024.,.7*max(length(gx),length(gy))));
        float hx=textureLod(maps,vec3(st+vec2(e.x,0.),layer),lod).a;
        float hy=textureLod(maps,vec3(st+vec2(0.,e.y),layer),lod).a;
        vec2 slope=vec2(hx-h,hy-h)/e*scale;
        // A second octave of the same material keeps pores sharp up close.
        float micro=1.-smoothstep(.0008,.0032,px);
        if(micro>0.&&kind!=10){
            vec2 f=st*7.3+.31;
            float m=1./1024.;
            float c=texture(maps,vec3(f,layer)).a;
            slope+=micro*scale*.9*vec2(texture(maps,vec3(f+vec2(m,0.),layer)).a-c,texture(maps,vec3(f+vec2(0.,m),layer)).a-c)/m*.32;
            h+=micro*(c-.5)*.12;
        }
        slope=clamp(slope,-2.4,2.4);
        n=normalize(s.N-s.T*slope.x+s.B*slope.y);
        s.cavity=mix(1.,.5+.62*h,min(1.,props.z*26.));
        if(close>0.&&!bent&&props.z>.018){
            vec3 l=vec3(tilt.x,-tilt.y,sqrt(max(.06,1.-dot(tilt,tilt))));
            s.lit=mix(1.,shadowed(st,l,scale,layer,lod,h),close);
        }
    }
#endif
    vec4 tex=fine(st,gx,gy,layer);
    if(kind==16&&tex.a<.06)discard;
    vec3 dye=tex.rgb*vPaint.rgb;
    vec3 base=dye*dye*(.35+.65*dye);
    // Wear: rust, drips, patina and scratches in four independent masks.
    bool level=abs(s.N.z)>.7;
    vec2 wall=normalize(vec2(-s.N.y,s.N.x)+1e-5);
    vec2 soil=level?vWorld.xy*.25:vec2(dot(vWorld.xy,wall),-vWorld.z)*.25;
    if(bent)soil=vUv*.25;
    vec4 grime=texture(maps,vec3(soil,19.));
    float broad=texture(maps,vec3(soil*.137+.4,19.)).b;
    float damp=1.-smoothstep(-2.,9.,vWorld.z);
    if(emission<.05&&kind!=16){
        if(kind==0||kind==5||kind==14||kind==10){
            float limit=kind==10?.86:.66-.12*damp;
            float rust=smoothstep(limit-.13,limit+.12,grime.r*.72+broad*.36);
            vec3 oxide=mix(vec3(.105,.034,.012),vec3(.24,.088,.026),grime.g);
            base=mix(base*(.62+.5*grime.b),oxide,rust*(kind==10?.8:.88));
            metal=mix(metal,.02,rust);
            rough=mix(rough,.88,rust);
            if(kind==10)rough+=.2*smoothstep(.45,.85,grime.a)*step(rough,.6)+.13*grime.b*grime.b;
            else rough=clamp(rough+.3*(.55-h)+.18*(grime.b-.5),.16,.92);
        }else if(kind!=8&&kind!=9&&kind!=7&&kind!=12){
            float drip=smoothstep(.42,.95,grime.g)*(level?.25:1.);
            base*=1.-.5*drip*(.5+.5*damp);
            base*=.62+.62*broad;
            base=mix(base,base*vec3(.62,.72,.6),damp*smoothstep(.45,.75,grime.b)*.7);
        }else if(kind==12){
            // Decades of coal smoke have taken the colour out of the marble.
            base=mix(vec3(luma(base)),base,.5)*(.36+.3*broad);
            rough=mix(.12,.42,smoothstep(.4,.9,grime.b))+.1*grime.a;
        }else base*=.86+.2*grime.b;
    }
    // Rain and seepage collect in the lowest joints first.
    if(s.N.z>.93&&(kind==1||kind==15||kind==14||kind==3)&&emission<.05){
        float pool=texture(maps,vec3(vWorld.xy*.047,19.)).b*.7+.4*texture(maps,vec3(vWorld.yx*.121,19.)).b;
        float rise=mix(.12,1.,1.-smoothstep(.5,4.,vWorld.z));
        s.wet=smoothstep(-.09,.07,smoothstep(.42,.86,pool)*rise*.92-h);
        float moist=smoothstep(.3,.75,pool)*rise;
        n=normalize(mix(n,s.N,s.wet*.94));
        rough=mix(mix(rough,rough*.6,moist),.055,s.wet);
        base*=mix(1.,.5,max(s.wet,moist*.8));
        s.lit=mix(s.lit,1.,s.wet);s.cavity=mix(s.cavity,1.,s.wet);
    }
    if(kind==6){s.sheen=.55;}
    if(kind==16){
        vec3 up=normalize(vWorld-vec3(vWorld.xy,vWorld.z-1.));
        n=normalize(mix(n,up,.45));
        base*=vec3(.8,.95,.7);
    }
    s.n=n;
#ifndef LITE
    // Keep normals that face away from the viewer from ringing black.
    float back=dot(s.n,V);
    if(back<.04)s.n=normalize(s.n+V*(.05-back));
#endif
#ifndef LITE
    // Where the relief is finer than a pixel its glints widen instead of sparkling.
    vec3 nx=dFdx(s.n),ny=dFdy(s.n);
    rough=pow(pow(max(rough,.045),4.)+min(.3*(dot(nx,nx)+dot(ny,ny)),.022),.25);
#endif
    s.albedo=base;s.rough=clamp(rough,.045,1.);s.metal=metal;
    if(kind==16)E*=1.15;
    vec3 color=shade(s,V,E,tilt);
#ifndef LITE
    if(s.N.z>.93&&abs(vWorld.z-polished)<.045&&s.rough<.5){
        vec2 uv=gl_FragCoord.xy*size.zw;
        vec2 bend=vec2(dot(s.n.xy,normalize(sideX.xy)),dot(s.n.xy,normalize(ahead.xy+1e-5)));
        float blur=s.rough*7.;
        vec3 image=textureLod(mirror,clamp(uv+bend*vec2(.09,.16),.002,.998),blur).rgb;
        vec3 R=reflect(-V,s.n);
        vec3 F=fresnel(vec3(.04),s.rough,clamp(dot(s.n,V),.02,1.));
        vec3 was=environment(R,s.rough)*F;
        color+=(image*1.15-was*.8)*F*(1.-smoothstep(.3,.5,s.rough));
        color=max(color,0.);
    }
#endif
    if(emission>0.){
        vec3 hue=vPaint.rgb*vPaint.rgb;
        float core=1.;
        if(kind==7){
            core=.5+.7*pow(max(0.,dot(s.N,V)),2.);
            // Big panes show the bulbs behind them, soot in the corners and runs of dirt.
            float broad=smoothstep(.45,1.3,min(vCell.x,vCell.y));
            vec2 cell=vec2(vUv.x*1.15,vUv.y*.9),at=fract(cell)-.5;
            float bulb=exp(-dot(at,at)*9.);
            float filth=texture(maps,vec3(vUv*.31+.17,19.)).b*.6+texture(maps,vec3(vUv.x*.9,vUv.y*.11,19.)).g*.5;
            vec2 mid=fract(vUv/max(vCell,vec2(.01)))-.5;
            float lantern=(.2+.95*exp(-dot(mid,mid)*9.))*(1.1-.7*filth);
            core*=mix(lantern,(.28+1.35*bulb)*(1.15-.85*filth),broad);
        }
        color+=mix(base,kind==7?hue:hue*tex.rgb*tex.rgb,.6)*emission*core*power;
        if(emission>4.&&kind!=7)color+=vec3(1.,.9,.7)*luma(hue)*emission*power*.1*core;
    }
    pixel=vec4(color,1.);
    gAlbedo=vec4(sqrt(base*(1.-metal*.6)),s.rough);
    gNormal=vec4(s.n*.5+.5,metal);
}`;

// Facades. One face carries any number of bays. Each has reveals, sashes, a
// blind or drapes, and a furnished room worked out by ray against the box.
const windowFragment = `
${lighting}
const int SASH=0,TRIPLE=1,CASEMENT=2,SHOP=3,ARCH=4,SLOT=5,PAIR=6,GLASS=7;
vec2 bay;       // metres
float halfWide,sill,head,arch;
float opening(vec2 p){
    float x=abs(p.x);
    float side=min(halfWide-x,min(p.y-sill,head-p.y));
    if(arch>0.&&p.y>head-halfWide)side=min(side,halfWide-length(vec2(x,p.y-head+halfWide)));
    return side;
}
float edge(float d,float px){return clamp(d/px+.5,0.,1.);}
float sash(int kind,vec2 p,float px){
    float w=halfWide,x=abs(p.x),t=(p.y-sill)/(head-sill);
    float bar=edge(.055-opening(p),px);
    float y=p.y-sill,H=head-sill;
    if(kind==SASH||kind==PAIR||kind==ARCH){
        bar=max(bar,edge(.035-abs(y-H*.53),px));
        bar=max(bar,edge(.016-x,px));
        if(kind==ARCH)bar=max(bar,edge(.03-abs(y-(H-w)),px));
        bar=max(bar,edge(.012-abs(y-H*.79),px));
    }else if(kind==TRIPLE){
        bar=max(bar,edge(.04-abs(x-w*.36),px));
        bar=max(bar,edge(.026-abs(y-H*.7),px));
        bar=max(bar,edge(.011-abs(x-w*.68),px)*step(H*.7,y));
        bar=max(bar,edge(.011-x,px)*step(H*.7,y));
    }else if(kind==CASEMENT){
        float n=max(2.,floor(w*2./.52)),c=w*2./n;
        bar=max(bar,edge(.015-abs(fract((p.x+w)/c+.5)-.5)*c,px));
        float m=max(2.,floor(H/.48)),r=H/m;
        bar=max(bar,edge(.015-abs(fract(y/r+.5)-.5)*r,px));
        bar=max(bar,edge(.032-abs(x-w*.33),px));
    }else if(kind==SHOP){
        bar=max(bar,edge(.035-abs(y-H*.78),px));
        bar=max(bar,edge(.02-abs(fract((p.x+w)/.5+.5)-.5)*.5,px)*step(H*.78,y));
        bar=max(bar,edge(.03-x,px)*step(1.4,w));
    }else if(kind==SLOT){
        float r=H/max(2.,floor(H/.9));
        bar=max(bar,edge(.028-abs(fract(y/r+.5)-.5)*r,px));
        bar=max(bar,edge(.014-x,px));
    }else{
        bar=max(bar,edge(.02-abs(y-H*.8),px)*step(1.1,H));
    }
    return bar;
}
void main(){
    if(vWorld.z<focus.w)discard;
    int code=vKind.y,kind=code&7,masonry=code>>3&3,use=code>>6;
    vec3 V=toward(vWorld);
    Spot s;
    s.N=normalize(vNormal);
    s.T=normalize(vTangent-s.N*dot(s.N,vTangent));
    s.B=cross(s.N,s.T);
    bay=vCell;
    vec2 cell=floor(vUv),f=vUv-cell;
    vec2 p=vec2(f.x-.5,1.-f.y)*bay;
    vec2 id=cell+floor(vec2(dot(s.N,vec3(51.3,32.1,7.7)),dot(vWorld,s.N)*3.)+.5)*vec2(7.,3.);
    float chance=hash(id),second=hash(id+17.7),third=hash(id*1.31+4.9);
    float px=max(footprint(vWorld)/max(.3,dot(V,s.N)),.0005);
    vec3 ray=-vec3(dot(V,s.T),dot(V,s.B),max(.05,dot(V,s.N)));
    ray/=-ray.z;
    vec3 E=irradiance();
    vec2 tilt=texture(heading,vLight).rg*2.-1.;
    // Shape of the opening.
    float D=.2,W=bay.x,H=bay.y;
    arch=0.;
    if(kind==SASH){halfWide=min(.6,W*.3);sill=H*.24;head=H*.8;}
    else if(kind==TRIPLE){halfWide=W*.41;sill=H*.24;head=H*.78;}
    else if(kind==CASEMENT){halfWide=W*.43;sill=H*.22;head=H*.84;}
    else if(kind==SHOP){halfWide=W*.46;sill=H*.1;head=H*.86;}
    else if(kind==ARCH){halfWide=W*.34;sill=H*.17;head=H*.9;arch=1.;}
    else if(kind==SLOT){halfWide=W*.27;sill=H*.05;head=H*.94;D=.3;}
    else if(kind==PAIR){float c=p.x<0.?-1.:1.;p.x-=c*W*.235;halfWide=W*.165;sill=H*.23;head=H*.79;}
    else{halfWide=W*.5;sill=0.;head=H;D=.045;}
    vec3 trim=vec3(.2,.19,.17);
    vec3 paint=third<.4?vec3(.03,.032,.034):third<.7?vec3(.05,.075,.068):vec3(.11,.085,.055);
    vec3 color=vec3(0.),albedo=vec3(.05);
    float rough=.6;
    float inside=opening(p);
    vec4 grime=texture(maps,vec3(vec2(vUv.x*bay.x,vUv.y*bay.y)*.25,19.));
    s.lit=1.;s.cavity=1.;s.wet=0.;s.sheen=0.;s.n=s.N;s.metal=0.;
    if(kind!=GLASS&&inside<0.){
        // Masonry, a cast spandrel, and cut stone round the opening.
        int stuff=masonry==0?2:masonry==1?11:masonry==2?3:5;
        vec3 tone=vPaint.rgb;
        vec2 st=vUv*bay/surface[stuff].xy;
        float depth=surface[stuff].z,shadow=1.;
        float x=abs(p.x),under=sill-p.y,over=p.y-head;
        bool dressed=false;
        if((code&32)!=0&&under>.16&&under<sill-.1&&x<halfWide){
            stuff=13;depth=.09;
            float pick=floor(second*4.);
            st=(vec2(p.x/halfWide*.48+.5,1.-(sill-.16-under+0.)/(sill-.26))+vec2(mod(pick,2.),floor(pick*.5)))*.5;
            st.y=(clamp((under-.16)/(sill-.26),0.,1.)*.96+.02+floor(pick*.5))*.5;
            tone*=1.12;
            float rim=min(halfWide-x,min(under-.16,sill-.1-under));
            shadow=smoothstep(0.,.07,rim+.02)*.6+.4;
        }else if(under>-.01&&under<.13&&x<halfWide+.1){
            stuff=11;dressed=true;tone=vec3(.72,.68,.6);
            shadow=under<.03?1.35:.92;
        }else if(over>-.01&&over<.2&&x<halfWide+.12&&masonry!=3){
            stuff=11;dressed=true;tone=vec3(.66,.62,.55);
            shadow=over<.03?.6:1.;
        }else if(under>=.13&&under<.3&&x<halfWide+.1)shadow=.55+.45*smoothstep(.13,.3,under);
        if(arch>0.&&inside>-.2){stuff=11;tone=vec3(.66,.62,.55);shadow=.9;}
        vec4 t=texture(maps,vec3(st,float(stuff)));
#ifndef LITE
        if(px<.02){
            float e=max(1./1024.,px/surface[stuff].x*.6);
            vec2 g=vec2(texture(maps,vec3(st+vec2(e,0.),float(stuff))).a,texture(maps,vec3(st+vec2(0.,e),float(stuff))).a)-t.a;
            g*=depth/surface[stuff].x/e;
            s.n=normalize(s.N-s.T*clamp(g.x,-2.,2.)+s.B*clamp(g.y,-2.,2.));
        }
#endif
        vec3 dye=t.rgb*tone;
        albedo=dye*dye*(.35+.65*dye);
        float drip=smoothstep(.4,.95,grime.g);
        albedo*=(1.-.55*drip)*(.68+.5*grime.b);
        // Soot runs from both ends of the sill.
        if(under>.1)albedo*=1.-.45*smoothstep(.2,0.,abs(x-halfWide-.02))*smoothstep(1.4,.1,under);
        s.cavity=(.55+.55*t.a)*shadow;
        s.albedo=albedo;s.rough=rough=masonry==3?.5:.84;s.metal=masonry==3?.4:0.;
        color=shade(s,V,E,tilt);
    }else{
        vec2 q=p+ray.xy*D;
        float back=opening(q),bars=0.;
        vec2 near=p+ray.xy*(D-.05);
        if(kind!=GLASS&&back<0.){
            // The ray meets the side of the opening before the glass.
            float lo=0.,hi=1.;
            for(int i=0;i<6;i++){float m=.5*(lo+hi);if(opening(p+ray.xy*D*m)>0.)lo=m;else hi=m;}
            vec2 at=p+ray.xy*D*lo;
            bool below=at.y-sill<.02,above=head-at.y<.02;
            vec3 normal=below?s.B:above?-s.B:s.T*-sign(at.x);
            vec3 L=normalize(s.T*tilt.x+s.B*tilt.y+s.N*sqrt(max(.02,1.-dot(tilt,tilt))));
            float light=.22+1.1*max(0.,dot(normal,L));
            albedo=trim*(.6+.6*grime.b);
            color=albedo*E*light*(1.-.45*lo);
            s.n=normal;
        }else{
            float thin=max(px,.004);
            bars=sash(kind,near,thin);
            float deep=sash(kind,q,thin);
            float frame=max(bars,deep);
            // ------------------------------------------------ the room
            vec3 interior=vec3(0.);
            float lit=0.;
            float share=use==1?.2:use==2?.55:.3;
            vec3 lamp=vec3(1.,.5,.17);
            if(second<.22)lamp=vec3(1.,.66,.36);
            else if(second<.34)lamp=vec3(.62,.86,.6);
            else if(second<.43)lamp=vec3(.45,.68,.95);
            else if(second<.49)lamp=vec3(1.,.07,.025);
            if(vPaint.a>0.)lit=.55*vPaint.a;
            else if(chance<share&&kind!=GLASS)lit=.12+1.05*third*third;
            else if(kind==GLASS&&dot(vPaint.rgb,vec3(1.))>.1&&chance<share)lit=.6;
            float wide=W,depth=2.8+2.6*third,tall=H;
            float ox=kind==PAIR?q.x+(f.x<.5?-1.:1.)*W*.235:q.x;
            vec3 o=vec3(ox+wide*.5,q.y,0.);
            float tx=(ray.x>0.?wide-o.x:-o.x)/(abs(ray.x)<1e-4?1e-4:ray.x);
            float ty=(ray.y>0.?tall-o.y:-o.y)/(abs(ray.y)<1e-4?1e-4:ray.y);
            float t=min(depth,min(tx,ty));
            vec3 hit=o+ray*t;
            vec2 pick=vec2(floor(hash(id+3.1)*4.),use==1?2.:use==2?3.:floor(hash(id+8.2)*2.));
            float fuzz=clamp(log2(px/max(.6,wide)*256.*(1.+t*.15)),0.,5.);
            vec3 surfaceTone,faceN;
            float own=0.;
            if(t==depth){
                vec2 uv=vec2(hit.x/wide,1.-hit.y/tall);
                vec4 a=textureLod(maps,vec3((pick+clamp(uv,.012,.988))*.25,17.),fuzz);
                surfaceTone=a.rgb*a.rgb;own=a.a;faceN=vec3(0.,0.,1.);
            }else if(t==tx){
                vec2 uv=vec2(clamp(-hit.z/depth,0.,1.),1.-hit.y/tall);
                vec4 a=textureLod(maps,vec3((vec2(mod(pick.x+2.,4.),pick.y)+clamp(vec2(ray.x>0.?uv.x:1.-uv.x,uv.y),.012,.988))*.25,17.),fuzz+.6);
                surfaceTone=a.rgb*a.rgb*.8;faceN=vec3(-sign(ray.x),0.,0.);
            }else if(ray.y<0.){
                vec3 a=textureLod(maps,vec3(hit.xz*.5,4.),fuzz+1.).rgb;
                surfaceTone=a*a*vec3(.13,.085,.055);faceN=vec3(0.,1.,0.);
            }else{
                surfaceTone=vec3(.17,.15,.12)*(.7+.4*hash(floor(hit.xz*3.)));faceN=vec3(0.,-1.,0.);
            }
            // Furniture stands on cards part of the way back.
            float shelf=use==2?.42:.55;
            float tf=depth*shelf;
            bool card=false;
#ifndef LITE
            if(tf<t){
                vec3 g=o+ray*tf;
                float span=max(1.,wide/2.9),fx=g.x/wide*span;
                vec2 uv=vec2(fract(fx),1.-g.y/min(tall,2.9));
                if(uv.y>.01){
                    vec4 a=textureLod(maps,vec3((pick+clamp(uv,.012,.988))*.25,18.),fuzz);
                    if(a.a>.5){surfaceTone=a.rgb*a.rgb;own=0.;hit=g;faceN=vec3(0.,.25,.97);card=true;}
                }
            }
#endif
            // One hanging lamp does the work and leaves the corners black.
            vec3 bulb=vec3(wide*(.38+.24*third),tall-.72,-depth*(.34+.2*second));
            vec3 to=bulb-hit;
            float d2=dot(to,to)+.05;
            float cone=smoothstep(-.35,.75,to.y/sqrt(d2)*1.4);
            float fall=max(.05,dot(faceN,to)/sqrt(d2))*(.1+.9*cone)/(d2*.42+.14);
            if(card)fall*=.85;
            interior=surfaceTone*lamp*lit*(2.7*fall+.02);
            interior+=surfaceTone*own*lamp*(lit>0.?2.4*lit+.12:.07);
            // Light from the street reaches in through the slats.
            float slat=smoothstep(.35,.6,abs(fract((hit.y+hit.z*.35)*7.5)-.5)*2.);
            if(!card&&t==depth)interior+=surfaceTone*E*mix(.1,.42*slat,step(chance,.62))*exp(-depth*.22);
            else interior+=surfaceTone*E*.05;
            // The bulb itself, with a hot centre.
            vec3 oc=bulb-o;
            float along=dot(oc,ray)/dot(ray,ray);
            float miss=length(oc-ray*along);
            if(along>0.&&along<t+.4)interior+=lamp*lit*(9.*smoothstep(.075,.04,miss)+.1/(1.+miss*miss*22.));
            // Blinds, drapes and brown paper shades just behind the glass.
            vec3 street=E*.16;
            float drop=(head-q.y)/(head-sill);
            float dress=hash(id+29.);
            if(kind!=GLASS&&use!=2){
                if(dress<.52){
                    float low=dress<.3?1.02:.25+1.3*fract(dress*9.);
                    if(drop<low){
                        float pitch=.055,k=fract(q.y/pitch+ray.y*.35);
                        float gap=smoothstep(.5,.5+max(.12,px/pitch),k)*(dress<.3?1.:.7);
                        gap=mix(gap,.36,smoothstep(.012,.03,px));
                        vec3 slatTone=vec3(.21,.19,.155);
                        vec3 closed=slatTone*(street*1.4+lamp*lit*(.055+.11*exp(-3.*length(vec2(q.x,q.y-tall*.62)))));
                        closed*=.65+.5*k;
                        interior=mix(closed,interior,gap);
                    }
                }else if(dress<.7){
                    float fold=.5+.5*sin(q.x*46.+3.*sin(q.y*2.));
                    float open=halfWide*(.35+.4*fract(dress*13.));
                    float covered=smoothstep(open-.03,open,abs(q.x));
                    vec3 drape=mix(vec3(.12,.02,.017),vec3(.035,.05,.043),step(.61,dress));
                    interior=mix(interior,drape*(street*2.+lamp*lit*.38)*(.45+.6*fold),covered);
                }else if(dress<.8){
                    float low=.3+.65*fract(dress*21.);
                    if(drop<low)interior=vec3(.3,.2,.1)*(street+lamp*lit*(.2+.35*exp(-5.*abs(drop-.35))))*(drop>low-.03?.5:1.);
                }
            }
            // Dirty panes: a film of soot, waves in the glass and reflections.
            vec4 pane=texture(maps,vec3(q*.8+chance,7.));
            float film=smoothstep(.35,.95,grime.g)*.5+.25*smoothstep(.5,.0,abs(back))*.4;
            s.n=normalize(s.N+s.T*(pane.a-.5)*.05+s.B*(grime.b-.5)*.03);
            float ndv=max(.02,dot(s.n,V));
            float F=.045+.955*pow(1.-ndv,5.);
            vec3 R=reflect(-V,s.n);
            float local=luma(E)+.004,far=luma(textureLod(around,s.N,7.).rgb)+.004;
            vec3 seen=environment(R,.06+.2*film)*clamp(sqrt(local/far),.2,1.5);
            vec3 tint=mix(vec3(.86,.9,.88),vec3(.6,.62,.56),film);
            vec3 glass=interior*tint*(1.-F)+seen*F*1.35+vec3(.05,.047,.04)*film*E;
            vec3 L=normalize(s.T*tilt.x+s.B*tilt.y+s.N*sqrt(max(.02,1.-dot(tilt,tilt))));
            float spark=pow(max(0.,dot(R,L)),220.);
            glass+=E*spark*1.6;
            // Joinery
            float raised=bars;
            vec3 wood=paint*(.55+.8*grime.b);
            vec3 joiner=wood*E*(raised>.5?1.:.45)+wood*lamp*lit*(raised>.5?0.:.25);
            joiner+=environment(R,.6)*.03;
            color=mix(glass,joiner,frame);
            albedo=mix(vec3(.01),wood,frame);
            rough=mix(.08,.6,frame);
        }
    }
    pixel=vec4(color,1.);
    gAlbedo=vec4(sqrt(albedo),rough);
    gNormal=vec4(s.n*.5+.5,0.);
}`;

const screenVertex = `
out vec2 uv;
void main(){
    uv=vec2(gl_VertexID==1?2.:0.,gl_VertexID==2?2.:0.);
    gl_Position=vec4(uv*2.-1.,0.,1.);
}`;

// Average the jittered frames. A moving camera pulls history along with it.
const resolveFragment = `
in vec2 uv;
uniform sampler2D source,history,depths;
uniform mat4 last;
uniform float weight; // 1: start again, <0: camera at rest
out vec4 pixel;
${view}
vec3 squash(vec3 c){return c/(1.+dot(c,vec3(.3,.5,.2)));}
vec3 expand(vec3 c){return c/max(1e-3,1.-dot(c,vec3(.3,.5,.2)));}
void main(){
    ivec2 at=ivec2(gl_FragCoord.xy);
    vec3 now=squash(texelFetch(source,at,0).rgb);
    if(weight==1.){pixel=vec4(expand(now),1.);return;}
    if(weight<0.){pixel=vec4(expand(mix(squash(texelFetch(history,at,0).rgb),now,-weight)),1.);return;}
    vec3 lo=now,hi=now,sum=now;
    float near=texelFetch(depths,at,0).r;
    for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
        if(x==0&&y==0)continue;
        ivec2 q=clamp(at+ivec2(x,y),ivec2(0),ivec2(size.xy)-1);
        vec3 c=squash(texelFetch(source,q,0).rgb);
        lo=min(lo,c);hi=max(hi,c);sum+=c;
        near=min(near,texelFetch(depths,q,0).r);
    }
    vec4 h=last*vec4(locate(uv*2.-1.,near),1.);
    vec2 was=h.xy/h.w*.5+.5;
    float k=weight;
    if(any(lessThan(was,vec2(0.)))||any(greaterThan(was,vec2(1.)))||h.w<=0.)k=1.;
    vec3 mean=sum/9.;
    vec3 old=squash(texture(history,was).rgb);
    old=clamp(old,mix(mean,lo,1.1),mix(mean,hi,1.1));
    pixel=vec4(max(vec3(0.),expand(mix(old,now,k))),1.);
}`;

// Travelling waves with whole numbers of crests, so the sheet repeats exactly.
const rippleFragment = `
in vec2 uv;
uniform float time;
out vec4 pixel;
void main(){
    vec2 slope=vec2(0.);
    float height=0.,bend=0.;
    for(int i=0;i<26;i++){
        float f=float(i),a=f*2.39996+.7*sin(f);
        float n=2.+pow(f,1.32)*.62;
        vec2 k=floor(vec2(cos(a),sin(a))*n+.5);
        float m=length(k);
        if(m<1.)continue;
        float speed=sqrt(m)*.62,phase=6.28318*dot(k,uv)-time*speed+f*1.7;
        float amp=.11/pow(m,1.28);
        // Pinch the crests.
        float c=cos(phase),s=sin(phase+.35*c);
        height+=amp*s;
        slope+=k*amp*6.28318*cos(phase+.35*c);
        bend+=-amp*m*m*s;
    }
    pixel=vec4(slope,height,bend);
}`;

const waterVertex = `
layout(location=0) in vec4 pool; // centre and radius
uniform float outer;
out vec3 p;
flat out float still;
${view}
void main(){
    vec2 q=vec2(gl_VertexID%2,gl_VertexID/2)*2.-1.;
    p=vec3(pool.xy+q*pool.w,pool.z);
    still=gl_InstanceID==0?0.:pool.w;
    gl_Position=clip*vec4(p,1.);
}`;
const waterFragment = `
precision highp sampler3D;
precision highp sampler2DArray;
in vec3 p;
flat in float still;
uniform sampler2D ripples,image,bed,depths;
uniform samplerCube around;
uniform sampler2DArray maps;
uniform vec3 outlets[4];
uniform vec2 flow[4];
out vec4 pixel;
${view}
${airlight}
void main(){
    vec2 q=p.xy-CENTER;
    if(still>0.){if(gl_FragCoord.x<0.)discard;}
    else if(length(q)>31.9)discard;
    vec3 V=toward(p);
    float px=footprint(p),calm=1.-smoothstep(.01,.09,px);
    float t=sideX.w;
    vec4 a=texture(ripples,p.xy*.112+t*vec2(.0021,-.0016)),b=texture(ripples,p.yx*vec2(.37,-.37)+.31);
    vec4 c=texture(ripples,p.xy*1.31+.7);
    float gust=.45+.75*texture(maps,vec3(p.xy*.021+t*.004,19.)).b;
    vec2 slope=a.xy*.034+b.xy*.03+c.xy*.016*calm;
    float foam=0.,rough=0.;
    if(still==0.)for(int i=0;i<4;i++){
        vec2 d=p.xy-outlets[i].xy-flow[i]*.86;
        float r=length(d);
        float ring=exp(-1.05*r);
        slope+=d/max(.1,r)*.3*cos(15.*r-9.*t)*ring;
        foam+=exp(-3.1*r)*(1.1+.9*a.z+b.z*2.);
    }
    slope*=gust*mix(1.,.45,step(.01,still));
    vec3 n=normalize(vec3(-slope,1.));
    vec2 uv=gl_FragCoord.xy*size.zw;
    vec2 bend=vec2(dot(n.xy,normalize(sideX.xy)),dot(n.xy,normalize(ahead.xy+1e-5)));
    float reach=eye.w>0.?min(1.,7./eye.w):min(1.,2.4/length(eye.xyz-p));
    // Look through the surface, but never at something standing in front of it.
    vec2 through=uv-bend*vec2(.09,.12)*reach;
    vec3 floor_=locate(through*2.-1.,texture(depths,through).r);
    if(floor_.z>p.z){through=uv;floor_=locate(uv*2.-1.,texture(depths,uv).r);}
    float path=max(0.,length(floor_-p)),deep=max(0.,p.z-floor_.z);
    vec3 light=glow(p+vec3(0.,0.,.9))+NIGHT;
    vec3 below=texture(bed,through).rgb;
    float caustic=pow(clamp(.5-.055*texture(ripples,floor_.xy*.23+.1).w+.4*texture(ripples,floor_.yx*.31).z,0.,1.),4.);
    below*=1.+caustic*5.*exp(-deep*.8);
    vec3 fade=exp(-path*vec3(1.7,1.15,1.3));
    vec3 body=vec3(.0105,.021,.0165)*light*1.25+vec3(.0004,.0011,.0013);
    vec3 color=below*fade+body*(1.-fade);
    float ndv=max(.02,dot(n,V)),F=.021+.979*pow(1.-ndv,5.);
    vec3 R=reflect(-V,n);R.z=abs(R.z);
    vec3 seen;
    if(still>0.)seen=textureLod(around,R,1.).rgb;
    else{
        // Lamps smear towards the viewer on moving water.
        seen=vec3(0.);
        float total=0.;
        for(int i=-2;i<=2;i++){
            float w=1.-.16*abs(float(i));
            vec2 at=uv+bend*vec2(.075,.2)*reach+vec2(0.,float(i)*.011*reach);
            seen+=textureLod(image,clamp(at,.001,.999),1.+calm).rgb*w;total+=w;
        }
        seen/=total;
    }
    color=mix(color,seen,clamp(F*1.35+.035,0.,1.));
    float shore=still==0.?smoothstep(.3,0.,deep)*(.5+.5*sin(deep*26.-t*1.7+a.z*9.)):0.;
    float froth=smoothstep(.35,1.25,foam+shore*.5+.2*c.z)*(.5+.5*texture(maps,vec3(p.xy*.9+slope,19.)).b);
    color=mix(color,vec3(.42,.5,.47)*light*1.5,clamp(froth,0.,.85));
    pixel=vec4(color,1.);
}`;

// Four overflows, drawn as folded sheets that break up as they fall.
const fallVertex = `
uniform vec3 outlets[4];
uniform vec2 flow[4];
out vec2 q;
out vec3 p;
${view}
void main(){
    float t=float(gl_VertexID/2)/20.,side=float(gl_VertexID%2)*2.-1.;
    vec2 dir=flow[gl_InstanceID];
    p=outlets[gl_InstanceID]+vec3(dir*t*.86,-1.5*t*t);
    p.xy+=side*vec2(dir.y,-dir.x)*(.2+.1*t);
    p.xy+=dir*.05*(1.-side*side*.5);
    q=vec2(side,t);
    gl_Position=clip*vec4(p,1.);
}`;
const fallFragment = `
precision highp sampler3D;
precision highp sampler2DArray;
in vec2 q;
in vec3 p;
uniform sampler2DArray maps;
out vec4 pixel;
${view}
${airlight}
void main(){
    float t=sideX.w;
    float a=texture(maps,vec3(q.x*.13,sqrt(q.y)*.16-t*.33,19.)).g;
    float b=texture(maps,vec3(q.x*.31+.4,sqrt(q.y)*.3-t*.52,19.)).b;
    float body=a*.7+b*.6;
    float hole=smoothstep(.25+.35*q.y,.75,body+.35*(1.-abs(q.x)));
    vec3 light=glow(p+vec3(0.,0.,.4))+NIGHT;
    vec3 c=light*(vec3(.09,.14,.14)+vec3(.75,.85,.82)*pow(body,3.));
    pixel=vec4(c*hole,hole*.8*smoothstep(1.,.8,abs(q.x)));
}`;

// ------------------------------------------------------------ things that move

const breeze = `
// The same gusts pass over cables, washing and banners one after another.
float gust(vec2 p,float t){
    float a=dot(p,vec2(.09,.05));
    return .5+.5*sin(t*.31-a)*sin(t*.173-a*.6+1.3)+.35*max(0.,sin(t*.71-a*1.7));
}
vec3 hang(vec3 a,vec3 b,float sag,float u,float t,float seed){
    vec3 p=mix(a,b,u);
    float belly=4.*u*(1.-u);
    p.z-=sag*belly;
    vec3 along=normalize(b-a);
    vec3 side=normalize(vec3(-along.y,along.x,0.)+1e-5);
    float g=gust(p.xy,t);
    float swing=sin(t*1.35+seed*6.)*.55+sin(t*2.17+seed*11.+u*3.)*.25+sin(t*6.1+u*13.+seed)*.05*g;
    p+=side*belly*(sag*.17+.05)*swing*(.35+g);
    p.z+=belly*(sag*.045+.012)*sin(t*2.6+seed*4.+u*6.28)*(.3+g);
    return p;
}
`;
const cableVertex = `
layout(location=0) in vec4 wireA; // start, sag
layout(location=1) in vec4 wireB; // end, radius
layout(location=2) in float seed;
out float across;
out vec3 p,side;
flat out float thin;
${view}
${breeze}
void main(){
    float u=float(gl_VertexID/2)/28.;
    across=float(gl_VertexID%2)*2.-1.;
    float t=sideX.w;
    p=hang(wireA.xyz,wireB.xyz,wireA.w,u,t,seed);
    vec3 along=hang(wireA.xyz,wireB.xyz,wireA.w,u+.02,t,seed)-hang(wireA.xyz,wireB.xyz,wireA.w,u-.02,t,seed);
    side=normalize(cross(along,toward(p)));
    float px=footprint(p),r=max(wireB.w,px*.62);
    thin=min(1.,wireB.w/(px*.62));
    p+=side*across*r;
    gl_Position=clip*vec4(p,1.);
    if(wireB.w<=0.)gl_Position=vec4(2.,2.,2.,1.);
}`;
const cableFragment = `
precision highp sampler3D;
in float across;
in vec3 p,side;
flat in float thin;
out vec4 pixel;
${view}
${airlight}
void main(){
    vec3 V=toward(p);
    vec3 n=normalize(side*across+cross(side,cross(V,side))*sqrt(max(0.,1.-across*across)));
    vec3 light=glow(p+n*.6)+NIGHT;
    float shine=pow(1.-abs(across*.8+.1),3.),kept=1.-veil(p);
    pixel=vec4(light*(.025+.12*shine),kept*clamp(thin*1.2,.12,1.)*smoothstep(1.,.75,abs(across)));
}`;
const clothVertex = `
layout(location=0) in vec4 wireA;
layout(location=1) in vec4 wireB;
layout(location=2) in vec4 span;  // from, to, drop, weight
layout(location=3) in vec4 dye;   // colour, printed column or -1
layout(location=4) in float seed;
out vec3 p,normal;
out vec2 q;
flat out vec4 paint;
flat out float wide;
${view}
${breeze}
vec3 place(vec2 q){
    float t=sideX.w,u=mix(span.x,span.y,q.x);
    vec3 top=hang(wireA.xyz,wireB.xyz,wireA.w,u,t,seed);
    vec3 along=normalize(wireB.xyz-wireA.xyz);
    vec3 side=normalize(vec3(-along.y,along.x,0.)+1e-5);
    float light=1.-span.w*.62,g=gust(top.xy,t);
    float v=q.y,phase=seed*37.;
    // Rows of pegs pull the top edge into shallow swags.
    float swag=span.w>.9?.035*sin(q.x*PI*3.)*sin(q.x*PI*3.):0.;
    float swing=(.10+.34*g)*sin(t*1.7+phase+v*1.1)*v+.16*g*v;
    float wave=(.022+.075*g*v)*sin(q.x*7.+phase-t*3.1+v*2.7)+.03*v*g*sin(q.x*15.-t*5.3+v*7.+phase);
    float fold=.028*sin(q.x*21.+phase)*(1.-.35*v);
    float drop=span.z*v;
    vec3 r=top;
    r.z-=(drop+swag)*cos(min(1.,swing*light*.8));
    r+=side*(light*span.z*(swing*.55+wave)+fold+wave*.35);
    r+=along*light*.05*v*sin(t*1.3+phase+q.x*4.);
    return r;
}
void main(){
    ivec2 cell=ivec2(gl_VertexID%6,gl_VertexID/6);
    vec2 corner=vec2[6](vec2(0,0),vec2(1,0),vec2(1,1),vec2(0,0),vec2(1,1),vec2(0,1))[cell.x];
    q=(vec2(cell.y%12,cell.y/12)+corner)/vec2(12.,16.);
    p=place(q);
    vec3 du=place(q+vec2(.02,0.))-place(q-vec2(.02,0.)),dv=place(q+vec2(0.,.02))-place(q-vec2(0.,.02));
    normal=normalize(cross(du,dv));
    paint=dye;
    wide=length(wireB.xyz-wireA.xyz)*(span.y-span.x);
    q.y*=dye.a<0.?span.z/wide:1.;
    gl_Position=clip*vec4(p,1.);
}`;
const clothFragment = `
precision highp sampler3D;
precision highp sampler2DArray;
in vec3 p,normal;
in vec2 q;
flat in vec4 paint;
flat in float wide;
uniform sampler2DArray maps;
layout(location=0) out vec4 pixel;
${view}
${dither}
${airlight}
void main(){
    if(stipple(gl_FragCoord.xy)<veil(p))discard;
    vec3 V=toward(p),n=normalize(normal);
    if(dot(n,V)<0.)n=-n;
    float px=footprint(p);
    vec4 a;
    vec3 tone;
    if(paint.a<0.){
        a=texture(maps,vec3(q*wide,6.));
        tone=a.rgb*paint.rgb;
        // A hem, a stripe on some, and old stains.
        float hem=smoothstep(.03,.02,min(q.x,1.-q.x)*wide);
        tone*=1.-.2*hem;
        tone*=.72+.5*texture(maps,vec3(q*.7+paint.rg*3.,19.)).b;
    }else{
        float u=q.x;
        vec3 side=cross(vec3(0.,0.,1.),n);
        if(dot(cross(dFdx(p),dFdy(p)),n)<0.)u=1.-u;
        a=texture(maps,vec3((paint.a+clamp(u,.01,.99))*.25,q.y*.985+.004,20.));
        tone=a.rgb;
        if(q.y>.95&&a.a<.1)discard;
    }
    float micro=1.-smoothstep(.001,.004,px);
    if(micro>0.){
        float w=texture(maps,vec3(q*(paint.a<0.?wide*2.7:3.),6.)).a;
        n=normalize(n+micro*.55*vec3(dFdx(w),dFdy(w),0.)*6.);
        tone*=1.+micro*(w-.5)*.5;
    }
    vec3 base=tone*tone;
    vec3 front=glow(p+n*.95),back=glow(p-n*.95),up=glow(p+vec3(0.,0.,1.1));
    vec3 light=front*.95+up*.25+NIGHT*1.4;
    vec3 color=base*light*(.6+.4*abs(n.z)+.35*abs(dot(n,V)));
    color+=base*tone*back*.55;              // light coming through the weave
    float edge=pow(1.-abs(dot(n,V)),3.);
    color+=(base+.012)*(front+back)*edge*.5; // nap
    pixel=vec4(color,1.);
}`;

const bulbVertex = `
layout(location=0) in vec4 place; // w: radius
layout(location=1) in vec4 hue;   // w: brightness now
layout(location=2) in vec4 wireA;
layout(location=3) in vec4 wireB;
layout(location=4) in vec2 on;    // position along a wire, seed. Below 0: free
out vec2 q;
flat out vec4 tone;
flat out float dim;
${view}
${breeze}
void main(){
    q=vec2(gl_VertexID%2,gl_VertexID/2)*2.-1.;
    vec3 p=place.xyz;
    if(on.x>=0.)p=hang(wireA.xyz,wireB.xyz,wireA.w,on.x,sideX.w,on.y)-vec3(0.,0.,.09);
    float px=footprint(p),r=max(place.w,px*1.1);
    dim=min(1.,place.w*place.w/(px*px*1.21));
    vec3 V=toward(p);
    p+=(normalize(sideX.xyz)*q.x+normalize(sideY.xyz)*q.y)*r+V*.06;
    tone=hue;
    dim*=1.-veil(p);
    gl_Position=dim<=0.?vec4(2.,2.,2.,1.):clip*vec4(p,1.);
}`;
const bulbFragment = `
in vec2 q;
flat in vec4 tone;
flat in float dim;
out vec4 pixel;
void main(){
    float r=dot(q,q);
    if(r>1.)discard;
    float hot=exp(-r*3.2);
    vec3 c=(tone.rgb*(.7+2.4*hot)+hot*hot*1.4)*tone.a;
    float a=smoothstep(1.,.55,r);
    pixel=vec4(c*a*min(1.,max(dim,.15)),a*min(1.,tone.a)*dim);
}`;

const dialVertex = `
layout(location=0) in vec4 dial;  // centre, radius
layout(location=1) in vec2 face;
out vec2 q;
out vec3 p;
flat out vec3 N;
flat out float radius;
${view}
void main(){
    q=vec2(gl_VertexID%2,gl_VertexID/2)*2.-1.;
    vec3 side=vec3(-face.y,face.x,0.);
    p=dial.xyz+(side*q.x+vec3(0.,0.,1.)*q.y)*dial.w+vec3(face,0.)*.004;
    N=vec3(face,0.);radius=dial.w;
    gl_Position=clip*vec4(p,1.);
}`;
const dialFragment = `
in vec2 q;
in vec3 p;
flat in vec3 N;
flat in float radius;
uniform vec3 hands; // turns of the hour, minute and second hands
uniform samplerCube around;
layout(location=0) out vec4 pixel;
${view}
float segment(vec2 p,vec2 a,vec2 b,float ra,float rb){
    vec2 d=b-a;
    float t=clamp(dot(p-a,d)/dot(d,d),0.,1.);
    return length(p-a-d*t)-mix(ra,rb,t);
}
vec2 spin(vec2 p,float turns){
    float a=turns*6.2831853;
    return vec2(p.x*cos(a)-p.y*sin(a),p.x*sin(a)+p.y*cos(a));
}
float roman(vec2 p,int n){
    // I, V and X from straight strokes with slab ends.
    int count=n==12?3:n==11?3:n==10?2:n==9?3:n==8?5:n==7?4:n==6?3:n==5?2:n==4?3:n;
    float d=9.,w=.0125;
    vec2 at=p;
    #define STROKE(x) d=min(d,segment(at,vec2(x,-.075),vec2(x,.075),w,w));
    #define VEE(x) d=min(d,min(segment(at,vec2(x-.036,.075),vec2(x,-.075),w*1.15,w*.6),segment(at,vec2(x+.036,.075),vec2(x,-.075),w*.6,w*.6)));
    #define EX(x) d=min(d,min(segment(at,vec2(x-.036,.075),vec2(x+.036,-.075),w*1.15,w*1.15),segment(at,vec2(x+.036,.075),vec2(x-.036,-.075),w*.6,w*.6)));
    if(n==1){STROKE(0.)}
    else if(n==2){STROKE(-.022)STROKE(.022)}
    else if(n==3){STROKE(-.044)STROKE(0.)STROKE(.044)}
    else if(n==4){STROKE(-.055)VEE(.022)}
    else if(n==5){VEE(0.)}
    else if(n==6){VEE(-.026)STROKE(.05)}
    else if(n==7){VEE(-.045)STROKE(.03)STROKE(.072)}
    else if(n==8){VEE(-.066)STROKE(.006)STROKE(.048)STROKE(.09)}
    else if(n==9){STROKE(-.06)EX(.02)}
    else if(n==10){EX(0.)}
    else if(n==11){EX(-.03)STROKE(.05)}
    else{EX(-.05)STROKE(.03)STROKE(.074)}
    d=min(d,max(abs(abs(p.y)-.083)-.0055,abs(p.x)-(n==8?.105:n==3||n==7||n==12?.08:n==1?.03:.062)));
    return d;
}
void main(){
    float r=length(q);
    if(r>1.)discard;
    float px=max(footprint(p)/radius,.0015)*1.2;
    #define INK(d) clamp(.5-(d)/px,0.,1.)
    float turn=atan(q.x,q.y)/6.2831853;
    // Opal glass lit from behind by two tubes, darker with age at the rim.
    vec3 c=vec3(1.,.8,.5)*(.92-.36*r*r);
    c*=1.-.16*smoothstep(.62,1.,r)-.05*sin(q.x*9.+3.*sin(q.y*4.));
    vec3 ink=vec3(.012,.011,.013),red=vec3(.42,.018,.012);
    float mark=0.;
    mark=max(mark,INK(abs(r-.955)-.012));
    mark=max(mark,INK(abs(r-.855)-.0045));
    mark=max(mark,INK(abs(r-.565)-.005));
    float m=(fract(turn*60.+.5)-.5)/60.*6.2831853*r;
    mark=max(mark,INK(max(abs(m)-.007,abs(r-.905)-.03)));
    float five=(fract(turn*12.+.5)-.5)/12.*6.2831853*r;
    mark=max(mark,INK(max(abs(five)-.017,abs(r-.902)-.04)));
    float hour=floor(turn*12.+.5);
    vec2 local=spin(q,hour/12.);
    int n=int(mod(hour+11.,12.))+1;
    mark=max(mark,INK(roman((local-vec2(0.,.71))*.82,n)/.82));
    // The Council's needle and bars at the centre.
    float mark2=INK(segment(vec2(abs(q.x),q.y),vec2(0.,.12),vec2(0.,.43),.012,.003));
    for(int i=0;i<3;i++)mark2=max(mark2,INK(max(abs(q.y-.2-float(i)*.055)-.012,abs(abs(q.x)-.1-float(i)*.018)-.055-float(i)*.018)));
    c=mix(c,ink,mark);
    c=mix(c,red,mark2*.85);
    vec2 h=spin(q,hands.x),v=spin(q,hands.y),w=spin(q,hands.z);
    vec2 fall=vec2(.018,-.03);
    vec2 h2=spin(q-fall,hands.x),v2=spin(q-fall,hands.y);
    float hourHand=min(segment(h,vec2(0.,-.14),vec2(0.,.36),.026,.034),segment(h,vec2(0.,.36),vec2(0.,.53),.05,.002));
    float minuteHand=min(segment(v,vec2(0.,-.18),vec2(0.,.62),.02,.024),segment(v,vec2(0.,.62),vec2(0.,.86),.034,.002));
    float shadow=min(min(segment(h2,vec2(0.,-.14),vec2(0.,.5),.03,.02),segment(v2,vec2(0.,-.18),vec2(0.,.84),.024,.01)),length(q-fall)-.07);
    c*=1.-.5*smoothstep(.03,-.02,shadow);
    vec3 metal=vec3(.02,.019,.02);
    c=mix(c,metal+vec3(.12)*INK(abs(h.x)-.006),INK(hourHand));
    c=mix(c,metal+vec3(.12)*INK(abs(v.x)-.005),INK(minuteHand));
    float second=min(segment(w,vec2(0.,-.24),vec2(0.,.88),.011,.004),length(w-vec2(0.,-.2))-.034);
    c=mix(c,red*1.4,INK(second));
    c=mix(c,vec3(.3,.22,.1),INK(length(q)-.045));
    // Domed cover glass.
    vec3 up=vec3(0.,0.,1.),side=vec3(-N.y,N.x,0.);
    vec3 dome=normalize(N+(side*q.x+up*q.y)*.35),V=toward(p);
    float F=.04+.9*pow(1.-max(0.,dot(dome,V)),5.);
    c=c*1.5*(1.-F)+textureLod(around,reflect(-V,dome),.6).rgb*F;
    pixel=vec4(c,1.);
}`;

const steamVertex = `
precision highp sampler3D;
layout(location=0) in vec4 vent;
layout(location=1) in float seed;
out vec2 q;
out vec3 tone;
flat out float opacity,roll;
${view}
${airlight}
void main(){
    q=vec2(gl_VertexID%2,gl_VertexID/2)*2.-1.;
    float t=sideX.w,life=fract(seed+t*.105);
    roll=seed*458.3+life*2.;
    float r=vent.w*(.3+life*1.6);
    vec3 c=vent.xyz+vent.w*vec3(life*(.6+.44*sin(roll)),.48*life*cos(roll),life*4.2);
    tone=glow(c)*.55+NIGHT*2.;
    vec3 p=c+r*(normalize(sideX.xyz)*q.x+normalize(sideY.xyz)*q.y);
    gl_Position=clip*vec4(p,1.);
    opacity=.3*sin(life*PI)*(1.-life*.5);
    if(eye.w<=0.)opacity*=smoothstep(.5,2.5,distance(eye.xyz,c));
}`;
const steamFragment = `
precision highp sampler2DArray;
uniform sampler2DArray maps;
in vec2 q;
in vec3 tone;
flat in float opacity,roll;
out vec4 pixel;
void main(){
    float r=dot(q,q);
    if(r>1.)discard;
    vec2 s=mat2(cos(roll),sin(roll),-sin(roll),cos(roll))*q;
    float f=texture(maps,vec3(s*.12+roll,19.)).b*.65+.5*texture(maps,vec3(s*.31-roll,19.)).b;
    float a=opacity*(1.-r)*(1.-r)*smoothstep(.25,.9,f);
    pixel=vec4(tone*a,a);
}`;

// Lamps with an unsteady supply, headlamps and lift cars light the finished
// picture through the stored normals and paint.
const lampVertex = `
layout(location=0) in vec4 place; // w: reach
layout(location=1) in vec4 hue;   // w: cosine of the cone, or -1
layout(location=2) in vec3 aim;
flat out vec4 vPlace,vHue;
flat out vec3 vAim;
${view}
void main(){
    int i=gl_VertexID;
    vec3 c=vec3[14](vec3(-1,1,1),vec3(1,1,1),vec3(-1,-1,1),vec3(1,-1,1),vec3(1,-1,-1),vec3(1,1,1),vec3(1,1,-1),vec3(-1,1,1),vec3(-1,1,-1),vec3(-1,-1,1),vec3(-1,-1,-1),vec3(1,-1,-1),vec3(-1,1,-1),vec3(1,1,-1))[i];
    vPlace=place;vHue=hue;vAim=aim;
    gl_Position=clip*vec4(place.xyz+c*place.w,1.);
}`;
const lampFragment = `
flat in vec4 vPlace,vHue;
flat in vec3 vAim;
uniform sampler2D depths,paints,normals;
out vec4 pixel;
${view}
void main(){
    ivec2 at=ivec2(gl_FragCoord.xy);
    float depth=texelFetch(depths,at,0).r;
    vec3 p=locate(gl_FragCoord.xy*size.zw*2.-1.,depth);
    vec3 d=vPlace.xyz-p;
    float d2=dot(d,d),r2=vPlace.w*vPlace.w;
    if(d2>r2)discard;
    vec4 paint=texelFetch(paints,at,0),nm=texelFetch(normals,at,0);
    vec3 n=normalize(nm.xyz*2.-1.),L=d*inversesqrt(d2),V=toward(p);
    float fade=1.-d2/r2,ndl=max(0.,dot(n,L));
    float cone=vHue.w<-.5?1.:smoothstep(vHue.w,mix(vHue.w,1.,.6),dot(-L,vAim));
    vec3 E=vHue.rgb*(cone*fade*fade/(d2+.12));
    vec3 base=paint.rgb*paint.rgb;
    vec3 H=normalize(L+V);
    float a=max(.05,paint.a*paint.a),nh=max(0.,dot(n,H)),k=nh*nh*(a*a-1.)+1.;
    vec3 F0=mix(vec3(.04),base*2.,nm.a);
    float spec=min(16.,a*a/(4.*k*k*max(.1,dot(L,H)*dot(L,H))*(paint.a+.5)));
    pixel=vec4(E*ndl*(base+F0*spec),0.);
}`;

// ------------------------------------------------------------ air

const noiseFragment = `
// One slice of tileable cloud: a smooth octave stack carved by cells.
in vec2 uv;
uniform float slice;
out vec4 pixel;
vec3 hash3(vec3 p,float n){
    p=mod(p,n);
    p=vec3(dot(p,vec3(127.1,311.7,74.7)),dot(p,vec3(269.5,183.3,246.1)),dot(p,vec3(113.5,271.9,124.6)));
    return fract(sin(p)*43758.5453123);
}
float value(vec3 p,float n){
    p*=n;
    vec3 i=floor(p),f=fract(p);
    vec3 u=f*f*f*(f*(f*6.-15.)+10.);
    float s=0.;
    for(int k=0;k<8;k++){
        vec3 o=vec3(k&1,k>>1&1,k>>2&1);
        vec3 w=mix(1.-u,u,o);
        s+=w.x*w.y*w.z*dot(hash3(i+o,n)*2.-1.,f-o);
    }
    return s;
}
float cells(vec3 p,float n){
    p*=n;
    vec3 i=floor(p),f=fract(p);
    float d=1.;
    for(int z=-1;z<=1;z++)for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
        vec3 o=vec3(x,y,z),r=o+hash3(i+o,n)-f;
        d=min(d,dot(r,r));
    }
    return 1.-sqrt(d);
}
void main(){
    vec3 p=vec3(uv,slice);
    float fbm=.5+value(p,4.)*.9+value(p+.3,8.)*.45+value(p+.7,16.)*.22;
    float c=cells(p,4.)*.62+cells(p,8.)*.26+cells(p,16.)*.12;
    float detail=cells(p+.5,10.)*.6+cells(p+.2,20.)*.4;
    pixel=vec4(fbm,c,detail,clamp(mix(fbm,1.,.1)*.55+c*.55-.1,0.,1.));
}`;
const fluenceFragment = `
in vec2 uv;
uniform sampler2D sheet;
uniform vec2 slot;
out vec4 pixel;
void main(){
    vec3 c=texelFetch(sheet,ivec2(gl_FragCoord.xy+slot),0).rgb;
    pixel=vec4((exp2(c*10.2)-1.)*.015625,1.);
}`;
const headingFragment = `
in vec2 uv;
uniform sampler2D east,north;
uniform int from;
out vec4 pixel;
void main(){
    ivec2 at=ivec2(gl_FragCoord.xy)-ivec2(0,from);
    pixel=vec4(texelFetch(east,at,0).r,texelFetch(north,at,0).r,0.,1.);
}`;
// The air is marched at a third of the resolution with a different offset for
// every pixel and frame. History and the depth-aware upsampling in the next
// pass fill in the rest. Samples go where the vapour is: a few through the thin
// haze, most into the slab above the ground, the others into the ceiling cloud.
const airFragment = `
precision highp sampler3D;
in vec2 uv;
uniform sampler2D depths,history;
uniform sampler3D noises;
uniform mat4 last;
uniform float blend;
uniform vec3 beams[3];   // directions of the wall lights
uniform vec3 stands[3];
uniform float cover;     // density of the ceiling cloud
out vec4 pixel;
${view}
${dither}
${airlight}
// Condensation gathers under the crown of the towers.
const float LOW=36.,HIGH=52.,DEEP=3.4;
float wisps(vec3 p,float t){
    vec3 q=p*vec3(.0135,.0135,.021)+vec3(t*.0023,t*.0011,-t*.0008);
    // The vapour folds over itself while it drifts.
    vec3 curl=texture(noises,q*.55+vec3(0.,t*.0012,0.)).rgb-.5;
    q+=curl*vec3(.12,.12,.07);
    float shape=texture(noises,q).a;
    float detail=texture(noises,q*4.3-vec3(t*.004)).b;
    float h=(p.z-LOW)/(HIGH-LOW);
    float body=smoothstep(0.,.3,h)*smoothstep(1.,.55,h);
    return max(0.,(shape-.45)*3.1*body-(1.-detail)*.34);
}
/** Height of the ground the mist lies on: canal and quays, promenade, terraces. */
float ground(vec2 q){
    float r=length(q-CENTER);
    return -2.45+5.5*smoothstep(43.5,48.,r)+5.1*smoothstep(64.,68.,r);
}
/** Banks of mist. x: density, y: how much lies above, for shading. */
vec2 mist(vec3 p,float t){
    float h=p.z-ground(p.xy),r=length(p.xy-CENTER);
    // It creeps along the ground and is slowly turned over.
    vec3 q=vec3(p.xy*.034+vec2(t*.0052,-t*.0034),p.z*.085-t*.006);
    q.xy+=(texture(noises,q*.43+.2).rg-.5)*.34;
    float bank=texture(noises,q).a,curl=texture(noises,q*vec3(3.7,3.7,2.6)-vec3(0.,0.,t*.021)).b;
    float shape=bank+.34*(curl-.5);
    // The top of a bank rises and falls with its thickness.
    float top=.35+2.9*smoothstep(.36,.8,shape);
    float d=smoothstep(top,top*.25,h)*smoothstep(.33,.66,shape)*smoothstep(-.6,0.,h);
    d*=mix(.19,.085,smoothstep(29.,46.,r));
    d+=.03*exp(-max(0.,h)*1.7);
    // Ankle deep along the high streets.
    if(p.z>13.&&r>31.8&&r<42.4){
        float k=p.z>28.6?p.z-28.66:p.z>18.4?p.z-18.46:p.z-13.36;
        d+=.12*exp(-max(0.,k)*2.9)*step(-.05,k)*smoothstep(.3,.7,shape);
    }
    return vec2(d,smoothstep(0.,top+.3,h));
}
void main(){
    vec2 ndc=uv*2.-1.;
    float depth=textureLod(depths,uv,0.).r;
    vec3 end=locate(ndc,depth),start=eye.w>0.?locate(ndc,0.):eye.xyz;
    vec3 dir=end-start;
    float far=length(dir);dir/=far;
    if(eye.w<=0.)far=min(far,150.);
    float t=sideX.w,jitter=grain();
    vec3 light=vec3(0.);
    float through=1.;
    // Clip the ray to the drum the city stands in.
    float tz0=(HIGH-start.z)/dir.z,tz1=(-3.-start.z)/dir.z;
    float t0=max(0.,min(tz0,tz1)),t1=min(far,max(tz0,tz1));
    vec2 o=start.xy-CENTER;
    float a=dot(dir.xy,dir.xy),b=dot(o,dir.xy),c=dot(o,o)-78.*78.,disc=b*b-a*c;
    if(disc<=0.)t1=0.;
    else if(a>1e-5){disc=sqrt(disc);t0=max(t0,(-b-disc)/a);t1=min(t1,(-b+disc)/a);}
    if(t1>t0){
        bool above=dir.z<0.;
        // --------------------------------------------- cloud under the crown
        float ca=(LOW-start.z)/dir.z,cb=(HIGH-start.z)/dir.z;
        float c0=max(t0,min(ca,cb)),c1=min(t1,max(ca,cb));
        const int CLOUD=13,HAZE=7,MIST=13;
        vec4 deck=vec4(0.,0.,0.,1.);
        if(c1>c0&&cover>.005){
            float dt=(c1-c0)/float(CLOUD);
            for(int i=0;i<CLOUD;i++){
                vec3 p=start+dir*(c0+dt*(float(i)+jitter));
                float open=1.;
                if(eye.w>0.){
                    // Hold a clearing over whatever is being looked at.
                    vec3 rel=p-focus.xyz;
                    float off=length(rel-ahead.xyz*dot(rel,ahead.xyz))/eye.w;
                    open=smoothstep(.35,1.15,off);
                    if(open<=0.)continue;
                }
                float d=wisps(p,t)*cover*open;
                if(d<=.002)continue;
                // City light from beneath, a cold trace of moon from above.
                float shade=1.6*wisps(p-vec3(.4,0.,3.4),t);
                float over=wisps(p+vec3(1.5,1.,3.),t);
                vec3 city=glow(vec3(p.xy,LOW-9.));city=city/(1.+4.*city)*1.1+vec3(.02,.019,.014);
                vec3 s=city*exp(-shade*2.2)*(.35+.65*exp(-(p.z-LOW)*.12))+vec3(.017,.026,.04)*exp(-over*2.4);
                for(int k=0;k<3;k++){
                    vec3 v=p-stands[k];
                    float along=dot(v,beams[k]),miss=length(v-beams[k]*along);
                    float w=1.2+along*.045;
                    s+=vec3(.75,.85,1.)*step(0.,along)*exp(-miss*miss/(w*w))*.42;
                }
                float step_=1.-exp(-d*dt*.5);
                deck.rgb+=deck.a*step_*s;
                deck.a*=1.-step_;
                if(deck.a<.02)break;
            }
        }
        if(above){light+=deck.rgb;through*=deck.a;}
        // --------------------------------------------- mist on the ground
        vec4 low=vec4(0.,0.,0.,1.);
        float top=ground(above?end.xy:start.xy)+DEEP;
        // The high streets keep a shallow layer of their own.
        float ring=length(end.xy-CENTER);
        if(above&&end.z>13.&&ring>31.8&&ring<42.4)top=max(top,end.z+1.6);
        float m0=t0,m1=t1,cross_=(top-start.z)/(abs(dir.z)<1e-4?-1e-4:dir.z);
        if(above)m0=max(m0,cross_);else m1=start.z<top?min(m1,cross_>0.?cross_:m1):0.;
        m1=min(m1,m0+70.);
        // From straight above a deep mist would only grey out the streets.
        float weight=eye.w>0.?mix(.34,1.,smoothstep(6.,40.,eye.w)):1.;
        if(m1>m0){
            float dt=m1-m0,bias=eye.w>0.?1.:mix(1.,2.,smoothstep(8.,40.,dt)),was=0.;
            for(int i=0;i<MIST;i++){
                float u=pow((float(i)+1.)/float(MIST),bias),s=m0+dt*mix(was,u,jitter),w=dt*(u-was);
                was=u;
                vec3 p=start+dir*s;
                vec2 d=mist(p,t);
                if(d.x<=.0004)continue;
                // Lamps strike the crest of a bank. Its foot lies in shade.
                vec3 lit=glow(p+vec3(0.,0.,.25))*(.3+.95*d.y)+vec3(.0065,.0105,.012)*(.4+.8*d.y);
                float step_=1.-exp(-d.x*weight*w);
                low.rgb+=low.a*step_*lit;
                low.a*=1.-step_;
                if(low.a<.02)break;
            }
        }
        if(!above){light+=low.rgb;through*=low.a;}
        // --------------------------------------------- thin haze everywhere
        float dt=t1-t0;
        for(int i=0;i<HAZE;i++){
            float u=(float(i)+jitter)/float(HAZE);
            float s=eye.w>0.?1.-(1.-u)*(1.-u):u*u;
            float w=(eye.w>0.?2.*(1.-u):2.*u)*dt/float(HAZE);
            vec3 p=start+dir*(t0+dt*s);
            float d=.0021+.0016*exp(-max(0.,p.z)*.16);
            if(eye.w>0.)d*=mix(.22,1.,smoothstep(5.,34.,eye.w));
            vec3 s_=glow(p)*.72+vec3(.006,.0095,.0115);
            for(int k=0;k<3;k++){
                vec3 v=p-stands[k];
                float along=dot(v,beams[k]),miss=length(v-beams[k]*along);
                float wide=.7+along*.045;
                s_+=vec3(.7,.82,1.)*step(0.,along)*exp(-miss*miss/(wide*wide))*2.6*exp(-along*.012);
            }
            float step_=1.-exp(-d*w);
            light+=through*step_*s_;
            through*=1.-step_;
        }
        if(above){light+=through*low.rgb;through*=low.a;}
        else{light+=through*deck.rgb;through*=deck.a;}
    }
    vec4 now=vec4(light,through);
    if(blend<1.){
        vec4 h=last*vec4(end,1.);
        vec2 was=h.xy/h.w*.5+.5;
        if(h.w>0.&&all(greaterThan(was,vec2(0.)))&&all(lessThan(was,vec2(1.))))
            now=mix(texture(history,was),now,blend);
    }
    pixel=now;
}`;

// Bring the air back to full size. Of the four coarse samples round a pixel,
// those at its own distance count, so mist never bleeds over an edge.
const mixFragment = `
in vec2 uv;
uniform sampler2D source,air,depths;
out vec4 pixel;
${view}
float reach(float d){float n=d*2.-1.;return eye.w>0.?(n+1.)*210.:.09/max(1.0004-n,1e-6);}
void main(){
    vec2 low=vec2(textureSize(air,0)),g=uv*low-.5,f=fract(g);
    ivec2 b=ivec2(floor(g));
    float own=reach(texelFetch(depths,ivec2(gl_FragCoord.xy),0).r),tight=eye.w>0.?.6:12./own;
    vec4 a=vec4(0.);
    float total=0.;
    for(int i=0;i<4;i++){
        ivec2 k=ivec2(i&1,i>>1),q=clamp(b+k,ivec2(0),ivec2(low)-1);
        float there=reach(textureLod(depths,(vec2(q)+.5)/low,0.).r);
        float w=((k.x==1?f.x:1.-f.x)*(k.y==1?f.y:1.-f.y)+.02)/(1.+tight*abs(there-own));
        a+=texelFetch(air,q,0)*w;total+=w;
    }
    a/=total;
    vec3 c=texelFetch(source,ivec2(gl_FragCoord.xy),0).rgb*a.a+a.rgb;
    pixel=vec4(min(c,vec3(60.)),1.);
}`;

// ------------------------------------------------------------ lens

const shrinkFragment = `
in vec2 uv;
uniform sampler2D source;
uniform vec2 texel;
uniform float first;
out vec4 pixel;
vec3 get(vec2 o){
    vec3 c=texture(source,uv+o*texel).rgb;
    // Tame single hot pixels on the way in so highlights do not sparkle.
    return first>0.?c/(1.+.12*dot(c,vec3(.33))):c;
}
void main(){
    vec3 c=get(vec2(0.))*.125;
    c+=(get(vec2(-2,-2))+get(vec2(2,-2))+get(vec2(-2,2))+get(vec2(2,2)))*.03125;
    c+=(get(vec2(0,-2))+get(vec2(0,2))+get(vec2(-2,0))+get(vec2(2,0)))*.0625;
    c+=(get(vec2(-1,-1))+get(vec2(1,-1))+get(vec2(-1,1))+get(vec2(1,1)))*.125;
    pixel=vec4(max(c,0.),1.);
}`;
const growFragment = `
in vec2 uv;
uniform sampler2D source;
uniform vec2 texel;
uniform float strength;
out vec4 pixel;
void main(){
    vec3 c=texture(source,uv).rgb*4.;
    c+=(texture(source,uv+vec2(texel.x,0.)).rgb+texture(source,uv-vec2(texel.x,0.)).rgb+texture(source,uv+vec2(0.,texel.y)).rgb+texture(source,uv-vec2(0.,texel.y)).rgb)*2.;
    c+=texture(source,uv+texel).rgb+texture(source,uv-texel).rgb+texture(source,uv+vec2(texel.x,-texel.y)).rgb+texture(source,uv+vec2(-texel.x,texel.y)).rgb;
    pixel=vec4(c*strength/16.,1.);
}`;
// One face of a cube map, copied level by level.
const coatFragment = `
in vec2 uv;
uniform samplerCube source;
uniform float level;
uniform int face;
out vec4 pixel;
void main(){
    vec2 q=uv*2.-1.;
    vec3 d=face==0?vec3(1.,-q.y,-q.x):face==1?vec3(-1.,-q.y,q.x):face==2?vec3(q.x,1.,q.y):face==3?vec3(q.x,-1.,-q.y):face==4?vec3(q.x,-q.y,1.):vec3(-q.x,-q.y,-1.);
    pixel=textureLod(source,d,level);
}`;
const gradeFragment = `
in vec2 uv;
uniform sampler2D source,bloom;
uniform float exposure,glowing;
out vec4 pixel;
vec3 film(vec3 x){
    // A long toe and a soft shoulder.
    x=max(vec3(0.),x);
    return clamp(x*(2.35*x+.018)/(x*(2.3*x+.62)+.13),0.,1.);
}
void main(){
    vec2 q=uv-.5;
    float r=dot(q,q);
    vec2 shift=q*r*.0065;
    vec3 c=vec3(texture(source,uv+shift).r,texture(source,uv).g,texture(source,uv-shift).b);
    vec3 b=texture(bloom,uv).rgb*glowing;
    c=mix(c,b*.23,.07)+b*.016;
    c*=exposure*(1.-.95*r);
    float v=dot(c,vec3(.25,.6,.15));
    // Silver-rich shadows drained of colour, lamplight left alone.
    float dark=1.-smoothstep(0.,.22,v);
    c=mix(c,v*vec3(.72,1.06,.98),dark*.5);
    // Tungsten on old stock: yellow leaning to green, reds kept.
    float warm=clamp((c.r-c.b)/(c.r+c.b+1e-4),0.,1.)*clamp(c.g/(c.r+1e-4)*1.9-.35,0.,1.);
    c=mix(c,vec3(dot(c,vec3(.5,.42,.08)))*vec3(1.02,.93,.52),warm*.42);
    c=max(vec3(0.),(c-.0016)*1.06);
    // Clipped lamps keep some of their colour instead of burning to white.
    float top=max(c.r,max(c.g,c.b));
    c=mix(film(c),film(vec3(top))*pow(c/max(top,1e-4),vec3(.8)),.65*smoothstep(.45,1.6,top));
    c=pow(c,vec3(.4545));
    pixel=vec4(c,dot(c,vec3(.3,.59,.11)));
}`;
const finishFragment = `
in vec2 uv;
uniform sampler2D source;
uniform vec2 texel;
uniform float seed,sharp,grit;
out vec4 pixel;
void main(){
    // Smooth the edges of moving things. Still parts were averaged earlier.
    vec4 m=texture(source,uv);
    float n=texture(source,uv+vec2(0.,texel.y)).a,s=texture(source,uv-vec2(0.,texel.y)).a;
    float e=texture(source,uv+vec2(texel.x,0.)).a,w=texture(source,uv-vec2(texel.x,0.)).a;
    float lo=min(m.a,min(min(n,s),min(e,w))),hi=max(m.a,max(max(n,s),max(e,w)));
    vec3 c=m.rgb;
    if(hi-lo>max(.05,hi*.17)){
        vec2 dir=vec2(-(n-s),e-w);
        dir=clamp(dir/(min(abs(dir.x),abs(dir.y))+.02),-3.,3.)*texel;
        vec3 a=.5*(texture(source,uv-dir*.166).rgb+texture(source,uv+dir*.166).rgb);
        vec3 b=a*.5+.25*(texture(source,uv-dir*.5).rgb+texture(source,uv+dir*.5).rgb);
        float l=dot(b,vec3(.3,.59,.11));
        c=l<lo||l>hi?a:b;
    }
    // A picture drawn small gets some of its bite back while it is enlarged.
    if(sharp>0.){
        vec3 round_=.25*(texture(source,uv+vec2(texel.x,0.)).rgb+texture(source,uv-vec2(texel.x,0.)).rgb+texture(source,uv+vec2(0.,texel.y)).rgb+texture(source,uv-vec2(0.,texel.y)).rgb);
        c=clamp(c+(c-round_)*sharp,min(c,round_)*.9,max(c,round_)*1.1+.01);
    }
    float g=fract(sin(dot(gl_FragCoord.xy+seed,vec2(12.9898,78.233)))*43758.5453)-.5;
    c+=g*.024*(1.-.6*m.a)*grit;
    pixel=vec4(c,1.);
}`;

// A chalk line along the floor to wherever the visitor asked to go.
const routeVertex = `
layout(location=0) in vec4 place; // w: side
layout(location=1) in float run;
out float side,along;
out vec3 p;
${view}
void main(){
    p=place.xyz;side=place.w;along=run;
    gl_Position=clip*vec4(p,1.);
}`;
const routeFragment = `
in float side,along;
in vec3 p;
out vec4 pixel;
${view}
void main(){
    float t=sideX.w;
    float dash=fract(along*.55-t*.7);
    float a=smoothstep(1.,.5,abs(side))*(.22+.78*smoothstep(.0,.12,dash)*smoothstep(.62,.5,dash));
    if(eye.w<=0.)a*=smoothstep(.6,2.,distance(eye.xyz,p));
    pixel=vec4(vec3(1.4,.14,.07)*a,a*.6);
}`;

// ------------------------------------------------------------ the walker

const figureVertex = `
layout(location=0) in vec4 position; // 1/8192 m. w: 0 shell, 1 joints
layout(location=1) in vec4 direction;
layout(location=2) in uvec4 bone;
layout(location=3) in vec4 weight;
uniform vec4 bones[195];
uniform vec4 stand;  // where it stands. w: heading
uniform mat4 shadow; // light view, used when it draws the mask
uniform float mirror;// height of the floor it is mirrored in, or -99
out vec3 p,normal,rest,restNormal;
flat out float part;
${view}
void main(){
    vec4 q=vec4(position.xyz/8192.,1.);
    vec4 r0=vec4(0.),r1=vec4(0.),r2=vec4(0.);
    for(int i=0;i<4;i++){
        int b=int(bone[i])*3;float w=weight[i];
        r0+=bones[b]*w;r1+=bones[b+1]*w;r2+=bones[b+2]*w;
    }
    vec3 a=vec3(dot(r0,q),dot(r1,q),dot(r2,q));
    vec3 n=vec3(dot(r0.xyz,direction.xyz),dot(r1.xyz,direction.xyz),dot(r2.xyz,direction.xyz));
    float c=cos(stand.w),s=sin(stand.w);
    p=vec3(c*a.x+s*a.y,-s*a.x+c*a.y,a.z)+stand.xyz;
    normal=vec3(c*n.x+s*n.y,-s*n.x+c*n.y,n.z);
    rest=q.xyz;restNormal=direction.xyz;part=position.w;
#ifdef MASK
    gl_Position=shadow*vec4(p,1.);
#else
    vec3 at=p;
    if(mirror>-90.)at.z=2.*mirror-at.z;
    gl_Position=clip*vec4(at,1.);
#endif
}`;
const maskFragment = `
out vec4 pixel;
void main(){pixel=vec4(1.);}`;
const figureFragment = `
precision highp sampler3D;
precision highp sampler2DArray;
in vec3 p,normal,rest,restNormal;
flat in float part;
uniform sampler2DArray maps;
uniform samplerCube around;
uniform sampler2D paints,normals,depths;
uniform vec4 lampAt[5];   // w: reach
uniform vec4 lampHue[5];
uniform vec4 stand;
uniform float mirror;
layout(location=0) out vec4 pixel;
${view}
${airlight}
vec4 wrap(float layer,vec3 q,vec3 w){
    return texture(maps,vec3(q.zy,layer))*w.x+texture(maps,vec3(q.xz,layer))*w.y+texture(maps,vec3(q.xy,layer))*w.z;
}
// Every citizen is numbered. Stencilled between the shoulders.
float number(vec2 at){
    if(restNormal.z>-.35||abs(at.x)>.105||abs(at.y)>.03)return 0.;
    const int marks[10]=int[](63,6,91,79,102,109,125,7,127,111);
    const int plate[6]=int[](7,-1,0,4,1,3);
    float cell=(at.x+.105)/.035;
    int which=plate[clamp(int(cell),0,5)];
    vec2 q=vec2(fract(cell)-.5,at.y/.05);
    q.x*=.7;
    if(which<0)return step(abs(q.x),.16)*step(abs(q.y),.07);
    int bits=marks[which];
    float on=0.;
    for(int k=0;k<7;k++){
        if((bits>>k&1)==0)continue;
        vec2 c=k==0?vec2(0.,.44):k==1?vec2(.2,.23):k==2?vec2(.2,-.23):k==3?vec2(0.,-.44):k==4?vec2(-.2,-.23):k==5?vec2(-.2,.23):vec2(0.);
        vec2 e=abs(q-c)-(k==0||k==3||k==6?vec2(.13,.055):vec2(.05,.16));
        on=max(on,step(max(e.x,e.y),0.));
    }
    return on;
}
void main(){
    float seen=1.;
    if(mirror>-90.){
        // Only level, polished floor at the same height shows a reflection.
        ivec2 at=ivec2(gl_FragCoord.xy);
        vec4 paint=texelFetch(paints,at,0);
        vec3 fn=texelFetch(normals,at,0).xyz*2.-1.;
        vec3 floor_=locate(gl_FragCoord.xy*size.zw*2.-1.,texelFetch(depths,at,0).r);
        if(p.z<mirror+.004||abs(floor_.z-mirror)>.06||fn.z<.6)discard;
        float grazing=1.-abs(dot(toward(floor_),vec3(0.,0.,1.)));
        seen=(.06+.94*pow(grazing,4.))*(1.-smoothstep(.12,.62,paint.a))*exp(-(p.z-mirror)*(.35+3.*paint.a));
        if(seen<.004)discard;
    }
    vec3 N=normalize(normal),V=toward(p);
    vec3 w=pow(abs(restNormal)+.05,vec3(4.));w/=w.x+w.y+w.z;
    float shell=1.-part;
    vec4 cast_=wrap(0.,rest*.9+.3,w),dirt=wrap(19.,rest*.42,w);
    // Relief of the enamel, from the texture's own height.
    float px=footprint(p);
    float bump=(1.-smoothstep(.002,.009,px))*.5;
    // Derivatives have to be taken outside any branch, or its edge glitters.
    float h=cast_.a*.012;
    vec3 dx=dFdx(p),dy=dFdy(p),r1=cross(dy,N),r2=cross(N,dx);
    float det=dot(dx,r1);
    vec3 bent=abs(det)*N-bump*sign(det)*(dFdx(h)*r1+dFdy(h)*r2);
    if(bump>0.&&dot(bent,bent)>1e-20)N=normalize(bent);
    float worn=smoothstep(.52,.8,dirt.b+.25*cast_.a);
    float soot=smoothstep(.3,.95,dirt.g)*.6+smoothstep(.55,.0,rest.y)*.45;
    vec3 base=mix(vec3(.016,.016,.018),vec3(.036,.038,.036),shell);
    base*=.6+.8*cast_.r;
    base=mix(base,vec3(.12,.062,.034),shell*worn*.6);
    base=mix(base,vec3(.34,.31,.2)*(.5+.6*dirt.b),shell*number(vec2(-rest.x,rest.y-1.3))*(1.-.75*worn));
    base*=1.-.7*clamp(soot,0.,1.)*shell;
    float rough=mix(.36,.4+.3*dirt.b,shell),metal=mix(.85,.12+.6*worn,shell);
    vec3 F0=mix(vec3(.032),mix(vec3(.42,.36,.27),base*2.,shell),metal);
    vec3 diffuse=base*(1.-metal*.8);
    // Occlusion between the legs and under the arms, from the pose at rest.
    float open=mix(.55,1.,smoothstep(.02,.16,abs(rest.x)+max(0.,rest.y-1.05)))*(.62+.38*smoothstep(-.7,.5,N.z));
    vec3 ambient=glow(p+N*.7+vec3(0.,0.,.2))*.15+glow(p-N*.5+vec3(0.,0.,.6))*.05+NIGHT;
    vec3 color=diffuse*ambient*open*1.15;
    float a=max(.05,rough*rough),ndv=clamp(dot(N,V),.03,1.);
    for(int i=0;i<5;i++){
        vec3 d=lampAt[i].xyz-p;
        float d2=dot(d,d),r2=lampAt[i].w*lampAt[i].w;
        if(d2>r2)continue;
        vec3 L=d*inversesqrt(d2);
        float ndl=dot(N,L);
        float fade=1.-d2/r2,soft=max(0.,(ndl+.12)/1.12);
        vec3 E=lampHue[i].rgb*(fade*fade/(d2+.35));
        color+=E*soft*diffuse*open;
        if(ndl<=0.)continue;
        vec3 H=normalize(L+V);
        float nh=max(0.,dot(N,H)),k=nh*nh*(a*a-1.)+1.;
        color+=E*ndl*F0*min(14.,a*a/(4.*k*k*max(.1,dot(L,H)*dot(L,H))*(rough+.5)));
    }
    vec3 F=F0+(max(vec3(1.-rough),F0)-F0)*pow(1.-ndv,5.);
    vec3 room=textureLod(around,reflect(-V,N),rough*6.5).rgb;
    color+=room*F*open*.8;
    if(mirror>-90.)pixel=vec4(color*seen,seen*.8);
    else pixel=vec4(color,1.);
}`;
// The shadow is a picture of the walker taken from the brightest lamp, laid
// over whatever the camera sees behind it.
const shadeVertex = `
uniform vec4 stand;
${view}
void main(){
    int i=gl_VertexID;
    vec3 c=vec3[14](vec3(-1,1,1),vec3(1,1,1),vec3(-1,-1,1),vec3(1,-1,1),vec3(1,-1,-1),vec3(1,1,1),vec3(1,1,-1),vec3(-1,1,1),vec3(-1,1,-1),vec3(-1,-1,1),vec3(-1,-1,-1),vec3(1,-1,-1),vec3(-1,1,-1),vec3(1,1,-1))[i];
    gl_Position=clip*vec4(stand.xyz+c*vec3(3.4,3.4,2.3),1.);
}`;
const shadeFragment = `
uniform sampler2D depths,normals,mask;
uniform mat4 shadow;
uniform vec4 stand,sun;   // direction to the lamp. w: strength
uniform vec2 ring;        // height of the floor, strength
out vec4 pixel;
${view}
${dither}
/** A ring on the ground marks the player and points the way they face. */
float circle(vec2 q,float px){
    float size_=max(.56,px*9.),line=max(.066,px*2.6),r=length(q);
    float hoop=1.-smoothstep(line*.5,line*.5+px,abs(r-size_));
    float front=(dot(q,vec2(sin(stand.w),cos(stand.w)))/max(r,1e-3)-.93)/.07;
    float tip=(1.-smoothstep(0.,px,abs(r-size_*1.23)-size_*.09*front))*smoothstep(0.,.25,front);
    return max(hoop,tip);
}
void main(){
    ivec2 at=ivec2(gl_FragCoord.xy);
    vec3 p=locate(gl_FragCoord.xy*size.zw*2.-1.,texelFetch(depths,at,0).r);
    vec3 rel=p-stand.xyz,n=normalize(texelFetch(normals,at,0).xyz*2.-1.),V=toward(p);
    float px=footprint(p),mark=0.;
    if(ring.y>0.){
        bool open=abs(p.z-ring.x)<.62;
        if(open)mark=circle(rel.xy,px)*smoothstep(.6,.8,n.z);
        else if(p.z>ring.x&&V.z>.05){
            // Behind a wall or a post it still shows, only fainter.
            mark=circle(rel.xy-V.xy*((p.z-ring.x)/V.z),px)*.3;
        }
    }
    float keep=1.;
    if(abs(rel.z)<2.2&&dot(rel.xy,rel.xy)<12.){
        // How far the light has travelled past the body softens the edge.
        float past=max(0.,-dot(rel-vec3(0.,0.,.9),sun.xyz));
        vec4 s=shadow*vec4(p,1.);
        vec2 uv=s.xy*.5+.5;
        float dark=0.,spread=.006+.02*past,turn=grain()*6.283;
        for(int i=0;i<12;i++){
            float r=sqrt((float(i)+.5)/12.),t=float(i)*2.39996+turn;
            dark+=textureLod(mask,uv+spread*r*vec2(cos(t),sin(t)),0.).r;
        }
        dark*=sun.w/12.*smoothstep(-.9,.1,-dot(rel,sun.xyz))*smoothstep(-.05,.25,dot(n,sun.xyz));
        dark*=1.-smoothstep(1.8,3.3,length(rel.xy));
        // Feet press the light out from under them, wherever it comes from.
        float touch=exp(-dot(rel.xy,rel.xy)*9.)*smoothstep(.5,.0,abs(rel.z))*max(0.,n.z)*.55;
        keep=(1.-dark)*(1.-touch);
    }
    if(mark<=0.&&keep>=1.)discard;
    pixel=vec4(vec3(1.,.88,.58)*mark*ring.y,1.-keep*(1.-mark*.6));
}`;
