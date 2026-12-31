"""Stage 1: the smooth base surface, the detailed surface, light-independent maps and region maps -> out/maps.npz, out/hi.npz"""
import sys; sys.path.insert(0,'scripts')
from anim import *; from sculpt import loop,sculpt,curve,spline; from rast import normals; from numba import njit
import scipy.sparse as sp; from scipy import ndimage as nd; from embreex import rtcore_scene as rs; from embreex.mesh_construction import TriangleMesh
import figshot
v=(H['v']+H['rest']).astype(float); J=H['j'].astype(float); T=b.V; se=b.g['skin_exterior']>.5
q=b.quads[se[b.quads].all(1)]; qu=b.quv[se[b.quads].all(1)]; ft=np.r_[q[:,[0,1,2]],q[:,[0,2,3]]].astype(int); fu=np.r_[qu[:,[0,1,2]],qu[:,[0,2,3]]].astype(float)
armw=b.W[[i for i,n in enumerate(b.names) if any(k in n for k in ('arm','elbow','hand'))]].sum(0)
# plain like a dressmaker's figure where clothes always sit: smoothed outward, nothing intimate modelled
n=len(v); e=np.r_[ft[:,[0,1]],ft[:,[1,2]],ft[:,[2,0]]]; A=sp.coo_matrix((np.ones(len(e)*2),(np.r_[e[:,0],e[:,1]],np.r_[e[:,1],e[:,0]])),(n,n)).tocsr(); A.data[:]=1; A=sp.diags(1/np.maximum(1,np.asarray(A.sum(1)).ravel()))@A
f=figshot.field(np.c_[v,armw]); k=np.clip((f+.004)/.02,0,1)[:,None]; N=normals(v,ft); s=v.copy()
for i in range(9): s=s+k*.5*(A@s-s); d=((s-v)*N).sum(1,keepdims=True); s=s+N*np.clip(-d,0,None)*k
v=s
# the fitted head leaves two small folds beside the neck: relax them
yy=v[:,1]; r=np.clip((yy-1.462)/.02,0,1)*np.clip((1.562-yy)/.02,0,1)*np.clip((.045-v[:,2])/.02,0,1)*(b.g['ears']<.01); r=r[:,None]
for i in range(60): v=v+r*.6*(A@v-v); v=v+r*.35*-(A@v-v) if i%2 else v
N=normals(v,ft); np.savez('out/base-surface.npz',v=v,N=N,J=J,ft=ft,fu=fu)
# layers: 0 head, 1 body, 2 arms
cu=fu.mean(1); lay=np.where((cu[:,0]<.4985)&(cu[:,1]>.51),0,np.where((cu[:,0]>.5)&(cu[:,1]>.5),2,1)); uv=fu.copy(); m=lay==0; uv[m]=(fu[m]-[0,.5])*2; m=lay==2; uv[m]=(fu[m]-[.5,.5])*2; uv=np.clip(uv,0,1)
np.savez('out/base-surface.npz',v=v,N=N,J=J,ft=ft,fu=fu,uv=uv,lay=lay,armw=armw); print('layers',np.bincount(lay))
used=np.unique(ft); re=np.full(n,-1); re[used]=np.arange(len(used)); M,F=loop(re[ft],len(used)); up=lambda a:M@np.asarray(a)[used]
c0,c1,c2=uv[:,0],uv[:,1],uv[:,2]; m01,m12,m20=(c0+c1)/2,(c1+c2)/2,(c2+c0)/2; FU=np.concatenate([np.stack([c0,m01,m20],1),np.stack([c1,m12,m01],1),np.stack([c2,m20,m12],1),np.stack([m01,m12,m20],1)]); FL=np.tile(lay,4)
V=up(v); Na=normals(V,F); aw=up(armw); sc=sculpt(V,Na,J,ix,aw); HV=V+Na*sc[:,None]; Nh=normals(HV,F)
# mean curvature 1/m, from the smooth surface
ed=np.r_[F[:,[0,1]],F[:,[1,2]],F[:,[2,0]]]; d=V[ed[:,1]]-V[ed[:,0]]; kn=-((Nh[ed[:,1]]-Nh[ed[:,0]])*d).sum(1)/(d*d).sum(1); cur=np.bincount(np.r_[ed[:,0],ed[:,1]],np.r_[-kn,-kn],len(V))/np.bincount(np.r_[ed[:,0],ed[:,1]],minlength=len(V))
nn=len(V); A2=sp.coo_matrix((np.ones(len(ed)*2),(np.r_[ed[:,0],ed[:,1]],np.r_[ed[:,1],ed[:,0]])),(nn,nn)).tocsr(); A2.data[:]=1; A2=sp.diags(1/np.maximum(1,np.asarray(A2.sum(1)).ravel()))@A2
for i in range(4): cur=.5*cur+.5*(A2@cur)
# what else is around: eyeballs, hair
G_,p_,root=bindpose(J); h=ix('head'); sh=p_[h]-J[h]; gp=fm['position'][:,:3]/8192.-sh; gf=fm['index'].astype(int); hair=gf[fm['position'][gf[:,0],3]==6]; tag=fm['detail'][:,3]//4096; hair=hair[~np.isin(tag[hair[:,0]],(2,3))]
ei=b.tri[(b.g['eye_exteriors'][b.tri]>.5).all(1)]; ve=(H['v']+H['rest']).astype(float)
rng=np.random.default_rng(3)
def sph(m): z=(np.arange(m)+.5)/m; a=np.arange(m)*2.399963; r=np.sqrt(1-z*z); return np.c_[r*np.cos(a),r*np.sin(a),z]
def ao(meshes,P,Nn,rays=96,far=.35):
    sc_=rs.EmbreeScene(); [TriangleMesh(sc_,m.astype(np.float32)) for m in meshes]; S=sph(rays); S=np.c_[S[:,:2]/np.linalg.norm(S[:,:2],axis=1,keepdims=True)*np.sqrt(1-S[:,2:3]),np.sqrt(S[:,2:3])]  # cosine
    t=np.cross(Nn,np.where(abs(Nn[:,1:2])<.9,[[0,1.,0]],[[1.,0,0]])); t/=np.linalg.norm(t,axis=1,keepdims=True); bt=np.cross(Nn,t); o=np.zeros(len(P)); a=rng.random(len(P))*6.28; ca,sa=np.cos(a)[:,None],np.sin(a)[:,None]; t,bt=t*ca+bt*sa,bt*ca-t*sa
    for x in S: D=t*x[0]+bt*x[1]+Nn*x[2]; r=sc_.run((P+Nn*6e-4).astype(np.float32),D.astype(np.float32),query='DISTANCE'); o+=np.where(r<far,np.clip(r/far,0,1)**.5,1.)
    return o/rays
