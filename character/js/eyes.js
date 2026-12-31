// Eyes. The iris colour comes from what is in it, as with skin: melanin in the
// front layer, how it leans to yellow, how much the fibres scatter, and the
// dark layer behind that albinism lacks. The shader bends the view through the
// cornea, so the iris lies deep and shifts as in a real eye.
import { VIEW, BONES, OUTPUTS } from "./skin.js";
import { LAMPS } from "./light.js";
import { NOISE } from "./bake.js";
import { norm, cross, dot, sub, add, scale } from "./gl.js";
export const eyeVertex = VIEW + BONES + `
uniform mat4 lens; uniform vec3 restCentre0,restCentre1; uniform vec3 centre[2]; uniform mat3 gaze[2]; uniform vec4 shapeOf; uniform vec3 cornea; // eye to head; ball and cornea radius
out vec3 p,normal,look_; flat out int side;
void main(){
    side=rest.x>0.?0:1; vec3 d=normalize(rest-(side==0?restCentre0:restCentre1));
    // The cornea stands out of the ball and turns with the gaze.
    vec3 o=gaze[side]*cornea; float b=dot(d,o),k=b*b-dot(o,o)+shapeOf.y*shapeOf.y,r=shapeOf.x; if(k>0.)r=max(r,b+sqrt(k));
    skinned(centre[side]+d*(r+.00002),d,p,normal); look_=d*r;
#ifdef MASK
    gl_Position=lens*vec4(p,1.);
#else
    gl_Position=clip*vec4(p,1.);
#endif
}`;
export const eyeFragment = VIEW + OUTPUTS + LAMPS + NOISE + `
in vec3 p,normal,look_; flat in int side;
uniform mat3 toEye[2],gaze[2]; uniform vec4 shapeOf; uniform vec3 cornea;
uniform float pupil[2]; uniform int eyeSeed;
uniform vec4 iris[2];   // melanin, lean to yellow, scatter of the fibres, dark layer behind (0 in albinism)
uniform vec4 ring[2];   // melanin round the pupil, how wide, dark rim, flecks
uniform vec4 wedge[2];  // a slice of another colour: angle, half width, its melanin, on
uniform vec4 white_;    // bloodshot, yellowing, blue cast, age ring
uniform vec4 whitePigment; // melanin specks in the white, wetness, contrast of the fibres, tired rims
uniform float lidUp[34],lidLow[34],eyeLight;
vec3 stroma(vec4 k,vec3 light,float fibre){ // light goes in, partly scatters back, partly meets melanin
    vec3 eu=vec3(1.05,1.95,3.3),ph=vec3(.42,1.55,4.6),s=mix(eu,ph,k.y);
    vec3 blue=vec3(.105,.185,.30)*k.z*(.55+.9*fibre)+vec3(.20,.215,.215)*k.z*k.z*fibre*.75;   // fine fibres scatter blue, thick ones white
    vec3 T=exp(-k.x*2.1*s*(.7+.6*fibre)); vec3 body_=mix(vec3(.135,.094,.066),vec3(.35,.205,.055),k.y)*(.35+.85*fibre);
    float full=1.-exp(-k.x*2.6); vec3 c=blue*T*(1.-.55*full)+body_*full*exp(-k.x*vec3(1.05,1.25,1.5));
    return c*light;
}
void main(){
    vec3 V=toward(p); mat3 M=toEye[side]; vec3 v=M*V; vec3 q=transpose(gaze[side])*look_;
    vec3 o=q+v*.004,d=-v; float RS=shapeOf.x,RC=shapeOf.y; // walk along the line of sight
    float b=dot(o,d),c=dot(o,o)-RS*RS,k=b*b-c,tS=k>0.?-b-sqrt(k):.0041; vec3 oc=o-cornea; float b2=dot(oc,d),c2=dot(oc,oc)-RC*RC,k2=b2*b2-c2,tC=k2>0.?-b2-sqrt(k2):9.;
    vec3 hS=o+d*tS,hC=o+d*tC; float zl=(RS*RS-RC*RC+cornea.z*cornea.z)/(2.*cornea.z),rl=sqrt(max(1e-9,RS*RS-zl*zl)); // where ball and cornea meet
    bool front=k2>0.&&hC.z>zl&&tC<tS+.0001; vec3 h=front?hC:hS; float rr=length(h.xy);
    vec3 nS=normalize(h),nC=normalize(h-cornea); float in_=smoothstep(rl+.00055,rl-.00075,rr)*step(0.,h.z); vec3 n=normalize(mix(nS,nC,in_));
    // ---- lids: how far this spot is under them
    vec3 inHead=gaze[side]*h; float ax=clamp((atan(inHead.x,inHead.z)*(side==0?1.:-1.)+1.05)/2.1,0.,1.)*16.; int ai=min(15,int(ax)); float af=ax-float(ai),el=asin(clamp(inHead.y/length(inHead),-1.,1.));
    float up=mix(lidUp[side*17+ai],lidUp[side*17+ai+1],af),low=mix(lidLow[side*17+ai],lidLow[side*17+ai+1],af);
    float open=smoothstep(-.03,.34,up-el)*smoothstep(-.04,.16,el-low),shade=.12+.88*open;
    // ---- light
    vec3 N=normalize(normal),nw=normalize(transpose(M)*n); vec3 amb=soft(normalize(nw+vec3(0.,0.,.1)))*shade; vec3 inside_=vec3(0.); float reach[3]; float fr=pow5(1.-max(0.,dot(nw,V)))*.98+.02;
    for(int i=0;i<3;i++){reach[i]=0.; if(i>=lamps)continue; float g; reach[i]=lampReach(i,p,N,g)*mix(1.,open,.72);}
    // The eye light: a small lamp just over the lens that lights nothing else, as strong as what lights her face.
    vec3 face=soft(V); for(int i=0;i<lamps;i++)face+=lampHue[i]*.32*mix(.35,1.,reach[i]); vec3 obie=face*eyeLight; amb+=obie*mix(.05,.22,open);
    // ---- white of the eye
    float ang=atan(h.y,h.x),lon=acos(clamp(normalize(h).z,-1.,1.)); vec3 sp=normalize(h)*vec3(1.,1.,1.);
    float shot=white_.x; vec3 sc=mix(vec3(.60,.565,.53),vec3(.58,.49,.32),white_.y); sc=mix(sc,vec3(.60,.66,.74),white_.z*.55);
    float vein=0.; {
        vec3 w=sp*7.+.55*vec3(value(sp*13.,31),value(sp*13.,32),value(sp*13.,33)); vec2 polar=vec2(ang*3.2,lon*4.6);
        float along=lon; // large ones run from the corners toward the iris and thin out
        for(int i=0;i<4;i++){float f=1.6*pow(1.9,float(i)); vec3 u=vec3(cos(ang)*f*2.4,sin(ang)*f*2.4,lon*f*1.15)+.9*vec3(value(sp*(9.*f),41+i),value(sp*(9.*f),45+i),0.); float r=abs(value(u,51+i+eyeSeed*7+side*13)-.5)*2.; float wd=mix(.040,.075,float(i)/3.)*(.6+shot); float l=smoothstep(wd,wd*.25,r); l*=smoothstep(.36,.62,value(u*.6+3.,61+i))+shot*.35; vein=max(vein,l*(i==0?1.:.75-.12*float(i))*(i<2?1.:smoothstep(.0,.5,shot+.15)));}
        vein*=smoothstep(rl/RS+.02,rl/RS+.42,lon)*(.30+.70*smoothstep(.0,.8,abs(cos(ang))));
    }
    float wash=shot*(.25+.75*smoothstep(.42,.95,lon))+.10*shot*exp(-sq((lon-asin(rl/RS)-.05)/.07));
    float cs=smoothstep(.62,1.02,lon)*step(0.,cos(ang)*(side==0?-1.:1.)); // pink toward the inner corner
    sc*=mix(vec3(1.),vec3(.93,.50,.44),clamp(wash*.75+cs*.35,0.,1.)); sc*=mix(vec3(1.),vec3(.70,.10,.075),clamp(vein*(.16+1.15*shot),0.,.92));
    sc*=1.-whitePigment.x*vec3(.30,.40,.52)*smoothstep(.55,.72,fbm(sp*9.,71+eyeSeed,3))*smoothstep(rl/RS+.0,rl/RS+.3,lon);
    vec3 whiteLit=amb; for(int i=0;i<lamps;i++){float g=dot(nw,lampDir[i]); vec3 w=vec3(.34,.20,.15); whiteLit+=lampHue[i]*reach[i]*max(vec3(0.),(vec3(g)+w)/(1.+w))/(1.+w);}
    vec3 col=sc*whiteLit*(1.-fr);
    // ---- through the cornea to the iris
    float zi=.01262,ri=.00588;
    if(in_>0.){
        vec3 t=refract(d,nC,1./1.376); float s=(h.z-zi)/max(.05,-t.z); vec3 x=h+t*s; float r=length(x.xy)/ri,an=atan(x.y,x.x),pr=pupil[side]*.001/ri;
        float e=(r-pr)/(1.-pr),z=clamp(e,0.,1.); vec2 u=vec2(cos(an),sin(an)); int sd=eyeSeed*31+side*3;
        // Fibres run from rim to pupil; a wide pupil folds them.
        float fold_=.10*pr*sin(z*9.+an*3.); vec3 base=vec3(u*(3.1),z*.55); float a0=an+fold_*.35+.045*(value(vec3(u*4.,z*2.4),sd)-.5);
        vec2 w=vec2(cos(a0),sin(a0)); float f1=1.-abs(value(vec3(w*17.,z*1.5),sd+1)*2.-1.),f2=1.-abs(value(vec3(w*39.,z*2.6),sd+2)*2.-1.),f3=value(vec3(w*8.,z*2.2),sd+3);
        float fibre=clamp(.10+.55*f1*f1+.38*f2*f2*f2+.42*(f3-.5),0.,1.3); fibre=mix(.5,fibre,whitePigment.z);
        float col_=.36+.05*(value(vec3(u*3.,1.),sd+4)-.5)*2.; float collar=exp(-sq((z-col_)/.05)); fibre+=.30*collar*(.5+f1); fibre*=mix(.82,1.,smoothstep(col_-.12,col_+.05,z));
        // Pits where the front layer is missing, and folds near the rim.
        float pit=smoothstep(.60,.78,value(vec3(u*5.2,z*3.6),sd+5))*smoothstep(.22,.38,z)*smoothstep(.88,.7,z); float folds=exp(-sq(fract(z*6.5+.12*f3)*2.-1.)*9.)*smoothstep(.62,.72,z)*smoothstep(1.,.92,z)*.55;
        vec4 mix_=iris[side]; float hz=ring[side].x*exp(-sq(z/max(.02,ring[side].y)))*(.55+.9*value(vec3(u*6.,z*2.),sd+6)); mix_.x+=hz; mix_.y=mix(mix_.y,.85,clamp(hz*1.4,0.,.8));
        vec4 wg=wedge[side]; float da=abs(mod(an-wg.x+3.14159,6.28318)-3.14159)+.22*(value(vec3(u*7.,z*4.),sd+7)-.5); mix_.x=mix(mix_.x,wg.z,wg.w*smoothstep(wg.y+.06,wg.y-.06,da));
        float fl=ring[side].w>0.?smoothstep(.985-.13*ring[side].w,.995-.13*ring[side].w,value(vec3(u*r*11.,2.),sd+8))*smoothstep(.1,.25,z):0.; mix_.x=mix(mix_.x,max(mix_.x,1.0),fl*.85); mix_.x*=.80+.45*value(vec3(u*3.4,z*2.5),sd+9);
        fibre=max(0.,fibre-.38*pit-.35*folds);
        vec3 gn=normalize(vec3(-u*.24*(collar*sign(z-col_)*1.2+.2)+.20*vec2(-u.y,u.x)*(f1-.5),1.));
        // Light bends in as well and gathers on the far side.
        vec3 il=soft(normalize(transpose(M)*vec3(0.,0.,1.)))*shade*.92+obie*1.5;
        for(int i=0;i<lamps;i++){vec3 L=M*lampDir[i]; if(L.z<-.1)continue; vec3 li=-refract(-L,vec3(0.,0.,1.),1./1.376); float g=max(0.,dot(gn,li)); float gather=1.+.95*dot(x.xy/ri,-L.xy)*smoothstep(-.1,.4,L.z); float rim=smoothstep(-.05,.35,L.z+.55*dot(x.xy/ri,-L.xy)); il+=lampHue[i]*reach[i]*g*max(.12,gather)*rim;}
        vec3 ic=stroma(mix_,il,fibre); ic=rich(ic)*(1.-.55*pit*(1.-.5*mix_.x));
        // Without the dark layer light comes back through from inside the eye.
        float glow=1.-iris[side].w; vec3 back=vec3(.62,.115,.085)*(amb*.5+whiteLit*.42); ic+=glow*back*exp(-mix_.x*vec3(1.2,2.2,3.4)*2.)*(.42+.5*(1.-fibre));
        ic*=1.-ring[side].z*.86*smoothstep(.76,1.0,r)*(1.-.4*glow); ic*=mix(1.,.55,smoothstep(.10,.0,z)); // dark rim, dark edge at the pupil
        float ruff=smoothstep(.035,.012,z)*(.6+.4*sin(an*46.+3.*f3)); ic=mix(ic,vec3(.020,.011,.006)*il*iris[side].w,ruff*.7);
        vec3 hole=vec3(.0012)+glow*vec3(.40,.050,.036)*(amb*.5+whiteLit*.30); ic=mix(hole,ic,smoothstep(-.030,.030,e));
        ic=mix(ic,vec3(.42,.44,.45)*whiteLit,white_.w*smoothstep(.80,.90,r)*smoothstep(1.0,.94,r)*.75); // ring of age
        float limb_=smoothstep(.93,1.07,r+.03*(value(vec3(u*6.,3.),sd+10)-.5)); vec3 shell=col*mix(vec3(.45,.43,.42),vec3(1.),smoothstep(1.,1.16,r));
        col=mix(col,mix(ic*(1.-fr)*1.0,shell,limb_),in_);
    }
    col*=mix(vec3(1.),vec3(.80,.48,.42),(1.-smoothstep(.0,.10,min(up-el,el-low)))*.55);
    // ---- the tear film over it all
    vec3 nt=normalize(n+.010*(vec3(value(h*900.,81),value(h*900.,82),.5)-.5)*(1.-in_)); nw=normalize(transpose(M)*nt); float ndv=max(.03,dot(nw,V)); vec3 R=reflect(-V,nw); float wetness=whitePigment.y;
    float so=smoothstep(-.10,.16,up-el)*smoothstep(-.06,.10,el-low); vec3 rh=R; vec3 spec=fr*textureLod(around,rh,mix(2.2,.35,wetness)).rgb*mix(.10,1.,so);
    for(int i=0;i<lamps;i++){vec3 H=normalize(lampDir[i]+V); float nl=max(0.,dot(nw,lampDir[i])); if(nl<=0.)continue; spec+=lampHue[i]*nl*mix(reach[i],reach[i]*so,.6)*glint(mix(.05,.012,wetness),max(0.,dot(nw,H)),nl,ndv,lampSize[i]*.55)*(.02+.98*pow5(1.-max(0.,dot(V,H))));}
    if(eyeLight>0.){ vec3 L=normalize(V+vec3(0.,0.,.42)),H=normalize(L+V); spec+=min(obie*3.2*glint(.045,max(0.,dot(nw,H)),max(.05,dot(nw,L)),ndv,.02)*.05,face*5.); }
    plain(col+spec*wetness);
}`;
// Lashes, the dark behind lips and in the nostrils, and the line of tears.
export const smallVertex = VIEW + BONES + `
uniform mat4 lens; out vec3 p,normal; out vec2 uv;
void main(){skinned(position,direction,p,normal); uv=at;
#ifdef MASK
    gl_Position=lens*vec4(p,1.);
#else
    gl_Position=clip*vec4(p,1.);
#endif
}`;
export const smallFragment = VIEW + OUTPUTS + LAMPS + `
in vec3 p,normal; in vec2 uv; uniform int kind; uniform vec3 hairColour; uniform vec3 corner; uniform float density,damp;
void main(){
    vec3 V=toward(p),N=normalize(normal); float g;
    if(kind==0){ // lash: uv.y is its place along the lid
        if(fract(uv.y*977.)>density)discard;
        vec3 lit=soft(N)*.6; for(int i=0;i<lamps;i++)lit+=lampHue[i]*lampReach(i,p+V*.001,N,g)*.35*clamp(dot(N,lampDir[i])+.4,0.,1.);
        plain(hairColour*lit*.8+lit*.004);
    }else if(kind==1){ vec3 l=soft(N)*.6; for(int i=0;i<lamps;i++)l+=lampHue[i]*.10*(.4+.6*lampReach(i,p,N,g)); plain(vec3(.060,.019,.012)*l); }
    else if(kind==3){ // what closes the corners of the eye: hardly there, in the shade of the lids
        vec3 l=soft(N),c=vec3(0.); for(int i=0;i<lamps;i++){float r=lampReach(i,p,N,g); l+=lampHue[i]*r*(vec3(.55,.32,.25)*.5+max(0.,dot(N,lampDir[i]))*.7); vec3 H=normalize(lampDir[i]+V); float nl=max(0.,dot(N,lampDir[i])); if(nl>0.)c+=lampHue[i]*nl*r*glint(.03,max(0.,dot(N,H)),nl,max(.05,dot(N,V)),lampSize[i])*(.02+.98*pow5(1.-max(0.,dot(V,H))));}
        plain(mix(corner,vec3(.42,.37,.34),.45)*l*(uv.x>.5?.16:.34)+c*damp*(uv.x>.5?0.:.35)+.012*textureLod(around,reflect(-V,N),2.5).rgb);
    }else{ // tears: only the shine, added to what is there
        float f=.02+.98*pow5(1.-max(.05,dot(N,V))); vec3 c=f*textureLod(around,reflect(-V,N),.8).rgb*.7;
        for(int i=0;i<lamps;i++){vec3 H=normalize(lampDir[i]+V); float nl=max(0.,dot(N,lampDir[i])); c+=lampHue[i]*nl*lampReach(i,p,N,g)*glint(.05,max(0.,dot(N,H)),nl,max(.05,dot(N,V)),lampSize[i])*(.02+.98*pow5(1.-max(0.,dot(V,H))));}
        c*=smoothstep(0.,.35,uv.x)*smoothstep(1.,.6,uv.x)*damp;
#ifdef FULL
        over=vec4(c,0.);o1=vec4(0.);o2=vec4(0.);o3=vec4(0.);
#else
        pixel=vec4(c,0.);
#endif
    }
}`;

