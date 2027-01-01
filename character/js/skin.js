// The skin material. Colour and scattering are read from one table by how much
// melanin and blood there is. Light enters, travels sideways, takes the colour
// on its way out. Oil, water, mud and soot are layers over that.
import { BLUSHED, REGIONS, BROWS } from "./regions.js";
import { LAMPS } from "./light.js";
import { FEET } from "./feet.js";
export const VIEW = `
layout(std140) uniform View {
    mat4 clip; vec4 eye; vec4 ahead; vec4 sideX; vec4 sideY; vec4 size; vec4 focus; vec4 hero;
};
vec3 toward(vec3 p){return normalize(eye.xyz-p);}
`;
/** Skinning through a small picture of bone matrices. */
export const BONES = `
layout(location=0) in vec3 position; layout(location=1) in vec3 direction; layout(location=2) in vec2 at;
layout(location=3) in uvec4 bone; layout(location=4) in vec4 weight; layout(location=5) in vec3 rest; layout(location=6) in vec3 restN;
uniform highp sampler2D rig;
void skinned(vec3 q,vec3 d,out vec3 p,out vec3 n){
    vec4 r0=vec4(0.),r1=vec4(0.),r2=vec4(0.);
    for(int i=0;i<4;i++){float w=weight[i];if(w<=0.)continue;int b=int(bone[i]);r0+=w*texelFetch(rig,ivec2(0,b),0);r1+=w*texelFetch(rig,ivec2(1,b),0);r2+=w*texelFetch(rig,ivec2(2,b),0);}
    vec4 v=vec4(q,1.); p=vec3(dot(r0,v),dot(r1,v),dot(r2,v)); n=vec3(dot(r0.xyz,d),dot(r1.xyz,d),dot(r2.xyz,d));
}
`;
export const OUTPUTS = `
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
export const skinVertex = VIEW + BONES + REGIONS + BLUSHED + `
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
export const skinFragment = "#define SKIN\n" + VIEW + OUTPUTS + LAMPS + BROWS + FEET + `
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
export const finish = `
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
export function fan(n) {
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
export function wrapTable() {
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
export function splitTable(S = 48) {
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
