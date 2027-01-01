"use strict";
// The pictures of the marks. The graphics card makes them once, a few a frame,
// so nothing has to be fetched. One tile covers a mark from edge to edge.
//   r height, 1 for the full depth of the mark, below the wall negative
//   g how far fresh material shows   b dust, soot, or how paint has gone
//   a above 0: lead and scorch, below 0: a crack
// `size` is half the width in metres, `deep` metres for r = 1, `lip` how far r goes above the wall.
const SCARS = {
  stone: { row: 0, size: 0.082, deep: 0.017, lip: 0 },
  brick: { row: 1, size: 0.09, deep: 0.022, lip: 0 },
  plaster: { row: 2, size: 0.15, deep: 0.013, lip: 0.05 },
  wood: { row: 3, size: 0.085, deep: 0.019, lip: 0.35, grain: true },
  woodout: { row: 4, size: 0.11, deep: 0.022, lip: 0.7, grain: true },
  iron: { row: 5, size: 0.055, deep: 0.005, lip: 0.45 },
  tin: { row: 6, size: 0.075, deep: 0.017, lip: 0.05 },
  brass: { row: 7, size: 0.045, deep: 0.005, lip: 0.4 },
  glass: { row: 8, size: 0.17, deep: 0.003, lip: 0 },
  cloth: { row: 9, size: 0.045, deep: 0.007, lip: 0.4, grain: true },
  enamel: { row: 10, size: 0.075, deep: 0.007, lip: 0.05 },
  paper: { row: 11, size: 0.07, deep: 0.005, lip: 0.5 },
  stonegroove: { row: 12, size: 0.13, deep: 0.013, lip: 0, along: true },
  irongroove: { row: 13, size: 0.12, deep: 0.004, lip: 0.5, along: true },
  woodgroove: { row: 14, size: 0.13, deep: 0.013, lip: 0.4, grain: true },
  painted: { row: 15, size: 0.075, deep: 0.007, lip: 0.2 },
};
const SCAR_ROWS = 16, SCAR_KINDS = 3; // pictures of each

