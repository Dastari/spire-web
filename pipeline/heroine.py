"""Made to measure for the Standard bind pose. Metres, Y up, face +Z."""
from math import pi, sin, cos, exp
from io import BytesIO

import numpy as np
from PIL import Image, ImageDraw
from scipy.interpolate import CubicSpline
from scipy.ndimage import gaussian_filter

SKIN, WOOL, COTTON, LEATHER, GOLD, STEEL, HAIR, STOLE, FACE, IRIS, BLACK, LIP, LINEN, LINING, APRON, SHOE = range(16)
SWATCHES = [
    ("c68b70", 143, 0), ("201d1c", 222, 0), ("1d191b", 209, 0), ("302525", 107, 0),
    ("d9994b", 63, 243), ("c2c3c1", 51, 255), ("1e1514", 149, 0), ("211d1e", 198, 0),
    ("dac9b1", 67, 0), ("685337", 42, 0), ("1c1110", 132, 0), ("994e46", 119, 0),
    ("a58d69", 207, 0), ("121013", 188, 0), ("18161a", 202, 0), ("211c1e", 77, 0)
]


HEAD=np.array([(1.532,.012,.088,.064),(1.540,.026,.103,.03),
            (1.55,.036,.107,.001),(1.561,.046,.105,-.027),
            (1.572,.055,.104,-.048),(1.605,.067,.105,-.078),
            (1.631,.073,.105,-.091),(1.657,.074,.104,-.096),
            (1.678,.075,.106,-.098),(1.723,.076,.094,-.089),
            (1.751,.057,.056,-.064),(1.773,.008,.009,-.009)])

def complexion(u,v,grain):
    """Pigmentation in millimetres on the frontal projection. Light and
    highlights come from the lamps. Both temples blend to the neck dye."""
    x,y=abs((u-.5)*180),1530+225*v
    def spot(cx,cy,w,h):
        return np.exp(-((x-cx)/w)**2-((y-cy)/h)**2)
    def tint(colour,amount):
        rgb[:]+=(np.array(colour)-rgb)*np.clip(amount,0,1)[...,None]
    rgb=np.broadcast_to([198.,139.,112.],(*x.shape,3)).copy()
    tint((227,177,142),.72*spot(0,1622,61,120))
    tint((202,106,86),.32*spot(46,1611,19,14)+.31*spot(0,1596,19,9))
    tint((116,64,55),.46*spot(33,1643,22,13)+.23*spot(31,1627,17,7))
    tint((98,47,39),.49*spot(15,1597,3,5)+.31*spot(8,1614,5,18))
    tint((82,35,28),.34*spot(0,1594,13,3)+.56*spot(25,1574,3,2))
    nostril=spot(8,1597-.064*(x-8)**2,4.6,1.48)
    tint((34,15,14),np.minimum(1,nostril*1.38))
    tint((111,62,47),.23*spot(20+.47*(1583-y),1584,2.7,10))
    tint((130,74,58),.47*spot(0,1562,14,3)+.25*spot(0,1582,2,6))
    tint((81,44,36),.66*spot(32,1647-.016*(x-33)**2,16,1.25))
    # Vary the density and inclination of hairs along each brow.
    t=np.clip((x-9)/65,0,1)
    arc=1656+6.4*np.sin(t*3.1)-3*t
    density=np.clip((x-9)/6,0,1)*np.clip((55-x)/6,0,1)
    fibres=np.sin(5*x-y*(2.+t*4))
    width=3.3-2.6*t**2
    tint((45,27,23),density*np.clip((width-abs(y-arc)+1.2+fibres*.4)/2,0,1))
    return rgb+(grain*2.9+gaussian_filter(grain,3)*14)[...,None]


