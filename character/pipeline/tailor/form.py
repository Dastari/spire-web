"""The dress form: her posed body, how far any point is from it, and cloth that is sewn, hung and settled over it."""
import sys,os; os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)),'..')); sys.path.insert(0,'scripts')
import numpy as np, scipy.sparse as sp
from scipy.spatial import cKDTree
from numba import njit
unit=lambda a:a/np.maximum(1e-12,np.linalg.norm(a,axis=-1,keepdims=True))
def normals(v,f):
    n=np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]]); o=np.zeros_like(v)
    for k in range(3): np.add.at(o,f[:,k],n)
    return unit(o)
def split(v,f,att):
    """every triangle into four; att: list of arrays per vertex"""
    e=np.sort(np.r_[f[:,[0,1]],f[:,[1,2]],f[:,[2,0]]],1); u,i=np.unique(e,axis=0,return_inverse=True); i=i.ravel()+len(v); m=len(f); a,b,c=i[:m],i[m:2*m],i[2*m:]
    g=np.r_[np.c_[f[:,0],a,c],np.c_[f[:,1],b,a],np.c_[f[:,2],c,b],np.c_[a,b,c]]; mid=lambda x:np.concatenate([x,(x[u[:,0]]+x[u[:,1]])/2]); return mid(v),g,[mid(x) for x in att]
def smooth_split(v,f,att):
    from sculpt import loop
    M,g=loop(f,len(v)); return M@v,g,[M@x for x in att]
class Field:
    """signed distance on a grid, metres"""
    def __init__(s,v,n,lo,hi,step=.004):
        s.lo=np.array(lo,float); s.step=step; s.shape=tuple(np.ceil((np.array(hi)-s.lo)/step).astype(int)+1); s.d=np.full(s.shape,9.,np.float32); s.add(v,n,0.)
    def points(s): return np.stack(np.meshgrid(*[np.arange(k) for k in s.shape],indexing='ij'),-1).reshape(-1,3)*s.step+s.lo
    def add(s,v,n,thick,reach=9.):
        """grow by a layer: the outside of these points, pushed out by thick"""
        t=cKDTree(v); d,i=t.query(s.points(),k=1,workers=12,distance_upper_bound=reach); ok=np.isfinite(d); q=s.points()[ok]; w=q-v[i[ok]]; sg=(w*n[i[ok]]).sum(1); dd=np.where(sg>=0,d[ok],-d[ok])-thick; o=s.d.reshape(-1); o[ok]=np.minimum(o[ok],dd) if reach<9 else dd
    def layer(s,v,n,thick):
        """a sheet: only near it, both sides count as solid down to what is below"""
        t=cKDTree(v); q=s.points(); near=np.flatnonzero(s.d.reshape(-1)<.05); d,i=t.query(q[near],k=1,workers=12); w=((q[near]-v[i])*n[i]).sum(1); side=np.sqrt(np.maximum(0,d*d-w*w)); dd=np.where(side<.007,w-thick,9.); o=s.d.reshape(-1); o[near]=np.minimum(o[near],np.where(dd>-.02,dd,9.))
    def soften(s,r=1.0):
        from scipy.ndimage import gaussian_filter; s.d=np.minimum(s.d,gaussian_filter(s.d,r)).astype(np.float32)
@njit(cache=True,fastmath=True)
def look(D,lo,st,p,g):
    x=(p[0]-lo[0])/st;y=(p[1]-lo[1])/st;z=(p[2]-lo[2])/st; i=int(x);j=int(y);k=int(z)
    if i<0 or j<0 or k<0 or i>=D.shape[0]-1 or j>=D.shape[1]-1 or k>=D.shape[2]-1: g[0]=0;g[1]=0;g[2]=0; return 9.
    u=x-i;v=y-j;w=z-k; a=D[i,j,k];b=D[i+1,j,k];c=D[i,j+1,k];d=D[i+1,j+1,k];e=D[i,j,k+1];f=D[i+1,j,k+1];h=D[i,j+1,k+1];q=D[i+1,j+1,k+1]
    x00=a+(b-a)*u;x10=c+(d-c)*u;x01=e+(f-e)*u;x11=h+(q-h)*u; y0=x00+(x10-x00)*v;y1=x01+(x11-x01)*v
    g[0]=((b-a)*(1-v)+(d-c)*v)*(1-w)+((f-e)*(1-v)+(q-h)*v)*w; g[1]=(x10-x00)*(1-w)+(x11-x01)*w; g[2]=y1-y0; l=np.sqrt(g[0]**2+g[1]**2+g[2]**2)+1e-12; g[0]/=l;g[1]/=l;g[2]/=l
    return y0+(y1-y0)*w
