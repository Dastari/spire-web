"""The layer beneath everything: a fitted bra and briefs of smooth black jersey, opaque, with a turned edge. Cut straight on the body. -> out/tailor-under.npz"""
import sys; sys.path.insert(0,'tailor'); from form import *; import time
from scipy.ndimage import gaussian_filter1d as g1
T0=time.time(); say=lambda *a:print('%5.1f'%(time.time()-T0),*a,flush=True)
D=np.load('out/base-surface.npz'); v,N,ft,armw=[D[k] for k in ('v','N','ft','armw')]; used=np.unique(ft); v=v+np.load('out/chest.npz')['d']; N=normals(v,ft) # the figure the clothes are cut for
A=sp.coo_matrix((np.ones(len(ft)*6),(np.r_[ft[:,0],ft[:,1],ft[:,2],ft[:,1],ft[:,2],ft[:,0]],np.r_[ft[:,1],ft[:,2],ft[:,0],ft[:,0],ft[:,1],ft[:,2]])),(len(v),)*2).tocsr(); A.data[:]=1; A=sp.diags(1/np.maximum(1,np.asarray(A.sum(1)).ravel()))@A
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1)); y=v[:,1]
def shell(gap,rounds,spring=.6):
    """cloth over the body: taut across hollows, never nearer than gap"""
    s=v+N*gap
    for i in range(rounds): s=s+spring*(A@s-s); d=((s-v)*N).sum(1,keepdims=True); s=s+N*np.clip(gap-d,0,None)
    for i in range(8): s=s+.35*(A@s-s)
    d=((s-v)*N).sum(1,keepdims=True); return s+N*np.clip(gap*.8-d,0,None)
def clip(V,F,att,h):
    k=h>0; c=k[F].sum(1); X=np.c_[V,att,h]; new=[]; key={}; base=len(V); ex=[]
    def mid(i,j):
        q=(min(i,j),max(i,j))
        if q not in key: t=h[q[0]]/(h[q[0]]-h[q[1]]); key[q]=base+len(new); new.append(X[q[0]]*(1-t)+X[q[1]]*t)
        return key[q]
    for f in F[(c==1)|(c==2)]:
        r=[i for i in range(3) if k[f[i]]]
        if len(r)==1: i=r[0]; a,p,q=f[i],f[(i+1)%3],f[(i+2)%3]; ex.append((a,mid(a,p),mid(a,q)))
        else: i=[i for i in range(3) if i not in r][0]; a,p,q=f[i],f[(i+1)%3],f[(i+2)%3]; m,n=mid(p,a),mid(q,a); ex+=[(p,q,m),(q,n,m)]
    F2=np.concatenate([F[c==3],np.array(ex)]).astype(int); X=np.r_[X,np.array(new)]; u,i=np.unique(F2,return_inverse=True); return X[u,:3],i.reshape(-1,3),X[u,3:-1]
from scipy.interpolate import PchipInterpolator as PI
top_=PI([0,.018,.045,.075,.095,.115,.135,.17],[1.262,1.268,1.300,1.352,1.372,1.322,1.268,1.240]); smax=lambda a,b,k:.5*(a+b+np.sqrt((a-b)**2+k*k)); smin=lambda a,b,k:-smax(-a,-b,k)
def bra(p):
    x,y,z=np.abs(p[:,0]),p[:,1],p[:,2]; f=ss(-.01,.03,z); top=top_(np.clip(x,0,.17))*f+(1.240+.006*ss(.02,.09,x))*(1-f); body=np.minimum((top-y)*.75,y-1.196)
    xs=np.where(z>0,np.interp(y,[1.35,1.40,1.46,1.50],[.093,.094,.097,.099]),np.interp(y,[1.22,1.30,1.40,1.46,1.50],[.066,.074,.088,.096,.099])); strap=np.minimum(.0050-np.abs(x-xs),y-np.where(z>0,1.350,1.215)); return smax(body,strap,.003)-.0006
def briefs(p):
    x,y,z=np.abs(p[:,0]),p[:,1],p[:,2]; f=ss(-.015,.035,z); a=PI([0,.026,.040,.070,.105,.140,.175,.22],[.775,.790,.836,.870,.912,.940,.952,.958])(np.clip(x,0,.22)); b=PI([0,.026,.040,.075,.115,.150,.175,.22],[.775,.788,.812,.834,.868,.915,.952,.965])(np.clip(x,0,.22)); leg=a*f+b*(1-f); return smin((y-leg)*.7,np.where(z>0,.976,.990)*0+.978+.016*np.clip(x/.15,0,1)**2+.010*(1-f)-y,.002)
