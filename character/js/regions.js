// The parts of the body that freckle and that blush, as smooth masks in the
// space of the undeformed body, so there are no seams between head, arms and
// trunk. Used by the bake (freckles) and by the live shader (blush).
export const FRECKLE_REGIONS = ["nose", "cheeks", "forehead", "jaw", "neck", "chest", "shoulders", "back", "arms", "hands", "legs"];
export const BLUSH_REGIONS = ["cheeks", "nose", "ears", "forehead", "chin", "neck", "chest", "hands", "joints"];
export const REGIONS = `
float blob(vec3 p,vec3 c,vec3 r){vec3 d=(p-c)/r;return exp(-.5*dot(d,d));}
vec3 fold(vec3 p){return vec3(abs(p.x),p.y,p.z);}
/** 1 on the arms, 0 on the trunk */
float limb(vec3 q){return smoothstep(.150,.205,q.x)*smoothstep(.80,.90,q.y);}
`;
export const FRECKLED = `
uniform float freckleAt[${FRECKLE_REGIONS.length}];
/** How readily this spot freckles: where the sun gets to, times the wish of
    whoever made her. */
float freckled(vec3 p,vec3 n){
    vec3 q=fold(p); float s=sign(p.x),arm=limb(q),up=1.-smoothstep(1.500,1.535,q.y),
        head=1.-up,front=smoothstep(-.25,.45,n.z),face=head*smoothstep(.02,.075,q.z);
    float nose=blob(q,vec3(0.,1.603,.150),vec3(.0125,.021,.03)),cheeks=blob(q,vec3(.036,1.603,.115),vec3(.0235,.0150,.035)),
        brow=blob(q,vec3(0.,1.668,.12),vec3(.046,.018,.045)),jaw=face*(1.-smoothstep(1.585,1.60,q.y));
    float r=0.;
    r=max(r,freckleAt[0]*nose*1.05); r=max(r,freckleAt[1]*cheeks*1.10); r=max(r,freckleAt[2]*brow*.62);
    r=max(r,freckleAt[3]*(.30*jaw+.20*face)*(1.-.6*blob(q,vec3(.031,1.625,.12),vec3(.014,.009,.03))));
    float neck=smoothstep(1.545,1.51,q.y)*smoothstep(1.41,1.45,q.y)*(1.-arm);
    r=max(r,freckleAt[4]*neck*(.22+.18*(1.-front)));
    float torso=(1.-arm)*up;
    r=max(r,freckleAt[5]*torso*front*smoothstep(1.24,1.37,q.y)*.62);
    float cap=smoothstep(1.33,1.40,q.y)*smoothstep(.075,.125,q.x)*(.45+.55*smoothstep(-.2,.6,n.y));
    r=max(r,freckleAt[6]*cap*up*.95);
    r=max(r,freckleAt[7]*torso*(1.-front)*(.80*smoothstep(1.12,1.36,q.y)+.12*smoothstep(.95,1.05,q.y)));
    // Outer side of the arm, much less on the inside.
    float outer=smoothstep(-.35,.55,dot(n,normalize(vec3(s*.72,.62,-.15)))),t=clamp(dot(q-foreA,foreB-foreA)/dot(foreB-foreA,foreB-foreA),-2.,2.);
    float hand=arm*smoothstep(.93,1.03,t);
    r=max(r,freckleAt[8]*arm*(1.-hand)*(.10+.78*outer)*mix(.80,1.,smoothstep(-.2,.2,t)));
    r=max(r,freckleAt[9]*hand*(.08+.80*outer));
    r=max(r,freckleAt[10]*(1.-arm)*smoothstep(.93,.80,q.y)*(.14+.26*front*smoothstep(.55,.42,q.y))*smoothstep(.03,.09,q.y));
    return clamp(r,0.,1.);
}
`;
export const BLUSHED = `
uniform float blushAt[${BLUSH_REGIONS.length}]; uniform vec3 foreA,foreB,knee; uniform float cold;
/** x: how strongly blood rises here, y: how cold this end of the body gets */
vec2 blushed(vec3 p,vec3 n){
    vec3 q=fold(p); float arm=limb(q),front=smoothstep(-.3,.4,n.z); vec2 r=vec2(0.);
    float nose=blob(q,vec3(0.,1.592,.150),vec3(.014,.013,.024)),ear=smoothstep(.060,.070,q.x)*blob(q,vec3(.076,1.615,.0),vec3(.03,.030,.030));
    r.x+=blushAt[0]*(blob(q,vec3(.043,1.598,.112),vec3(.0205,.0165,.034))+.32*blob(q,vec3(.058,1.610,.085),vec3(.015,.018,.03)));
    r.x+=blushAt[1]*nose*.85; r.x+=blushAt[2]*ear;
    r.x+=blushAt[3]*blob(q,vec3(0.,1.668,.12),vec3(.045,.016,.05))*.45; r.x+=blushAt[4]*blob(q,vec3(0.,1.533,.125),vec3(.017,.011,.03))*.55;
    r.x+=blushAt[5]*smoothstep(1.540,1.49,q.y)*smoothstep(1.40,1.45,q.y)*(1.-arm)*.55;
    r.x+=blushAt[6]*(1.-arm)*front*smoothstep(1.27,1.36,q.y)*smoothstep(1.46,1.41,q.y)*.62;
    float t=dot(q-foreA,foreB-foreA)/dot(foreB-foreA,foreB-foreA),tips=arm*smoothstep(1.35,1.75,t);
    r.x+=blushAt[7]*(tips*.85+.35*arm*smoothstep(1.0,1.2,t));
    vec3 el=(q-foreA-vec3(0.,0.,-.03))/.026,kn=(q-knee-vec3(0.,0.,.045))/.034; r.x+=blushAt[8]*(exp(-.5*dot(el,el))+exp(-.5*dot(kn,kn)))*.6;
    r.y=cold*max(max(nose*.9,ear),max(tips*.9,.18));
    return r;
}
`;
/** The part of the face the brows are painted on, metres, seen from the front. */
export const BOX = { x: 0.068, y: 1.622, w: 0.136, h: 0.042 };
/** Reads the brows. x: painted hairs, y: the soft shade under them. */
export const BROWS = `
uniform sampler2D brows; vec2 browAt(vec3 q){vec2 z=vec2(q.x/${BOX.w}+.5,(q.y-${BOX.y})/${BOX.h}); return q.z>.05&&z.y>0.&&z.y<1.?texture(brows,z).rg:vec2(0.);}
`;
