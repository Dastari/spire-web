// Feet: nails, the pads and creases of the sole, the folds over the toes.
// Worked out on the resting left foot; the right one is its mirror.
// The nail plates are placed by the frames the sculpted toes were made with.
/** Middle, way to the tip, up, and half width and length of the five nails. */
export function toenails(plan) {
  const f = plan.nails || [], pick = (a, b) => new Float32Array(f.flatMap((r) => r.slice(a, b)));
  return { at: pick(0, 3), way: pick(3, 6), up: pick(6, 9), size: pick(9, 11) };
}
export const FEET = `
uniform vec3 nailAt[5],nailWay[5],nailUp[5]; uniform vec2 nailSize[5];
float lattice(vec3 p){vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); vec4 a=vec4(0.,1.,57.,113.); 
    vec4 u=fract(sin(vec4(dot(i,vec3(1.,57.,113.)))+vec4(0.,1.,57.,58.))*43758.5453),v=fract(sin(vec4(dot(i,vec3(1.,57.,113.))+113.)+vec4(0.,1.,57.,58.))*43758.5453);
    vec4 m=mix(u,v,f.z); vec2 n=mix(m.xz,m.yw,f.x); return mix(n.x,n.y,f.y);}
/** q: resting place, x to the outside. nail: x plate, y free edge, z the pale moon at its root, w the skin fold round it.
    ground: x sole, y pads that bear weight. Returns height in metres. */
float footRelief(vec3 q,vec3 n,out vec4 nail,out vec2 ground){
    nail=vec4(0.); ground=vec2(0.); float h=0.; if(q.y>.13)return h;
    float under=smoothstep(.15,.70,-n.y)*smoothstep(.045,.022,q.y); ground=vec2(under,under*smoothstep(.0085,.0010,q.y));
    if(q.z>.09)for(int i=0;i<5;i++){
        vec3 r=q-nailAt[i]; if(dot(r,r)>.0006)continue; vec3 w=nailWay[i],u=nailUp[i],s=cross(u,w); vec2 z=nailSize[i]; float l=dot(r,w),a=dot(r,s),up=dot(r,u),top=smoothstep(-.10,.25,dot(n,u)+.25*dot(n,w));
        // Straight sides, a rounded root, a softly rounded free edge.
        float back=-z.y+z.x*.55*pow(abs(a)/z.x,2.4),front=z.y*1.02-z.x*.26*pow(abs(a)/z.x,2.2); float d=max(max(back-l,l-front),abs(a)-z.x*(.94+.05*l/z.y)); 
        float on=smoothstep(.00028,-.00028,d)*top*step(-.0045,up); nail.x=max(nail.x,on);
        nail.y=max(nail.y,on*smoothstep(front-.0016,front-.0010,l)); nail.z=max(nail.z,on*smoothstep(back+z.y*.46,back+z.y*.34,l)*(i==0?1.:.35));
        float fold=exp(-pow(d/.00048,2.))*top*smoothstep(front+.0002,front-.0012,l); nail.w=max(nail.w,fold);
        h+=top*(.00022*smoothstep(.0005,-.0007,d)-.00020*fold+.00020*exp(-pow((d-.0011)/.0009,2.))*smoothstep(front,front-.003,l));
        float f=l+z.y+.0050+.6*a*a/z.x*.4; h-=top*.00013*smoothstep(z.x*1.05,z.x*.3,abs(a))*exp(-pow(f/.0021,2.))*pow(abs(cos(f*2100.+.8*lattice(q*700.))),3.); // folds over the end joint
    }
    if(under>.0){ // creases run across the hollow of the foot, bent by the pads
        float arch=under*(1.-.7*ground.y)*smoothstep(-.045,-.020,q.z)*smoothstep(.090,.060,q.z);
        vec3 k=q+.0060*(vec3(lattice(q*95.),lattice(q*95.+9.),lattice(q*95.+21.))-.5); float c=k.z+.42*(k.x-.17)+.010*sin(k.x*90.); 
        float a=abs(fract(c/.0074)-.5)*2.,b=abs(fract((c*.86+.30*k.x)/.0047+.3)-.5)*2.; float some=smoothstep(.42,.72,lattice(vec3(c*135.,k.x*38.,3.)));
        h-=arch*(.00034*pow(a,10.)*some+.00016*pow(b,9.)*smoothstep(.4,.7,lattice(q*150.+5.)));
    }
    return h;
}
`;