pieces={}; around=lambda p,c=.02:np.arctan2(p[:,0],p[:,2]-c)
for name,fn,lo,hi,gap,rounds in (('bra',bra,1.13,1.56,.0030,60),('briefs',briefs,.70,1.10,.0030,220)):
    S=shell(gap,rounds); F0=ft[(armw[ft].max(1)<.75)&(v[ft][...,1].min(1)>lo)&(v[ft][...,1].max(1)<hi)]; u,i=np.unique(F0,return_inverse=True); F1=i.reshape(-1,3); V1,F1,(h1,)=split(S[u],F1,[v[u]])
    V,F,home=clip(V1,F1,h1,fn(V1)); from scipy.sparse.csgraph import connected_components as cc; lab=cc(sp.coo_matrix((np.ones(len(F)*2),(np.r_[F[:,0],F[:,1]],np.r_[F[:,1],F[:,2]])),(len(V),)*2),directed=False)[1]; big=np.bincount(lab)>150; F=F[big[lab[F[:,0]]]]; k,i=np.unique(F,return_inverse=True); V,F,home=V[k],i.reshape(-1,3),home[k]
    E=np.unique(np.sort(np.r_[F[:,[0,1]],F[:,[1,2]],F[:,[2,0]]],1),axis=0); n=normals(V,F); M=sp.coo_matrix((np.ones(len(E)*2),(E.T.ravel(),E[:,::-1].T.ravel())),(len(V),)*2).tocsr(); 
    for _ in range(3): n=unit(n+.5*unit(M@n))
    pieces[name]=dict(v=V,f=F,n=n,uv=np.c_[around(home)*.13,-home[:,1]],home=home); say(name,len(V),'points',len(F),'triangles')
# ---- lace along every edge
sel=(armw<.8)&(y>.6)&(y<1.6)&np.isin(np.arange(len(v)),used); fs=ft[sel[ft].all(1)]; FB=Field(*dense(v,N,fs),(-.24,.72,-.18),(.24,1.54,.22),.004); g=lambda x:unit(np.stack([far(None,FB,x+np.eye(3)[a]*.006)-far(None,FB,x-np.eye(3)[a]*.006) for a in range(3)],1))
def loops(F):
    e=np.r_[F[:,[0,1]],F[:,[1,2]],F[:,[2,0]]]; k=set(map(tuple,e)); nx={a:b for a,b in e if (b,a) not in k}; out=[]
    while nx:
        a,b=nx.popitem(); q=[a]
        while b in nx: q.append(b); b=nx.pop(b)
        out.append(q)
    return [q for q in out if len(q)>12]
for name,to in (('bra','edging_top'),('briefs','edging_low')): # the edge turned under: a flat narrow hem that rounds down to the skin
    p=pieces[name]; near=cKDTree(p['v']); high=far(None,FB,p['v']); LV=[];LN=[];LU=[];LF=[]; o=0
    for q in loops(p['f']):
        P=p['v'][q+q[:1]]; s=np.r_[0,np.cumsum(np.linalg.norm(np.diff(P,axis=0),axis=1))]; L=s[-1]; m=max(24,int(L/.0055)); t=np.arange(m)*L/m; C=np.stack([np.interp(t,s,P[:,k]) for k in range(3)],1); C=g1(C,1.6,axis=0,mode='wrap'); T=unit(np.roll(C,-1,0)-np.roll(C,1,0))
        n=g1(g(C),2.,axis=0,mode='wrap'); out=unit(np.cross(T,n)); d_=near.query(C+out*.010)[0].mean()-near.query(C-out*.010)[0].mean(); out=out if d_>0 else -out
        strap=np.where(C[:,2]>0,ss(1.352,1.378,C[:,1]),ss(1.228,1.250,C[:,1]))*(name=='bra'); IN=.0062*(1-g1(strap,1.5,mode='wrap'))+.0030*g1(strap,1.5,mode='wrap'); rows=[]
        for a_,h_ in ((-1.,.0008),(-.55,.0013),(-.1,.0013),(.0,.0008),(.06,-.0004),(.02,-9.)):
            X=C+out*(a_*IN if a_<0 else np.full(m,a_*.01))[:,None]; dn,jn=near.query(X,k=4); up=high[jn].max(1); rows.append(push(FB,X,np.maximum(.0004,up+h_),6))
        X=np.array(rows); R=len(X); X=np.concatenate([X,X[:,:1]],1); w=np.r_[0,np.cumsum(np.linalg.norm(np.diff(X,axis=0),axis=2).mean(1))]; UV=np.stack([np.tile(np.r_[t,L],(R,1)),np.repeat(w[:,None],m+1,1)],-1); c=m+1; i=(np.arange(R-1)[:,None]*c+np.arange(m)).ravel(); F=np.r_[np.c_[i,i+1,i+c],np.c_[i+1,i+c+1,i+c]]; V=X.reshape(-1,3); nn=normals(V,F)
        if (nn[:2*c]*np.tile(np.r_[n,n[:1]],(2,1))).sum()<0: F=F[:,::-1]; nn=-nn
        LV.append(V);LN.append(nn);LU.append(UV.reshape(-1,2));LF.append(F+o); o+=len(V); say('edge',name,'%.2f m'%L,len(F))
    pieces[to]=dict(v=np.concatenate(LV),f=np.concatenate(LF),n=np.concatenate(LN),uv=np.concatenate(LU))
np.savez('out/tailor-under.npz',**{f'{n}|{k}':np.asarray(a) for n,p in pieces.items() for k,a in p.items()}); say('done')