/** Eye colours by what is in them. */
export const IRISES = {
  "Deep brown": { melanin: 1.25, yellow: 0.1, scatter: 0.55, ring: 0.2, ringWidth: 0.3 },
  Brown: { melanin: 0.8, yellow: 0.25, scatter: 0.6, ring: 0.25, ringWidth: 0.35 },
  "Dark hazel": { melanin: 1.05, yellow: -0.3, scatter: 2.6, ring: 0.02, ringWidth: 0.4 },
  Amber: { melanin: 0.42, yellow: 0.95, scatter: 0.55, ring: 0.15, ringWidth: 0.4 },
  Hazel: { melanin: 0.2, yellow: 0.62, scatter: 0.8, ring: 0.55, ringWidth: 0.42 },
  Green: { melanin: 0.115, yellow: 0.85, scatter: 0.85, ring: 0.22, ringWidth: 0.35 },
  Grey: { melanin: 0.035, yellow: 0.1, scatter: 1.15, ring: 0.08, ringWidth: 0.25 },
  Blue: { melanin: 0.015, yellow: 0.2, scatter: 0.82, ring: 0.05, ringWidth: 0.25 },
  "Pale blue": { melanin: 0.0, yellow: 0.0, scatter: 1.0, ring: 0.0, ringWidth: 0.2 },
  Violet: { melanin: 0.0, yellow: 0.0, scatter: 0.62, ring: 0, ringWidth: 0.2, backing: 0.55 },
  Albino: { melanin: 0.0, yellow: 0.0, scatter: 0.5, ring: 0, ringWidth: 0.2, backing: 0.12 },
};
/** Pupil width in mm from the light on the eye, cd/m2 (Watson and Yellott
 * 2012, their unified formula: Stanley and Davies with age and field). */