@njit(cache=True,fastmath=True)
def settle(X,W,E,L,K,D,lo,st,gap,steps,iters,g,pull,goal,damp,rub,puff,F):
    """hang cloth. E edges, L their cut length, K how hard they pull back (squeezed edges push back only a little); pull: how firmly a point is sewn to goal"""
    n=len(X); V=np.zeros_like(X); P=X.copy(); dt=1/90.; gr=np.zeros(3); N=np.zeros_like(X)
    for s in range(steps):
        fade=max(.25,1.-s/(steps*.5))
        if puff>0 and fade>0:
            N[:]=0
            for t in range(len(F)):
                a,b,c=F[t]; ux=X[b,0]-X[a,0];uy=X[b,1]-X[a,1];uz=X[b,2]-X[a,2];vx=X[c,0]-X[a,0];vy=X[c,1]-X[a,1];vz=X[c,2]-X[a,2]; nx=uy*vz-uz*vy;ny=uz*vx-ux*vz;nz=ux*vy-uy*vx
                for q in (a,b,c): N[q,0]+=nx;N[q,1]+=ny;N[q,2]+=nz
            for i in range(n):
                l=np.sqrt(N[i,0]**2+N[i,1]**2+N[i,2]**2)+1e-12
                for k in range(3): V[i,k]+=N[i,k]/l*puff*fade*dt*W[i]
        for i in range(n):
            if W[i]<=0: P[i]=X[i]; continue
            V[i,1]-=g*dt
            for k in range(3): V[i,k]*=damp; P[i,k]=X[i,k]+min(.004,max(-.004,V[i,k]*dt))
        for it in range(iters):
            for e in range(len(E)):
                a=E[e,0];b=E[e,1]; dx=P[b,0]-P[a,0];dy=P[b,1]-P[a,1];dz=P[b,2]-P[a,2]; l=np.sqrt(dx*dx+dy*dy+dz*dz)+1e-9; w=W[a]+W[b]
                if w<=0: continue
                k=K[e] if l>L[e] else K[e]*.35
                c=k*(l-L[e])/l/w
                P[a,0]+=W[a]*c*dx;P[a,1]+=W[a]*c*dy;P[a,2]+=W[a]*c*dz;P[b,0]-=W[b]*c*dx;P[b,1]-=W[b]*c*dy;P[b,2]-=W[b]*c*dz
            for i in range(n):
                if W[i]<=0: continue
                if pull[i]>0:
                    for k in range(3): P[i,k]+=(goal[i,k]-P[i,k])*pull[i]
                d=look(D,lo,st,P[i],gr)-gap[i]
                if d<0:
                    for k in range(3): P[i,k]-=d*gr[k]
                    if it==iters-1: # cloth sticks a little to what it lies on
                        mx=P[i,0]-X[i,0];my=P[i,1]-X[i,1];mz=P[i,2]-X[i,2]; q=mx*gr[0]+my*gr[1]+mz*gr[2]; P[i,0]-=(mx-q*gr[0])*rub;P[i,1]-=(my-q*gr[1])*rub;P[i,2]-=(mz-q*gr[2])*rub
        for i in range(n):
            for k in range(3): V[i,k]=(P[i,k]-X[i,k])/dt; X[i,k]=P[i,k]
    return X
def edges(f,n):
    """edges, and the pairs across them that keep cloth from folding too sharply"""
    e=np.r_[f[:,[0,1]],f[:,[1,2]],f[:,[2,0]]]; o=np.r_[f[:,2],f[:,0],f[:,1]]; s=np.sort(e,1); k=s[:,0].astype(np.int64)*n+s[:,1]; r=np.argsort(k,kind='stable'); k,o,s=k[r],o[r],s[r]; first=np.r_[True,k[1:]!=k[:-1]]; same=np.flatnonzero(k[1:]==k[:-1]); return s[first],np.c_[o[same],o[same+1]]
def far(D,F,x):
    from scipy.ndimage import map_coordinates
    return map_coordinates(F.d,((x-F.lo)/F.step).T,order=1,mode='nearest')
def push(F,x,d,rounds=6):
    """put points at distance d from the form"""
    x=x.copy(); h=F.step
    for _ in range(rounds):
        q=far(None,F,x); g=np.stack([far(None,F,x+np.eye(3)[k]*h)-far(None,F,x-np.eye(3)[k]*h) for k in range(3)],1); x-=unit(g)*(q-d)[:,None]
    return x

def edge(y):
    """how far from the middle the bodice reaches at a height: out over the point of the shoulder, in towards the armpit"""
    return np.where(np.asarray(y)<1.322,.134+(np.asarray(y)-1.322)*.10,np.interp(y,[1.322,1.350,1.380,1.410,1.435,1.452,1.470],[.1340,.1335,.1360,.1415,.1485,.1545,.1595]))

def dense(v,n,f):
    """points and normals spread over the triangles, so a field made from them is as smooth as the surface"""
    e=np.unique(np.sort(np.r_[f[:,[0,1]],f[:,[1,2]],f[:,[2,0]]],1),axis=0); u=np.unique(f)
    return np.r_[v[u],v[e].mean(1),v[f].mean(1)],unit(np.r_[n[u],n[e].mean(1),n[f].mean(1)])
