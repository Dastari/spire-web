"""What the body model smooths away: bone and muscle that sit just under the skin, as millimetres along the normal.
Everything hangs on the joints, so it moves with the build."""
import numpy as np, scipy.sparse as sp
def loop(f,n):
    """one Loop step as a matrix, so positions, weights and anything else go through alike"""
    f=np.asarray(f); e=np.sort(np.r_[f[:,[0,1]],f[:,[1,2]],f[:,[2,0]]],1); opp=np.r_[f[:,2],f[:,0],f[:,1]]
    u,inv,cnt=np.unique(e,axis=0,return_inverse=True,return_counts=True); inv=inv.ravel(); m=len(u)
    rows=[];cols=[];val=[]
    inside=cnt==2; r=np.arange(m)
    for k in (0,1): rows.append(r);cols.append(u[:,k]);val.append(np.where(inside,3/8,.5))
    k=inside[inv]; rows.append(inv[k]);cols.append(opp[k]);val.append(np.full(k.sum(),1/8))
    odd=sp.coo_matrix((np.concatenate(val),(np.concatenate(rows),np.concatenate(cols))),(m,n)).tocsr()
    A=sp.coo_matrix((np.ones(2*m),(np.r_[u[:,0],u[:,1]],np.r_[u[:,1],u[:,0]])),(n,n)).tocsr(); d=np.asarray(A.sum(1)).ravel()
    be=u[~inside]; bv=np.zeros(n,bool); bv[be.ravel()]=True; B=sp.coo_matrix((np.ones(2*len(be)),(np.r_[be[:,0],be[:,1]],np.r_[be[:,1],be[:,0]])),(n,n)).tocsr(); bd=np.maximum(1,np.asarray(B.sum(1)).ravel())
    dd=np.maximum(d,1); beta=(5/8-(3/8+.25*np.cos(2*np.pi/dd))**2)/dd
    ev=sp.diags(np.where(bv,.75,1-dd*beta))+sp.diags(np.where(bv,0,beta))@A+sp.diags(np.where(bv,.25/bd,0))@B
    q=n+inv.reshape(3,-1).T; F=np.r_[np.c_[f[:,0],q[:,0],q[:,2]],np.c_[f[:,1],q[:,1],q[:,0]],np.c_[f[:,2],q[:,2],q[:,1]],q]
    return sp.vstack([ev,odd]).tocsr(),F
def curve(P,pts,r,taper=(1,1)):
    """gaussian of the distance to a line through pts, fading at the ends"""
    pts=np.asarray(pts,float); best=np.full(len(P),9.); at=np.zeros(len(P)); L=np.r_[0,np.cumsum(np.linalg.norm(np.diff(pts,axis=0),axis=1))]
    for i in range(len(pts)-1):
        a=pts[i];d=pts[i+1]-a;l2=d@d;t=np.clip((P-a)@d/l2,0,1);q=np.linalg.norm(P-a-t[:,None]*d,axis=1);m=q<best;best[m]=q[m];at[m]=(L[i]+t*np.sqrt(l2))[m]/L[-1]
    e=np.ones(len(P)); 
    if taper[0]: e*=np.clip(at/.18,0,1)**.7
    if taper[1]: e*=np.clip((1-at)/.18,0,1)**.7
    return np.exp(-.5*(best/r)**2)*e
def spline(p,n=24):
    from scipy.interpolate import CubicSpline
    p=np.asarray(p,float); t=np.r_[0,np.cumsum(np.linalg.norm(np.diff(p,axis=0),axis=1))]; return CubicSpline(t,p)(np.linspace(0,t[-1],n)) if len(p)>2 else p
