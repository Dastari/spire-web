"""Studio picture of a body in skin with a plain opaque base layer. usage: figshot.py in.npz out.png [yaws] [mode]"""
import sys; sys.path.insert(0,'scripts')
import numpy as np, multiprocessing as mp
from PIL import Image
def field(q):
    """>0 where the base layer is: her own coordinates, metres; q[:,3] is how much a point belongs to the arm"""
    x=np.abs(q[:,0]); y=q[:,1]; fr=1/(1+np.exp(-q[:,2]/.012)); ry=.100*fr+.075*(1-fr)
    scoop=(np.sqrt((x/.074)**2+((y-1.415)/ry)**2)-1)*.074; t=np.clip((y-1.232)/.17,0,1); hole=.106+.062*(1-t)**2.2-x
    top=np.minimum(np.minimum(y-1.128,np.where(y<1.415,scoop,x-.074)),np.where(y>1.232,hole,.05)); top=np.where(q[:,3]>.6,-.02,top)
    return np.maximum(top,np.where(q[:,3]>.4,-.02,np.minimum(1.000-y,y-.742)))
def lower(rig,v,J,deg,W=None):
    """arms let down from the A-pose"""
    b=rig.b; n=len(J); G=np.tile(np.eye(3),(n,1,1)); W=b.W if W is None else W; R=rig.Ro.from_euler
    for i,nm in enumerate(b.names):
        g=1 if nm.startswith('left') else -1
        if nm.endswith('_shoulder'): G[i]=R('z',-g*4,degrees=True).as_matrix()
        elif any(k in nm for k in ('_leg','_knee')): G[i]=R('z',-g*4.5,degrees=True).as_matrix()
        elif any(k in nm for k in ('_arm','_elbow','_hand')): G[i]=R('z',-g*deg,degrees=True).as_matrix()
    p=b.fk(J,G); return b.skin(v,J,G,p,W)
def prepare(npz):
    from gnm import Gnm; from rast import normals; from fig import load; import rig, bio
    b=rig.b; H=np.load(npz); v=(H['v']+H['rest']).astype(float); J=H['j'].astype(float); T=b.V.astype(float)
    v0=v.copy(); fs=b.tri[(b.g['skin_exterior'][b.tri]>.5).all(1)].astype(int)
    # --- the base layer: a plain top and shorts, moulded over a smoothed trunk, nothing shows through
    armw=b.W[[i for i,n in enumerate(b.names) if any(k in n for k in ('arm','elbow','hand'))]].sum(0)
    from sculpt import loop,sculpt; used=np.unique(fs); re=np.full(len(v),-1); re[used]=np.arange(len(used)); M,fs=loop(re[fs],len(used)); up=lambda a: M@a[used]
    ev=v; v=up(v); armw=up(armw); WW=np.asarray((M@b.W.T[used])).T; lipw=up(np.clip(b.g['upper_lip']+b.g['lower_lip'],0,1).astype(float)); N=normals(v,fs); v=v+N*sculpt(v,N,J,rig.ix,armw)[:,None]
    f=field(np.c_[v,armw])
    import scipy.sparse as sp
    e=np.r_[fs[:,[0,1]],fs[:,[1,2]],fs[:,[2,0]]]; n=len(v); A=sp.coo_matrix((np.ones(len(e)*2),(np.r_[e[:,0],e[:,1]],np.r_[e[:,1],e[:,0]])),(n,n)).tocsr(); A.data[:]=1; D=np.maximum(1,np.asarray(A.sum(1)).ravel()); A=sp.diags(1/D)@A
    k=np.clip((f+.004)/.012,0,1)[:,None]; s=v.copy(); N=normals(v,fs)
    for i in range(28):
        s=s+k*.5*(A@s-s); d=((s-v)*N).sum(1,keepdims=True); s=s+N*np.clip(-d,0,None)*k   # never inside the body
    cl=np.clip((f+.004)/.006,0,1)[:,None]; v=v+cl*(s-v+N*.0022); q0=np.c_[v,armw]; v=lower(rig,v,J,27,WW)
    # hair of the game, where the head carries it
    G,p,root=rig.bindpose(J); h=rig.ix('head'); shift=p[h]-J[h]; gp=rig.fm['position'][:,:3]/8192.-shift; gf=rig.fm['index'].astype(int); gf=gf[rig.fm['position'][gf[:,0],3]==6]; used,inv=np.unique(gf,return_inverse=True); hv=gp[used]; hf=inv.reshape(-1,3)
    ei=b.tri[(b.g['eye_interiors'][b.tri]>.5).all(1)].astype(int); eu,einv=np.unique(ei,return_inverse=True); ef=einv.reshape(-1,3)+len(v); ev=lower(rig,ev,J,27)[eu]; n=len(v)+len(ev)
    tone=np.clip(bio.rgb(bio.spectrum(.019,.0105,car=.35)),0,1); lip=np.clip(bio.rgb(bio.spectrum(.019,.05,car=.35)),0,1)
    col=np.tile(tone,(len(v),1)); lp=lipw[:,None]; lp=(A@(A@lp)); col=col*(1-lp*.8)+lip*lp*.8
    ec=np.where((b.g['pupils']>.5)[:,None],.01,np.where((b.g['irises']>.5)[:,None],[.10,.055,.03],[.55,.52,.48])); col=np.r_[col,ec[eu]]; N0=np.r_[normals(v,fs),normals(ev,ef-len(v))]; v=np.r_[v,ev]; q0=np.r_[q0,np.tile([9.,9,9,1],(len(eu),1))]
    V=np.r_[v,hv]; F=np.r_[fs,ef,hf+n]; C=np.r_[col,np.tile([.020,.013,.010],(len(hv),1))]; kind=np.r_[np.zeros(len(fs)),np.ones(len(ef)),np.full(len(hf),2)].astype(int); fld=np.r_[q0,np.tile([9.,9,9,1],(len(hv),1))]
    Nn=np.r_[N0,normals(hv,hf)]
    return V,F,C,kind,fld,Nn,tone
