"""Stage 3: cut the surface to game weight -> out/low.npz"""
import sys,ctypes; sys.path.insert(0,'scripts')
from anim import *; import meshoptimizer as mo; from meshoptimizer import simplifier as si
D=np.load('out/base-surface.npz'); v,N,J,ft,uv,lay,armw=[D[k] for k in ('v','N','J','ft','uv','lay','armw')]; nv=len(v); FT=np.load('out/feet.npz'); gone=np.load('out/feet-front.npy') # the scan ends in a sock; its front is swapped for a sculpted one
key=np.c_[ft.ravel(),np.repeat(lay,3),np.round(uv.reshape(-1,2)*65535)].astype(np.int64); uk,vid=np.unique(key,axis=0,return_inverse=True); F=vid.ravel().reshape(-1,3); src=uk[:,0]; UV=uk[:,2:]; LAY=uk[:,1]
y=v[:,1]; yN=J[ix('neck'),1]; hw=b.W[[i for i,n in enumerate(b.names) if 'hand' in n]].sum(0); f0=src[F]
def along(S): d=J[ix(S+'_hand')]-J[ix(S+'_elbow')]; return (v-J[ix(S+'_elbow')])@d/np.linalg.norm(d)
al=np.where(v[:,0]>0,along('left'),along('right')); fore=((armw>.5)&(al>.028))[f0].all(1); hands=(hw[f0]>.5).all(1); headg=(y[f0].min(1)>yN-.012)&(b.g['head'][f0]>.5).all(1)&(armw[f0].max(1)<.01)
mask=b.g['hockey_mask'][f0].mean(1); ears=b.g['ears'][f0].mean(1); eyer=(b.g['left_orbital_region']+b.g['right_orbital_region']+b.g['upper_lip_region']+b.g['lower_lip_region']+b.g['nose_region'])[f0].mean(1)
sub=np.where(headg,np.where(ears>.4,1,np.where(eyer>.4,0,np.where(mask>.5,2,3))),np.where(hands,4,np.where(fore,5,6))); T={0:3700,1:2000,2:1700,3:760,4:4000,5:500,6:8000,7:1500}; sub[(v[f0].mean(1)[:,1]<.13)]=7; sub[gone]=8
pos=np.ascontiguousarray(v[src],np.float32); att=np.ascontiguousarray(N[src],np.float32); out=[];grp=[]
Z=np.load('out/blink.npz'); LK=np.zeros(nv,bool); [LK.__setitem__(Z[k],True) for k in ('left_up','left_lo','right_up','right_lo')]
L=si.lib; fn=L.meshopt_simplifyWithAttributes; P=ctypes.POINTER; fp,up_,ub=P(ctypes.c_float),P(ctypes.c_uint),P(ctypes.c_ubyte)
fn.argtypes=[up_,up_,ctypes.c_size_t,fp,ctypes.c_size_t,ctypes.c_size_t,fp,ctypes.c_size_t,fp,ctypes.c_size_t,ub,ctypes.c_size_t,ctypes.c_float,ctypes.c_uint,fp]; fn.restype=ctypes.c_size_t
A=lambda a,t:a.ctypes.data_as(t)
for k,t in T.items():
    i=np.ascontiguousarray(F[sub==k].ravel(),np.uint32); dst=np.zeros_like(i); err=ctypes.c_float(0); oth=np.zeros(nv,bool); oth[f0[sub!=k].ravel()]=1; lock=np.ascontiguousarray(oth[src],np.uint8); w=np.array([.35 if k<6 else .12]*3,np.float32)
    lock=np.ascontiguousarray((lock>0)|LK[src],np.uint8)
    n=fn(A(dst,up_),A(i,up_),len(i),A(pos,fp),len(pos),12,A(att,fp),12,A(w,fp),3,A(lock,ub),t*3,.05,0,ctypes.byref(err)); o=dst[:n].reshape(-1,3); print('region',k,len(i)//3,'->',len(o),'error %.4f'%err.value); out.append(o.astype(int)); grp+=[0 if k<4 else 1 if k<6 else 2]*len(o)
rows={}; [rows.setdefault(int(q),[]).append(i) for i,q in enumerate(src)]; f=FT['f'].copy(); fuv=FT['uv']*65535; g=np.where(f>=nv,f-nv+len(src),-1)
for t in np.flatnonzero((f<nv).any(1)): # the seam: of all rows a shared point has, the one in the same piece of the picture
    for c in range(3):
        if f[t,c]<nv: r_=rows[int(f[t,c])]; g[t,c]=r_[np.argmin([np.abs(UV[i]-FT['old'][t,c]*65535).max() for i in r_])]
src=np.r_[src,nv+np.arange(len(fuv))]; UV=np.r_[UV,np.round(fuv).astype(UV.dtype)]; LAY=np.r_[LAY,FT['lay'].astype(LAY.dtype)]; out.append(g); grp+=[2]*len(g); v=np.r_[v,FT['v']]
F2=np.concatenate(out); G2=np.array(grp); G2=np.array([0,2,1])[LAY[F2[:,0]]]; o_=np.argsort(G2,kind='stable'); F2,G2=F2[o_],G2[o_] # each triangle is drawn with the picture it is laid out on
used,inv=np.unique(F2,return_inverse=True); F2=inv.ravel().reshape(-1,3); print('kept',len(used),'verts',len(F2),'tris, by group',np.bincount(G2))
np.savez('out/low.npz',F=F2,G=G2,src=src[used],uv=UV[used],lay=LAY[used])
from rast import *
x=v[src[used]]; n_=normals(x,F2); save('out/low.png',*[view(x,F2,a,np.array([0,1.61,.04]),.30,440,480) for a in (0,50)],view(x,F2,20,J[ix('left_hand')]+[.03,-.07,.02],.26,440,480),view(x,F2,20,np.array([0,.87,0]),1.8,440,480))
