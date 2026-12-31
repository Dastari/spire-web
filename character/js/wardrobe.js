// What she wears. The dress, the hair and the current model come from a copy of
// the game's own files, unchanged: only the pieces of its lighting that live
// elsewhere in the game are stood in for here.
import { settings, program, bind } from "./gl.js";
import { VIEW, BONES, OUTPUTS } from "./skin.js";
import { LAMPS } from "./light.js";
import { NOISE } from "./bake.js";
const STAND_IN = {
  view: VIEW + `
float footprint(vec3 p){return ahead.w*length(eye.xyz-p);}
vec3 locate(vec2 ndc,float depth){return vec3(0.);}
const float PI=3.14159265;
`,
  airlight: `uniform vec3 labMean; vec3 glow(vec3 p){return labMean*4.4;} const vec3 NIGHT=vec3(0.);`,
  dither: `float grain(){return fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));}
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}`,
  lamplight: LAMPS.replace("uniform samplerCube around;", "") + `float reaches(int s,vec3 v,float b){return 1.;}`,
  portrait: `float blocked(int i,vec3 p,float s,float b,float t){float g;return 1.-lampReach(i,p,normalize(lampDir[i]),g);}`,
};
export async function loadGame(gl, base) {
  const [figure, heroine, data] = await Promise.all([
    fetch(base + "figure.js").then((r) => r.text()), fetch(base + "heroine.js").then((r) => r.text()), fetch(base + "figure.gz").then((r) => r.blob()),
  ]);
  const { loadFigure, heroineGPU, figureVertex, figureFragment } = new Function("view", "airlight", "dither", "lamplight", "portrait",
    figure + "\n" + heroine + "\nreturn {loadFigure,heroineGPU,figureVertex,figureFragment};")(...["view", "airlight", "dither", "lamplight", "portrait"].map((k) => STAND_IN[k]));
  const rig = await loadFigure(data), costume = heroineGPU(gl, rig),
    several = figureFragment.replace("layout(location=0) out vec4 pixel;", OUTPUTS + "\nvec4 pixel;").replace("void main(){", "void herself(){") + "\nvoid main(){herself();plain(pixel.rgb);}",
    one = figureFragment;
  const programs = { full: program(gl, figureVertex, several, "#define FULL\n"), light: program(gl, figureVertex, one), mask: program(gl, figureVertex, "void main(){}", "#define MASK\n") };
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const feed = (i, d, wide, kind, normalized, whole) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(i);
    if (whole) gl.vertexAttribIPointer(i, wide, kind, 0, 0);
    else gl.vertexAttribPointer(i, wide, kind, normalized, 0, 0);
  };
  feed(0, rig.mesh.position, 4, gl.SHORT, false);
  feed(1, rig.mesh.normal, 4, gl.BYTE, true);
  feed(2, rig.mesh.bone, 4, gl.UNSIGNED_BYTE, false, true);
  feed(3, rig.mesh.weight, 4, gl.UNSIGNED_BYTE, true);
  feed(4, rig.mesh.detail, 4, gl.UNSIGNED_SHORT, false);
  // Sorted by what each triangle is, so the pieces can be drawn apart.
  const P = rig.mesh.position, D = rig.mesh.detail, I = rig.mesh.index, sets = { dress: [], hair: [], bare: [] };
  for (let t = 0; t < I.length; t += 3) {
    const i = I[t], part = P[i * 4 + 3], y = P[i * 4 + 1] / 8192, tag = D[i * 4 + 3] / 4096;
    const kind = part === 6 ? "hair" : [0, 8, 9, 11].includes(part) || (part === 10 && y > 1.5 && tag < 10) ? "bare" : "dress";
    if (kind === "dress" && y > 1.56) continue; // no earrings
    sets[kind].push(I[t], I[t + 1], I[t + 2]);
  }
  const all = new Uint16Array([...sets.dress, ...sets.hair, ...sets.bare]), n = { dress: sets.dress.length, hair: sets.hair.length, bare: sets.bare.length };
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, all, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  const range = { dress: [0, n.dress], hair: [n.dress, n.hair], bare: [n.dress + n.hair, n.bare], whole: [0, all.length] };
  let fabric;
  const fitted = new Float32Array(rig.joints * 12), lampAt = new Float32Array(20), lampHue = new Float32Array(20), tiles = new Float32Array(4);
  return {
    rig, programs, costume, triangles: Object.fromEntries(Object.entries(n).map(([k, v]) => [k, v / 3])),
    update(f, dt) {
      costume.update(f, dt);
      if (!fabric) { gl.activeTexture(gl.TEXTURE12); fabric = gl.getParameter(gl.TEXTURE_BINDING_2D); gl.activeTexture(gl.TEXTURE0 + settings.unit); }
    },
    /** The dress follows her own, narrower shoulders. */
    fit(shift) { fitted.set(rig.bones); for (const [j, d] of shift) for (let r = 0; r < 3; r++) fitted[j * 12 + r * 4 + 3] += d[r]; },
    draw(u, piece, f, light, own) {
      gl.useProgram(u.program);
      costume.bind(u, (at, tex) => { for (const k of ["dye", "weave"]) if (u[k] === at) bind(gl, u, k, tex); });
      bind(gl, u, "cloth", fabric);
      if (u.cloth) gl.uniform1i(u.cloth, u["#cloth"]);
      gl.uniform4fv(u.bones, own ? fitted : rig.bones);
      gl.uniform4f(u.stand, f.x, f.y, f.z, f.yaw);
      if (u.mirror) gl.uniform1f(u.mirror, -99);
      if (light) {
        lampAt.fill(0); lampHue.fill(0); tiles.fill(-1);
        for (let i = 0; i < light.count; i++) {
          for (let k = 0; k < 3; k++) { lampAt[i * 4 + k] = light.dirs[i][k] * 6 + (k === 2 ? 1.3 : 0); lampHue[i * 4 + k] = (light.hue[i * 3 + k] * 36.35) / 0.9216; }
          lampAt[i * 4 + 3] = 30; lampHue[i * 4 + 3] = -1; tiles[i] = i;
        }
        gl.uniform4fv(u.herLamp, lampAt); gl.uniform4fv(u.herHue, lampHue); gl.uniform4fv(u.herTile, tiles);
        if (u.labMean) gl.uniform3fv(u.labMean, light.mean);
      }
      gl.bindVertexArray(vao);
      gl.drawElements(gl.TRIANGLES, range[piece][1], gl.UNSIGNED_SHORT, range[piece][0] * 2);
    },
  };
}
// The first layer: a plain top and shorts, a thin shell over the body.
export const plainVertex = VIEW + BONES + `
uniform mat4 lens; uniform float lift; out vec3 p,normal,home; out vec2 uv;
void main(){skinned(position+direction*lift,direction,p,normal);home=rest;uv=at;
#ifdef MASK
    gl_Position=lens*vec4(p,1.);
#else
    gl_Position=clip*vec4(p,1.);
#endif
}`;
export const COVERS = `
float covers(vec3 q){float x=abs(q.x),y=q.y,fr=1./(1.+exp(-q.z/.012)),ry=mix(.075,.100,fr);
    float scoop=(sqrt(x*x/(.074*.074)+(y-1.415)*(y-1.415)/(ry*ry))-1.)*.074,t=clamp((y-1.232)/.17,0.,1.),hole=.106+.062*pow(1.-t,2.2)-x;
    float top=min(min(y-1.128,y<1.415?scoop:x-.074),y>1.232?hole:.05); return max(top,min(1.000-y,y-.742));}
`;
export const plainFragment = VIEW + OUTPUTS + LAMPS + NOISE + COVERS + `
in vec3 p,normal,home; in vec2 uv; uniform vec3 dye_; uniform float span;
void main(){
    float c=covers(home); if(c<0.)discard; vec3 N=normalize(normal),V=toward(p); if(dot(N,V)<0.)N=-N;
    float seam=smoothstep(.0095,.0085,c)*smoothstep(.0075,.0085,c),hem=smoothstep(.0085,.0,c); vec2 q=uv*span/.0016; float px=length(fwidth(q)); float rib=(sin(q.x*6.283)*.5+.5)*(1.-smoothstep(.3,.8,px)); 
    N=normalize(N+.0*V); vec3 a=dye_*(.86+.20*rib)*(1.-.45*seam)*(1.+.10*hem); a*=.92+.16*value(home*vec3(420.,300.,420.),5);
    vec3 lit=soft(N)*.95; float ndv=max(.03,dot(N,V)); vec3 s=vec3(0.);
    for(int i=0;i<lamps;i++){float g,nl=dot(N,lampDir[i]); float r=lampReach(i,p,N,g); lit+=lampHue[i]*r*max(0.,nl+.08)/1.08; vec3 H=normalize(lampDir[i]+V); s+=lampHue[i]*r*max(0.,nl)*glint(.5,max(0.,dot(N,H)),max(0.,nl),ndv,0.)*.03;}
    plain(a*lit*mix(.72,1.,smoothstep(.0,.002,c))+s+soft(N)*.05*pow5(1.-ndv)*.6);
}`;
