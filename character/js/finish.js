// The larger character of each cloth, above the single thread: the sprigs woven
// into the blouse, the shadow stripe of the waistcoat, the slubs of the skirt,
// the waxed face of the apron, felted cloth, worn leather. One repeating picture
// per cloth. r: tone, g: height, b: how much the thread floats (satin face),
// a: roughness. Made once at the start, with mip levels, so it never flickers.
import { settings, program, bind, texture, SCREEN, screen } from "./gl.js";
import { NOISE } from "./bake.js";
/** name: metres one repeat covers */
export const FINISHES = { damask: 0.074, stripe: 0.096, slub: 0.170, waxed: 0.260, melton: 0.200, lawn: 0.120, hide: 0.230, calf: 0.170 };
const NAMES = Object.keys(FINISHES);
const MAKE = NOISE + `
in vec2 uv; layout(location=0) out vec4 o; uniform int kind; uniform sampler2D motif;
vec2 r2(ivec2 c,ivec2 n,int salt){c=((c%n)+n)%n; return rnd(ivec3(c,salt),salt).xy;}
/** smooth noise that repeats: n cells across and down */
float wave(vec2 p,ivec2 n,int salt){vec2 q=p*vec2(n); ivec2 i=ivec2(floor(q)); vec2 f=fract(q); f=f*f*(3.-2.*f); float r=0.; for(int k=0;k<4+none;k++){ivec2 o=ivec2(k&1,k>>1); r+=r2(i+o,n,salt).x*(o.x==0?1.-f.x:f.x)*(o.y==0?1.-f.y:f.y);} return r;}
float cloud(vec2 p,ivec2 n,int salt){float a=.5,s=0.,w=0.; for(int i=0;i<5+none;i++){s+=a*wave(p,n,salt+i); w+=a; a*=.55; n*=2;} return s/w;}
float cell(vec2 p,ivec2 n,int salt,out float edge,out vec2 id){vec2 q=p*vec2(n); ivec2 i=ivec2(floor(q)); float a=9.,b=9.; for(int y=-1;y<2+none;y++)for(int x=-1;x<2+none;x++){ivec2 c=i+ivec2(x,y); vec2 r=r2(c,n,salt); float d=length(q-vec2(c)-.1-.8*r); if(d<a){b=a;a=d;id=r;}else b=min(b,d);} edge=b-a; return a;}
float ridge(float x){return 1.-abs(2.*x-1.);}
void main(){
    vec2 u=uv; float tone=.5,high=.5,floats=0.,rough=.5; vec2 id; float e;
    float warp=wave(u,ivec2(256,5),1)-.5,weft=wave(u,ivec2(5,256),2)-.5; // no thread is quite like the next
    if(kind==0){ // blouse: fine cotton, sprigs in satin on a plain ground
        float m=texture(motif,u).r,soft=textureLod(motif,u,3.).r; floats=m; tone+=.10*(warp+weft)+.16*(m-.25)+.10*(cloud(u,ivec2(6),5)-.5); high=.35+.40*m+.25*(soft-.3)+.10*(cloud(u,ivec2(9),9)-.5); rough=.62-.30*m;
    }else if(kind==1){ // waistcoat: worsted with a shadow stripe, herringbone turning at every stripe
        float x=u.x*12.,s=fract(x),k=floor(x); bool odd=mod(k,2.)>.5; float zig=fract((u.x*(odd?1.:-1.)+u.y)*48.); float line=exp(-sq((s-.5)/.045))+.55*exp(-sq((s-.38)/.022))+.55*exp(-sq((s-.62)/.022));
        tone+=.10*(ridge(zig)-.5)+.17*line+.13*warp+.05*weft+(odd?.025:-.025); high=.45+.16*(ridge(zig)-.5)+.36*line; floats=line; rough=.60-.18*line+.06*(ridge(zig)-.5);
    }else if(kind==2){ // skirt: heavy wool, uneven yarn, slubs that run down the cloth
        float s=0.,a=.5; ivec2 n=ivec2(96,3); for(int i=0;i<4+none;i++){s+=a*(wave(u,n,20+i)-.5); a*=.75; n=ivec2(n.x+61,n.y*2+1);} float slub=smoothstep(.70,.95,wave(u,ivec2(150,17),31))*smoothstep(.35,.8,wave(u,ivec2(23,7),32)),across=smoothstep(.80,.97,wave(u,ivec2(13,170),33))*smoothstep(.5,.9,wave(u,ivec2(6,19),34)),fleck=smoothstep(.86,.97,wave(u,ivec2(190,190),35))*step(.55,wave(u,ivec2(40),36));
        float deep=smoothstep(.62,.95,ridge(wave(u,ivec2(26,2),37)))*smoothstep(.3,.7,wave(u,ivec2(9,5),38)); // soft ribs, like bark
        tone+=.55*s+.24*slub+.16*across+.30*fleck-.16*deep+.12*(cloud(u,ivec2(4,3),39)-.5); high=.5+.40*s+.34*slub+.24*across+.10*fleck-.22*deep; rough=.70-.12*slub; floats=.25*slub;
    }else if(kind==3){ // apron: dense cotton, waxed, rubbed along the creases
        float c=cloud(u,ivec2(4),40),d=cloud(u+.05*vec2(c),ivec2(3,5),45); float brush=0.,a=.5; vec2 q=vec2(u.x+u.y,u.y-u.x); for(int i=0;i<3+none;i++){brush+=a*(wave(vec2(q.x,q.y),ivec2(50<<i,10<<i),50+i)-.5); a*=.6;}
        float crease=0.; for(int i=0;i<3+none;i++){float n=wave(u+.02*vec2(c,d),ivec2(3+i*2,4+i),55+i); crease+=smoothstep(.90,1.,ridge(n))*smoothstep(.35,.7,wave(u,ivec2(5+i),60+i))*(1.-.25*float(i));}
        tone+=.42*(d-.5)+.20*brush+.18*crease; high=.5+.24*(c-.5)+.10*brush+.26*crease; rough=.50+.26*(c-.5)+.10*crease; floats=0.;
    }else if(kind==4){ // bands: fulled wool, short fibres lying every way
        float f=0.,a=.5; for(int i=0;i<4+none;i++){float t=float(i)*.785; ivec2 n=i==0?ivec2(210,60):i==1?ivec2(150,150):i==2?ivec2(60,210):ivec2(230,170); f+=a*(wave(u,n,70+i)-.5); a*=.85;} float c=cloud(u,ivec2(5),75),rub=smoothstep(.55,.85,cloud(u,ivec2(3,2),80));
        float nick=smoothstep(.93,1.,ridge(wave(u,ivec2(7,5),84)))*smoothstep(.6,.85,wave(u,ivec2(11,9),85)); tone+=.24*f+.30*(c-.5)+.10*rub+.14*nick; high=.5+.20*f+.10*(c-.5)+.10*nick; rough=.62-.14*rub;
    }else if(kind==5){ // lining and underskirt: plain cotton
        tone+=.20*warp+.20*weft+.12*(cloud(u,ivec2(5),90)-.5); high=.5+.14*(warp+weft); rough=.66;
    }else{ // hides: pores in groups, stretch lines, scuffs; the calf is finer
        bool calf=kind==7; float c=cloud(u,ivec2(4),100+kind),p=cell(u,calf?ivec2(150):ivec2(110),104,e,id); float grain=smoothstep(.0,.32,e)-.5,pore=exp(-p*p/.05)*step(.55,id.x);
        float line=0.; for(int i=0;i<3+none;i++){float n=wave(u+.015*vec2(c),ivec2(3+2*i,9+6*i),110+i); line+=smoothstep(.92,1.,ridge(n))*smoothstep(.45,.75,wave(u,ivec2(6+i,5+i),114+i));}
        float scuff=smoothstep(.60,.92,cloud(u,ivec2(9,3),118)*.7+.3*wave(u,ivec2(30,190),121));
        tone+=.34*(c-.5)+.10*grain-.14*pore-.16*line+.36*scuff; high=.55+.10*grain-.20*pore-.34*line+.10*(c-.5); rough=.46+.30*(c-.5)+.26*scuff+.10*pore-.08*grain; floats=scuff;
    }
    o=clamp(vec4(tone,high,floats,rough),0.,1.);
}`;
/** The sprig of the filigree, drawn as a repeating pattern: white where satin floats. */
function sprigs(lines, S) {
  const c = document.createElement("canvas"), g = c.getContext("2d"); c.width = c.height = S; g.fillStyle = "#000"; g.fillRect(0, 0, S, S); g.lineCap = g.lineJoin = "round"; g.strokeStyle = g.fillStyle = "#fff";
  const all = lines.flatMap((l) => l.points), lo = [0, 1].map((k) => Math.min(...all.map((p) => p[k]))), hi = [0, 1].map((k) => Math.max(...all.map((p) => p[k]))), mid = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2], tall = hi[1] - lo[1];
  const one = (x, y, size, turn, flip) => { for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { g.save(); g.translate((x + i) * S, (y + j) * S); g.rotate(turn); g.scale((flip * size * S) / tall, (size * S) / tall); g.translate(-mid[0], -mid[1]);
    for (const l of lines) { g.beginPath(); if (l.knot) { g.arc(...l.points[0], l.width * 1.5, 0, 7); g.fill(); continue; } l.points.forEach((p, k) => (k ? g.lineTo(...p) : g.moveTo(...p))); const shut = l.points.length > 6 && Math.hypot(l.points[0][0] - l.points.at(-1)[0], l.points[0][1] - l.points.at(-1)[1]) < 0.5; if (shut) { g.globalAlpha = 0.55; g.fill(); g.globalAlpha = 1; } g.lineWidth = Math.max(1.5, l.width * 1.6); g.stroke(); } g.restore(); } };
  // Half-drop: every other row steps aside and faces the other way; small ones fill the gaps.
  one(0.25, 0.25, 0.62, 0.4, 1); one(0.75, 0.75, 0.62, -0.4, -1); one(0.72, 0.2, 0.46, 2.5, 1); one(0.22, 0.72, 0.46, -2.5, -1); one(0.5, 0.48, 0.34, 1.2, 1); one(0, 0, 0.34, -1.9, -1); one(0.48, 0.02, 0.26, 0.2, -1); one(0.0, 0.5, 0.26, 2.9, 1);
  return c;
}
export function createFinish(gl) {
  const make = program(gl, SCREEN, MAKE);
  return (lines, S = 512) => {
    const L = Math.log2(S) + 1, drawn = sprigs(lines, 1024), m = texture(gl, gl.RGBA8, 1024, 1024, { levels: 11, min: gl.LINEAR_MIPMAP_LINEAR, wrap: gl.REPEAT }); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, drawn); gl.generateMipmap(gl.TEXTURE_2D);
    const t = texture(gl, gl.RGBA8, S, S, { depth: NAMES.length, levels: L, min: gl.LINEAR_MIPMAP_LINEAR, wrap: gl.REPEAT }), f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.viewport(0, 0, S, S); gl.useProgram(make.program); bind(gl, make, "motif", m);
    NAMES.forEach((_, i) => { gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, t, 0, i); gl.drawBuffers([gl.COLOR_ATTACHMENT0]); gl.uniform1i(make.kind, i); screen(gl); });
    gl.activeTexture(gl.TEXTURE0 + settings.unit); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); const sharp = gl.getExtension("EXT_texture_filter_anisotropic"); if (sharp) gl.texParameterf(gl.TEXTURE_2D_ARRAY, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(f); gl.deleteTexture(m); return t;
  };
}
export const finishOf = (name) => NAMES.indexOf(name);