def shot(a):
    (V,F,C,kind,fld,Nn,tone),yaw,cen,span,w,h,spp,seed=a
    from embreex import rtcore_scene as rs; from embreex.mesh_construction import TriangleMesh
    sc=rs.EmbreeScene(); TriangleMesh(sc,V[F].astype(np.float32)); rng=np.random.default_rng(seed)
    t=np.radians(yaw); fw=np.array([-np.sin(t),0,-np.cos(t)]); rt=np.array([np.cos(t),0,-np.sin(t)]); up=np.array([0,1.,0]); eye=np.array(cen)-fw*5.
    acc=np.zeros((h*w,3)); bg=np.array([.030,.030,.032])
    # lights: directions relative to the camera, softness, colour
    L=[(np.array([-.62,.62,.62]),.30,2.0*np.array([1,.985,.965])),(np.array([.95,.18,.45]),.45,.55*np.array([.86,.93,1.])),(np.array([.55,.5,-.85]),.18,1.0*np.array([1,.98,.95])),(np.array([-.8,.35,-.75]),.18,0.7*np.array([.9,.95,1.]))]
    for s in range(spp):
        X,Y=np.meshgrid(np.arange(w),np.arange(h)); jx=(X+rng.random(X.shape)-w/2)/h*span; jy=-(Y+rng.random(X.shape)-h/2)/h*span
        d=fw[None]*5.+rt[None]*jx.reshape(-1,1)+up[None]*jy.reshape(-1,1); d/=np.linalg.norm(d,axis=1,keepdims=True); o=np.tile(eye,(len(d),1))
        r=sc.run(o.astype(np.float32),d.astype(np.float32),output=1); id=r['primID']; hit=id>=0; out=np.tile(bg,(len(d),1)); k=np.flatnonzero(hit); i=id[k]; u=r['u'][k][:,None];v_=r['v'][k][:,None]; q=1-u-v_
        tr=F[i]; P=V[tr[:,0]]*q+V[tr[:,1]]*u+V[tr[:,2]]*v_; N=Nn[tr[:,0]]*q+Nn[tr[:,1]]*u+Nn[tr[:,2]]*v_; N/=np.linalg.norm(N,axis=1,keepdims=True); g=np.cross(V[tr[:,1]]-V[tr[:,0]],V[tr[:,2]]-V[tr[:,0]]); g/=np.maximum(1e-12,np.linalg.norm(g,axis=1,keepdims=True)); vd=-d[k]; fl=np.sign((g*vd).sum(1,keepdims=True)); fl[fl==0]=1; hair=kind[i]==2; g=g*fl; N=np.where(hair[:,None],N*np.sign((N*vd).sum(1,keepdims=True)+1e-9),N)
        base=C[tr[:,0]]*q+C[tr[:,1]]*u+C[tr[:,2]]*v_; c=field(fld[tr[:,0]]*q+fld[tr[:,1]]*u+fld[tr[:,2]]*v_)>0; cloth=c&(kind[i]==0)
        base=np.where(cloth[:,None],[.150,.128,.112],base); skin=(kind[i]==0)&~cloth; wrap=np.where(skin[:,None],[.28,.12,.07],0.); ro=np.where(cloth,.75,np.where(hair,.55,np.where(kind[i]==1,.15,.46))); f0=np.where(cloth,.02,.028)
        O=P+g*1.2e-3; tot=np.zeros_like(P)
        for (ld,soft,lc) in L:
            ld=rt*ld[0]+up*ld[1]-fw*ld[2]; ld=ld/np.linalg.norm(ld); ll=ld+rng.normal(size=P.shape)*soft*.5; ll/=np.linalg.norm(ll,axis=1,keepdims=True)
            vis=(sc.run(O.astype(np.float32),ll.astype(np.float32),query='OCCLUDED')==-1).astype(float) if True else 1
            nl=(N*ll).sum(1); dif=np.clip((nl[:,None]+wrap)/(1+wrap)**2,0,None); hh=ll+vd; hh/=np.linalg.norm(hh,axis=1,keepdims=True); nh=np.clip((N*hh).sum(1),0,1); nv=np.clip((N*vd).sum(1),.05,1); a2=ro**4; D=a2/(np.pi*(nh*nh*(a2-1)+1)**2); G=.5/(np.clip(nl,1e-3,1)*np.sqrt(nv*nv*(1-a2)+a2)+nv*np.sqrt(np.clip(nl,1e-3,1)**2*(1-a2)+a2)); Fr=f0+(1-f0)*(1-np.clip((hh*vd).sum(1),0,1))**5
            sp=(D*G*Fr*np.clip(nl,0,1))[:,None]; tot+=vis[:,None]*lc*(base*dif+sp*np.pi*(.9 if ld@fw<0 else .25))
        # sky for the shade
        z=rng.normal(size=P.shape); z/=np.linalg.norm(z,axis=1,keepdims=True); a_=N+z; a_/=np.maximum(1e-6,np.linalg.norm(a_,axis=1,keepdims=True)); vis=(sc.run(O.astype(np.float32),a_.astype(np.float32),query='OCCLUDED')==-1)[:,None]
        tot+=base*np.where(vis,.20+.16*a_[:,1:2],.05*base**.5)
        out[k]=tot; acc+=np.minimum(out,3)
    return (acc/spp).reshape(h,w,3)
