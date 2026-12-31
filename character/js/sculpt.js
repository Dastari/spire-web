// Likeness by hand: soft pushes on the face, fitted to a picture, and the
// mouth: where the lips end, the groove above them, the corners.
/** list: [x, y, z, reach, dx, dy, dz] in metres and millimetres; given for her left, mirrored to the right. x = 0 lies on the middle line.
    An eighth value, 1, marks a push that carries the eye with it: whole within 19 mm, then fading over its reach. */
export function carve(points, rest, count, list, eyes) {
  const soft = list.filter((p) => !p[7]), whole = list.filter((p) => p[7]), hold = (d, r) => (d < 0.019 ? 1 : Math.exp(-((d - 0.019) ** 2) / (2 * r * r)));
  for (let i = 0; i < count; i++) {
    const k = i * 3, x = rest[k], y = rest[k + 1], z = rest[k + 2]; if (y < 1.45 || z < 0) continue;
    let ax = 0, ay = 0, az = 0;
    for (const [cx, cy, cz, r, dx, dy, dz] of soft) {
      const e = (y - cy) ** 2 + (z - cz) ** 2, q = 2 * r * r, a = (x - cx) ** 2 + e; if (a < 9 * r * r) { const w = Math.exp(-a / q); ax += (cx ? dx : 0) * w; ay += dy * w; az += dz * w; }
      if (!cx) continue; const b = (x + cx) ** 2 + e; if (b < 9 * r * r) { const w = Math.exp(-b / q); ax -= dx * w; ay += dy * w; az += dz * w; }
    }
    let near = 9; for (const e of eyes) near = Math.min(near, Math.hypot(x - e[0], y - e[1], z - e[2])); const s = Math.min(1, Math.max(0, (near - 0.0145) / 0.006)) * 0.001;
    points[k] += ax * s; points[k + 1] += ay * s; points[k + 2] += az * s;
    for (const [cx, cy, cz, r, dx, dy, dz] of whole) for (const m of [1, -1]) { const w = hold(Math.hypot(x - m * cx, y - cy, (z - cz) * 0.7), r) * 0.001; points[k] += m * dx * w; points[k + 1] += dy * w; points[k + 2] += dz * w; }
  }
  for (const [cx, cy, cz, r, dx, dy, dz] of whole) for (const e of eyes) { const w = hold(Math.hypot(Math.abs(e[0]) - cx, e[1] - cy, (e[2] - cz) * 0.7), r) * 0.001; e[0] += Math.sign(e[0]) * dx * w; e[1] += dy * w; e[2] += dz * w; }
}
/** Where the ear sits: { low, high } are the shifts of the lobe and of the ear's top as [outwards, up, ahead] in millimetres, lobe: how much fuller, 0..1.
    The skin round the ear goes along and lets go over a finger's width. */
