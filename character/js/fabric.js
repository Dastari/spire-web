// What clothes are made of: woven cloth with real threads, leather, brass and
// embroidery thread. Close up the cloth is marched through its own height
// (parallax occlusion with a shadow of its own); far away it turns into the
// average of itself, so nothing glitters.
import { VIEW, OUTPUTS } from "./skin.js";
import { LAMPS } from "./light.js";
import { NOISE } from "./bake.js";
import { settings, texture } from "./gl.js";
export const WEAVES = ["twill", "plain", "drill", "satin", "knit", "none"];
/** dye: colour and roughness. make: weave, tile size, depth of the threads (m), nap. coat: reflectance, metal, wear. */
export const CLOTHS = {
  // blouse: fine cotton with sprigs woven in; waistcoat: striped worsted; apron: waxed drill; skirt: slubbed wool
  cotton: { dye: [0.0016, 0.0015, 0.0015], rough: 0.66, weave: "plain", tile: 0.0105, depth: 0.00012, nap: 0.00036, shine: 0.0072, finish: "damask", tone: 0.34, relief: 0.00007, floats: 0.26 },
  worsted: { dye: [0.0024, 0.0022, 0.0023], rough: 0.56, weave: "twill", tile: 0.0130, depth: 0.00016, nap: 0.0006, shine: 0.012, finish: "stripe", tone: 0.75, relief: 0.00020, floats: 0.45 },
  umber: { dye: [0.0034, 0.0029, 0.0027], rough: 0.62, weave: "twill", tile: 0.0170, depth: 0.00010, nap: 0.0012, shine: 0.012, finish: "melton", tone: 0.70, relief: 0.00016, floats: 0.3 },
  leather: { dye: [0.0030, 0.0025, 0.0023], rough: 0.40, weave: "none", tile: 0.0190, depth: 0, nap: 0, shine: 0.045, finish: "hide", tone: 0.55, relief: 0.00030, floats: 0 },
  brass: { dye: [0.52, 0.33, 0.13], rough: 0.27, weave: "none", tile: 0.02, depth: 0, nap: 0, shine: 0, metal: 1 },
  satin: { dye: [0.0125, 0.0112, 0.0108], rough: 0.46, weave: "satin", tile: 0.0090, depth: 0.00005, nap: 0.0010, shine: 0.012, finish: "lawn", tone: 0.3, relief: 0.00004, floats: 0 },
  wool: { dye: [0.0016, 0.0014, 0.0014], rough: 0.78, weave: "twill", tile: 0.0230, depth: 0.00034, nap: 0.00045, shine: 0.0054, finish: "slub", tone: 1.15, relief: 0.00060, floats: 0.2 },
  drill: { dye: [0.0013, 0.0012, 0.0013], rough: 0.58, weave: "drill", tile: 0.0140, depth: 0.00016, nap: 0.00018, shine: 0.0088, finish: "waxed", tone: 0.80, relief: 0.00050, floats: 0 },
  horn: { dye: [0.0040, 0.0034, 0.0031], rough: 0.28, weave: "none", tile: 0.02, depth: 0, nap: 0, shine: 0.045 },
  bronze: { dye: [0.105, 0.056, 0.027], rough: 0.52, weave: "none", tile: 0.02, depth: 0, nap: 0, shine: 0, metal: 1 },
  sole: { dye: [0.0016, 0.0014, 0.0013], rough: 0.62, weave: "none", tile: 0.02, depth: 0, nap: 0, shine: 0.022 },
  bootleather: { dye: [0.00015, 0.00013, 0.00013], rough: 0.34, weave: "none", tile: 0.0170, depth: 0, nap: 0, shine: 0.014, finish: "calf", tone: 0.45, relief: 0.00022, floats: 0 },
  cord: { dye: [0.0034, 0.0030, 0.0030], rough: 0.50, weave: "none", tile: 0.02, depth: 0, nap: 0.0006, shine: 0.030 },
  jersey: { dye: [0.00012, 0.00012, 0.00012], rough: 0.58, weave: "knit", tile: 0.0120, depth: 0.00013, nap: 0.00004, shine: 0.0024, finish: "lawn", tone: 0.12, relief: 0.00002, floats: 0 },
  elastic: { dye: [0.00012, 0.00012, 0.00012], rough: 0.42, weave: "satin", tile: 0.0060, depth: 0.00007, nap: 0.00003, shine: 0.0040, finish: "lawn", tone: 0.10, relief: 0.00002, floats: 0 },
  lining: { dye: [0.0010, 0.0010, 0.0010], rough: 0.72, weave: "plain", tile: 0.0130, depth: 0.00018, nap: 0.00025, shine: 0.0060, finish: "lawn", tone: 0.5, relief: 0.00008, floats: 0 },
};
/** Tiles of 32 by 32 threads: height, slopes, tone. */
export async function weaveTiles(gl, S = 512) {
  const T = 32, k = S / T, t = texture(gl, gl.RGBA8, S, S, { depth: WEAVES.length, levels: Math.log2(S) + 1, min: gl.LINEAR_MIPMAP_LINEAR, wrap: gl.REPEAT }), h = new Float32Array(S * S), tone = new Float32Array(S * S), out = new Uint8Array(S * S * 4);
  const rnd = (a, b = 0) => { const x = Math.sin(a * 127.1 + b * 311.7 + 7.3) * 43758.5453; return x - Math.floor(x); }, m = (a, b) => ((a % b) + b) % b;
  const over = { twill: (i, j) => m(i + j, 4) < 2, plain: (i, j) => m(i + j, 2) < 1, drill: (i, j) => m(i + j, 4) < 3, satin: (i, j) => m(j * 3 + i, 8) !== 0 };
  // Each crossing uses one of k samples along the other thread.
  // Keep the intermediate values as doubles, as in the direct calculation.
  const warp = Array.from({ length: T }, (_, i) => rnd(i, 11)),
    weft = Array.from({ length: T }, (_, j) => rnd(j, 23)),
    round = Array.from({ length: k }, (_, a) => Math.sqrt(Math.max(0, 1 - ((a / k - 0.5) / 0.52) ** 2))),
    curl = Float64Array.from({ length: S * k }, (_, n) => 0.05 * Math.cos(6.283 * (Math.floor(n / k) / k + (n % k) / k * 1.5)));
  for (const [layer, w] of WEAVES.entries()) {
    const f = over[w], up = new Float64Array(S * T), side = new Float64Array(S * T);
    if (f) for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) {
      const c = f(i, j) ? 1 : 0;
      for (let a = 0; a < k; a++) {
        const d = a < k / 2 ? -1 : 1, z = (Math.abs(a / k - 0.5) * 2) ** 3 * 0.5, at = (j * T + i) * k + a;
        up[at] = c * (1 - z) + (f(i, m(j + d, T)) ? z : 0);
        side[at] = 1 - (c * (1 - z) + (f(m(i + d, T), j) ? z : 0));
      }
    }
    for (let y = 0; y < S; y++) { if (y % 16 === 0) await settings.easy(); for (let x = 0; x < S; x++) {
      const u = x / k, v = y / k, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j; let H = 0.5, C = 1;
      if (w === "knit") { // fine jersey: columns of small loops, each lying in the one below
        const m2 = Math.abs(a - 0.5) * 2; H = 0.06;
        for (let q = -1; q < 2; q++) { const t = b + q; if (t < -0.3 || t > 1.3) continue; const c = 0.12 + 0.62 * t, d = (m2 - c) / 0.34, lift = 0.62 + 0.38 * Math.sin(Math.min(1, Math.max(0, (t + 0.3) / 1.6)) * Math.PI), z = Math.sqrt(Math.max(0, 1 - d * d)) * lift * (0.94 + 0.06 * Math.cos(6.283 * (t * 3 + m2 * 2))); if (z > H) { H = z; C = 0.84 + 0.22 * rnd(i, m(j + q, T)); } }
      } else if (w !== "none") {
        const ax = x % k, by = y % k, at = (j * T + i) * k, ra = warp[i], rb = weft[j],
          h1 = up[at + by] * 0.55 + round[ax] * 0.40 + curl[y * k + ax] + ra * 0.05,
          h2 = side[at + ax] * 0.55 + round[by] * 0.40 + curl[x * k + by] + rb * 0.05;
        H = Math.max(h1, h2); C = h1 > h2 ? 0.90 + 0.28 * ra : 0.74 + 0.28 * rb;
      }
      h[y * S + x] = Math.min(1, Math.max(0, H)); tone[y * S + x] = C;
    } }
    await settings.easy();
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const at = y * S + x, sx = (h[y * S + ((x + 1) % S)] - h[y * S + ((x + S - 1) % S)]) * 0.5, sy = (h[((y + 1) % S) * S + x] - h[((y + S - 1) % S) * S + x]) * 0.5;
      out[at * 4] = h[at] * 255; out[at * 4 + 1] = Math.max(0, Math.min(255, 127.5 + sx * 510)); out[at * 4 + 2] = Math.max(0, Math.min(255, 127.5 + sy * 510)); out[at * 4 + 3] = Math.min(255, tone[at] * 170);
    }
    gl.activeTexture(gl.TEXTURE0 + settings.unit); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, S, S, 1, gl.RGBA, gl.UNSIGNED_BYTE, out);
  }
  gl.generateMipmap(gl.TEXTURE_2D_ARRAY); const sharp = gl.getExtension("EXT_texture_filter_anisotropic"); if (sharp) gl.texParameterf(gl.TEXTURE_2D_ARRAY, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8);
  return t;
}
/** How a piece is cut: seams, gathers, plackets, rows of stitching. */
export const CUTS = ["", "blouse", "sleeve", "cuff", "collar", "waistcoat", "band", "belt", "strap", "boot", "skirt", "under", "apron", "flap", "tail", "tab", "sole", "lace", "brass", "bandfold", "bra", "briefs", "edging"];
const TAILORING = `
float ridge(float x){return 1.-abs(fract(x)*2.-1.);}
float groove(float d,float w){return exp(-sq(d/w));}
/** a row of stitches: d away from the row, s along it */
float row(float d,float s,float pitch){float a=abs(fract(s/pitch)-.5)*2.; return .00030*exp(-sq(d/.00050))*smoothstep(.98,.55,a)-.00020*exp(-sq(d/.0011));}
// Every place that calls value() is written out in full by the driver, and two dozen of them took it six seconds. So the noise
// is asked for first, the place and the number of each, and answered in one go: twice, for some of it depends on other noise.
vec4 ask[7]; float told[7];
void answer(){for(int i=0;i<7+none;i++)told[i]=ask[i].w>0.?value(ask[i].xyz,int(ask[i].w)):0.;}
/** How high the cloth stands from its cut, in metres. h: where on the pattern, q: along the threads, e: from the side edge and from the hem */
float cut(vec3 h,vec2 q,vec2 e,vec2 g){
    float x=abs(h.x),y=h.y,s=0.,front=smoothstep(.0,.03,h.z); bool tight=g.y>.00002,worn=cutter<7||cutter>=10; for(int i=0;i<7+none;i++)ask[i]=vec4(0.);
    vec3 creased=h*vec3(24.,17.,24.); if(cutter>=10)creased=vec3(q*vec2(16.,7.),float(cutter)); if(cutter==2)creased=vec3(q.x*30.+q.y*9.,q.y*34.,float(cutter));
    vec2 collar=vec2(h.x,1.492-y); float round_=atan(collar.x,max(.004,collar.y)); vec3 fall=vec3(round_*4.2+sign(h.x)*length(collar)*5.,length(collar)*5.,1.); // folds that fall from the collar and cross toward the middle
    if(tight){vec3 z=vec3(h.x*15.,h.y*5.,h.z*15.); ask[0]=vec4(z,71.); ask[1]=vec4(z*3.,72.);}
    if(worn){ask[2]=vec4(creased,3.); ask[3]=vec4(creased*2.3+3.,5.);}
    if(cutter==1){ask[4]=vec4(fall,41.); ask[5]=vec4(fall*2.,42.);}
    else if(cutter==2){ask[4]=vec4(q*vec2(9.,7.),1.,21.); ask[5]=vec4(q*vec2(8.,11.),2.,23.);}
    else if(cutter==9){ask[4]=vec4(h*90.,61.); ask[5]=vec4(h*vec3(30.,20.,30.),51.); ask[6]=vec4(h*28.,53.);}
    else if(cutter==10||cutter==11)ask[4]=vec4(q*5.,1.,31.);
    answer(); float n0=told[0],n1=told[1],n2=told[2],n3=told[3],n4=told[4],n5=told[5],n6=told[6]; for(int i=0;i<7+none;i++)ask[i]=vec4(0.);
    float lie=g.x/.028+.55*(n0*2.-1.)+.10*(n1*2.-1.),lie2=lie*1.87+.37; vec2 gathers=vec2(q.x*13.+2.2*n4,q.y*4.2+q.x*3.5),gathers2=vec2(q.x*7.-q.y*9.+1.8*n5,q.y*24.+q.x*7.);
    if(tight){vec2 side=g.x<-.5?vec2(0.):vec2(sign(h.x),sign(h.z))*3.; ask[0]=vec4(floor(lie+.5)*1.7,side,73.); ask[1]=vec4(floor(lie2+.5)*1.3,side+9.,74.);}
    if(cutter==2){ask[4]=vec4(gathers,3.,25.); ask[5]=vec4(gathers2,5.,27.);}
    else if(cutter==9){ask[5]=vec4(h.x*24.,h.z*150.+3.*n5,1.,52.); ask[6]=vec4(h.x*22.+h.z*12.,y*120.+4.*n6,2.,54.);}
    else if(cutter==10||cutter==11)ask[4]=vec4(q.x*9.+1.5*n4,q.y*1.6,float(cutter),33.);
    answer();
    if(tight){ // cloth that has no room, drawn in by what is worn over it: folds at right angles to that, each of its own depth
        float a=lie,b=lie2,e1=.35+1.2*told[0],e2=told[1]; s+=g.y*(e1*(pow(.5+.5*cos(6.2831853*a),.62)-.6)+.45*e2*(pow(.5+.5*cos(6.2831853*b),.62)-.6));
    }
    if(worn){ // soft creases of worn cloth
        float w=cutter==1||cutter==2||cutter==3?1.:cutter==5?.45:cutter==4?.2:.55; s+=w*.0016*(n2-.5)+w*.0007*(n3-.5);
    }
    if(cutter==1){
        float a=round_,r=length(collar),g=front*smoothstep(.030,.055,r)*smoothstep(.24,.10,r);
        float f=a*11.+sign(h.x)*(3.2*r/.1)+1.9*n4+.8*sin(r*37.),q1=abs(cos(f)),q2=abs(cos(f*1.73+1.3+n5*2.)); s+=g*(.0030*(pow(q1,.8)-.6)+.0014*(pow(q2,.8)-.6)); s-=.0009*(1.-front)*groove(h.x,.0011);
    }else if(cutter==2){
        float r=q.x*6.2831853/.0125,m=1.6*sin(q.x*35.)+.8*sin(q.x*83.+2.); s+=.0007*exp(-q.y/.022)*(sin(r+m)+.4*sin(2.*r+m*1.7)); // gathers at the head, then folds that run down and bunch above the cuff
        float f1=told[4],f2=told[5],low_=smoothstep(.20,.40,q.y);
        s+=.0016*(1.-low_*.6)*(1.-abs(f1*2.-1.)-.55)*smoothstep(.0,.05,q.y)+.0014*low_*(1.-abs(f2*2.-1.)-.55);
    }else if(cutter==4){ s+=row(y-1.5385,atan(h.x,h.z)*.06,.0026);
    }else if(cutter==5){
        { float d=y-1.1500; s+=.0006*sqrt(max(0.,1.-sq(min(0.,(d-.0009)/.0009))))*smoothstep(.0085,.0070,d)+row(d-.0060,atan(h.x,h.z-.02)*.13,.0028); }
        float a=.056+.62*max(0.,y-1.235)*max(0.,y-1.235)*4.+.05*max(0.,1.20-y),b=.052+.30*max(0.,y-1.20); float d=x-mix(b,a,front); s-=.0011*groove(d,.0011); s+=.00022*smoothstep(-.004,-.001,d)*smoothstep(.004,.001,d);
        s-=(1.-front)*.0011*groove(h.x,.0011); s+=front*(.0007*smoothstep(-.0105,-.0095,h.x)+row(h.x+.0075,y,.0026)*step(y,1.31)); s+=(1.-smoothstep(.0,.0015,abs(h.z+.004)))*-.0005; { vec2 o=vec2(h.x,y-1.3105); float r=length(o),t=atan(o.y,abs(o.x)); s+=front*.0016*exp(-r/.045)*smoothstep(.004,.016,r)*(pow(abs(cos(t*4.3+.5*sin(r*90.))),.8)-.6); }
    }else if(cutter==6||cutter==14){ s+=.00030*smoothstep(.0,.002,e.x-.0062)*0.; s+=row(e.x-.0052,q.y,.0030); if(cutter==14){ s+=row(e.y-.0090,q.x,.0030); float d=min(e.x,e.y); s+=.0007*sqrt(max(0.,1.-sq((d-.0008)/.0008))); }
    }else if(cutter==7){ s+=0.;
    }else if(cutter==8){ float d=min(q.y,.0326-q.y); s+=.5*row(d-.0058,q.x,.0030)-.00030*groove(d-.0078,.0006);
    }else if(cutter==9){ // boots; h: across, up, along. The same lines as the pattern: quarters over the vamp, counter
        float X=h.x/.045,u=h.z,seam=.088+.074*smoothstep(.012,.096,y)-u,gap=x-(.0035+.0095*smoothstep(.100,.166,y)),d=u>.052?min(seam,gap):seam,back=.100-.050*sq(clamp(u/.078,0.,2.))-y;
        float along=u>.052&&gap<seam?y:h.x*1.3+y; s+=.00085*smoothstep(-.0007,.0007,d)-.0003*groove(d+.0006,.0008); s+=.8*(row(d-.0028,along,.0021)+row(d-.0052,along,.0021)); s+=row(back-.0022,u,.0019);
        float top=smoothstep(.030,.052,y),t=h.x*22.2,off=clamp(1.25-abs(t)*.8,0.,1.); // arcs where the toes bend, folds round the ankle
        #define FOLD(at,deep,wide) { float d_=at; s+=(deep)*(exp(-sq(d_/(wide)))-.62*exp(-sq((d_-(wide)*1.7)/((wide)*1.3)))); }
        { float w_=.0016*n4-.0008; FOLD(u-(.1805-.016*t*t+.0016*sin(t*4.))+w_,.0010*top*off,.0030) FOLD(u-(.1905-.010*t*t+.0016*sin(t*4.+.4))+w_,.0013*top*off,.0032) FOLD(u-(.2000-.013*t*t+.0016*sin(t*4.+1.1))+w_,.0009*top*off,.0026) FOLD(u-(.1690-.020*t*t+.0016*sin(t*4.+2.))+w_,.0006*top*off,.0030) FOLD(u-(.2140-.010*t*t+.001*sin(t*4.+.6)),.0008*top*off,.0022) FOLD(u-(.2200-.010*t*t+.001*sin(t*4.+.9)),.0005*top*off,.0018) }
        float ur=u<.06?u:.06+(u-.06)*.763,ang=atan(h.x,ur-.046),side=clamp((abs(ang)-.55)/.5,0.,1.)*clamp((3.-abs(ang))/.5,0.,1.);
        #define ROUND_(h0,am,a1,p1) FOLD(y-((h0)+(a1)*sin(ang*1.5+(p1))+.003*sin(ang*4.+(p1)*2.)),(am)*side*clamp(.55+.6*sin(ang*2.3+(p1)*3.),0.,1.),.0040)
        ROUND_(.114,.0013,.010,.3) ROUND_(.128,.0016,.014,1.2) ROUND_(.145,.0013,.012,2.4) ROUND_(.166,.0011,.016,.8) ROUND_(.192,.0009,.018,2.9) ROUND_(.220,.0007,.014,1.7)
        float bend=smoothstep(.16,.180,u)*smoothstep(.226,.204,u)*smoothstep(.035,.055,y); s-=.00022*bend*smoothstep(.62,.95,1.-abs(2.*told[5]-1.)); // fine creases where the toes bend
        float neck=smoothstep(.095,.110,y)*smoothstep(.235,.17,y)*smoothstep(.055,.040,u); s-=.00020*neck*smoothstep(.60,.95,1.-abs(2.*told[6]-1.));
    }else if(cutter==16){ s-=.0004*groove(fract(y/.0062)*.0062-.0031,.0005)*step(h.z,.078)*step(y,.050);
    }else if(cutter==17){ float a=q.x/.0030,b=q.y; float s1=abs(sin(3.14159*(a+b*3.))),s2=abs(sin(3.14159*(a-b*3.))); s+=.00026*max(s1*step(.5,fract(a*.5+b)),s2); /* braided cord: strands over and under */
    }else if(cutter==10||cutter==11){
        float r=q.x*6.2831853/.0135,m=1.3*sin(q.x*41.)+.9*sin(q.x*97.+1.); s+=.0011*exp(-q.y/.035)*(sin(r+m)+.4*sin(2.*r+m*1.7)); s+=.0030*(1.-abs(told[4]*2.-1.)-.55)*smoothstep(.02,.15,q.y); s+=.00022*smoothstep(.0245,.0235,e.y)+row(e.y-.0240,q.x,.0034);
    }else if(cutter==12||cutter==13){ float d=min(e.x,e.y); s+=.00025*smoothstep(.0115,.0105,d)+row(d-.0110,e.x<e.y?q.y:q.x,.0032);
    }else if(cutter==22){ s+=.6*row(q.y-.0040,q.x,.0022); // the turned edge of the first layer
    }else if(cutter==15){ s+=.0010*sin(q.x*6.2831853/.0085+1.2*sin(q.y*40.))*smoothstep(.0,.05,q.y); 
    }
    return s;
}`;
export const clothFragment = VIEW + OUTPUTS + LAMPS + NOISE + `
in vec3 p,normal,home; in vec2 uv; in vec2 edge,fold; in float pleat; flat in ivec2 stuff;
uniform highp sampler2DArray weaves; uniform sampler2D stitches; uniform highp sampler2DArray finish; uniform vec4 dye[16],make[16],coat[16],last[16]; /* last: picture, metres of one repeat, tone, relief */ uniform vec4 frames[2]; uniform vec4 thread; uniform vec4 soil; uniform vec3 mudColour; // frames: left, top, 1/width, 1/height; thread: colour, roughness; soil: wet, mud, soot, dust
int cutter;
` + TAILORING + `
vec4 sewn(vec2 q,vec2 dx,vec2 dy){
    int c=cutter==14?0:1; float side=home.x>0.?-1.:1.; vec4 f=frames[c]; vec2 s=(vec2(q.x*side,q.y)-f.xy)*f.zw; if(s.x<=.004||s.x>=.996||s.y<=0.||s.y>=1.)return vec4(0.,.5,.5,0.); s.x=(s.x+float(c))*.5;
    vec2 k=vec2(side*f.z*.5,f.w); vec4 t=textureGrad(stitches,s,dx*k,dy*k); vec2 d=(t.gb*2.-1.-(1.-t.a)*0.); return vec4(t.r,d*vec2(1.,side),t.a);
}
float charlie(float nh,float r){float i=1./r,s2=max(1e-4,1.-nh*nh);return (2.+i)*pow(s2,i*.5)*.5;}
float aniso(float at,float ab,float th,float bh,float nh,float tv,float bv,float nv,float tl,float bl,float nl){
    float a2=at*ab; vec3 v=vec3(ab*th,at*bh,a2*nh); float w=a2/max(1e-7,dot(v,v)),D=a2*w*w; float gv=nl*length(vec3(at*tv,ab*bv,nv)),gl=nv*length(vec3(at*tl,ab*bl,nl)); return D*.5/max(gv+gl,1e-5);
}
vec3 bump(vec3 N,vec3 px,vec3 py,float hx,float hy){vec3 r1=cross(py,N),r2=cross(N,px); float d=dot(px,r1); vec3 g=sign(d)*(hx*r1+hy*r2); return normalize(max(abs(d),1e-12)*N-g);}
void main(){
    int k=stuff.x; cutter=stuff.y; vec4 D=dye[k],M=make[k],K=coat[k]; vec3 N=normalize(normal),V=toward(p); vec3 px=dFdx(p),py=dFdy(p),flat_=cross(px,py); flat_*=dot(flat_,V)<0.?-1.:1.; bool inner=dot(N,flat_)<0.; if(inner)N=-N; if(dot(N,V)<.02)N=normalize(N+V*(.02-dot(N,V))); vec2 ux=dFdx(uv),uy=dFdy(uv); float det=ux.x*uy.y-ux.y*uy.x; vec3 T=(px*uy.y-py*ux.y)*(det<0.?-1.:1.); T-=N*dot(N,T); T=normalize(T+vec3(1e-9,0.,0.)); vec3 B=cross(N,T); if(dot(B,(py*ux.x-px*uy.x)*(det<0.?-1.:1.))<0.)B=-B;
    float foot=max(length(px),length(py)); vec3 vt=vec3(dot(V,T),dot(V,B),max(.06,dot(V,N)));
    vec2 q=uv; int layer=int(M.x); vec4 Q=last[k]; bool hide=k==3||k==11; bool sews=k==2&&!inner; float size=M.y,deep=M.z; vec2 wx=ux/size*1.7,wy=uy/size*1.7;
    const float TALL=.00115; float room=deep+(sews?TALL:0.),lit_=1.; 
    float near=(1.-smoothstep(.00012,.00030,foot))*step(1e-6,room)*step(float(layer),4.5);
#ifdef FULL
    if(near>.01){ // walk down through the cloth until the line of sight meets a thread
        const int S=12; vec2 run=-vt.xy/max(.28,vt.z)*room*near; float step_=1./float(S),d=0.,was=1.,h=1.; vec2 a=uv-run*.5; 
        for(int i=0;i<=S;i++){ d=float(i)*step_; vec2 z=a+run*d; h=textureGrad(weaves,vec3(z/size,M.x),wx,wy).r*deep; if(sews){vec4 t=sewn(z,ux,uy); h=max(h*(1.-.6*t.a),t.r*TALL+deep*.55*t.a);} h/=room; float gap=1.-d-h; if(gap<=0.){d-=step_*(-gap)/max(1e-5,was-gap);break;} was=gap; }
        q=a+run*clamp(d,0.,1.);
    }
#endif
    // ---- seams, gathers, creases
    float s0,s1,s2; { vec3 hx=dFdx(home),hy=dFdy(home); vec2 ex=dFdx(edge),ey=dFdy(edge),gx=dFdx(fold),gy=dFdy(fold),fo=fold; float jump=1.-smoothstep(1.6,2.4,max(abs(gx.x)/(length(hx)+1e-7),abs(gy.x)/(length(hy)+1e-7))); fo.y*=jump; gx.y*=jump; gy.y*=jump; // where one direction of the folds ends and another begins there is none
      for(int i=0;i<3+none;i++){ float x=i==1?1.:0.,y=i==2?1.:0.,s=cut(home+hx*x+hy*y,q+ux*x+uy*y,edge+ex*x+ey*y,fo+gx*x+gy*y); if(i==0)s0=s; else if(i==1)s1=s; else s2=s; } } vec4 z=vec4(.5,.5,0.,.5); vec2 rise=vec2(0.); if(Q.x>=0.){ vec2 zx=ux/Q.y,zy=uy/Q.y; z=textureGrad(finish,vec3(q/Q.y,Q.x),zx,zy); float d=max(.6,foot/Q.y*512.); rise=vec2(textureGrad(finish,vec3((q+ux/foot*d*Q.y/512.)/Q.y,Q.x),zx,zy).g-z.g,textureGrad(finish,vec3((q+uy/foot*d*Q.y/512.)/Q.y,Q.x),zx,zy).g-z.g)*Q.w*foot/(d*Q.y/512.); }
    vec3 n=bump(N,px,py,s1-s0+rise.x,s2-s0+rise.y); if(inner)n=N; float over=z.b*K.w;
    vec4 w=layer<5?textureGrad(weaves,vec3(q/size,M.x),wx,wy):vec4(.5,.5,.5,.667); vec2 sl=(w.gb-.5)*4.*512.*.5/size*deep*.5; vec4 t=vec4(0.); vec2 way=vec2(1.,0.); float cover=0.;
    if(sews){ t=sewn(q,ux,uy); cover=t.a; float e=max(.00026,foot*.7); float hx=sewn(q+vec2(e,0.),ux,uy).r-t.r,hy=sewn(q+vec2(0.,e),ux,uy).r-t.r; sl=sl*(1.-cover)+vec2(hx,hy)*TALL/e*.9; float l=length(t.gb); way=l>.02?t.gb/l:way; float a=.5*atan(way.y,way.x); way=vec2(cos(a),sin(a)); }
    if(any(isnan(sl)))sl=vec2(0.); vec3 n1=normalize(n-T*sl.x-B*sl.y); if(dot(n1,V)<.03)n1=normalize(n1+V*(.03-dot(n1,V))); 
    float under=sews?clamp((textureGrad(stitches,vec2(0.),vec2(0.),vec2(0.)).r)*0.+sewn(q,ux+vec2(.0016,0.),uy+vec2(0.,.0016)).a-cover*.7,0.,1.):0.; // shade beside the thread
    float hollow=mix(1.,.45+.62*w.r,layer<4?.65:0.),ao=clamp(1.+min(0.,s0)*330.,.35,1.)*mix(1.,.42,smoothstep(.15,-1.,pleat))*(1.-.45*under)*(inner?.35:1.);
    // ---- colour
    float mottle=value(home*vec3(60.,38.,60.),2)*.6+value(home*170.,4)*.4,wear=smoothstep(.45,1.1,mottle+max(0.,s0*260.)); vec3 a=D.rgb*(layer<5?w.a*1.5:1.)*(.88+.24*mottle)*(K.y>.5?1.:1.+.18*wear)*max(.25,1.+Q.z*2.*(z.r-.5)); float rough=D.a,sheen=M.w,F0=K.x,metal=K.y;
    rough=clamp(rough+(z.a-.5)*(hide?.55:.35),.18,.9); if(hide)a+=a*vec3(1.6,1.05,.7)*smoothstep(.45,1.,z.b+max(0.,s0*500.))*K.z;
    if(cutter==14&&!inner){ float gilt=1.-smoothstep(.0015-foot*.5,.0015+foot*.5+.0002,min(edge.x,edge.y)); a=mix(a,dye[9].rgb,gilt); rough=mix(rough,dye[9].a,gilt); metal=step(.35,gilt); } // the fine bronze cord round a hanging band
    if(metal>.5){ float tarnish=smoothstep(.35,.75,mottle); a*=mix(vec3(1.),vec3(.46,.40,.34),tarnish*.75); rough=mix(rough,.55,tarnish*.6); }
    // mud and soot from the street, water
    float up=1.-smoothstep(.02,.16+.34*soil.y,home.y+.10*value(home*22.,4)),mud=soil.y*up*smoothstep(.25,.6,value(home*48.,3)+up*.5); a=mix(a,mudColour*(.7+.5*mottle),mud*(1.-metal)); a=mix(a,vec3(.006),soil.z*.6*smoothstep(.3,.8,mottle)); 
    float wet=soil.x*(layer==5?.0:1.); a*=1.-.45*wet*(1.-mud*.4); sheen*=1.-.85*wet; float film=wet*.55; 
    vec3 dust=vec3(.20,.165,.125); a=mix(a,dust,soil.w*.05*smoothstep(.2,.9,n1.z+.3*mottle));
    float nv=max(.03,dot(n1,V)); vec3 lit=soft(n1)*ao*hollow,shine=vec3(0.),R=reflect(-V,n1); vec3 tt=normalize(T*way.x+B*way.y-n1*dot(n1,T*way.x+B*way.y)),bb=cross(n1,tt); 
    vec3 silver=thread.rgb*(.45+.62*smoothstep(.15,.80,t.r))*(.82+.36*value(home*90.,2)); 
    // ---- surroundings
    vec3 back=soft(R)*.5+textureLod(around,R,clamp(rough*6.5,0.,6.)).rgb*.5; float fr=pow5(1.-nv); 
    vec3 env=metal>.5?textureLod(around,R,rough*6.5).rgb*(a+(1.-a)*fr*.6)*ao:back*(F0+(1.-F0)*fr*(1.-rough)*(hide||layer==3?.8:.10))*ao*hollow+lit*sheen*.7*(1.-nv)*(1.-nv); env+=film*textureLod(around,R,2.2).rgb*(.02+.98*fr*.5)*ao;
    vec3 rt=normalize(mix(n1,cross(cross(tt,V),tt),.55)); vec3 env2=textureLod(around,reflect(-V,rt),3.6).rgb*silver*ao;
    vec3 hues=vec3(0.),thr=vec3(0.);
    for(int i=0;i<lamps;i++){
        vec3 L=lampDir[i]; float g,nl=dot(n1,L); if(max(nl,dot(N,L))<=-.12)continue; float r=lampReach(i,p,N,g); 
#ifdef FULL
        if(near>.01&&nl>0.){ // the threads' own shadow
            vec3 lt=vec3(dot(L,T),dot(L,B),max(.12,dot(L,N))); float h0=textureGrad(weaves,vec3(q/size,M.x),wx,wy).r*deep; if(sews)h0=max(h0*(1.-.6*cover),t.r*TALL+deep*.55*cover); float s=0.; 
            for(int j=1;j<=5+none;j++){ float f=float(j)/5.; f*=f; vec2 z=q+lt.xy/lt.z*(room-h0)*f; float h=textureGrad(weaves,vec3(z/size,M.x),wx,wy).r*deep; if(sews){vec4 u=sewn(z,ux,uy); h=max(h*(1.-.6*u.a),u.r*TALL+deep*.55*u.a);} s=max(s,(h-h0-(room-h0)*f)/(room*.22)); } r*=mix(1.,1.-.82*clamp(s,0.,1.),near); }
#endif
        vec3 light=lampHue[i]*r; lit+=light*max(0.,nl+.06)/1.06*mix(1.,hollow,.5); if(nl<=0.)continue;
        vec3 H=normalize(L+V); float nh=max(0.,dot(n1,H)),vh=max(0.,dot(V,H)),F=pow5(1.-vh); hues=light*nl;
        if(cover<.99){ if(layer==3)shine+=hues*aniso(.16,.42,dot(T,H),dot(B,H),nh,dot(T,V),dot(B,V),nv,dot(T,L),dot(B,L),nl)*(F0+(1.-F0)*F)*ao; 
            else shine+=hues*glint(rough*rough,nh,nl,nv,lampSize[i])*(metal>.5?a+(1.-a)*F:vec3(F0+(1.-F0)*F)*hollow)*ao; if(over>.01&&layer!=3)shine+=hues*over*aniso(.40,.17,dot(T,H),dot(B,H),nh,dot(T,V),dot(B,V),nv,dot(T,L),dot(B,L),nl)*(.030+.97*F)*ao; if(sheen>0.)shine+=hues*sheen*charlie(nh,.42)*.25/(nl+nv-nl*nv)*3.14*ao; if(film>0.)shine+=hues*film*glint(.06,nh,nl,nv,lampSize[i])*(.02+.98*F); }
        if(cover>.01)thr+=hues*aniso(thread.a*.62,thread.a*1.55,dot(tt,H),dot(bb,H),nh,dot(tt,V),dot(bb,V),nv,dot(tt,L),dot(bb,L),nl)*(silver+(1.-silver)*F*.5);
    }
    vec3 c=metal>.5?shine+env:a*lit+shine+env; if(cover>0.)c=mix(c,thr+env2+silver*lit*.10,cover);
    plain(c);
}`;