def tm(x):  # gentle shoulder, then sRGB
    x=np.clip(x*1.05,0,None); x=np.where(x>.6,.6+.4*(1-np.exp(-(x-.6)/.4)),x); return np.where(x<=.0031308,12.92*x,1.055*np.clip(x,1e-9,1)**(1/2.4)-.055)
if __name__=='__main__':
    npz,out=sys.argv[1:3]; yaws=[float(k) for k in (sys.argv[3] if len(sys.argv)>3 else '0,40,90,180').split(',')]; mode=sys.argv[4] if len(sys.argv)>4 else 'full'
    S=prepare(npz); cen,span,w,h=((0,.875,0),1.86,560,1180) if mode=='full' else ((0,1.22,0),.95,860,1100) if mode=='top' else ((0,.38,0),.86,560,1000)
    jobs=[(S,y,cen,span,w,h,2,i*97+j) for i,y in enumerate(yaws) for j in range(3)]
    with mp.Pool(min(12,len(jobs))) as p: R=p.map(shot,jobs,1)
    ims=[tm(sum(R[i*3:i*3+3])/3) for i in range(len(yaws))]; Image.fromarray((np.clip(np.concatenate(ims,1),0,1)*255).astype('u1')).save(out); print('tone',np.round(S[-1],3))