export function seat(points, rest, count, set) {
  const [l, h] = [set.low || [0, 0, 0], set.high || [0, 0, 0]], full = set.lobe || 0, c = [0.0755, 1.5775, 0.017];
  for (let i = 0; i < count; i++) {
    const k = i * 3, x = rest[k], y = rest[k + 1], z = rest[k + 2], side = Math.sign(x), ax = Math.abs(x); if (y < 1.53 || y > 1.67 || ax < 0.035 || z < -0.07 || z > 0.09) continue;
    const d = Math.hypot(Math.max(0, 0.071 - ax), Math.max(0, y - 1.632, 1.57 - y), Math.max(0, z - 0.024, -0.034 - z)), w = Math.exp(-(d * d) / 0.000162), u = Math.min(1, Math.max(0, (y - 1.575) / 0.05));
    const m = w * 0.001; points[k] += side * m * (l[0] + (h[0] - l[0]) * u); points[k + 1] += m * (l[1] + (h[1] - l[1]) * u); points[k + 2] += m * (l[2] + (h[2] - l[2]) * u);
    if (full && ax > 0.066) { const e = [ax - c[0], y - c[1], z - c[2]], g = full * Math.exp(-(e[0] ** 2 + e[1] ** 2 + e[2] ** 2) / (2 * 0.0065 ** 2)) * Math.min(1, (ax - 0.066) / 0.005); points[k] += side * e[0] * g * 0.8; points[k + 1] += (e[1] < 0 ? e[1] : e[1] * 0.3) * g; points[k + 2] += e[2] * g; }
  }
}
/** Edge of the upper lip, line between the lips, edge of the lower lip: heights on the resting face from the middle to the corner. */
const LIPS = {
  end: 0.02444,
  up: [1.57087, 1.57101, 1.57124, 1.57137, 1.57132, 1.57108, 1.57067, 1.57012, 1.56947, 1.56873, 1.56791, 1.56701, 1.56603, 1.565, 1.56398, 1.56315],
  seam: [1.56502, 1.56499, 1.56494, 1.56492, 1.56491, 1.5649, 1.56487, 1.56479, 1.56465, 1.56445, 1.56419, 1.5639, 1.56362, 1.5634, 1.56328, 1.5633],
  low: [1.5565, 1.55659, 1.55674, 1.55683, 1.55689, 1.55696, 1.55713, 1.55744, 1.55791, 1.55852, 1.55919, 1.55985, 1.56045, 1.56104, 1.56178, 1.56308],
};
export const LIP_POINTS = new Float32Array(LIPS.up.flatMap((v, i) => [v, LIPS.seam[i], LIPS.low[i]]));
export const MOUTH = `
uniform vec3 mouth[16]; uniform vec4 mouthSet; // how clear the border, how deep the groove above the lip, how far the corners run on, fullness of the painted edge
const float MOUTH_END=${LIPS.end};
vec3 lipsAt(float u){float f=clamp(u,0.,.9999)*15.; int i=int(f); f-=float(i); vec3 b=mouth[i],c=mouth[i+1],a=i>0?mouth[i-1]:c,d=i<14?mouth[i+2]:2.*c-b; return b+.5*f*(c-a+f*(2.*a-5.*b+4.*c-d+f*(3.*(b-c)+d-a)));}
bool atMouth(vec3 P){return part==0&&P.z>.09&&abs(P.x)<.034&&P.y>1.548&&P.y<1.590;}
/** x: metres inside the painted edge (below zero outside), y: height above the line between the lips, z: along, 1 at the corner */
vec3 lipField(vec3 P){float x=abs(P.x),u=x/MOUTH_END; vec3 l=lipsAt(u); float a=l.x+.0002-P.y,b=P.y-l.z+.0001; return vec3(u<1.?min(a,b)*mix(1.,.80,smoothstep(.35,.9,u)):-(x-MOUTH_END)-.0001,P.y-(u<1.?l.y:l.y+.30*(x-MOUTH_END)),u);}
float lipMask(vec3 P,float was,float px){ if(part!=0)return was; if(!atMouth(P))return 0.; vec3 f=lipField(P); float w=max(px*.75,f.y>0.?mix(.00055,.00016,mouthSet.x):mix(.0009,.00036,mouthSet.x)); return smoothstep(-w,w,f.x); }
/** the line between the lips, running on past the corner */
float lipLine(vec3 P){ if(!atMouth(P))return 0.; vec3 f=lipField(P); float past=max(0.,abs(P.x)-MOUTH_END),run=.0012+.0042*mouthSet.z; return exp(-sq(f.y/(.00042+.00010*f.z)))*(1.-smoothstep(run*.35,run,past)); }
float mouthHeight(vec3 P){
    if(part!=0||P.z<.09||abs(P.x)>.036||P.y<1.545||P.y>1.592)return 0.; float x=abs(P.x),h=0.;
    float t=(P.y-1.5712)/.0142,run=smoothstep(-.06,.10,t)*(1.-smoothstep(.72,1.02,t)),wide=mix(.0040,.0028,clamp(t,0.,1.)); // two ridges and the groove between them, from the bow to the nose
    h+=mouthSet.y*run*(.00062*exp(-sq((x-wide)/.00125))-.00115*exp(-sq(x/(wide*.62))));
    if(atMouth(P)){ vec3 f=lipField(P); float above=step(0.,f.y); h+=mouthSet.x*mix(.00016,.00030,above)*exp(-sq((f.x+.00075)/.00055))*smoothstep(1.02,.80,f.z); h-=.00010*mouthSet.x*exp(-sq((f.x-.0001)/.00030));  // the pale rim that borders the red
        float past=max(0.,x-MOUTH_END); h-=(.00035+.00055*mouthSet.z)*lipLine(P)*smoothstep(.55,1.,f.z); h-=.0009*mouthSet.z*exp(-(sq((x-MOUTH_END-.0022)/.0026)+sq((P.y-1.5636)/.0030))); }
    return h;
}
`;