const scarMaker = `
in vec2 uv;
uniform float seed;
uniform int none; // always 0: a loop up to 5+none is not written out five times, and the program is built in a third of the time
out vec4 pixel;
float h1(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec2 h2(vec2 p){return vec2(h1(p),h1(p+31.7));}
float vn(vec2 p){vec2 i=floor(p),f=fract(p),u=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(h1(i),h1(i+vec2(1,0)),u.x),mix(h1(i+vec2(0,1)),h1(i+1.),u.x),u.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<5+none;i++){s+=a*vn(p);p=mat2(1.6,1.2,-1.2,1.6)*p+7.3;a*=.5;}return s;}
/** Broken ground: flat facets that meet in edges. x height, y how near an edge. */
vec2 facets(vec2 p){
    vec2 i=floor(p),f=fract(p);float a=9.,b=9.;vec2 at=vec2(0),id=vec2(0);
    for(int y=-1;y<2+none;y++)for(int x=-1;x<2+none;x++){vec2 o=vec2(x,y),c=o+h2(i+o)*.9-f;float d=dot(c,c);if(d<a){b=a;a=d;at=c;id=i+o;}else b=min(b,d);}
    return vec2(dot(at,h2(id+5.)-.5)*1.5+h1(id+9.)*.5-.25,sqrt(b)-sqrt(a));
}
/** Noise that runs round the middle without a seam. */
float turn(vec2 p,float k,float s){return fbm(normalize(p+1e-5)*k+s);}
/** Hairlines from \`from\` outwards. */
float hairs(vec2 p,float n,float from,float to,float wide){
    float r=length(p),best=0.;
    for(float i=0.;i<n;i++){
        float a=(i+.8*h1(vec2(i,seed)))/n*6.2832,end=mix(from,to,.25+.75*h1(vec2(i,seed+3.)));
        vec2 d=vec2(cos(a),sin(a)),q=vec2(dot(p,d),dot(p,vec2(-d.y,d.x)));
        q.y+=(vn(vec2(q.x*7.+i*9.,seed))-.5)*.16*q.x+(vn(vec2(q.x*31.+i*5.,seed+2.))-.5)*.022;
        float w=wide*(1.-smoothstep(from,end,q.x)*.75);
        best=max(best,smoothstep(w,w*.35,abs(q.y))*step(0.,q.x)*smoothstep(end,end*.86,r));
    }
    return best;
}
vec4 crater(vec2 p,float size,float rough,float cells,float lines){
    vec2 f=facets(p*cells+seed*7.),g=facets(p*cells*2.6+seed*3.),e=facets(p*cells*6.+seed);
    // The edge breaks along the facets, so it is made of straight pieces.
    float r=length(p),rc=size*(.72+.55*turn(p,.8,seed*3.1))+size*(.34*f.x+.13*g.x)*rough,d=clamp(1.-r/rc,0.,1.);
    float inside=smoothstep(rc+.004,rc-.012,r),fine=.6*f.x+.32*g.x+.12*e.x;
    float h=-inside*clamp(.2+.8*pow(d,.8)+rough*.42*fine*(1.-.6*d*d)+.06*(fbm(p*40.)-.5),.06,.93);
    // Shallow flakes beside it, on one side or two.
    float rl=rc*(1.+.75*smoothstep(.5,.72,turn(p,1.7,seed*5.7+4.)))+size*.2*g.x,fl=smoothstep(rl+.003,rl-.012,r)*(1.-inside);
    h-=fl*clamp(.1+.3*g.x+.1*f.x+.05*(fbm(p*34.)-.5),.03,.2);
    float pit=smoothstep(.078,.03,r+.02*(vn(p*30.)-.5));
    h=mix(h,-.96,pit*.8);
    float c=hairs(p,lines,rc*.9,.97,.0085)*(1.-inside);
    h-=c*.14;
    float ray=fbm(vec2(atan(p.y,p.x)*3.2+seed,r*1.6)),halo=exp(-pow(r/.44,2.))*(.35+1.1*ray)+.2*exp(-r*2.4)*fbm(p*5.+seed);
    halo*=smoothstep(1.,.72,r);
    return vec4(h,max(inside*clamp(.8+.5*fine,.5,1.),fl*(.45+.3*g.x)),halo,max(pit*.8,.55*smoothstep(size*.7,.05,r)*fbm(p*24.))-c);
}
/** Strands of wood along y: which one, and how far along it one is. */
vec4 splinters(vec2 p,float w,float len,float raise,float hole){
    float wander=(vn(vec2(p.y*3.,seed))-.5)*.05,x=p.x+wander,r=length(p*vec2(1.,.86)+.014*(vn(p*34.+seed)-.5));
    float n=30.,id=floor(x*n+.4*vn(vec2(p.y*5.,seed+8.))),k=h1(vec2(id,seed)),k2=h1(vec2(id,seed+4.)),mid=fract(x*n+.4*vn(vec2(p.y*5.,seed+8.)))-.5;
    float fall=exp(-pow(abs(x)/w,2.2)),L=len*(.18+.95*k)*fall,side=p.y>0.?1.:.72+.3*k2,a=abs(p.y)/max(L*side,.001);
    float fibre=fbm(vec2(x*88.,p.y*4.+seed*3.))+.35*vn(vec2(x*210.,p.y*9.)),tip=smoothstep(1.,.93-.1*k2,a+.1*(fibre-.6));
    float torn=tip*smoothstep(.02,.09,fall);
    float h=-torn*((.1+.34*k*fall+.16*(fibre-.5))*mix(1.,.35,clamp(a,0.,1.))+.07*(1.-4.*mid*mid)*-1.);
    // Some stay on at one end and stand up.
    float up=step(.6,k2)*smoothstep(.0,.25,fall)*(1.-torn),ramp=smoothstep(1.5,1.,a)*step(1.,a);
    h+=raise*(up*ramp*(.4+.6*k)*(1.-3.2*mid*mid)+.35*step(.72,h1(vec2(id,seed+7.)))*torn*smoothstep(.3,.95,a)*(1.-3.2*mid*mid));
    float split=abs(x+.012*(vn(vec2(p.y*11.,seed+1.))-.5)),line=smoothstep(.0085,.002,split)*smoothstep(.98,.5,abs(p.y)*(1.+.4*h1(vec2(seed,step(0.,p.y)))));
    h-=line*.35;
    float through=smoothstep(hole,hole*.8,r),crush=smoothstep(hole*2.3,hole,r);
    h=mix(h-crush*.22,-1.,through);
    return vec4(h,max(torn,up*ramp*.75),clamp(.5*fibre,0.,1.)*smoothstep(1.,.6,length(p)),max(through,crush*.42)-line*.6*(1.-torn));
}
vec4 groove(vec2 p,float w,float rough){
    // Along x: shallow where the bullet came, deepest past the middle, torn off at the end.
    vec2 f=facets(vec2(p.x*7.,p.y*15.)+seed*5.),g=facets(vec2(p.x*17.,p.y*30.)+seed*2.);
    float t=p.x*.5+.5+rough*.035*g.x,run=smoothstep(.2,.62,t)*smoothstep(.86,.8,t);
    float wide=w*(.22+.8*run)*(.8+.4*vn(vec2(p.x*4.,seed)))*step(.2,t)*step(t,.86)+rough*w*(.55*f.x+.3*g.x)*run;
    float y=p.y+.03*(vn(vec2(p.x*2.5,seed))-.5),s=abs(y)/max(wide,.002),in_=smoothstep(1.06,.94,s)*step(.002,wide);
    return vec4(-in_*run*clamp(1.-pow(min(s,1.),2.4)+rough*(.4*f.x+.22*g.x),.04,1.),in_*clamp(.55+run+rough*.4*f.x,0.,1.),run,s);
}
void main(){
    vec2 p=uv*2.-1.;
    float r=length(p),a=atan(p.y,p.x);
    vec4 o=vec4(0.);
    const int k=ROW; // one program for each kind: all of them in one took the driver a second
    if(k==0)o=crater(p,.33,1.,5.,5.);
    else if(k==1){o=crater(p,.36,1.3,4.4,3.);o.r-=o.g*.12*step(.62,vn(p*13.+seed))*vn(p*27.);}
    else if(k==2){
        // The coat comes off in one jagged piece and bares what carries it.
        float rc=.2+.44*turn(p,1.1,seed*2.3)+.12*(facets(p*3.4+seed).x),e=rc-r+.035*(fbm(p*15.+seed)-.5),off=smoothstep(-.004,.012,e);
        float lift=smoothstep(-.09,-.005,e)*(1.-off),hole=smoothstep(.055,.03,r+.02*(vn(p*40.)-.5)),cone=smoothstep(.17,.03,r);
        vec4 c=vec4(0.);float line=hairs(p,6.,rc*.8,.98,.0075)*(1.-off);
        float inner=.08*smoothstep(.12,.02,e)*step(.0,e);
        o=vec4(mix(lift*.05*vn(p*5.+seed),-.62+inner*2.-.1*(fbm(p*26.)-.5)-.34*cone,off)-line*.25,off,exp(-pow(r/.55,2.))*(.4+.9*fbm(vec2(a*3.+seed,r*2.)))*smoothstep(1.,.75,r),hole-line);
    }
    else if(k==3)o=splinters(p,.1,.62,.3,.062);
    else if(k==4)o=splinters(p,.17,.9,.75,.085);
    else if(k==5){
        // Thick iron: a small cup with a rolled lip, bare round it, lead thrown out in rays.
        float q=r*(1.+.16*(turn(p,2.,seed)-.5)),cup=1.-smoothstep(0.,.17,q),lip=exp(-pow((q-.2)/.036,2.)),bare=smoothstep(.02,-.03,q-.3-.3*(turn(p,3.4,seed*2.)-.42)-.12*(fbm(p*14.)-.5));
        float ray=pow(fbm(vec2(a*7.+seed*3.,r*1.3)),2.)*smoothstep(.75,.2,r);
        o=vec4(-cup*(.95-.25*cup)+lip*(.3+.25*turn(p,5.,seed))*smoothstep(1.,.2,r)-bare*.035,max(bare,min(1.,ray*1.9)),exp(-pow(r/.5,2.))*(.5+.8*fbm(p*6.+seed))*smoothstep(1.,.7,r),.8*smoothstep(.17,.02,r)*fbm(p*30.));
    }
    else if(k==6||k==15){
        // Sheet: it gives way in a wide dent, the paint cracks off, and the middle tears open.
        bool thin=k==6;
        float q=r*(1.+.2*(turn(p,1.4,seed)-.5)),dent=exp(-pow(q/(thin?.33:.25),2.)),hr=thin?.082+.03*(turn(p,3.,seed*4.)-.5):0.,hole=thin?smoothstep(hr+.006,hr-.006,r):0.;
        float petal=thin?exp(-pow((r-hr-.014)/.018,2.))*(.4+.6*step(.5,fract(a*.955+seed))):0.;
        vec2 f=facets(p*8.+seed);
        float edge=.2+.34*turn(p,2.6,seed*1.7)+.1*f.x,off=smoothstep(.012,-.012,r-edge)+smoothstep(.62,.7,h1(floor(p*9.+f.xx*2.+seed)))*smoothstep(edge+.16,edge+.05,r)*smoothstep(.1,.16,f.y);
        off=min(off,1.);
        float line=smoothstep(.035,.01,f.y)*smoothstep(edge+.3,edge+.02,r)*(1.-off)*.8;
        float cup=thin?0.:1.-smoothstep(0.,.1,r);
        o=vec4(mix(-dent*(thin?.62:.7)-petal*.16-off*(thin?.02:.05)-line*.03-cup*.3+(thin?0.:.14*exp(-pow((r-.125)/.025,2.))),-1.,hole),off,exp(-pow(r/.42,2.))*(.55+.7*fbm(p*7.+seed))*smoothstep(1.,.7,r),max(hole,.5*smoothstep(.24,.08,r)*fbm(p*21.+seed))-line);
    }
    else if(k==7){
        float q=r*(1.+.1*(turn(p,1.6,seed)-.5)),cup=1.-smoothstep(0.,.3,q),lip=exp(-pow((q-.33)/.055,2.));
        o=vec4(-cup*(1.-.2*cup)+lip*.3+.03*sin(q*70.)*exp(-pow((q-.42)/.1,2.)),smoothstep(.42,.3,q+.06*(fbm(p*12.)-.5)),.5*exp(-pow(r/.5,2.))*smoothstep(1.,.7,r)*fbm(p*8.+seed),.7*smoothstep(.16,.02,r)*fbm(p*28.));
    }
    else if(k==8){
        // Glass: rays from the hole, rings between them, and every piece leans its own way.
        float n=11.+floor(4.*h1(vec2(seed,1.))),best=9.,near=9.,w=0.,id=0.;
        for(float i=0.;i<15.;i++){if(i>=n)break;
            float b=(i+.62*h1(vec2(i,seed)))/n*6.2832,end=.45+.62*h1(vec2(i,seed+5.));vec2 d=vec2(cos(b),sin(b)),q=vec2(dot(p,d),dot(p,vec2(-d.y,d.x)));
            q.y+=(vn(vec2(q.x*5.+i*7.,seed))-.5)*.13*q.x;
            if(q.x>0.){float e=abs(q.y)+max(0.,r-end)*3.;if(e<best)best=e;}
            float da=mod(a-b+6.2832,6.2832);if(da<near){near=da;id=i;}
        }
        float ring=9.,band=0.;
        for(int i=0;i<4;i++){float R=(.13+.2*float(i))*(.85+.3*h1(vec2(id*3.+float(i),seed+2.)));if(r>R)band+=1.;if(h1(vec2(id,seed+float(i)*2.))>.3+.12*float(i))ring=min(ring,abs(r-R*(1.+.1*near)));}
        float crack=max(clamp(1.-best/.024,0.,1.),clamp(1.-ring/.022,0.,1.)*step(r,.86)),hole=smoothstep(.042,.03,r+.012*(vn(p*50.)-.5)),crush=smoothstep(.13,.045,r)*(.5+.7*fbm(p*36.+seed));
        o=vec4(-hole,h1(vec2(id,band+seed))*smoothstep(.95,.7,r),max(crush,0.),hole-crack*smoothstep(1.,.85,r));
    }
    else if(k==9){
        vec2 g=p*13.+vec2(vn(p*3.+seed),vn(p*3.-seed));
        float thread=.5+.5*sin(g.x*6.2832)*sin(g.y*6.2832),hr=.13+.09*turn(p,2.3,seed*2.),fray=hr+.17*pow(h1(vec2(floor(a*9.5+seed),seed)),3.),strand=smoothstep(.35,.1,abs(fract(a*9.5+seed)-.5));
        float hole=smoothstep(hr+.012,hr-.012,r)*(1.-strand*step(r,hr)*step(hr*.55,r)*step(.55,h1(vec2(floor(a*9.5+seed),seed+1.))));
        float fold=sin(a*7.+3.*turn(p,1.,seed))*smoothstep(.75,.2,r)*smoothstep(.1,.3,r);
        o=vec4(mix(.16*fold-.3*smoothstep(.4,.12,r)+.12*(thread-.5)*smoothstep(.8,.3,r)+.4*smoothstep(fray,hr,r)*strand,-1.,hole),smoothstep(fray+.03,hr,r),smoothstep(.55,.1,r)*fbm(p*6.),hole+.35*smoothstep(.3,.12,r));
    }
    else if(k==10){
        // Enamel leaves in shells: white ground, then bare steel.
        vec2 f=facets(p*4.+seed*3.);float rc=.2+.42*turn(p,1.5,seed*2.)+.09*f.x+.03*(fbm(p*18.)-.5),chip=smoothstep(.006,-.006,r-rc),bare=smoothstep(.01,-.01,r-rc*(.3+.75*turn(p,2.2,seed+4.))-.03*f.x),line=hairs(p,7.,rc*.9,.96,.007)*(1.-chip);
        float shell=.5+.5*sin((r-rc)*95.+3.*turn(p,2.,seed)),dent=exp(-pow(r/.3,2.)),hole=smoothstep(.07,.05,r);
        o=vec4(mix(-dent*.6-chip*(.12+.05*shell*(1.-bare))-bare*.08-line*.05,-1.,hole),chip*.5+bare*.5,exp(-pow(r/.45,2.))*.6*fbm(p*7.+seed)*smoothstep(1.,.7,r),max(hole,.4*smoothstep(.2,.06,r))-line);
    }
    else if(k==11){
        float n=5.+floor(3.*h1(vec2(seed,2.))),f=abs(fract(a/6.2832*n+seed)-.5)*2.,rc=.15+.38*pow(f,2.2)*(.5+h1(vec2(floor(a/6.2832*n+seed+.5),seed)))+.05*(fbm(p*16.)-.5),off=smoothstep(.008,-.008,r-rc),curl=smoothstep(rc+.16,rc+.01,r)*(1.-off);
        o=vec4(mix(curl*curl*.5*(1.-f*.6),-.7-.3*smoothstep(.1,.05,r),off),off,smoothstep(rc+.05,rc+.012,r)*(1.-off),.9*smoothstep(.1,.05,r)+.25*smoothstep(.5,.1,r)*fbm(p*9.));
    }
    else if(k==12){
        vec4 g=groove(p,.085,1.),c=crater((p-vec2(.4,0.))*1.5,.3,1.1,5.,2.);
        o=vec4(min(g.x*.85,c.r*.6),max(g.y,c.g),max(exp(-pow(p.y/.2,2.))*smoothstep(-.6,.4,p.x)*smoothstep(1.,.72,r)*(.4+.8*fbm(vec2(p.x*4.,p.y*14.)+seed)),0.),.65*g.y*g.z*smoothstep(.7,.0,g.w)-max(-c.a,0.));
    }
    else if(k==13){
        vec4 g=groove(p,.06,.12);float lip=exp(-pow((g.w-1.15)/.22,2.))*g.z,scratch=vn(vec2(p.x*5.,p.y*130.+seed));
        o=vec4(g.x*.9+lip*.3+g.y*.08*(scratch-.5),max(g.y,.75*smoothstep(2.4,1.3,g.w)*g.z*smoothstep(.4,.6,fbm(p*15.+seed))),exp(-pow(p.y/.16,2.))*smoothstep(-.8,.3,p.x)*smoothstep(1.,.7,r)*fbm(vec2(p.x*3.,p.y*18.)),.35*g.y*scratch);
    }
    else{
        // Across or along, the wood tears in strands that follow its grain, which lies along y.
        vec4 g=groove(p.yx*vec2(-1.,1.),.05,.3),w=splinters(p*vec2(1.,1.15)+vec2(0.,.12),.075,.75,.5,.0001);
        o=vec4(min(w.r,g.x*.9),max(w.g,g.y),w.b,max(w.a,.5*g.y*g.z));
    }
    o*=vec4(vec3(smoothstep(1.,.93,r)),smoothstep(1.,.9,r));
    pixel=o;
}`;

