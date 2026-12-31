"""Hair for the page: solid shell, strands, loose locks -> character/data/hair.gz ; shade on the skin -> out/hi.npz (a1, scalp)"""
import sys,json,gzip,struct; sys.path.insert(0,'scripts')
import numpy as np, trimesh, fast_simplification as fs
from scipy.spatial import cKDTree
from embreex import rtcore_scene as rs; from embreex.mesh_construction import TriangleMesh
OUT=__import__('os').environ.get('DATA','../character/data/'); rng=np.random.default_rng(6); P=20
unit=lambda a:a/np.maximum(1e-12,np.linalg.norm(a,axis=-1,keepdims=True))
def sph(m): z=(np.arange(m)+.5)/m; a=np.arange(m)*2.399963; r=np.sqrt(1-z*z); return np.c_[r*np.cos(a),r*np.sin(a),z]
def scene(ms):
    s=rs.EmbreeScene(); [TriangleMesh(s,np.ascontiguousarray(m,np.float32)) for m in ms]; return s
def ao(sc_,p,n,rays=64,far=.25,off=6e-4):
    S=sph(rays); S=np.c_[unit(S[:,:2])*np.sqrt(1-S[:,2:3]),np.sqrt(S[:,2:3])]; t=unit(np.cross(n,np.where(abs(n[:,1:2])<.9,[[0,1.,0]],[[1.,0,0]]))); bt=np.cross(n,t); o=np.zeros(len(p)); a=rng.random(len(p))*6.28; ca,sa=np.cos(a)[:,None],np.sin(a)[:,None]; t,bt=t*ca+bt*sa,bt*ca-t*sa
    for x in S: r=sc_.run((p+n*off).astype(np.float32),(t*x[0]+bt*x[1]+n*x[2]).astype(np.float32),query='DISTANCE'); o+=np.where(r<far,np.clip(r/far,0,1)**.5,1.)
    return o/rays
def resample(q,n):
    d=np.r_[0,np.cumsum(np.linalg.norm(np.diff(q,axis=0),axis=1))]; u=np.linspace(0,d[-1],n); return np.stack([np.interp(u,d,q[:,k]) for k in range(3)],1)
dense=trimesh.load('hairmesh/out/hair-solid.obj',process=False); low=trimesh.load('hairmesh/out/lowres.obj',process=False)
D=dict(np.load('out/hi.npz')); body=D['HV'][D['F']]
K=np.load('out/locks.npz'); tree=cKDTree(dense.vertices); dn=np.asarray(dense.vertex_normals); full=scene([body,dense.triangles])
kp,kw,kn,kh,ku=[K[k] for k in ('P','W','N','H','U')]; sh=[]
for c,s_ in ((1,0),(0,1),(-1,0),(0,-1)): # out, right, under, left of every frame
    d=kn*c+ku*s_; p=kp+kn*(kh*c*1.04)[...,None]+ku*(kw*s_*1.04)[...,None]; sh.append(ao(full,p.reshape(-1,3),d.reshape(-1,3),64,off=.0012).reshape(kw.shape))
sh=np.stack(sh,-1); print('shade of locks',sh.mean((0,1)).round(2))
# ---- shell
def shell(m,target):
    v,f=fs.simplify(m.vertices.astype(np.float32),m.faces.astype(np.int32),target_count=target,agg=6.0) if target<len(m.faces) else (m.vertices,m.faces); v=np.asarray(v,float); dd,i=tree.query(v,k=8,workers=8); w=1/(dd+4e-4); nn=unit((dn[i]*w[...,None]).sum(1)); return v,f,nn