body=HV[F]; eye=ve[ei]; a0=ao([body,eye],HV,Nh); hd=V[:,1]>1.40; a1=a0.copy(); a1[hd]=ao([body,eye,gp[hair]],HV[hd],Nh[hd])
sc_=rs.EmbreeScene(); TriangleMesh(sc_,body.astype(np.float32)); th=np.zeros(len(V)); S=sph(24); S=S[S[:,2]>.55]
t=np.cross(Nh,np.where(abs(Nh[:,1:2])<.9,[[0,1.,0]],[[1.,0,0]])); t/=np.linalg.norm(t,axis=1,keepdims=True); bt=np.cross(Nh,t)
for x in S: r=sc_.run((HV-Nh*5e-4).astype(np.float32),(t*x[0]+bt*x[1]-Nh*x[2]).astype(np.float32),query='DISTANCE'); th+=1/np.clip(r,.0008,.06)
th=len(S)/th
np.savez('out/hi.npz',V=V,F=F,FU=FU,FL=FL,Na=Na,Nh=Nh,HV=HV,sc=sc,cur=cur,a0=a0,a1=a1,th=th,aw=aw); print('high mesh',len(V),len(F),'curvature',np.percentile(cur,[1,50,99]).round(1),'thickness mm',np.percentile(th*1e3,[1,20,50]).round(1),'ao',a0.mean().round(3))
gr={k:up(b.g[k].astype(float)) for k in ('upper_lip','lower_lip','ears','nose_region','head','feet_bases','left_hand','right_hand')}
np.savez('out/hi-groups.npz',**gr,W=np.asarray((M@b.W.T[used])),used=used)
