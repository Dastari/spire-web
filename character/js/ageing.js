// How a face ages. One number of years, how much sun it has had and how readily
// it creases decide when each kind of line comes, how deep it gets, what sinks
// and what sags, and how colour goes out of lips and brows. Every line can also
// be set by hand. Where the numbers come from: research.md, "Ageing".
export const LINES = ["forehead", "frown", "crow's feet", "under eyes", "nose to mouth", "mouth corners", "lips", "cheeks", "neck", "hands", "forearms"];
/** Years when a line first stays without moving the face, and when it is full. */
const COMES = { forehead: [32, 82], frown: [39, 84], "crow's feet": [29, 78], "under eyes": [33, 80], "nose to mouth": [31, 82], "mouth corners": [44, 84], lips: [47, 84], cheeks: [48, 86], neck: [38, 86], hands: [30, 80], forearms: [36, 84] };
/** Lines that sunlight brings on early; the others follow muscles and weight. */
const SUNNY = { forehead: 0.6, frown: 0.4, "crow's feet": 1, "under eyes": 0.8, "nose to mouth": 0.3, "mouth corners": 0.3, lips: 1, cheeks: 1, neck: 0.9, hands: 0.8, forearms: 0.9 };
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), ramp = (x, a, b) => clamp((x - a) / (b - a));
export const yearsOf = (v) => 20 + 60 * v.age;
/** All that age does to one person. v: the settings of a character. */
export function ageing(v) {
  const years = yearsOf(v), sun = v.sun, dark = Math.log(Math.max(v.melanin, 0.004) / 0.012) / Math.log(0.12 / 0.012), late = 12 * clamp(dark), lit = (sun - 0.4) * 22 * (1 - 0.55 * clamp(dark));
  const at = LINES.map((k) => clamp(ramp(years - late + lit * SUNNY[k], ...COMES[k]) ** 1.15 * v.wrinkles * 2 + (v.lines[k] || 0), 0, 1.15));
  const old = ramp(years, 32, 85), sag = ramp(years - late * 0.6, 34, 86) ** 1.25, spots = ramp(years + lit, 34, 80) * (0.35 + 0.9 * sun);
  return {
    years, lines: at, sag: sag * v.sagging * 2,
    dry: ramp(years, 45, 80), yellow: old * (0.35 + 0.5 * sun), spots, uneven: spots * (0.5 + 0.7 * clamp(dark)), threads: ramp(years + lit, 38, 80) * (1 - 0.7 * clamp(dark)) * (0.3 + 0.8 * sun), faded: old,
    grey: clamp(ramp(years, 36 + 8 * clamp(dark), 84) ** 2 * 1.15 * v.greying * 2),
  };
}
/** The settings of a character with the years laid over them. */
export function aged(v) {
  const g = ageing(v), more = (a, b) => clamp(a + b);
  return {
    ...v, ageing: g, grey: Math.max(v.grey, g.grey), circles: more(v.circles, 0.22 * g.faded), sunspots: more(v.sunspots, 0.5 * g.spots), oiliness: v.oiliness * (1 - 0.45 * g.dry), veins: more(v.veins, 0.15 * g.faded),
    carotene: v.carotene + 0.42 * g.yellow, blood: v.blood * (1 - 0.13 * g.faded), brows: v.brows * (1 - 0.18 * g.faded), lashes: v.lashes * (1 - 0.3 * g.faded), lipMoist: v.lipMoist * (1 - 0.35 * g.dry),
    eyes: { ...v.eyes, yellowing: more(v.eyes.yellowing, 0.22 * g.faded), ageRing: more(v.eyes.ageRing, 0.5 * ramp(g.years, 60, 90)), rim: v.eyes.rim * (1 - 0.35 * g.faded) },
  };
}
/** What sinks and what sags, at 1: centre, reach, how far it moves (metres).
 * Given for her left side; the other side is its mirror. */
