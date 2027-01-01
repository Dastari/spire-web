// Everything that lies on or in the skin, drawn into the texture space of her
// body: heights become slopes, and pigment, blood, oil, water, mud and soot
// become state. Marks are placed in the space of the undeformed body from a
// seed, so they stay put on the skin while she moves and at every distance.
import { climate } from "./climate.js";
import { ENGRAVED } from "./ageing.js";
import { LIP_POINTS, MOUTH } from "./sculpt.js";
import { HANDS, handJoints } from "./hands.js";
import { settings, program, ready, made, bind, texture, target, SCREEN, screen } from "./gl.js";
import { traceFlows } from "./flow.js";
import { REGIONS, FRECKLED, FRECKLE_REGIONS } from "./regions.js";
export const NOISE = `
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

export const TILE_METRES = 0.02, HIDE_METRES = 0.036;
/** The pictures that came with her body, one after the other onto the card. Before any program is built: afterwards they would have to wait for it. */
export async function skinPictures(gl, body) {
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
export const skinPrograms = (who) => [...PARTS, ...PAINTS].map((k) => [VERTEX, skinText(rare(who), k)]);
export async function createBake(gl, body, fine, pictures, who = {}) {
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