export function pupilWidth(luminance, age = 35, field = 60) {
  const f = (luminance * field * field * 0.1) / 846, k = f ** 0.41, D = 7.75 - 5.75 * (k / (k + 2));
  return Math.max(1.5, D + (Math.min(83, Math.max(20, age)) - 28.58) * (0.02132 - 0.009562 * D));
}
/** Where she looks and when she blinks. All angles in radians. */
export function createGaze(random = Math.random) {
  const s = {
    turn: 0, // how far the head follows the eyes, 0 to 1
    follow: "you", // you, lamp, point, ahead, around: ahead, but alive
    point: [0, 1, 1.6], pupil: "auto", dilation: 0, blinking: true, rate: 17, lids: [0, 0], squint: 0, heavy: 0, rest: 0, focus: 1, wobble: 0, widest: 8.6, // the pupils, in mm
  };
  let yaw = [0, 0], pitch = [0, 0], from = null, t0 = 0, span = 0.05, goal = [0, 0, 1], held = [0, 0], tremor = [0, 0], next = 0, small = 0, aim = [0, 0], wide = [3.5, 3.5], clock = 0,
    blink = { at: 1.4, start: -9, full: 1, double: false }, headYaw = 0, headPitch = 0;
  /** Lid over time after a blink starts: shuts fast, opens slower. */
  const shutter = (t) => {
    const down = 0.085, hold = 0.028, up = 0.21;
    if (t < 0 || t > down + hold + up) return 0;
    if (t < down) { const x = t / down; return x * x * (3 - 2 * x); }
    if (t < down + hold) return 1;
    const x = (t - down - hold) / up; return (1 - x) ** 2 * (1 + 2 * x);
  };
  /**
   * head: { eyes: [[x,y,z],[x,y,z]], right, up, front } in the world
   * targets: { you: point, lamp: point }, light: luminance at the eye */
  function update(dt, head, targets, luminance, age) {
    clock += dt;
    const mid = scale(add(head.eyes[0], head.eyes[1]), 0.5);
    if (s.follow === "around") {
      // The way she faces, never quite the same spot. It goes with her head.
      if (clock > next) { aim = [(random() - 0.5) * 0.13, (random() - 0.6) * 0.08]; next = clock + 1.4 + 3 * random(); }
      goal = add(mid, add(add(scale(head.front, 6), scale(head.right, aim[0] * 6)), scale(head.up, aim[1] * 6)));
    } else goal = s.follow === "you" ? targets.you : s.follow === "lamp" ? targets.lamp : s.follow === "point" ? s.point : add(mid, scale(head.front, 6));
    // Small jumps that keep a steady gaze alive.
    if (clock > small) { small = clock + 0.7 + 1.4 * random(); held = [(random() - 0.5) * 0.012, (random() - 0.5) * 0.009]; }
    const want = head.eyes.map((e) => {
      const d = norm(sub(goal, e)), x = dot(d, head.right), y = dot(d, head.up), z = dot(d, head.front);
      return [Math.max(-0.72, Math.min(0.72, Math.atan2(x, Math.max(0.05, z)) * s.focus)), Math.max(-0.62, Math.min(0.42, Math.asin(Math.max(-1, Math.min(1, y))) * s.focus))];
    });
    const far = Math.hypot(want[0][0] - (from ? from.to[0][0] : 9), want[0][1] - (from ? from.to[0][1] : 9));
    if (!from || (far > 0.05 && clock - t0 > span + 0.12)) { // a jump of the eyes: longer ones take longer
      from = { a: [0, 1].map((e) => [yaw[e], pitch[e]]), to: want.map((w) => w.slice()) };
      t0 = clock; const amp = (Math.hypot(want[0][0] - yaw[0], want[0][1] - pitch[0]) * 180) / Math.PI; span = 0.021 + 0.0022 * amp;
      if (amp > 18 && s.blinking && clock - blink.start > 1 && random() < 0.45) blink.at = clock;
    }
    const x = Math.min(1, (clock - t0) / span), k = x * x * x * (x * (6 * x - 15) + 10), shake = [s.wobble * 0.045 * Math.sin(clock * 21) , 0];
    for (let e = 0; e < 2; e++) {
      const to = x >= 1 ? want[e] : from.to[e], follow = x >= 1 ? Math.min(1, dt * 14) : 1;
      const a = x < 1 ? from.a[e].map((v, i) => v + (to[i] - v) * k) : [yaw[e] + (to[0] - yaw[e]) * follow, pitch[e] + (to[1] - pitch[e]) * follow];
      yaw[e] = a[0]; pitch[e] = a[1];
    }
    if (x >= 1) from.to = want;
    tremor = [tremor[0] + (held[0] - tremor[0]) * Math.min(1, dt * 60), tremor[1] + (held[1] - tremor[1]) * Math.min(1, dt * 60)];
    // Blinks: uneven gaps round the mean rate, sometimes two at once.
    if (s.blinking && clock >= blink.at) { blink.start = clock; blink.full = random() < 0.14 ? 0.72 : 1; const mean = 60 / Math.max(1, s.rate); blink.at = clock + (random() < 0.08 ? 0.42 : 0.6 + (mean - 0.6) * (-Math.log(1 - random() * 0.95)) * 0.95); }
    const shut = shutter(clock - blink.start) * blink.full;
    // Lids travel with the gaze.
    const closed = [0, 1].map((e) => { const down = Math.max(0, -pitch[e]), base = Math.min(1, 0.62 * down + (s.heavy + s.rest) * 0.42 + s.lids[e]), wide_ = Math.max(-0.1, -0.20 * Math.max(0, pitch[e])); return Math.min(1, Math.max(wide_, base + (1 - base) * shut)); });
    // Pupils: quick to narrow, slow to widen, never quite still.
    const auto = pupilWidth(luminance, age), near = 1 - 0.18 * Math.min(1, 0.5 / Math.max(0.3, Math.hypot(...sub(goal, mid)))), base = s.pupil === "auto" ? auto * near * (1 + s.dilation * 0.6) : s.pupil,
      hippus = s.pupil === "auto" ? 1 + 0.018 * Math.sin(clock * 1.9) + 0.014 * Math.sin(clock * 3.3 + 1) : 1;
    for (let e = 0; e < 2; e++) { const w = Math.min(s.widest, Math.max(1.4, base * hippus)), rate = w < wide[e] ? 5.5 : 1.3; wide[e] += (w - wide[e]) * Math.min(1, dt * rate); }
    return { yaw: yaw.map((v) => v + tremor[0] * (1 - s.wobble) + shake[0]), pitch: pitch.map((v) => v + tremor[1]), closed, squint: [s.squint, s.squint], pupil: wide };
  }
  return { state: s, update, blink: () => { blink.at = clock; }, calm: () => { blink.start = -9; blink.at = clock + 3; }, still: () => { small = 1e9; held = [0, 0]; } , settle: () => { wide = [null, null].map(() => 3.5); } };
}
void cross;