def atlas(folder):
    n = 384
    rng = np.random.default_rng(827)
    y,x = np.mgrid[:n,:n]
    colour, data = [np.empty((4*n,4*n,3),np.uint8) for _ in range(2)]
    for i,(hexcode,rough,metal) in enumerate(SWATCHES):
        grain = rng.normal(size=x.shape)
        relief = grain*.08
        if i in (WOOL,COTTON,STOLE,LINEN,LINING,APRON):
            relief += .23*np.cos(x*1.46)*np.sin(y*1.25)+.11*np.sin(x*1.46+y*.3)
            relief += gaussian_filter(grain,(12,1))*.8
            relief += gaussian_filter(grain,(2,23))*.9 + .087*np.sin((x+y)*.47)
            relief += .09*np.cos(x*.12+np.sin(y*.032)) if i in (WOOL,APRON) else .04*np.cos(y*.22)
            if i in (LINING,WOOL,APRON):
                relief[abs(y-371)<2] += .32
                relief[abs(y-366)<1] -= .35
        elif i==HAIR:
            relief += .19*np.sin(x*1.6+np.sin(y*.056)) + gaussian_filter(grain,(11,.4))*.61
        elif i in (LEATHER,SHOE):
            relief += gaussian_filter(grain,1)*.6
        else:
            relief *= .38
        rgb = np.array(list(bytes.fromhex(hexcode)))*(1+.49*relief[...,None])
        height = 126+relief*79
        if i==FACE:
            rgb=complexion(x/(n-1),y/(n-1),grain)
            rough=166
        if i==STOLE:
            # Draw a continuous silver vine in the local coordinates of each stole.
            pattern=Image.new("L",(n,n))
            pen=ImageDraw.Draw(pattern)
            for dx in [9,17,n-18,n-10]:
                pen.line((dx,0,dx,n),126,5)
            for side in (-1,1):
                for k in range(5):
                    a=32+k*74+(side>0)*25
                    stem=lambda v: 192+39*sin(v*pi/96)
                    pts=[(stem(a)+side*((72+27*sin(k*11+side))*t+13*sin(t*pi)),a-64*t+12*sin(t*pi)) for t in np.linspace(0,1,25)]
                    pen.line(pts,230,3)
                    for j in (8,17,23):
                        u,v=pts[j]
                        for sign in (-1,1):
                            pen.line([(u+side*29*t,v-19*t+sign*6*sin(pi*t)) for t in np.linspace(0,1,11)],244,3)
                    u,v=pts[-1]
                    pen.ellipse((u-6,v-3,u+6,v+3),255)
            pen.line([(192+39*sin(v*pi/96),v) for v in range(n)],242,4)
            m=np.asarray(pattern)
            rgb[m>0]=np.where((m[m>0]<180)[:,None], [188,119,44],[198,198,192])*(1+grain[m>0,None]*.08)
            height[m>0]+=68
            rough=np.where(m>0,53,rough)
            metal=np.where(m>0,246,metal)
        cell=np.s_[i//4*n:i//4*n+n,i%4*n:i%4*n+n]
        colour[cell]=np.clip(rgb,0,255)
        data[cell]=np.clip(np.stack((height,rough+grain*3,metal+0*x),axis=-1),0,255)
    output=[]
    for image in (colour,data):
        fp=BytesIO()
        Image.fromarray(image).save(fp,"WEBP",quality=84,method=5)
        output.append(fp.getvalue())
    return output


def unit(a):
    return a/np.maximum(1e-12,np.linalg.norm(a,axis=-1,keepdims=True))


def blend(a,b,k):
    return {a:1-k,b:k}


class Tailor:
    def __init__(self, names, inverse):
        self.joints=np.linalg.inv(inverse.reshape(-1,4,4))[:,3,:3]
        self.id=names.index
        self.vertices=[]
        self.triangles=[]
        self.swing=0

    def grid(self, rows, mat, joints, closed=True, flip=False, motion=None):
        p=np.array(rows)
        h,w,_=p.shape
        dx=np.gradient(p,axis=1)
        if closed:
            dx[:,0]=dx[:,-1]=p[:,1]-p[:,-2]
        norm=unit(np.cross(dx,np.gradient(p,axis=0)))*(-1 if flip else 1)
        if mat==HAIR:
            # The spare pattern coordinate holds an octahedral comb direction.
            tangent=unit(np.gradient(p,axis=0))
            d=tangent/np.maximum(1.e-9,abs(tangent).sum(axis=2,keepdims=True))
            uv=d[:,:,:2]
            octant=np.where(d[:,:,2:]<0,(1-abs(uv[:,:,::-1]))*np.sign(uv),uv)
            packed=np.rint((octant*.5+.5)*255)
        base=len(self.vertices)
        for j in range(h):
            wt=joints[j] if isinstance(joints,list) else joints
            wt=wt if isinstance(wt,dict) else {wt:1}
            ids=list(wt)+[0]*(4-len(wt))
            weights=[round(v*255) for v in wt.values()]+[0]*(4-len(wt))
            weights[np.argmax(weights)]+=255-sum(weights)
            for i in range(w):
                u,v=i/(w-1),j/(h-1)
                a,b=motion(u,v) if motion else (0,self.swing)
                if mat==HAIR:
                    a=(packed[j,i,0]+256*packed[j,i,1])/65535
                self.vertices.append((*p[j,i],mat,*norm[j,i],0,*ids,*weights,u,v,a,b))
                if i*j:
                    k=base+j*w+i
                    self.triangles.extend([(k-w-1,k-w,k),(k-w-1,k,k-1)])

    def loft(self, rings, mat, joints, n=24, offset=0, ripple=0):
        rows=[]
        for y,rx,rz,z in rings:
            row=[]
            for a in np.linspace(-pi,pi,n+1):
                r=1+ripple*sin(9*a+6*y)
                row.append((offset+rx*sin(a)*r,y,z+rz*cos(a)*r))
            rows.append(row)
        self.grid(rows,mat,joints)

    def orb(self,c,r,mat,joint,n=12,h=8):
        x,y,z=c
        self.loft([(y+r[1]*sin(a),r[0]*cos(a),r[2]*cos(a),z)
                   for a in np.linspace(-1.565,1.565,h+1)],mat,joint,n,x)

    def cord(self,path,r,mat,joint,n=6,steps=None,flat=1):
        p=np.asarray(path,float)
        rs=np.broadcast_to(r,(len(p),))
        if steps:
            t=np.linspace(0,len(p)-1,steps)
            rs=np.interp(t,np.arange(len(p)),rs)
            p=CubicSpline(np.arange(len(p)),p)(t)
        tangent=unit(np.gradient(p,axis=0))
        u=np.eye(3)[np.argmin(abs(tangent[0]))]
        rows=[]
        for c,d,width in zip(p,tangent,rs):
            u=unit(u-d*np.dot(u,d))
            v=np.cross(d,u)
            rows.append([c+width*(cos(a)*u+flat*sin(a)*v) for a in np.linspace(0,2*pi,n+1)])
        self.grid(rows,mat,joint)

    def loop(self,x,y,z,w,h,joint,r=.0025,rect=False):
        def f(a):
            return np.sign(a)*abs(a)**(.29 if rect else 1)
        self.cord([(x+w*f(cos(t)),y+h*f(sin(t)),z) for t in np.linspace(0,2*pi,21)],r,GOLD,joint)

    def head(self):
        # Contours from chin through jaw, cheekbones, brow and crown.
        levels=HEAD
        profile=CubicSpline(levels[:,0],levels[:,1:])
        def front(x,y):
            w,f,b=profile(y)
            z=(f+b)/2+(f-b)/2*max(0,1-(x/w)**2)**.36
            for cx,cy,sx,sy,h in [(.035,1.64,.023,.013,-.006),(.032,1.638,.017,.006,-.010),(.046,1.616,.021,.015,.006),
                                   (.03,1.661,.026,.009,.003),
                                   # Dorsum, rounded tip, alae, columella and alar grooves.
                                   (0,1.624,.010,.024,.010),
                                   (0,1.610,.009,.016,.006),
                                   (0,1.603,.010,.008,.012),
                                   (.0115,1.598,.005,.005,.007),
                                   (0,1.596,.004,.005,.006),
                                   (.016,1.598,.002,.006,-.002),
                                   (.008,1.597,.003,.002,-.001),
                                   # Philtral columns, mouth pad and labiomental fold.
                                   (.003,1.585,.002,.007,.0013),
                                   (0,1.574,.020,.012,.004),
                                   (0,1.561,.015,.005,-.0006),
                                   (0,1.55,.017,.009,.0009)]:
                z+=h*exp(-((abs(x)-cx)/sx)**2-((y-cy)/sy)**2)
            return z
        rows=[]
        for y in np.r_[np.linspace(1.532,1.552,5,endpoint=False),
                       np.linspace(1.552,1.662,46,endpoint=False),np.linspace(1.662,1.773,13)]:
            w,f,b=profile(y)
            rows.append([(w*sin(a),y,front(w*sin(a),y) if cos(a)>0 else (f+b)/2+cos(a)*(f-b)/2) for a in np.r_[np.linspace(-pi,-.45,25,endpoint=False),np.linspace(-.45,.45,31,endpoint=False),np.linspace(.45,pi,26)]])
        self.grid(rows,FACE,6)
        for s in (-1,1):
            self.orb((s*.074,1.614,.002),(.013,.025,.014),SKIN,6)
            self.orb((s*.079,1.594,.011),(.0035,.004,.004),GOLD,6)
            # The visible corneal cap and both lids share their rim vertices.
            # Tilt the eye's tangent plane with the cheek towards the temple.
            def eye(t,v):
                d=.0145*t
                opening=max(0,1-t*t)**.72
                rise=.0008*t+opening*(.005*v if v>0 else .0044*v)
                depth=.073-.48*d+(.021**2-d*d-rise*rise)**.5
                return (s*(.032+d),1.638+rise,depth)
            ts=np.linspace(-1,1,19)
            self.grid([[eye(t,v) for t in ts] for v in np.linspace(-1,1,9)],IRIS,6,False)
            for sign in (-1,1):
                rows=[]
                for v in (0,.18,.48,1):
                    row=[]
                    for t in ts:
                        x,y,z=eye(t,sign)
                        x+=s*t*v*.004
                        y+=sign*v*(.004+.003*(1-t*t))
                        z+=(front(x,y)-z-.001)*v+.0012*sin(pi*v)
                        row.append((x,y,z))
                    rows.append(row)
                self.grid(rows,FACE,6,False)
            self.cord([eye(t,1) for t in ts],[.00036+.00105*(1-t*t)**.45 for t in ts],BLACK,6,5)
            for t in np.linspace(-.58,.98,15):
                x,y,z=eye(t,1)
                length=.003+.0018*t
                self.cord([(x,y,z),(x+s*.001,y+.0005,z+length*.64),
                           (x+s*.002,y+.0023,z+length)], [.00042,.0003,.00004],BLACK,6,3)
        # Sculpt the vermilion border and cupid's bow over the muzzle.
        for sign in (-1,1):
            rows=[]
            for v in (0,.18,.5,.78,1):
                row=[]
                for t in np.linspace(-1,1,27):
                    x=t*.026
                    fade=(1-t*t)**.78
                    h=.0055+.0019*exp(-((abs(t)-.26)/.18)**2) if sign>0 else .008
                    y=1.5727+.0003*t*t+fade*(sign*v*h-.00066*cos(2*pi*t))
                    z=front(x,y)+fade*(.0021*(1-v)+(.0021 if sign>0 else .0026)*sin(pi*v))+.00028
                    row.append((x,y,z))
                rows.append(row)
            self.grid(rows,LIP,6,False)
        # Swept hairline, broad temple waves, overlapping coils at the nape.
        rows=[]
        for t in np.linspace(0,1,17):
            row=[]
            for a in np.linspace(-pi,pi,49):
                lat=pi*.5*t+(1-t)*(.94*cos(a)-.47+.053*sin(5*a))
                x=(.095+.002*sin(a*19-t*6))*cos(lat)*sin(a)
                y=1.647+.144*sin(lat)
                z=-.004+.13*cos(lat)*cos(a)
                # Cover the high temples where the forehead is flatter than
                # the ellipsoid. Ease the extra volume out over the crown.
                if cos(a)>0 and 1.649<y<1.774:
                    z=max(z,front(x,y)+.004)
                row.append((x,y,z))
            rows.append(row)
        self.grid(rows,HAIR,6)
        # Coils sweep into a low chignon. The core stays under the rolled
        # locks, whose offsets keep the silhouette irregular in profile.
        self.orb((0,1.596,-.124),(.062,.058,.059),HAIR,6,18,10)
        for j in range(7):
            path=[]
            for a in np.linspace(0,1,23):
                t=2*pi*j/7+a*4.55
                r=.061-.038*a*a+.005*sin(2*t+j)
                path.append((r*sin(t),1.595+.96*r*cos(t),-.118-.066*sin(a*1.81)+.007*sin(3*t)))
            self.cord(path,np.interp(np.linspace(0,1,23),[0,.29,.8,1],[.007,.019,.014,.003]),HAIR,6,6)
        # Fold the forelock over the part, then tuck the crown into
        # the chignon. Stagger the crests to break up the comb lines.
        for j in range(9):
            t=(j-4)/4
            h=.003*sin(j*2.5)-.026*t*t-.004
            x=.059*t
            path=[(.014+x*.28,1.701,.093),
                  (.011+x*.66,1.750+h,.101-.017*t*t),
                  (x+.001,1.778+h,.064-.01*t),
                  (x-.011,1.793+h,.014-.022*t),
                  (x+.002,1.785+h,-.047),
                  (x+.007,1.758+h,-.092),
                  (x+.009,1.711+h,-.124),
                  (x*.82,1.653,-.133),
                  (x*.48,1.611,-.116)]
            self.cord(path,[.003,.013,.017,.018,.019,.018,.016,.012,.004],HAIR,6,5,22)
        for s in (-1,1):
            # Fan out from the off-centre part over the crown to the bun.
            for j in range(11):
                t=j/10
                k=sin(t*pi)
                wave=.004*sin(4.2*j+s)
                # The root turns back below the crown, so the outer
                # arc flows continuously from the brow to the temple.
                path=[(.014-.021*t,1.713+.062*t+.028*k,.105-.131*t**1.55),
                      (.012-.007*t+s*(.019+.014*k),1.721+.035*k+.031*t-.003*s+wave*.56,.104-.109*t*t),
                      (s*(.058+.011*k),1.688+.062*t+.031*k+wave,.087-.144*t*t),
                      (s*(.080+.014*k-.022*t*t),1.662+.077*t+.012*k+wave,.043-.137*t),
                      (s*(.088+.008*k-.034*t*t),1.656+.046*t-wave,-.019-.098*t),
                      (s*(.082-.038*t*t),1.639+.035*t+wave,-.078-.049*t),
                      (s*(.031+.02*k),1.604-.027*t,-.132)]
                self.cord(path,[.009,.018,.018,.017,.017,.016,.007],HAIR,6,6,20)
                if j%2==0:
                    self.cord([(x+s*.007,y+.012,z+.007) for x,y,z in path],
                              [.0002,.0014,.0012,.001,.0015,.0008,.0001],HAIR,6,3,16)
            # Smaller nested waves fall behind the ear and loop up at the nape.
            for j in range(4):
                q=.008*j
                self.cord([(s*.068,1.67,.048),(s*.089,1.65+q,.025),
                           (s*.091,1.617+q,-.018),(s*.083,1.589+q,-.073),
                           (s*.057,1.593+q,-.125),(s*.031,1.622,-.129)],
                          [.006,.012,.013,.014,.009,.003],HAIR,6,5,17)
            # Three guide curves per side. The fractional tag selects a
            # chain. UV height gives arc progression, including turned ends.
            curls=[
                [(.043,1.704,.081),(.052,1.675,.088),(.071,1.642,.077),
                 (.062,1.609,.083),(.058,1.584,.085),(.074,1.558,.064),(.071,1.527,.055)],
                [(.071,1.676,.044),(.085,1.646,.035),(.078,1.611,.031),
                 (.087,1.581,.032),(.082,1.55,.018),(.075,1.531,.028),(.08,1.509,.031)],
                [(.077,1.63,-.054),(.082,1.605,-.068),(.073,1.574,-.082),
                 (.079,1.554,-.07),(.074,1.531,-.057),(.066,1.516,-.063),(.07,1.493,-.07)]]
            for family,path in enumerate(curls):
                self.swing=(2 if s>0 else 3)+family*.25
                for j in range(3):
                    strand=[(s*(x+.0016*j*sin(i*1.7+j)),y+.0017*s*i-.0008*j*i,
                             z+.0018*j*cos(i+j)) for i,(x,y,z) in enumerate(path)]
                    radius=np.array([.003,.0025,.0017,.0015,.0012,.0007,.00012])
                    self.cord(strand,radius*(1 if not j else .41),HAIR,6,4,19)
            self.swing=0
    def bodice(self):
        self.loft([(1.42,.065,.065,0),(1.48,.049,.05,0),(1.545,.045,.048,.002),
                   (1.6,.059,.056,.007)],SKIN,[4,5,5,6])
        bust=[(.92,.173,.135,-.024),(1.013,.13,.102,-.013),(1.073,.119,.098,-.01),
              (1.113,.135,.11,-.008),(1.16,.132,.112,-.01),(1.206,.146,.13,.002),
              (1.265,.159,.15,.012),(1.309,.166,.155,.009),(1.357,.169,.136,.002),
              (1.412,.166,.109,-.008),(1.447,.165,.094,-.016),(1.466,.164,.08,-.012),
              (1.493,.064,.06,-.005)]
        jt=[1,2,2,blend(2,3,.4),3,3,blend(3,4,.7),4,4,4,4,4,5]
        self.loft(bust,COTTON,jt,56,ripple=.029)
        for s in (-1,1):
            # Embroidered facing continues over the shoulder and into a
            # dart in the back of the fitted waistcoat.
            yoke=[]
            for y,w,z in [(1.442,.116,.066),(1.465,.127,.039),(1.481,.126,-.015),
                          (1.475,.125,-.063),(1.44,.119,-.092),(1.40,.105,-.11),
                          (1.312,.086,-.15),(1.19,.066,-.13),(1.078,.061,-.107)]:
                yoke.append([(s*(w+u*.035),y-.009*u,z+.012*u) for u in np.linspace(-1,1,7)])
            self.grid(yoke,STOLE,[4]*7+[3,2],False,s<0)
            self.cord([row[-1] for row in yoke],.0023,LEATHER,[4]*7+[3,2],5)

        self.loft([(1.453,.102,.084,0),(1.481,.066,.067,0),(1.522,.056,.058,0),
                   (1.53,.059,.06,0),(1.53,.045,.049,0)],WOOL,[4,5,5,5,5],32)
        for s in (-1,1):
            cloth=[]
            for y,w,d,z in bust[1:]:
                a=.51+.3*(y-1.01)/.46
                cloth.append([(s*(w+.009)*sin(b),y,z+(d+.012)*cos(b)) for b in np.linspace(a-.29,a+.29,11)])
            self.grid(cloth,STOLE,jt[1:],False,s<0)
            self.cord([(s*.049,1.501,.043),(s*.019,1.466,.085),(0,1.394,.126)], [.014,.021,.004],APRON,4,10,8,.42)
        # A second folded silk neckcloth and piped opening below the brooch.
        for sign in (-1,1):
            self.cord([(sign*.015,1.465,.092),(sign*.014,1.443,.11),(sign*.044,1.39,.14),
                       (sign*.041,1.365,.151)], [.007,.013,.014,.003],LEATHER,4,8,8,.39)
            self.cord([(sign*.041,1.425,.103),(sign*.055,1.37,.139),(0,1.294,.168)],
                      .003,LEATHER,4,6,12)
        self.orb((0,1.468,.09),(.015,.018,.008),GOLD,4)
        self.orb((0,1.468,.097),(.009,.011,.004),STEEL,4)
        for y,w,d,z in bust[3:10]:
            self.orb((0,y,z+d+.004),(.004,.004,.003),GOLD,3 if y<1.25 else 4,8,5)
        for y in (1.011,1.055):
            self.loft([(y+a,.159+k,.139+k,-.008) for a,k in
                      [(0,-.018),(.003,0),(.009,.003),(.034,.002),(.041,0),(.042,-.013)]],LEATHER,2,48)
            self.loop(0,y+.022,.137,.024,.015,2,.003,True)
            self.cord([(-.025,y+.021,.139),(.008,y+.021,.139)],.0027,GOLD,2)
            for s in (-1,1):
                self.orb((s*.038,y+.021,.133),(.003,.003,.003),GOLD,2,8,4)
        # Fixed studs on the lower belt. Each separate leather frog carries
        # its own scabbard, throat, blade and hilt as one rigid assembly.
        for j in range(2):
            px,pz=-.153-.014*j,.069-.055*j
            self.swing=0
            self.cord([(px+.018,1.028,pz),(px-.005,1.028,pz)],.009,GOLD,2,8)
            self.swing=9+.5*j
            x,z=-.184-j*.026,.084-j*.052
            with_x=x-.026
            self.cord([(px,1.028,pz),(x,.962,z-.006),(with_x+.012,.86+j*.026,z+.004),
                       (with_x+.006,.811+j*.026,z+.018)],.014,LEATHER,2,8,flat=.45)
            self.loop(x,.956,z,.012,.014,2)
            for mat,profile in [(STEEL,[(.611,.001),(.638,.011),(.82,.021)]),
                                (GOLD,[(.602,.001),(.635,.013),(.642,.013),(.645,.01)]),
                                (GOLD,[(.797,.021),(.819,.023),(.827,.022)]),
                                (LEATHER,[(.818,.012),(.912,.011)]),
                                (GOLD,[(.819,.006),(.824,.047),(.833,.047),(.838,.014)]),
                                (GOLD,[(.904,.012),(.914,.016),(.927,.002)])]:
                self.grid([[(with_x+(y-.82)*.27+w*sin(a),y+j*.026,z+.026+(.82-y)*.127+min(.012,w)*cos(a))
                            for a in np.linspace(-pi,pi,13)] for y,w in profile],mat,2)
            self.cord([(with_x-.049,.63+j*.026,z+.061),(with_x,.807+j*.026,z+.039)],.0026,GOLD,2)
        self.swing=1
        self.grid([[(-.19-.096*v+.014*sin(12*u),.915-.19*v+.018*sin(7*u)*v,-.012-.097*u)
                   for u in np.linspace(0,1,17)] for v in np.linspace(0,1,9)],LINEN,2,False)
        self.swing=0

    def limbs(self,s):
        arm=8 if s>0 else 32
        elbow,hand=arm+1,arm+2
        self.cord([(s*x,1.441,-.066) for x in [.423,.48,.528,.588,.673,.72,.738,.754,.765]],
                  [.032,.041,.046,.041,.03,.024,.024,.021,.013],SKIN,
                  [arm,blend(arm,elbow,.8),elbow,elbow,elbow,blend(elbow,hand,.6),hand,hand,hand],16)
        # The palm tapers from the wrist to a shallow arch over the knuckles.
        palm=[]
        for x,h,w,z in [(.731,.024,.023,-.065),(.756,.023,.029,-.065),
                         (.778,.023,.037,-.066),(.8,.018,.038,-.068),
                         (.821,.016,.04,-.069),(.831,.013,.039,-.068),
                         (.842,.005,.032,-.065)]:
            palm.append([(s*x,1.441+h*np.sign(cos(a))*abs(cos(a))**.68,
                          z+w*np.sign(sin(a))*abs(sin(a))**.75) for a in np.linspace(-pi,pi,15)])
        self.grid(palm,SKIN,hand,True,s<0)
        for i in range(hand+1,hand+21,4):
            a,b,c,d=self.joints[i:i+4]
            thumb=i==hand+17
            width=(.0098,.0101,.0086,.0095,.0118)[(i-hand-1)//4]
            # Rounded pads, knuckles and a closed, tapered fingertip.
            path=[a*.74+self.joints[hand]*.26,a,(a+b)/2,b,(b+c)/2,c,
                  c*.33+d*.67,c*.1+d*.9,d]
            radii=[1.49,1.29,.93,1.03,.86,.92,.85,.68,.1]
            if thumb:
                path[0]=self.joints[hand]*.58+a*.42
                radii[:3]=[1.3,1.5,1.2]
            # Round the joints without softening the bend of the whole digit.
            path=CubicSpline(np.arange(9),path)([0,1,2,2.72,3,3.28,4,4.74,5,5.26,6,7,8])
            radii=np.interp([0,1,2,2.72,3,3.28,4,4.74,5,5.26,6,7,8],np.arange(9),radii)
            self.cord(path,radii*width,SKIN,
                      [hand,blend(hand,i,.75),i,blend(i,i+1,.15),blend(i,i+1,.5),
                       blend(i,i+1,.86),i+1,blend(i+1,i+2,.16),blend(i+1,i+2,.5),
                       blend(i+1,i+2,.85),i+2,i+2,i+2],7)
        # Gathered shoulder, elbow folds and rolled cuff.
        rows=[]
        # Follow the clavicle first, then the humerus. The hidden seam
        # starts inside the yoke so a raised arm cannot open a hole.
        clav=arm-1
        widths=[(.09,.043),(.118,.058),(.142,.065),(.154,.071),(.164,.074),
                (.176,.079),(.195,.078),(.218,.079),(.24,.077),(.263,.074),
                (.301,.073),(.347,.068),(.376,.065),(.391,.069),(.406,.061),
                (.42,.058),(.437,.068),(.451,.061),(.46,.057),(.474,.068),
                (.488,.066),(.494,.055),(.509,.061),(.528,.057),(.535,.047)]
        angles=np.linspace(-pi,pi,41)
        for x,w in widths:
            row=[]
            gather=.028+.078*exp(-((x-.205)/.085)**2)
            for a in angles:
                roll=sin(3*a+42*x)*(.003+.005*exp(-((x-.44)/.068)**2))
                folds=gather*(sin(11*a+12*x)+.48*sin(17*a-9*x))
                cap=exp(-((x-.18)/.08)**2)
                height=1.441-.015*cap+w*cos(a)*(1+folds)
                depth=-.062+.045*exp(-((x-.115)/.065)**2)+w*sin(a)*(1+folds)
                row.append((s*(x+roll),height,depth))
            rows.append(row)
        weights=[4,blend(4,clav,.45),blend(4,clav,.78),clav,blend(clav,arm,.12),
                 blend(clav,arm,.26),blend(clav,arm,.45),blend(clav,arm,.68),
                 blend(clav,arm,.87)]+[arm]*6+[blend(arm,elbow,k) for k in
                 (.09,.21,.38,.5,.65,.8,.9)]+[elbow]*3
        # Inset rolled seam and a narrow soutache braid round the sleeve head.
        self.cord(rows[4],.0037,APRON,weights[4],5)
        self.cord(rows[5],.0017,LEATHER,weights[5],5)
        self.cord(rows[22],.0022,LEATHER,weights[22],5)
        self.swing=4 if s>0 else 5
        self.grid(rows,COTTON,weights,True,s<0)
        self.grid([[(x,1.441+(y-1.441)*1.035,-.065+(z+.065)*1.035) for x,y,z in row] for row in rows[-4:]],WOOL,weights[-4:],True,s<0)
        self.swing=0
        foot=57 if s>0 else 62
        calf=foot-1
        x=s*.089
        self.loft([(.23,.044,.048,-.021),(.33,.051,.058,-.017),(.46,.043,.046,-.01),
            (.53,.052,.051,0),(.62,.062,.059,0),(.83,.076,.078,0),(.938,.071,.071,0)],
            LINING,[calf,calf,calf,blend(calf,calf-1,.5),calf-1,calf-1,calf-1],16,x)
        self.loft([(.065,.05,.068,-.014),(.1,.049,.065,-.024),(.143,.045,.053,-.027),
                   (.195,.049,.054,-.027),(.269,.061,.063,-.024),(.315,.065,.066,-.021),
                   (.325,.068,.069,-.021),(.327,.001,.001,-.021)],SHOE,
                  [foot,foot,blend(foot,calf,.64),calf,calf,calf,calf,calf],24,x)
        self.loft([(.019,.054,.138,.055),(.031,.056,.143,.055),(.054,.056,.139,.056),
                   (.075,.054,.127,.041),(.102,.049,.086,.005),(.137,.041,.054,-.021)],SHOE,foot,28,x)
        self.loft([(.002,.053,.092,.106),(.021,.057,.093,.106),(.029,.056,.092,.106)],BLACK,foot,24,x)
        self.loft([(.001,.036,.034,-.052),(.038,.045,.047,-.05)],BLACK,foot,16,x)
        for j in range(9):
            y=.116+j*.021
            z=.027+abs(.16-y)*.14
            bone=calf if j>1 else foot
            for side in (-1,1):
                self.orb((x+side*.018,y,z),(.0036,.0036,.003),GOLD,bone,6,4)
                self.cord([(x+side*.018,y,z+.003),(x,y+.01,z+.007),(x-side*.018,y+.021,z+.004)],.0019,LEATHER,bone,5)

    def skirts(self):
        # GPU coordinates index a shared drape with separate moving edge strips.
        for mat,start,end,n,rows,layer in [(LINING,-pi,pi,68,15,0),(WOOL,.49,2*pi-.49,96,20,1),
                                         (APRON,-.58,.58,28,16,2),
                                         (STOLE,-.806,-.403,12,22,3),(STOLE,.403,.806,12,22,4),
                                         (COTTON,.73,2*pi-.73,74,15,5)]:
            def coords(u,v):
                a=start+(end-start)*u
                # The back of the overskirt hangs lower than the opening.
                hem=[.976,.914,.779,.886,.886,.81][layer]-.084*max(0,cos(a))**6
                if layer==5:
                    hem-=.21*(abs(2*u-1)**3)+.022*cos(6*a)
                elif layer==2:
                    hem+=.06*cos(4*a)
                return ((a/(2*pi)+.5)%1,10+layer+v*hem)
            self.grid([[(sin(a),v,cos(a)) for a in np.linspace(start,end,n+1)] for v in np.linspace(0,1,rows+1)],mat,2,layer==0,True,coords)


def dress(names,inverse,folder):
    m=Tailor(names,inverse)
    m.head()
    m.bodice()
    for s in [-1,1]:
        m.limbs(s)
    m.skirts()
    v=np.asarray(m.vertices)
    assert len(v)<65536 and np.isfinite(v).all()
    pos=np.rint(v[:,:4]*[8192,8192,8192,1]).astype('<i2')
    normal=np.rint(v[:,4:8]*127).astype('i1')
    detail=np.rint(v[:,16:]*[65535,65535,65535,4096]).astype('<u2')
    print(len(m.triangles),'triangles',len(v),'vertices')
    # Keep WebP payloads in the gzip so the offline edition needs no extra files.
    return pos,normal,v[:,8:12].astype('u1'),v[:,12:16].astype('u1'),np.array(m.triangles,'<u2').ravel(),detail,atlas(folder)
