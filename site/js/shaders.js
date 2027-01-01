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
    Floors, kerbs and railings stay. Houses are dealt with whole.
    A hundred on top of the width: she is being looked at, and all but the
    floor goes, railings too. */
float veil(vec3 p){
    if(hero.w<=0.)return 0.;
    vec3 c=vec3(hero.xy,hero.z+1.),V=toward(c),d=p-c;
    if(hero.w>100.){
        float far=distance(eye.xyz,c),up=dot(d,V),wide=(hero.w-100.)*max(.08,1.-up/far);
        return smoothstep(.03,.09,p.z-hero.z)*smoothstep(.35,.5,dot(d.xy,normalize(V.xy+1e-5)))*
            max(1.-smoothstep(far*.52,far*.62,distance(eye.xyz,p)),1.-smoothstep(wide*.85,wide,length(d-V*up)));
    }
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
/** What of it a mist sends to the eye. The stored light is smeared over a
 * metre, so taken as it is every bank would shine by itself. Far from a lamp
 * it stays dark; right beside one it does not run away. */
vec3 hangs(vec3 p){
    vec3 g=glow(p);
    float l=dot(g,vec3(.3,.5,.2));
    return g*(.16+.84*smoothstep(.02,.4,l))*.5/(1.+1.3*l);
}
const vec3 NIGHT=vec3(.0065,.0098,.0145);
`;

// The lamps nearest the walker, and pictures of what each of them can see: the
// distance to the city on the six sides of a cube. See renderer.js, "shadows".
const lamplight = `
#define SLOTS 6
#ifndef NONE
#define NONE
uniform int none; // always 0. A loop up to 6+none is not written out six times over, so drivers build the program much sooner
#endif
uniform highp sampler2DArrayShadow shades;
uniform vec4 lampAt[SLOTS]; // w: how far it reaches, 0 for an empty slot
uniform vec3 lampHue[SLOTS];
/** Whether a lamp reaches a spot v metres away from it, or what share of the
    four nearest points in its picture. */
float reaches(int slot,vec3 v,float bias){
    vec3 a=abs(v);
    float d,side;
    vec2 q;
    if(a.x>=a.y&&a.x>=a.z){d=a.x;side=v.x>0.?0.:1.;q=vec2(v.x>0.?-v.z:v.z,-v.y);}
    else if(a.y>=a.z){d=a.y;side=v.y>0.?2.:3.;q=vec2(v.x,v.y>0.?v.z:-v.z);}
    else{d=a.z;side=v.z>0.?4.:5.;q=vec2(v.z>0.?v.x:-v.x,-v.y);}
    if(d<.45)return 1.;
    return texture(shades,vec4(q/d*.5+.5,float(slot)*6.+side,1.0002-.42008/(d-bias)));
}
/** Light from a lamp v metres away on a surface, as the bake reckons it. */
float falls(vec3 v,vec3 n,float reach){
    float d2=dot(v,v),fade=max(0.,1.-d2/(reach*reach));
    return max(0.,-dot(n,v))*inversesqrt(d2+.001)*fade*fade/(d2+.12);
}
// The nearest lamps are the key lights of the scene: they give this much more
// than the bake says, and only where nothing stands in their way.
const float KEY=.8;
/** Lifts a point off its surface by about one point of a lamp's picture. */
vec3 lift(vec3 p,vec3 n,vec3 lamp){return p+n*(.012+.005*distance(p,lamp));}
vec2 around_(int i,float n,float turn){
    float a=float(i)*2.39996+turn;
    return sqrt((float(i)+.5)/n)*vec2(cos(a),sin(a));
}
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
layout(location=3) out float gLight;
void main(){
    // Hatched the way an architect draws whatever the section cuts through.
    float at=(p.x+p.y)*1.55,wide=max(fwidth(at),.001);
    float line=smoothstep(.07+wide,.07,abs(fract(at)-.5))*clamp(.6/wide-.4,0.,1.);
    pixel=vec4(vec3(.0052,.0053,.0045)+vec3(.0078,.0076,.006)*line,1.);
    gAlbedo=vec4(.06,.06,.06,1.);
    gNormal=vec4(.5,.5,1.,0.);
    gLight=1.;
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
/** How high a house that stepped aside still stands. With the lens right behind
    the player its walls would fill the picture, so there they go altogether. */
float stub(){return eye.w>0.?${CUT}:mix(.08,${CUT},smoothstep(1.75,1.95,hero.w));}
void main(){
#ifdef HOLES
    if(vKind.x==16&&texture(maps,vec3(vUv,16.)).a<.4)discard;
    vec3 p=locate(gl_FragCoord.xy*size.zw*2.-1.,gl_FragCoord.z);
    float gone=max(motion.w,veil(p));
    if(p.z>hero.z+stub())gone=max(gone,vAway);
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
uniform mat4 mirrored;    // the camera that image was taken for
layout(location=0) out vec4 pixel;
layout(location=1) out vec4 gAlbedo;
layout(location=2) out vec4 gNormal;
layout(location=3) out float gLight; // how bright the lamps make it
${view}
${dither}
#ifndef LITE
${lamplight}
/** The baked light knows every post and barrel, but only to the width of a hand
    or two. Near the walker the true edge of a shadow takes its place: out goes
    a blurred shadow like the stored one, in comes the sharp one. */
vec3 crisp(vec3 E){
    vec3 n=normalize(vNormal),dx=dFdx(vWorld),dy=dFdy(vWorld);
    vec2 cells=vec2(textureSize(lightmap,0)),ux=dFdx(vLight)*cells,uy=dFdy(vLight)*cells;
    float cell=clamp((length(dx)+length(dy))/max(1e-5,length(ux)+length(uy)),.03,.6);
    vec3 t=normalize(abs(n.z)<.7?vec3(n.y,-n.x,0.):vec3(0.,n.z,-n.y)),b=cross(n,t),change=vec3(0.);
    float turn=grain()*6.2832,least=.03*dot(E,vec3(.33))+.0006;
    for(int k=0;k<SLOTS+none;k++){
        vec3 at=lampAt[k].xyz;
        float R=lampAt[k].w;
        if(R<=0.)continue;
        vec3 D=lampHue[k]*falls(vWorld-at,n,R);
        if(dot(D,vec3(.33))<least)continue;
        vec3 v=lift(vWorld,n,at)-at;
        float hard=0.,soft=0.,wide=cell*.75+.05,fine=.006+.0032*length(v),near=reaches(k,v,.02);
        for(int i=3;i<7+none;i++){vec2 o=around_(i,7.,turn)*wide;soft+=reaches(k,v+t*o.x+b*o.y,.02);}
        // Most places are nowhere near the edge of a shadow.
        if(abs(soft-2.)>1.99&&abs(soft*.25-near)<.01){change+=D*KEY*near;continue;}
        for(int i=0;i<3+none;i++){vec2 o=around_(i,7.,turn)*wide;soft+=reaches(k,v+t*o.x+b*o.y,.02);}
        for(int i=0;i<4+none;i++){vec2 o=around_(i,4.,turn)*fine;hard+=reaches(k,v+t*o.x+b*o.y,.02);}
        change+=D*((1.+KEY)*hard*.25-soft/7.);
    }
    return max(E*.1,E+change);
}
#endif
float stored(vec3 E){return log2(1.+dot(E,vec3(.25,.6,.15))*64.)/10.2;}
struct Spot{
    vec3 albedo,n,N,T,B;
    float rough,metal,cavity,lit,wet,sheen;
};
vec3 irradiance(){
    vec3 E=(exp2(texture(lightmap,vLight).rgb*10.2)-1.)*.015625;
#ifndef LITE
    E=crisp(E);
#endif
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
//@mark head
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
    //@mark place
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
    //@mark relief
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
    //@mark dress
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
        vec4 seat=mirrored*vec4(vWorld,1.);
        vec2 uv=seat.xy/seat.w*.5+.5;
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
    gLight=stored(E);
}`;

// Facades. One face carries any number of bays. Each has reveals, sashes, a
// blind or drapes, and a furnished room worked out by ray against the box.
const windowFragment = `
${lighting}
//@mark head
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
    //@mark place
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
        //@mark wall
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
            //@mark glass
            color=mix(glass,joiner,frame);
            albedo=mix(vec3(.01),wood,frame);
            rough=mix(.08,.6,frame);
        }
    }
    pixel=vec4(color,1.);
    gAlbedo=vec4(sqrt(albedo),rough);
    gNormal=vec4(s.n*.5+.5,0.);
    gLight=stored(E);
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
uniform mat4 mirrored; // the camera the image was taken for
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
        vec4 seat=mirrored*vec4(p,1.);
        vec2 mine=seat.xy/seat.w*.5+.5;
        // Lamps smear towards the viewer on moving water.
        seen=vec3(0.);
        float total=0.;
        for(int i=-2;i<=2;i++){
            float w=1.-.16*abs(float(i));
            vec2 at=mine+bend*vec2(.075,.2)*reach+vec2(0.,float(i)*.011*reach);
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
layout(location=4) in vec3 rest;  // seed, and the room behind and before it
out vec3 p,normal;
out vec2 q;
flat out vec4 paint;
flat out float wide;
${view}
${breeze}
vec3 place(vec2 q){
    float t=sideX.w,u=mix(span.x,span.y,q.x),seed=rest.x;
    // A line swings. A rod on a wall does not.
    vec3 top=wireB.w>0.?hang(wireA.xyz,wireB.xyz,wireA.w,u,t,seed):mix(wireA.xyz,wireB.xyz,u);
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
    // What the wind presses against a wall comes to rest before it.
    float blow=light*span.z*(swing*.55+wave)+fold+wave*.35,most=max(.02,(blow>0.?rest.y:rest.z)-.03);
    r+=side*sign(blow)*most*(1.-exp(-abs(blow)/most));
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

// What one lamp lights of the mist between the lens and the wall behind it,
// worked out in one go. The nearest lamps have beams with shadows instead.
const haloVertex = `
precision highp sampler3D;
layout(location=0) in vec4 place; // w: how far it shows
layout(location=1) in vec3 hue;
uniform sampler2D depths;
uniform sampler3D noises;
flat out vec4 lamp;
flat out vec3 tone;
${view}
void main(){
    vec2 q=vec2(gl_VertexID%2,gl_VertexID/2)*2.-1.;
    vec3 o=place.xyz-eye.xyz,V=normalize(o);
    float d=length(o),R=min(place.w,d*.8);
    // How much of the lamp itself is in sight.
    vec4 c=clip*vec4(place.xyz,1.);
    float seen=0.;
    if(c.w>.1){
        vec2 at=c.xy/c.w,px=vec2(.10/(ahead.w*size.x),.10/(ahead.w*size.y))/c.w*2.;
        for(int i=0;i<5;i++){
            vec2 s=at+vec2(i==1?1.:i==2?-1.:0.,i==3?1.:i==4?-1.:0.)*px;
            float n=textureLod(depths,s*.5+.5,0.).r*2.-1.,far=.09/max(1.0004-n,1e-6);
            seen+=smoothstep(c.w-1.1,c.w-.5,far)*.2;
        }
    }
    float bank=textureLod(noises,place.xyz*vec3(.034,.034,.085)+vec3(sideX.w*.0052,-sideX.w*.0034,-sideX.w*.006),0.).a;
    lamp=vec4(place.xyz,R);
    tone=hue/(1.+.06*dot(hue,vec3(.3,.5,.2)))*seen*mix(.5,1.6,smoothstep(.3,.7,bank))*exp(-d*.016)*smoothstep(2.,9.,d);
    vec3 side=normalize(cross(V,vec3(0.,0.,1.))),up=cross(side,V);
    vec3 p=place.xyz+(side*q.x+up*q.y)*R/sqrt(1.-R*R/(d*d));
    gl_Position=max(tone.r,max(tone.g,tone.b))<1e-4?vec4(2.,2.,2.,1.):clip*vec4(p,1.);
}`;
const haloFragment = `
flat in vec4 lamp;
flat in vec3 tone;
uniform sampler2D depths;
uniform float strength;
out vec4 pixel;
${view}
void main(){
    vec2 at=gl_FragCoord.xy*size.zw;
    vec3 end=locate(at*2.-1.,textureLod(depths,at,0.).r)-eye.xyz,o=lamp.xyz-eye.xyz;
    float far=min(length(end),200.);
    vec3 dir=normalize(end);
    float b=dot(o,dir),h2=max(0.,dot(o,o)-b*b),k=1.-h2/(lamp.w*lamp.w);
    if(k<=0.)discard;
    float h=sqrt(h2+.06);
    pixel=vec4(tone*strength*k*k*(atan((far-b)/h)+atan(b/h))/h,0.);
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
${dither}
${lamplight}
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
    // A lamp without a beam tells which picture is its own, and how far to trust it.
    if(vHue.w<-.5&&vAim.x>.5&&ndl>0.){
        int slot=int(vAim.x)-1;
        float open=0.,turn=grain()*6.2832,fine=.006+.004*sqrt(d2);
        vec3 t=normalize(cross(L,vec3(.31,.17,.93))),b=cross(L,t),v=lift(p,n,vPlace.xyz)-vPlace.xyz;
        for(int i=0;i<5;i++){vec2 o=around_(i,5.,turn)*fine;open+=reaches(slot,v+t*o.x+b*o.y,.03);}
        E*=mix(1.,open*.2,vAim.y);
    }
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
// How the walker stirs the mist: a map of the 20 metres round her that wraps at
// its edges. xy: speed of the air, z: how far it is thinned, w: how it is heaped.
const wakeFragment = `
in vec2 uv;
uniform highp sampler3D noises;
uniform sampler2D was;
uniform vec4 who;    // where she stands. w: seconds passed
uniform vec4 pace;   // her speed. z: time
out vec4 pixel;
const float WIDE=20.,CELL=1./160.;
void main(){
    // Every texel stands for the spot nearest to her that wraps onto it.
    vec2 rel=uv*WIDE-who.xy;
    rel-=WIDE*round(rel/WIDE);
    float dt=who.w;
    vec4 c=texture(was,uv-texture(was,uv).xy*dt/WIDE);
    vec4 near=texture(was,uv+vec2(CELL,0.))+texture(was,uv-vec2(CELL,0.))+texture(was,uv+vec2(0.,CELL))+texture(was,uv-vec2(0.,CELL));
    c=mix(c,near*.25,min(.5,dt*2.4));
    // Stirred air goes on curling while it comes to rest, and the gap closes.
    float turn=(texture(noises,vec3((who.xy+rel)*.16,pace.z*.05)).r-.5)*11.;
    c.xy=(c.xy+vec2(-c.y,c.x)*turn*dt)*exp(-dt*.9);
    c.z*=exp(-dt*.4);
    c.w*=exp(-dt*.75);
    float r=length(rel),go=length(pace.xy),brisk=min(1.,go/2.4);
    vec2 way=go>.02?pace.xy/go:vec2(0.),away=rel/max(r,.02);
    float body=exp(-r*r/.36),reach=exp(-r*r/1.3),grip=1.-exp(-dt*8.);
    float across=dot(away,vec2(-way.y,way.x)),ahead=dot(away,way);
    // Skirts drag some along, push some aside and leave a curl on either side.
    c.xy+=grip*go*(way*body*.7+away*reach*(.35+.3*max(0.,ahead))+vec2(-away.y,away.x)*across*reach*.5);
    c.xy*=min(1.,3.5/max(length(c.xy),.01));
    c.z=max(c.z,body*mix(.6,.97,brisk));
    float rim=(r-1.05)/.34;
    c.w=max(c.w,exp(-rim*rim)*brisk*(.55+.45*ahead));
    pixel=c*(1.-smoothstep(8.,9.6,max(abs(rel.x),abs(rel.y))));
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
uniform sampler2D wake;  // see wakeFragment
uniform vec4 stirrer;    // the walker. w: 1 when she is there
uniform vec4 body;       // where the walker stands. w: 1 when she is there
uniform float shafts;
uniform int steps;       // samples in the light of each lamp
out vec4 pixel;
${view}
${dither}
${airlight}
${lamplight}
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
    vec4 stir=vec4(0.);
    vec3 off=p-stirrer.xyz;
    if(max(abs(off.x),abs(off.y))<9.6&&off.z>-1.&&off.z<2.7)
        stir=texture(wake,p.xy/20.)*stirrer.w*(1.-smoothstep(1.,2.7,off.z))*smoothstep(-1.,-.3,off.z);
    p.xy-=stir.xy*.6;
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
    if(stir.z+stir.w>.01){
        float torn=texture(noises,vec3(p.xy*.31-stir.xy*.12,p.z*.4+t*.03)).b;
        d*=(1.-smoothstep(0.,1.,stir.z*(.7+.75*torn)))*(1.+1.5*stir.w*torn);
    }
    return vec2(d,smoothstep(0.,top+.3,h));
}
/** How much of the light from v metres away the walker lets by. */
float passes(vec3 p,vec3 v){
    vec2 to=body.xy-p.xy,run=-v.xy;
    float k=clamp(dot(to,run)/max(dot(run,run),1e-4),0.,1.),h=p.z-v.z*k-body.z;
    float wide=mix(.36,.17,smoothstep(.1,1.15,h));
    return 1.-body.w*(1.-smoothstep(wide*.75,wide*1.2,length(to-run*k)))*smoothstep(-.05,.05,h)*smoothstep(1.76,1.62,h);
}
/** Lamplight hanging in the air, with the shadows of whatever is in its way.
    Samples crowd round the point of the ray nearest to the lamp. */
vec3 rays(vec3 start,vec3 dir,float t0,float t1,float far,float jitter,float left,float t){
    vec3 sum=vec3(0.);
    for(int k=0;k<SLOTS;k++){
        float R=lampAt[k].w*1.15;
        if(R<=0.)continue;
        vec3 o=lampAt[k].xyz-start;
        float b=dot(o,dir),off=max(0.,dot(o,o)-b*b);
        if(off>=R*R)continue;
        float e=sqrt(R*R-off),a0=max(t0,b-e),a1=min(t1,b+e);
        if(a1<=a0)continue;
        float H=sqrt(off+.5),u0=atan((a0-b)/H),u1=atan((a1-b)/H),j=fract(jitter+float(k)*.618),got=0.;
        for(int i=0;i<steps;i++){
            float s=b+H*tan(mix(u0,u1,(float(i)+j)/float(steps)));
            vec3 p=start+dir*s,v=p-lampAt[k].xyz;
            float d=length(v)+1e-3,edge=1.-d/R;
            if(edge<=0.)continue;
            float open=reaches(k,v,.06);
            if(open<=0.)continue;
            // Smoke hangs in the beam, and every bank of mist catches it.
            float smoke=texture(noises,p*vec3(.075,.075,.11)-vec3(t*.004,0.,t*.009)).a;
            float thick=.14+.5*smoothstep(.32,.72,smoke)+5.*mist(p,t).x;
            // Vapour sends most of the light on, so a lamp ahead blazes.
            float c=-dot(v,dir)/d,phase=.84/pow(1.16-.8*c,1.5);
            // The hood of a lamp keeps its light off the sky.
            float hood=mix(.25,1.,smoothstep(.45,-.3,v.z/d));
            got+=edge*edge*thick*phase*hood*passes(p,v)*pow(left,s/far);
        }
        sum+=lampHue[k]*got*(u1-u0)/(H*float(steps));
    }
    return sum;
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
                vec3 lit=hangs(p+vec3(0.,0.,.25))*(.3+.95*d.y)+vec3(.0040,.0066,.0078)*(.4+.8*d.y);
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
            vec3 s_=hangs(p)*.9+vec3(.0040,.0064,.0078);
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
        if(shafts>0.)light+=shafts*rays(start,dir,t0,t1,far,jitter,max(through,.02),t);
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
uniform sampler2D source,air,depths,still;
uniform vec4 body; // the walker. w: 1 when she is there
uniform float feather; // 1: soften her outline
out vec4 pixel;
${view}
float reach(float d){float n=d*2.-1.;return eye.w>0.?(n+1.)*210.:.09/max(1.0004-n,1e-6);}
/** Whether the walker is what a pixel shows. */
bool her(ivec2 at,float deep){
    float d=texelFetch(depths,at,0).r;
    return d<texelFetch(still,at,0).r&&abs(reach(d)-deep)<1.3;
}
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
    ivec2 at=ivec2(gl_FragCoord.xy);
    vec3 c=texelFetch(source,at,0).rgb*a.a+a.rgb;
    // Skin leaves its mark in the fourth number of whatever moves. The film reads it.
    float skin=texelFetch(depths,at,0).r<texelFetch(still,at,0).r?clamp(1.-texelFetch(source,at,0).a,0.,1.)*a.a:0.;
    vec3 ray=ahead.xyz+sideX.xyz*(uv.x*2.-1.)+sideY.xyz*(uv.y*2.-1.),mid=body.xyz+vec3(0.,0.,.95);
    float deep=dot(mid-eye.xyz,ahead.xyz);
    vec3 q=eye.xyz+ray*deep;
    if(eye.w<=0.&&body.w>0.&&deep>.3&&distance(q,mid)<1.4){
        // The city is smoothed over many frames, she is drawn in one. Her
        // outline is feathered here, or she would look cut out with scissors.
        float px=ahead.w*deep,spread=clamp(.0045/px,.75,1.5);
        vec4 hers=vec4(0.),rest=vec4(0.);
        float bare=0.;
        bool own_=her(at,deep);
        int about=feather>0.?2:0; // without it she keeps every pixel as it was drawn
        for(int i=-about;i<=about;i++)for(int j=-about;j<=about;j++){
            ivec2 k=at+ivec2(i,j);
            vec4 s=texelFetch(source,k,0),t=vec4(min(s.rgb,vec3(8.)),1.)*exp(-.5*float(i*i+j*j)/(spread*spread));
            if(her(k,deep)){hers+=t;bare+=clamp(1.-s.a,0.,1.)*t.w;}else rest+=t;
        }
        float cover=hers.w/(hers.w+rest.w);
        if(cover>0.){
            // Loose hair and gold thread are finer than a pixel; half of the
            // smoothing goes to them.
            vec3 front=hers.rgb/hers.w;
            if(own_){
                // A dark speck between lighter ones is a hair that fell
                // between two samples.
                vec3 one=min(texelFetch(source,at,0).rgb,vec3(8.)),others=(hers.rgb-one)/max(hers.w-1.,.01);
                float speck=smoothstep(.75,.45,dot(one,vec3(1.))/max(dot(others,vec3(1.)),1e-4));
                front=mix(mix(one,front,.5),others,speck*.85*step(1.5,hers.w));
            }
            // Haze between the lens and the walker would turn her black to grey,
            // so most of it is held back. Mist still laps at her hem.
            float hold=.25+.5*smoothstep(.1,1.,q.z-body.z);
            front=front*mix(a.a,1.,hold)+a.rgb*(1.-hold);
            // Light from behind creeps a little way round the edge.
            vec4 wrap=vec4(0.);
            float wide=clamp(.045/px,4.,18.);
            for(int i=0;i<10;i++){
                float r=sqrt((float(i)+.5)/10.)*wide,t=float(i)*2.39996;
                ivec2 k=at+ivec2(r*vec2(cos(t),sin(t)));
                if(!her(k,deep))wrap+=vec4(min(texelFetch(source,k,0).rgb*a.a+a.rgb,vec3(2.)),1.);
            }
            front+=wrap.rgb*.1*(wrap.w*.1)*.55*feather;
            vec3 back=own_&&rest.w>0.?rest.rgb/rest.w*a.a+a.rgb:c;
            c=mix(back,front,cover);
            skin=bare/hers.w*cover;
        }
    }
    pixel=vec4(min(c,vec3(60.)),1.-skin);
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
// Bright lamps smear sideways in an old wide lens. Two passes, the second one
// with long strides.
const streakFragment = `
in vec2 uv;
uniform sampler2D source;
uniform float stride,least;
out vec4 pixel;
void main(){
    vec3 sum=vec3(0.);
    float all=0.;
    for(int i=-6;i<=6;i++){
        float w=exp(-abs(float(i))*.36);
        vec3 c=textureLod(source,uv+vec2(stride*float(i),0.),0.).rgb;
        float v=max(c.r,max(c.g,c.b));
        sum+=c*(max(0.,v-least)/max(v,1e-4))*w;
        all+=w;
    }
    pixel=vec4(sum/all,1.);
}`;
const gradeFragment = `
in vec2 uv;
uniform sampler2D source,bloom,streaks;
uniform float exposure,glowing,noir,flare;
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
    c=mix(c,b*.23,.035)+b*.006;
    // Light that went through the film came back off its base as a red rim.
    c+=vec3(1.,.27,.07)*max(0.,dot(b,vec3(.3,.5,.2))-.5)*.02*flare;
    vec3 streak=texture(streaks,uv).rgb;
    c+=mix(streak,vec3(dot(streak,vec3(.33)))*vec3(.8,.95,1.15),.35)*.16*flare;
    c*=exposure*(1.-.95*r);
    vec3 own=c*vec3(.98,1.,1.14); // skin under yellow lamps still looks like skin
    float skin=1.-texture(source,uv).a;
    float v=dot(c,vec3(.25,.6,.15));
    // What no lamp reaches falls away into black.
    float deep=mix(1.,mix(.5,1.,smoothstep(0.,.1,v)),noir*1.6);
    c*=deep;own*=mix(1.,deep,.6);v*=deep;
    // Silver-rich shadows drained of colour, lamplight left alone.
    float dark=1.-smoothstep(0.,.22,v);
    c=mix(c,v*vec3(.72,1.06,.98),dark*.5);
    float gold=smoothstep(.72,.88,(c.r-c.b)/(c.r+c.b+1e-4))*smoothstep(.03,.2,v);
    // Tungsten on old stock: yellow leaning to green, reds kept.
    float warm=clamp((c.r-c.b)/(c.r+c.b+1e-4),0.,1.)*clamp(c.g/(c.r+1e-4)*1.9-.35,0.,1.);
    c=mix(c,vec3(dot(c,vec3(.5,.42,.08)))*vec3(1.02,.93,.52),warm*(.42-.3*gold));
    // Noir: silver, except for what is truly red and a little of the lamplight.
    float grey=dot(c,vec3(.32,.55,.13)),most=max(c.g,c.b);
    float keep=max(smoothstep(.45,.78,(c.r-most)/(c.r+1e-4)),max(.8*gold,.45*warm*smoothstep(.12,.8,grey)));
    c=mix(c,grey*vec3(.985,1.,1.02),noir*.92*(1.-keep));
    // Skin keeps most of its own colour, and holds it under a strong lamp.
    if(skin>0.)c=mix(c,own/(1.+1.3*dot(own,vec3(.32,.55,.13))),.52*skin);
    c=max(vec3(0.),(c-.0016)*1.06);
    // Clipped lamps keep some of their colour instead of burning to white.
    float top=max(c.r,max(c.g,c.b));
    c=mix(film(c),film(vec3(top))*pow(c/max(top,1e-4),vec3(.8)),.65*smoothstep(.45,1.6,top));
    c=pow(c,vec3(.4545));
    // Printed on hard paper.
    c=mix(c,c*c*(3.-2.*c),noir*.4);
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

const maskFragment = `
void main(){}`;
// Every lamp near her has a picture of her, taken from where it hangs. What the
// camera sees is held against those pictures and against the lamp's view of the
// city, so her shadow is as long as the light is low, and climbs walls.
const shadeVertex = `
uniform vec4 stand;
${view}
void main(){
    int i=gl_VertexID;
    vec3 c=vec3[14](vec3(-1,1,1),vec3(1,1,1),vec3(-1,-1,1),vec3(1,-1,1),vec3(1,-1,-1),vec3(1,1,1),vec3(1,1,-1),vec3(-1,1,1),vec3(-1,1,-1),vec3(-1,-1,1),vec3(-1,-1,-1),vec3(1,-1,-1),vec3(-1,1,-1),vec3(1,1,-1))[i];
    gl_Position=clip*vec4(stand.xyz+vec3(0.,0.,1.)+c*vec3(11.,11.,5.),1.);
}`;
const portrait = `
#define TILES 4
uniform highp sampler2DArrayShadow poses;
uniform mat4 poser[TILES];
/** How much of a lamp's light she keeps from a point. */
float blocked(int tile,vec3 p,float soft,float bias,float turn){
    vec4 q=poser[tile]*vec4(p,1.);
    if(q.w<=.05)return 0.;
    vec2 uv=q.xy/q.w*.5+.5;
    if(uv!=clamp(uv,-.05,1.05))return 0.;
    float near=.5*(q.w-q.z),ref=1.-near/max(near,q.w-bias),open=0.;
    for(int i=0;i<10;i++)open+=texture(poses,vec4(uv+around_(i,10.,turn)*soft,float(tile),ref));
    return 1.-open*.1;
}
`;
const shadeFragment = `
uniform sampler2D depths,normals,lights;
uniform vec4 stand;
uniform vec2 ring;        // height of the floor, strength
uniform vec4 casters[4];  // a lamp. w: how far it reaches, 0 for none
uniform vec4 castHue[4];  // w: its slot, plus how far to trust that, plus 8 when the bake does not know it
out vec4 pixel;
${view}
${dither}
${lamplight}
${portrait}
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
    float off=length(rel.xy);
    if(off<11.){
        float turn=grain()*6.2832,lost=0.,E=(exp2(texelFetch(lights,at,0).r*10.2)-1.)*.015625;
        for(int i=0;i<TILES;i++){
            if(casters[i].w<=0.)continue;
            vec3 v=p-casters[i].xyz;
            float D=dot(castHue[i].rgb,vec3(.25,.6,.15))*falls(v,n,casters[i].w);
            if(D<=0.)continue;
            bool loose=castHue[i].w>=8.;
            float code=castHue[i].w-(loose?8.:0.),trust=fract(code);
            if(!loose&&D<E*.02)continue;
            // The farther behind her, the softer the edge.
            float past=max(0.,length(v)-distance(casters[i].xyz,stand.xyz+vec3(0.,0.,1.)));
            float dark=blocked(i,lift(p,n,casters[i].xyz),.0025+.007*past,.02,turn);
            if(dark<=0.&&!loose)continue;
            D*=trust*reaches(int(code),lift(p,n,casters[i].xyz)-casters[i].xyz,.03);
            if(loose)E+=D;
            else D*=1.+KEY;
            lost+=D*dark;
        }
        keep-=min(.94,1.2*lost/max(E,1e-4))*(1.-smoothstep(7.,11.,off));
        // Feet press the light out from under them, wherever it comes from.
        float touch=exp(-dot(rel.xy,rel.xy)*9.)*smoothstep(.5,.0,abs(rel.z))*max(0.,n.z)*.55;
        keep*=1.-touch;
    }
    if(mark<=0.&&keep>=1.)discard;
    pixel=vec4(vec3(1.,.88,.58)*mark*ring.y,1.-keep*(1.-mark*.6));
}`;