def sculpt(v,N,J,ix,arm,amount=1.):
    d=np.zeros(len(v)); tr=arm<.5
    def on(x,y,side,part=None):
        m=(N[:,2]*side>.15)&(tr if part is None else part); c=np.flatnonzero(m); q=c[np.argsort((v[c,0]-x)**2+(v[c,1]-y)**2)[:4]]; return v[q].mean(0)
    def line(pts,side,mm,r,taper=(1,1),part=None):
        nonlocal d; d+=mm*1e-3*curve(v,spline([on(x,y,side,part) for x,y in pts]),r,taper)
    def dab(p,mm,r): nonlocal d; d+=mm*1e-3*np.exp(-.5*(np.linalg.norm(v-np.asarray(p),axis=1)/r)**2)
    sh=J[ix('left_arm')]; notch=J[ix('neck')][1]-.046; y5=J[ix('spine_1')][1]; hip=J[ix('left_leg')]; W=abs(sh[0])
    dab(on(0,notch+.004,1),-5.5,.010); line([(0,notch-.02),(0,notch-.19)],1,-1.6,.010); line([(0,y5+.145),(0,y5+.07),(0,y5-.035)],1,-2.6,.010)
    dab(on(0,y5-.012,1),-3.5,.0065); line([(0,notch-.06),(0,y5+.21),(0,y5+.08),(0,y5-.02)],-1,-6.0,.0125)
    for g in (1,-1):
        line([(g*.016,notch-.004),(g*.05,notch+.003),(g*.085,notch+.012),(g*(W-.022),notch+.024)],1,4.2,.0068); line([(g*.045,notch+.026),(g*.082,notch+.034)],1,-5.0,.013); line([(g*.035,notch-.018),(g*.10,notch-.010)],1,-2.2,.011)
        nk=J[ix('neck')]; hd=J[ix('head')]
        line([(g*.012,notch+.012),(g*.030,notch+.060),(g*.046,notch+.115)],1,3.2,.0075)
        line([(g*(W-.036),notch-.012),(g*(W-.030),notch-.05),(g*(W-.026),notch-.085)],1,-3.0,.010)
        line([(g*.012,y5+.150),(g*.050,y5+.118),(g*.090,y5+.060)],1,2.0,.010); line([(g*.055,y5+.115),(g*.062,y5+.04),(g*.050,y5-.05)],1,-1.7,.010)
        line([(g*.028,y5+.05),(g*.028,y5+.14),(g*.030,y5+.24)],-1,2.6,.013)
        line([(g*.060,notch-.035),(g*.064,notch-.10),(g*.082,notch-.165)],-1,3.8,.011); line([(g*.050,notch-.04),(g*.052,notch-.11),(g*.066,notch-.17)],-1,-2.2,.010); line([(g*.066,notch-.026),(g*.10,notch-.004),(g*(W-.02),notch+.012)],-1,3.0,.010); dab(on(g*.036,hip[1]+.112,-1),-3.0,.011)
        line([(g*.026,y5+.140),(g*.074,y5+.122),(g*.118,y5+.158)],1,-3.4,.0085)
        line([(g*.118,hip[1]+.100),(g*.140,hip[1]+.092)],1,2.6,.012)
        S='left' if g>0 else 'right'; K=J[ix(S+'_knee')]; Fo=J[ix(S+'_foot')]; leg=(v[:,0]*g>0)&(v[:,1]<hip[1]); up=(J[ix(S+'_leg')]-K); dn=(Fo-K)
        def kn(dx,t,side=1): c=K+(up*t if t>0 else -dn*t); return on(c[0]+g*dx,c[1],side,leg)
        def lg(pts,side,mm,r,taper=(1,1)):
            nonlocal d; d+=mm*1e-3*curve(v,spline([kn(x,t,side) for x,t in pts]),r,taper)*leg
        dab(kn(0,.015),4.6,.0165); dab(kn(.030,.0),-3.2,.012); dab(kn(-.030,.0),-3.2,.012); dab(kn(0,-.085),2.6,.012); dab(kn(0,.10),-1.8,.018)
        lg([(-.028,.32),(-.036,.18),(-.030,.09)],1,3.6,.017); lg([(.034,.42),(.034,.26),(.026,.13)],1,2.2,.018)
        lg([(0,-.10),(-.006,-.4),(-.008,-.75)],1,1.7,.0075); lg([(-.018,-.12),(-.026,-.27),(-.018,-.42)],-1,3.4,.020); lg([(.020,-.10),(.024,-.23),(.018,-.34)],-1,2.6,.018); lg([(0,-.15),(0,-.3),(0,-.40)],-1,-1.6,.008)
        lg([(0,-.70),(0,-.85),(0,-.95)],-1,1.6,.0075); lg([(.020,.10),(.026,.02),(.022,-.07)],-1,1.8,.007); lg([(-.020,.10),(-.026,.02),(-.022,-.07)],-1,1.8,.007); dab(kn(0,.0,-1),-2.4,.014)
        for dx,dy,mm in ((-.034,.012,3.6),(.034,-.002,3.6)): dab(Fo+np.array([g*dx,dy-.004,.004]),mm,.0105)
        A=J[ix(S+'_arm')];E=J[ix(S+'_elbow')];H=J[ix(S+'_hand')]; a=E-A; h=H-E; back=np.array([0,0,-1.]); out=np.array([g,0,0.])
        dab(E+back*.040-a/np.linalg.norm(a)*.004,3.6,.0115); dab(E+back*.030+np.array([-g*.018,-.026,0]),2.2,.010)
        dl=A+a*.36+np.array([g*.02,.025,0]); dab(dl,-1.6,.020); dab(A+a*.16+np.array([g*.018,.03,0]),1.8,.030)
        # biceps and triceps on either side of the arm, with the groove between
        d+=.0017*curve(v,[A+a*.34+[0,0,.036],A+a*.6+[0,0,.036],A+a*.86+[0,0,.030]],.020)*(arm>.5); d+=.0016*curve(v,[A+a*.28+[0,0,-.036],A+a*.5+[0,0,-.037],A+a*.72+[0,0,-.032]],.020)*(arm>.5)
        d+=.0016*curve(v,[E+h*.06+[0,.02,.02],E+h*.25+[0,.024,.02],E+h*.5+[0,.018,.016]],.016)*(arm>.5)
    return np.clip(d,-.007,.006)*amount
