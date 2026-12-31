// The backs of the hands and the forearms: tendons, veins, the folds over the
// knuckles, and the fine net thin skin falls into. All of it is there a little
// in the young and comes forward with the years, as the padding under the skin
// goes. Worked out on the resting left arm; the right one is its mirror.
import { cross, norm, sub } from "./gl.js";
const FINGERS = ["thumb", "index", "middle", "ring", "pinky"];
/** Joints of the hand as uniforms: five fingers with four joints each, and which way the back of the hand faces. */
export function handJoints(body) {
  const at = (s) => body.joint("left_hand" + s), points = FINGERS.flatMap((f) => [1, 2, 3, 4].map((i) => at(`_${f}_${i}`))), w = at("");
  let back = norm(cross(sub(at("_middle_1"), w), sub(at("_index_1"), at("_pinky_1")))); if (back[1] < 0) back = back.map((v) => -v);
  return { points: new Float32Array(points.flat()), back };
}
export const HANDS = `
uniform vec3 handAt[20],handBack; 
float veinNet(vec3 q,vec3 way){ vec3 p=q-way*dot(q,way)*.62; p+=.0055*(vec3(value(p*70.,seed+611),value(p*70.,seed+612),value(p*70.,seed+613))-.5); float a=abs(value(p*36.,seed+615)-.5),b=abs(value(p*61.,seed+617)-.5); return max(exp(-sq(a/.085))*smoothstep(.36,.66,value(p*30.,seed+619)),.55*exp(-sq(b/.080))*smoothstep(.48,.72,value(p*40.,seed+621))); }
/** height in metres; tint: redness over the joints, blue of the veins */
float handsHeight(vec3 P,vec3 N,float palm,out vec2 tint){
    tint=vec2(0.); if(part!=2)return 0.; float side=P.x<0.?-1.:1.,old=lineAt[9],arm=lineAt[10],h=0.; vec3 q=vec3(abs(P.x),P.yz),n=normalize(vec3(N.x*side,N.yz)),wrist=foreB,way=normalize(foreB-foreA); float down=dot(q-foreA,way)/length(foreB-foreA);
    if(down<.18)return 0.; float back=smoothstep(-.05,.50,dot(n,handBack)); vec3 mid=.25*(handAt[4]+handAt[8]+handAt[12]+handAt[16]),palmway=normalize(mid-wrist); float on=dot(q-wrist,palmway)/length(mid-wrist); // 0 wrist, 1 knuckles
    if(down>.80){
        float ridge=0.,run=smoothstep(.10,.45,on)*(1.-smoothstep(.86,1.05,on));
        for(int i=1;i<5;i++){ vec3 b=handAt[i*4],a=wrist+(b-mid)*.42; vec3 r=q-a-(b-a)*clamp(dot(q-a,b-a)/dot(b-a,b-a),0.,1.); r-=handBack*dot(r,handBack); ridge=max(ridge,exp(-sq(length(r)/.00200)));
            vec3 k=q-b; k-=handBack*dot(k,handBack)*.4; float e=dot(k,k); h+=back*((.00165+.0010*old)*exp(-pow(e/.000052,1.35))+.0004*exp(-e/.00016)); tint.x=max(tint.x,back*exp(-e/.00009));
            if(i<4){ vec3 c=.5*(b+handAt[i*4+4])+.10*(b-wrist),g=q-c; g-=handBack*dot(g,handBack); h-=back*(.00110+.0008*old)*exp(-dot(g,g)/.000034); } }
        h+=back*run*((.00042+.00125*old)*ridge-(.0011*old)*(1.-ridge)*smoothstep(.2,.6,on));
        for(int i=0;i<5+none;i++)for(int j=1;j<3;j++){ // folds over the middle and end joints
            vec3 c=handAt[i*4+j],a=normalize(c-handAt[i*4+j-1]),r=q-c; float s=dot(r,a); vec3 l=r-a*s; float across=length(l-handBack*dot(l,handBack)),far=dot(r,r); if(far>.00040)continue;
            float win=exp(-sq(s/(j==1?.0062:.0042)))*smoothstep(.0105,.0035,across)*smoothstep(-.10,.35,dot(n,handBack)); float bow=s+sign(s)*across*across*38.+.0005*(value(q*620.,seed+625)-.5);
            float f=pow(abs(cos(bow*3.14159/(j==1?.00175:.00150))),5.); h-=win*(.00005+.00030*old+.00004*wrinkles)*f; h+=(j==1?.00085:.00040)*smoothstep(-.10,.35,dot(n,handBack))*exp(-pow(far/.000040,1.3))+win*.0003*old; tint.x=max(tint.x,.9*win); }
        // creases where the wrist bends back
        for(int k=0;k<3;k++){ float d=on+.02+.075*float(k)+.02*sin(dot(q,cross(palmway,handBack))*90.+float(k)*2.); h-=back*(.00003+.00022*old)*exp(-sq(d*.075/.0006))*smoothstep(.2,.6,value(q*70.+float(k),seed+627)); }
    }
    float reach=smoothstep(.22,.55,down)*(1.-smoothstep(1.35,1.75,down)),v=veinNet(q,down>1.?palmway:way)*reach*mix(.55,1.,back)*(1.-palm),grow=max(mix(arm,old,smoothstep(.85,1.05,down)),0.); 
    h+=v*(.00006+.00095*grow+.00012*veins)*mix(.55,1.,smoothstep(.75,1.05,down)); tint.y=v*(.45+.55*grow);
    // thin dry skin: a net of fine lines, mostly across the arm
    float s=max(0.,grow-.10); if(s>.02){ vec3 x=normalize(cross(way,handBack)); vec2 a=vec2(dot(q,way),dot(q,x)+.6*dot(q,handBack)); float n1=value(vec3(a.x*900.,a.y*170.,1.),seed+631),n2=value(vec3((a.x+a.y)*560.,(a.x-a.y)*200.,2.),seed+633),n3=value(vec3((a.x-a.y)*560.,(a.x+a.y)*200.,3.),seed+635); h-=(1.-palm)*s*(.00006+.00006*s)*(smoothstep(.55,.92,n1)+smoothstep(.58,.92,n2)+smoothstep(.58,.92,n3)); }
    return h;
}
`;