/** What reads them, for every shader that draws a surface with marks on it. */
const SCAR_GLSL = `
uniform highp sampler2DArray scars;
int markCount=0;
vec2 markAt[8];mat2 markBy[8];vec4 markIs[8]; // which picture, depth in metres, strength, row
float markBase[8]; // how high the wall itself is where the shot went in
float markLod=0.;
/** Height over the plain surface, in metres, of all marks at a spot d metres along it. */
float marked(vec2 d,float h){
    float up=0.;
    for(int i=0;i<markCount;i++){
        vec2 u=markAt[i]+markBy[i]*d;
        if(dot(u,u)>=1.)continue;
        float s=textureLod(scars,vec3(u*.5+.5,markIs[i].x),markLod).r*markIs[i].y*markIs[i].z;
        // A crater is cut from where the shot went in, whatever the wall's own relief does there.
        if(s<0.)h=mix(h+s,min(h+s*.3,markBase[i]+s),smoothstep(0.,.14,-s/markIs[i].y));else up=max(up,s);
    }
    return h+up;
}
/** Down a hole that goes right through. */
bool pierced(vec2 d){
    for(int i=0;i<markCount;i++){
        vec2 u=markAt[i]+markBy[i]*d;
        if(dot(u,u)<1.&&markIs[i].z>.5&&textureLod(scars,vec3(u*.5+.5,markIs[i].x),0.).r<-.985)return true;
    }
    return false;
}
/** Paints what the marks have done. \`clean\` is the surface without its dirt, \`fibre\` noise from its own picture. */
void repaint(vec2 d,float wetness,vec3 clean,float fibre,vec3 under,inout vec3 base,inout float rough,inout float metal){
    float grey=dot(clean,vec3(.3,.55,.15)),broken=0.,low=0.;
    // Where one shot has broken the ground, another leaves neither dust nor cracks.
    for(int i=0;i<markCount;i++){vec2 u=markAt[i]+markBy[i]*d;if(dot(u,u)>=1.)continue;vec4 s=textureLod(scars,vec3(u*.5+.5,markIs[i].x),markLod);if(s.g*markIs[i].z>broken)broken=s.g*markIs[i].z;low=min(low,s.r);}
    for(int i=0;i<markCount;i++){
        vec2 u=markAt[i]+markBy[i]*d;
        if(dot(u,u)>=1.)continue;
        vec4 s=textureLod(scars,vec3(u*.5+.5,markIs[i].x),markLod)*vec4(1.,vec3(markIs[i].z));
        int row=int(markIs[i].w+.5);
        float fresh=clamp(s.g,0.,1.),halo=clamp(s.b,0.,1.),lead=max(s.a,0.),line=max(-s.a,0.),grain=.72+.56*fibre;
        halo*=1.-broken*(1.-fresh);line*=1.-.9*broken;
        if(row==8)line=smoothstep(.62,1.,line)*(.12+.95*fresh*fresh);
        if(row==0||row==12){
            vec3 c=mix(vec3(grey),clean,.55)*1.1+vec3(.05,.048,.044);
            base=mix(base,c*.8,halo*.55*(1.-.8*wetness));rough=mix(rough,.94,max(fresh,halo*.7*(1.-wetness)));
            base=mix(base,c*grain*(1.+.5*s.r),fresh);
            base=mix(base,vec3(.075,.076,.08),lead*.8);metal=mix(metal,.5,lead*.6);rough=mix(rough,.5,lead);
        }else if(row==1){
            vec3 c=vec3(.31,.082,.036)*grain*(.85+.4*fibre)*(1.+.45*s.r)+vec3(.09,.05,.03)*step(.8,fibre);
            base=mix(base,vec3(.24,.115,.075),halo*.5*(1.-.8*wetness));
            base=mix(base,c,fresh);rough=mix(rough,.95,max(fresh,halo*.6));
            base=mix(base,vec3(.08,.074,.072),lead*.75);
        }else if(row==2){
            base=mix(base,vec3(.50,.47,.42),halo*.42*(1.-.8*wetness));
            // The broken edge of the coat is white, the ground behind it is not.
            float edge=smoothstep(-.56,-.3,low);
            base=mix(base,mix(under,vec3(.56,.53,.47),edge),fresh);rough=mix(rough,.93,max(fresh,halo*.6));
            base=mix(base,vec3(.012),lead);
        }else if(row==3||row==4||row==14){
            vec3 c=vec3(.56,.335,.155)*(.5+.95*s.b/max(.001,.5+.5*s.b));
            base=mix(base,c*(.8+.4*fibre),fresh);rough=mix(rough,.8,fresh);
            base*=1.-.93*lead;
        }else if(row==5||row==13||row==15||row==6||row==10){
            vec3 steel=vec3(.46,.445,.42)*(.5+.75*fibre)*(1.-.35*smoothstep(.25,.0,length(u)));
            float soot=halo*(row==10?.35:.75);
            base*=1.-.72*soot;rough=mix(rough,.8,soot*.6);
            if(row==10){float ground=smoothstep(.0,.35,fresh)*(1.-smoothstep(.55,.8,fresh));base=mix(base,vec3(.6,.58,.53),ground);fresh=smoothstep(.6,.95,fresh);steel=vec3(.2,.185,.17);metal=mix(metal,0.,ground);}
            base=mix(base,steel,fresh);metal=mix(metal,.96,fresh);rough=mix(rough,.3+.25*(1.-fibre),fresh);
            // Lead, and burnt edges.
            base=mix(base,vec3(.09,.088,.086),lead*.7);rough=mix(rough,.55,lead);
        }else if(row==7){
            vec3 c=clamp(clean*1.9+.03,0.,.95);
            base=mix(base,c,fresh);metal=mix(metal,1.,fresh);rough=mix(rough,.17+.12*(1.-fibre),fresh);base*=1.-.45*halo;
            base=mix(base,vec3(.12,.115,.11),lead*.7);
        }else if(row==8){
            base=mix(base,vec3(.62,.66,.64),max(halo*.9,line*.8));rough=mix(rough,.7,max(halo,line));metal*=1.-max(halo,line);base*=1.-lead;
        }else if(row==9){
            base=mix(base,clean*1.7+.02,fresh*.7);base*=1.-.35*halo;base*=1.-.95*lead;
        }else if(row==11){
            base=mix(base,vec3(.52,.49,.42),halo);base=mix(base,under,fresh);base*=1.-.93*lead;rough=mix(rough,.9,fresh);
        }
        base*=1.-.72*line*(row==8?0.:1.);
    }
}
/** The way the light comes, from the lamps that can be told apart and from the rest as it was baked. */
vec2 leaning(vec3 p,vec3 N,vec3 T,vec3 B,float light,vec2 tilt){
    vec3 sum=vec3(0.);float known=0.;
    for(int k=0;k<SLOTS+none;k++){
        if(lampAt[k].w<=0.)continue;
        vec3 at=lampAt[k].xyz;
        float D=dot(lampHue[k],vec3(.25,.6,.15))*falls(p-at,N,lampAt[k].w)*(1.+KEY);
        if(D<light*.04)continue;
        D*=reaches(k,lift(p,N,at)-at,.02);
        vec3 l=normalize(at-p);sum+=vec3(dot(l,T),dot(l,B),dot(l,N))*D;known+=D;
    }
    float rest=max(0.,light-known);
    sum+=vec3(tilt,sqrt(max(0.,1.-dot(tilt,tilt))))*rest;
    return sum.xy/max(known+rest,1e-5);
}
`;