const MOVES = [
  [[0.044, 1.58, 0.095], [0.014, 0.013, 0.03], [-0.001, -0.0005, -0.0028]], // the cheek empties
  [[0.038, 1.6, 0.11], [0.014, 0.01, 0.03], [0, -0.0024, -0.0008]], // and slides down
  [[0.032, 1.5785, 0.116], [0.0075, 0.0115, 0.02], [0.0004, -0.0012, 0.002]], // onto the fold beside the nose
  [[0.047, 1.547, 0.075], [0.014, 0.01, 0.03], [0.0022, -0.0032, 0.0008]], // jowl
  [[0.028, 1.535, 0.105], [0.008, 0.007, 0.02], [-0.0006, 0, -0.0015]], // the dip in front of it
  [[0.02, 1.606, 0.122], [0.008, 0.005, 0.02], [0, 0, -0.0015]], // under the eye
  [[0.064, 1.648, 0.07], [0.012, 0.016, 0.03], [-0.0028, 0, -0.0008]], // temple
  [[0.038, 1.64, 0.115], [0.014, 0.007, 0.03], [0, -0.0028, 0.0002]], // outer brow
  [[0.015, 1.642, 0.13], [0.012, 0.007, 0.03], [0, -0.001, 0]],
  [[0, 1.598, 0.155], [0.012, 0.01, 0.02], [0, -0.002, -0.0003]], // tip of the nose
  [[0, 1.568, 0.135], [0.02, 0.006, 0.03], [0, -0.0018, -0.0012]], // the upper lip grows longer and flatter
  [[0.027, 1.562, 0.115], [0.007, 0.006, 0.02], [0, -0.002, 0]], // corners of the mouth
  [[0, 1.515, 0.075], [0.025, 0.012, 0.03], [0, -0.0035, 0.001]], // under the chin
];
/** Moves points of the head in place. eyes: centres of the balls, left alone. */
export function sink(points, rest, count, amount, eyes) {
  if (Math.abs(amount) < 1e-3) return;
  for (let i = 0; i < count; i++) {
    const k = i * 3, x = rest[k], y = rest[k + 1], z = rest[k + 2]; if (y < 1.47 || z < 0.0) continue;
    let ax = 0, ay = 0, az = 0; const s = x < 0 ? -1 : 1, X = Math.abs(x);
    for (const [c, r, d] of MOVES) { const one = c[0] === 0, e = ((X - c[0]) / r[0]) ** 2 + ((y - c[1]) / r[1]) ** 2 + ((z - c[2]) / r[2]) ** 2; if (e > 12) continue; const w = Math.exp(-0.5 * e); ax += (one ? 0 : s) * d[0] * w; ay += d[1] * w; az += d[2] * w; }
    let near = 9; for (const e of eyes) near = Math.min(near, Math.hypot(x - e[0], y - e[1], z - e[2])); const q = clamp((near - 0.0145) / 0.008) * amount;
    points[k] += ax * q; points[k + 1] += ay * q; points[k + 2] += az * q;
  }
}
/** The lines themselves, engraved on the undeformed face: height in metres. */
export const ENGRAVED = `
uniform float lineAt[${LINES.length}];
/** a crease: d across it, deep, wide; skin pushed aside stands up along it */
float crease(float d,float deep,float wide){float x=d/wide; return deep*(-exp(-x*x)+.38*exp(-sq((abs(x)-1.9)/1.0)));}
float taper(float t,float a,float b,float s){return smoothstep(a-s,a+s,t)*(1.-smoothstep(b-s,b+s,t));}
float engraved(vec3 P,vec3 N,float lip){
    if(part!=0)return 0.; float h=0.,x=P.x,ax=abs(P.x),y=P.y,uneven=.62+.76*value(P*170.,seed+501),shake=.0009*(value(P*95.,seed+503)-.5)+.0004*(value(P*330.,seed+505)-.5),front=smoothstep(.02,.06,P.z);
    float s=lineAt[0]; if(s>0.&&y>1.64){ // the brow lifts: lines across the forehead
        for(int k=0;k<5+none;k++){ float need=float(k)*.17,g=clamp((s-need)/(1.-need*.6),0.,1.2); if(g<=0.)continue; vec3 r=rnd(ivec3(k,7,2),seed+507); float off=k==0?0.:k==1?.0088:k==2?-.0078:k==3?.0168:-.0150;
            float y0=1.6672+off+.0006*cos((x-.003)*170.+float(k)*r.x*6.)-10.*sq(min(0.,x+.008))*(k==0?1.:.55)-(k==0?0.:5.*x*x),l=.030+.014*g-.004*float(k),mid=k==0?.003:(r.y-.5)*.012;
            h+=crease(y-y0+shake*1.6,(.00003+.00042*g)*uneven,.00060+.00036*g)*taper(x,mid-l,mid+l,.008)*(k==0?1.:.45+.55*smoothstep(.3,.6,value(P*vec3(75.,20.,20.)+float(k)*3.,seed+509)));}
    }
    s=lineAt[1]; if(s>0.&&ax<.02&&y>1.625&&y<1.662){ // the brows draw together
        float t=(y-1.637)/.0135,u=clamp(1.-t,0.,1.3),a=x+.0028+.0059*pow(u,1.6),b=x-.0061-.0046*u*u,e=taper(t,-.12,.98+.2*s,.22),deep=(.00006+.00070*s)*uneven,wide=.00125+.00060*s;
        h+=(crease(a+shake,deep,wide)+crease(b+shake,deep*.92,wide))*e; h+=.0006*s*exp(-sq((x-.0015)/.0042))*e;
        if(s>.45)h+=crease(y-1.6312-9.*x*x+shake,(s-.45)*.0009*uneven,.0008)*smoothstep(.011,.007,ax);
    }
    s=lineAt[2]; if(s>0.&&ax>.030&&y>1.59&&y<1.66){ // a fan from the outer corner of the eye
        vec3 c=rimPoints[(P.x>0.?0:32)+15]; float o=length(P.xz-c.xz)*sign(ax-abs(c.x))+.010,v=y-c.y,r=length(vec2(o,v)),an=atan(v,max(o,1e-4));
        for(int k=0;k<6+none;k++){ vec3 q=rnd(ivec3(k,x>0.?1:2,5),seed+511); float need=abs(float(k)-2.5)*.16,g=clamp((s-need)/(1.-need*.5),0.,1.2); if(g<=0.||o<0.)continue; float w=(float(k)-2.5)*.27+.10+.12*(q.x-.5),e=taper(r,.0135+.002*q.y,.0190+.013*g*(.6+.6*q.z),.0022);
            h+=crease((an-w-9.*(r-.012)*(q.x-.4))*r+shake*.7,(.000025+.00026*g)*uneven,.00036+.00026*g)*e; }
    }
    s=lineAt[3]; if(s>0.&&q_lid(P)<.030){ // under the eyes: a crease along the socket and crinkled thin skin
        vec3 nl; vec2 d=q_edge(P,(P.x>0.?0:32)+16,nl).xy; float below=smoothstep(.0002,-.0014,P.y-nl.y)*step(.0015,d.x);
        h+=below*crease(d.x-.0088-.0030*d.y+shake*1.4,(.00004+.00030*s)*uneven,.0008+.0004*s)*taper(d.y,.06,.62+.3*s,.12); h+=below*crease(d.x-.0048+shake,(.00002+.00016*s)*uneven,.0005)*taper(d.y,.15,.85,.12);
        float cr=value(vec3(d.x*1500.+d.y*4.,d.y*26.,3.),seed+521); h-=below*s*.00007*smoothstep(.45,.9,cr)*smoothstep(.013,.006,d.x);
    }
    s=lineAt[4]; if(s>0.&&ax<.045&&y<1.60&&y>1.545){ // from the wing of the nose past the mouth
        float t=(1.5923-y)/.028,u=clamp(t,.02,1.6),x0=.0148+.0154*pow(u,.8),k=.44*pow(u,-.2),d=(ax-x0)/sqrt(1.+k*k)+shake*1.3,e=taper(t,.16,.78+.56*s,.20)*front;
        h+=crease(d,(.00005+.00090*s)*uneven,.0013+.0007*s)*e; h+=(.00016+.0010*s)*exp(-sq((d-.0042)/.0040))*e-.0002*s*exp(-sq((d+.0035)/.003))*e;
    }
    s=lineAt[5]; if(s>0.&&ax>.015&&ax<.045&&y<1.567&&y>1.530){ // from the corners of the mouth down
        float t=(1.5595-y)/.021,d=(ax-.0272-.0042*t)*.98+shake*1.2; h+=crease(d,(.00010+.00075*s)*uneven,.0008+.0007*s)*taper(t,.06,.55+.55*s,.16)*front; h+=.0006*s*exp(-sq((d-.004)/.004))*taper(t,.2,.9,.2)*front;
    }
    s=lineAt[6]; if(s>0.&&ax<.030&&y<1.586&&y>1.540){ // short upright lines round the lips
        float up=smoothstep(1.5605,1.5635,y),X=x/(1.+max(0.,y-1.566)*11.*up+max(0.,1.556-y)*16.),i=floor(X/.0029),f=0.; for(int k=-1;k<2;k++){ vec3 q=rnd(ivec3(int(i)+k+64,up>.5?1:2,9),seed+531); float c=(i+float(k)+.2+.6*q.x)*.0029,l=mix(.0030,.0085,q.y)*(.5+.7*s); f+=crease(X-c+shake*.6,(.00002+.00026*s)*(.35+.9*q.z),.00036+.00014*s)*smoothstep(l,l*.55,up>.5?y-1.5670-2.*sq(ax)*-6.:1.5535-y)*(up>.5?1.:.45); }
        h+=f*mix(1.,.55,lip)*smoothstep(.028,.018,ax)*front;
    }
    s=lineAt[7]; if(s>0.){ // sun-worn cheeks: a net of fine crossing lines
        vec3 q=P*vec3(1.,1.,.8); vec2 a=vec2(dot(q,vec3(.75,.66,.2)),dot(q,vec3(-.66,.75,.1))); float z=smoothstep(.020,.036,ax)*front*(1.-smoothstep(1.606,1.622,y))*smoothstep(1.525,1.545,y),n1=value(vec3(a.x*520.,a.y*95.,1.),seed+541),n2=value(vec3(a.x*95.,a.y*560.,5.),seed+543);
        h-=z*s*.00013*(smoothstep(.55,.92,n1)+smoothstep(.58,.92,n2))*uneven;
    }
    s=lineAt[8]; if(s>0.&&y<1.535){ // rings round the neck
        for(int k=0;k<3;k++){ float g=clamp(s-.2*float(k),0.,1.1); if(g<=0.)continue; float y0=(k==0?1.5030:k==1?1.4880:1.5160)-.10*max(0.,.055-P.z)*.0-1.2*sq(ax)+.0012*sin(x*90.+float(k)*2.); h+=crease(y-y0+shake*2.,(.00008+.00055*g)*uneven,.0008+.0006*g)*smoothstep(-.02,.02,P.z)*smoothstep(1.55,1.53,y); }
    }
    return h;
}
/** Red threads of old sunlight on nose and cheeks. */
float threads_(vec3 P){ if(part!=0)return 0.; float ax=abs(P.x),z=exp(-(sq(ax/.012)+sq((P.y-1.592)/.012))*.8)*smoothstep(.11,.13,P.z)+.8*exp(-(sq((ax-.043)/.016)+sq((P.y-1.594)/.013))*.8); vec3 q=P+.0016*vec3(value(P*420.,seed+551),value(P*420.,seed+552),value(P*420.,seed+553)); float a=abs(value(q*310.,seed+555)-.5),b=abs(value(q*520.,seed+557)-.5); return z*max(smoothstep(.030,.006,a),.7*smoothstep(.034,.008,b))*smoothstep(.35,.65,value(P*130.,seed+559)); }
`;
