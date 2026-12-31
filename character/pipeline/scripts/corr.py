import sys; sys.path.insert(0,'scripts')
from gnm import *; from scipy.spatial import cKDTree
b=Gnm('gnm_body'); h=Gnm('gnm_head')
# start from the eyes and iterate nearest neighbours per component
hv=np.where(b.g['head']>.5)[0]; print('eyes',h.J[2:4],b.J[6:8])
def rigid(a,q): ma,mb=a.mean(0),q.mean(0);U,S,Vt=np.linalg.svd((a-ma).T@(q-mb));D=np.diag([1,1,np.sign(np.linalg.det(Vt.T@U.T))]);R=Vt.T@D@U.T;return R,mb-R@ma
R=np.eye(3);t=b.J[6:8].mean(0)-h.J[2:4].mean(0)
comp=['skin','left_eye','right_eye','upper_teeth_and_gums','lower_teeth_and_gums','tongue']
print({c:(int((h.g[c]>.5).sum()),int((b.g[c][hv]>.5).sum())) for c in comp})
# UV: map per vertex
def vuv(m):
    o=np.zeros((len(m.V),2)); o[m.quads.ravel()]=m.quv.reshape(-1,2); return o
uh,ub=vuv(h),vuv(b); out=np.full(len(h.V),-1)
for c in comp:
    a=np.where(h.g[c]>.5)[0]; q=hv[b.g[c][hv]>.5]
    if c!='skin': T=cKDTree(ub[q]); d,i=T.query(uh[a]); 
    else:
        lo,hi=uh[a].min(0),uh[a].max(0); print('head uv',lo,hi,'body head uv',ub[q].min(0),ub[q].max(0))
        X=np.c_[uh[a],np.ones(len(a))]; best=None
        # affine from box
        s=(ub[q].max(0)-ub[q].min(0))/(hi-lo); g=(uh[a]-lo)*s+ub[q].min(0); T=cKDTree(ub[q]); d,i=T.query(g)
    out[a]=q[i]; print(c,'uv distance max',d.max(),'unique',len(np.unique(q[i])),len(a))
k=out>=0
R,t=rigid(h.V[k],b.V[out[k]]); e=np.linalg.norm(h.V[k]@R.T+t-b.V[out[k]],axis=1); print('3D rms mm',1e3*np.sqrt((e**2).mean()),'max',e.max()*1e3)
np.save('out/corr.npy',out)
