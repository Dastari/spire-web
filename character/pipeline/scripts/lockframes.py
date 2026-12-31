"""Centre lines and frames of every sculpted lock -> out/locks.npz (metres, rest space)"""
import os,sys,json; os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','hairmesh')); sys.path.insert(0,'.')
import numpy as np, sculpt as S
rec=[]; S.sweep=lambda F,lo,step,P,U,N,T,W,H,phase,g,d,sp: rec.append([np.array(a,float) for a in (P,U,N,T,W,H,phase)]+[float(g)])
F=np.zeros((2,2,2),np.float32); mode='mane'; S.mane(F); nm=len(rec)
try: S.bun(F)
except Exception as e: print('bun core skipped',type(e).__name__)
nb=len(rec)-nm; print('scalp locks',nm,'rolls',nb)
FR=48; out=[]; kind=[]
def res(a,u,uu): a=np.asarray(a); return np.interp(uu,u,a) if a.ndim==1 else np.stack([np.interp(uu,u,a[:,k]) for k in range(a.shape[1])],1)
unit=lambda a:a/np.maximum(1e-9,np.linalg.norm(a,axis=-1,keepdims=True))
BC=np.array(S.BUN_POSITION,float)
for i,(P,U,N,T,W,H,ph,g) in enumerate(rec):
    d=np.r_[0,np.cumsum(np.linalg.norm(np.diff(P,axis=0),axis=1))]; uu=np.linspace(0,d[-1],FR); P,U,N,W,H=[res(a,d,uu) for a in (P,U,N,W,H)]; N=unit(N);U=unit(U)
    if i<nm: base=S.skin(P); up=P+N*H[:,None]-base; puff=N*np.maximum(0,(up*N).sum(1))[:,None]
    else: puff=(P-BC)*.62
    out.append((P,W,N,H,U,puff,np.full(FR,d[-1]),np.full(FR,g))); kind.append(0 if i<nm else 1)
for c in json.load(open('out/tendrils.json')):
    p=np.array(c['points'])[:,:3]*1000; r=np.array(c.get('radius',c.get('radii',1.2))).ravel()*1000; r=r if len(r)==len(p) else np.full(len(p),r.mean()); d=np.r_[0,np.cumsum(np.linalg.norm(np.diff(p,axis=0),axis=1))]; uu=np.linspace(0,d[-1],FR)
    from scipy.interpolate import CubicSpline
    P=CubicSpline(d,p)(uu); T=unit(np.gradient(P,axis=0)); N=np.zeros_like(P); N[0]=unit(np.cross(T[0],[0,.2,1.]))
    for k in range(1,FR): N[k]=unit(N[k-1]-T[k]*(T[k]@N[k-1]))
    W=np.maximum(.35,np.interp(uu,d,r)); out.append((P,W,N,W,np.cross(T,N),N*0+[P[0]*0][0],np.full(FR,d[-1]),np.full(FR,3.))); kind.append(2)
P,W,N,H,U,puff,L,G=[np.array([o[k] for o in out]) for k in range(8)]
print('locks',len(out),'length mm',np.percentile(L[:,0],[0,50,100]).round(),'half width',np.percentile(W,[5,50,95]).round(1),'puff',np.linalg.norm(puff,axis=-1).max().round(1),'loose radius',W[np.array(kind)==2].max().round(2))
np.savez('../out/locks.npz',P=P*1e-3,W=W*1e-3,N=N,H=H*1e-3,U=U,puff=puff*1e-3,L=L[:,0]*1e-3,G=G[:,0],kind=np.array(kind))