/** Compiles one program after another with a pause for the picture in between. Resolves to { use, u }.
 * Some drivers link in the same thread that draws, and answer nothing meanwhile: not even COMPLETION_STATUS
 * tells the truth there. A fence behind the link is passed when it is really done, and asking for it never waits. */
class Shaders {
  /** together: nobody looks at the picture yet, so all are started at once. */
  constructor(gl, together = false) { this.gl = gl; this.together = together; this.quick = gl.getExtension("KHR_parallel_shader_compile"); this.turn = Promise.resolve(); }
  make(...a) { if (this.together) return this.one(...a); const made = this.turn.then(() => this.one(...a)); this.turn = made.then(() => this.pause(50), () => {}); return made; }
  pause(ms) { return new Promise((ok) => setTimeout(ok, ms)); }
  /** Programs that were started before anything else was there: each waits here until `one` asks for it. */
  static early = new Map();
  static link(gl, vs, fs, defines) {
    const p = gl.createProgram(), parts = [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].map(([type, text]) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, "#version 300 es\nprecision highp float;\nprecision highp int;\n" + defines + text); gl.compileShader(s); gl.attachShader(p, s);
      return s;
    });
    gl.linkProgram(p);
    return [p, parts];
  }
  async one(vs, fs, defines = "") {
    const gl = this.gl, key = defines + vs + fs, started = Shaders.early.get(key), [p, parts] = started || Shaders.link(gl, vs, fs, defines);
    Shaders.early.delete(key);
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush();
    for (let i = 0; i < 1000 && !gl.isContextLost() && gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED; i++) await this.pause(12);
    gl.deleteSync(fence);
    if (this.quick) for (let i = 0; i < 2000 && !gl.isContextLost() && !gl.getProgramParameter(p, this.quick.COMPLETION_STATUS_KHR); i++) await this.pause(12);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(parts.map((s) => gl.getShaderInfoLog(s)).join("\n") + gl.getProgramInfoLog(p));
    const u = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n.replace("[0]", "")] = gl.getUniformLocation(p, n); }
    const block = gl.getUniformBlockIndex(p, "View");
    if (block !== gl.INVALID_INDEX) gl.uniformBlockBinding(p, block, 0);
    gl.useProgram(p);
    if (u.faces) gl.uniform1i(u.faces, 12);
    return { p, u, use: () => (gl.useProgram(p), u) };
  }
}
const screenful = `
out vec2 uv;
void main(){uv=vec2(gl_VertexID==1?2.:0.,gl_VertexID==2?2.:0.);gl_Position=vec4(uv*2.-1.,0.,1.);}`;