th=np.linspace(-1.5,1.5,7)[:,None,None,None]; Q=(kp+kn*kh[...,None]*np.cos(th)+ku*kw[...,None]*np.sin(th)).reshape(-1,3); tg=np.broadcast_to(unit(np.gradient(kp,axis=1)),(7,)+kp.shape).reshape(-1,3); pf=np.broadcast_to(K['puff'],(7,)+kp.shape).reshape(-1,3); tt=cKDTree(Q)
def flow(v,nn):
    dd,i=tt.query(v,k=24,workers=8); w=np.exp(-(dd/.004)**2)+1e-6; t0=tg[i]; ref=t0[:,:1]; s=np.sign((t0*ref).sum(-1,keepdims=True)); s[s==0]=1; f=(t0*s*w[...,None]).sum(1); f-=nn*(f*nn).sum(1,keepdims=True); return unit(f),(pf[i]*w[...,None]).sum(1)/w.sum(1,keepdims=True)
v1,f1,n1=shell(dense,13000); sc_=full; a1=ao(sc_,v1,n1,64); fl1,pf1=flow(v1,n1)
v2,f2,n2=np.asarray(low.vertices),np.asarray(low.faces),np.asarray(low.vertex_normals); a2=ao(sc_,v2,n2,64,off=.0035); fl2,pf2=flow(v2,n2)
print('shell',len(v1),len(f1),'small',len(v2),len(f2),'shade',a1.mean().round(2))
# ---- shade and hairline on the skin
if 'a1old' not in D: D['a1old']=D['a1']
hd=D['V'][:,1]>1.40; D['a1']=D['a0'].copy(); D['a1'][hd]=ao(scene([body,low.triangles]),D['HV'][hd],D['Nh'][hd],96,.35)
hv=D['HV']; dd,i=tree.query(hv,workers=8); sd=((hv-dense.vertices[i])*dn[i]).sum(1); sd=np.where(dd<.012,sd,np.where(sd<0,-1,1)); st=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1)); up_=np.maximum(st(1.655,1.672,hv[:,1]),st(.03,.012,hv[:,2])*st(1.555,1.575,hv[:,1]))
D['scalp']=(st(.0035,-.002,sd)*up_*(hv[:,1]>1.53)).astype(np.float32); print('scalp',(D['scalp']>.5).mean().round(4))
np.savez('out/hi.npz',**D)
# ---- write
arr={}; put=lambda n,a,t:arr.__setitem__(n,np.ascontiguousarray(np.asarray(a).astype(t)))
SC=30000/.3; mid=np.array([0,1.62,0]); pos=lambda p:np.round((p-mid)*SC)
for k,(v,f,nn,fl,a,pf_) in dict(shell=(v1,f1,n1,fl1,a1,pf1),small=(v2,f2,n2,fl2,a2,pf2)).items(): put(k+' position',pos(v),'<i2');put(k+' normal',np.round(np.c_[nn,a*2-1]*127),'i1');put(k+' flow',np.round(np.c_[fl,fl[:,0]*0]*127),'i1');put(k+' puff',np.round(np.c_[pf_,pf_[:,0]*0]*2000),'i1');put(k+' index',f,'<u2')
n_,m_=kw.shape; put('lock place',np.concatenate([pos(kp),np.round(kw*SC)[...,None]],-1),'<i2'); put('lock out',np.concatenate([np.round(kn*32000),np.round(kh*SC)[...,None]],-1),'<i2'); put('lock side',np.concatenate([np.round(ku*32000),np.zeros((n_,m_,1))],-1),'<i2'); put('lock puff',np.round(np.concatenate([K['puff'],np.zeros((n_,m_,1))],-1)*SC),'<i2'); put('lock shade',np.round(sh*255),'u1')
head=dict(scale=1/SC,mid=mid.tolist(),frames=m_,locks=n_,kind=K['kind'].tolist(),length=K['L'].round(4).tolist(),arrays={}); at=0; blob=[]
for n_,a in arr.items(): pad=(-at)%4; blob.append(b'\0'*pad); at+=pad; head['arrays'][n_]=[a.dtype.str.strip('<|='),at,int(a.size)]; blob.append(a.tobytes()); at+=a.nbytes
j=json.dumps(head).encode(); j+=b' '*((-4-len(j))%4); r=gzip.compress(struct.pack('<I',len(j))+j+b''.join(blob),9); open(OUT+'hair.gz','wb').write(r); print('hair.gz %.2f MB'%(len(r)/1e6))
