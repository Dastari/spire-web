import sys; sys.path.insert(0,'tailor'); from look import load; import numpy as np, trimesh; from scipy.spatial import cKDTree
P=load(['out/tailor-under.npz']); D=np.load('out/base-surface.npz'); body=D['v']+np.load('out/chest.npz')['d']; ft=D['ft']; L=np.load('out/low.npz'); F=np.load('out/feet.npz'); LP=np.r_[body,F['v']][L['src']]
def d(V,X,f):
    c=X[f].mean(1); k=np.flatnonzero((c[:,1]>.8)&(c[:,1]<1.55)); t=cKDTree(c[k]); _,q=t.query(V,k=24); T=k[q]; cp=trimesh.triangles.closest_point(X[f[T.ravel()]],np.repeat(V,24,0)).reshape(-1,24,3); r=np.linalg.norm(cp-V[:,None],axis=2); j=r.argmin(1); a=np.arange(len(V)); n=np.cross(X[f[T[a,j]]][:,1]-X[f[T[a,j]]][:,0],X[f[T[a,j]]][:,2]-X[f[T[a,j]]][:,0]); return r.min(1)*1e3*np.sign(((V-cp[a,j])*n).sum(1))
for n,p in P.items():
    V=p['v'][::7]; print(n,len(p['v']),'full',np.percentile(d(V,body,ft),[1,25,50,75,99]).round(2),'low',np.percentile(d(V,LP,L['F']),[1,25,50,75,99]).round(2))