/** Makes the pictures. `size` points across, `a few` layers a call until done. */
class ScarBook {
  constructor(gl, size) {
    this.gl = gl; this.size = size; this.left = SCAR_ROWS * SCAR_KINDS;
    this.sheet = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.sheet);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1 + Math.log2(size), gl.RGBA16F, size, size, this.left);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, v);
    this.buffer = gl.createFramebuffer(); this.blank = gl.createVertexArray();
  }
  static layer(row, kind) { return row * SCAR_KINDS + kind; }
  async start(shaders) { this.programs = await Promise.all(Array.from({ length: SCAR_ROWS }, (_, i) => shaders.make(screenful, scarMaker, `#define ROW ${i}\n`))); }
  /** Leaves the framebuffer, program and vertex array changed. */
  some(n) {
    if (!this.left || !this.programs) return !this.left;
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.buffer); gl.viewport(0, 0, this.size, this.size); gl.bindVertexArray(this.blank);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
    while (n-- && this.left) {
      const layer = --this.left, row = Math.floor(layer / SCAR_KINDS), made = this.programs[row], u = made.use();
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, this.sheet, 0, layer);
      gl.uniform1f(u.seed, 1.37 + layer * 0.731);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (layer % SCAR_KINDS === 0) gl.deleteProgram(made.p);
    }
    if (!this.left) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.sheet); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); }
    return !this.left;
  }
}
