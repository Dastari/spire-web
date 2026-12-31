"""The front of the foot with five toes, sewn onto the scanned instep. Metres, rest pose, her left; the right is its mirror. -> out/feet.npz"""
import sys; sys.path.insert(0,'tailor'); from form import *; import trimesh,ctypes; from scipy.interpolate import PchipInterpolator as PI; from skimage.measure import marching_cubes; from meshoptimizer import simplifier as si
D=np.load('out/base-surface.npz'); v,N,ft,uv,lay=[D[k] for k in ('v','N','ft','uv','lay')]; nv=len(v); CUT=.056
c=v[ft].mean(1); front=(c[:,2]>CUT)&(c[:,1]<.10); np.save('out/feet-front.npy',front); left=front&(c[:,0]>0); foot=(c[:,1]<.13)&(c[:,0]>.05)
def poly(A,B,ra,rb,P): # a rounded cone
    d=B-A; t=np.clip(((P-A)@d)/(d@d),0,1); return np.linalg.norm(P-A-t[...,None]*d,axis=-1)-(ra+(rb-ra)*t)
smin=lambda a,b,k:.5*(a+b-np.sqrt((a-b)**2+k*k)); smax=lambda a,b,k:-smin(-a,-b,k)
# x, y, z, radius along each toe: ball joint, middle joint, end joint, pad of the tip; how flat
TOES=[[(.1685,.0165,.096,.0135),(.1692,.0146,.128,.0124),(.1702,.0132,.147,.0134),(.1712,.0112,.1620,.0123)],
      [(.1905,.0165,.100,.0088),(.1932,.0162,.133,.0073),(.1944,.0124,.153,.0071),(.1948,.0076,.1645,.0077)],
      [(.2055,.0150,.096,.0082),(.2094,.0154,.125,.0068),(.2108,.0116,.144,.0066),(.2111,.0068,.1545,.0071)],
      [(.2180,.0138,.088,.0077),(.2242,.0146,.1135,.0065),(.2255,.0109,.1305,.0063),(.2255,.0063,.1400,.0067)],
      [(.2285,.0125,.080,.0075),(.2373,.0130,.0985,.0064),(.2387,.0099,.1130,.0062),(.2383,.0062,.1215,.0066)]]
NAIL=[(.0087,.0076),(.0052,.0046),(.0046,.0041),(.0043,.0037),(.0037,.0030)] # half width, half length
F0=Field(*dense(v,N,ft[foot]),(.128,-.020,.030),(.262,.085,.190),.0012) if 0 else None
st=.0010; lo=np.array([.130,-.014,CUT-.012]); n=np.ceil((np.array([.262,.075,.184])-lo)/st).astype(int)+1; P=np.stack(np.meshgrid(*[np.arange(k) for k in n],indexing='ij'),-1)*st+lo
m=trimesh.Trimesh(v,ft[foot],process=False); dv,dn=dense(v,N,ft[foot]); dv2,dn2=split(v,ft[foot],[N])[0::2]; dn2=dn2[0]; F2=split(v,ft[foot],[N])[1]; dv,dn=dense(dv2,unit(dn2),F2); t=cKDTree(dv); d,i=t.query(P.reshape(-1,3),k=1,workers=12); w=P.reshape(-1,3)-dv[i]; pl=(w*dn[i]).sum(1); G=np.where(np.abs(pl)>.0,np.sign(pl)*np.where(d<.004,np.abs(pl),d),0).reshape(P.shape[:3])
web=PI([.13,.155,.1825,.2015,.2168,.2310,.262],[.118,.130,.1370,.1330,.1215,.1070,.088])(P[...,0])+.011*np.clip((.012-P[...,1])/.012,0,1); body=smax(G,(P[...,2]-web)*.9,.012)
body=smin(body,poly(np.array([.1690,.0145,.078]),np.array([.1700,.0135,.106]),.0118,.0130,P),.011); body=smin(body,poly(np.array([.192,.0105,.098]),np.array([.222,.0100,.080]),.0095,.0090,P),.011) # the pads of the ball
toes=None; frames=[]
for k,(T,(hw,hl)) in enumerate(zip(TOES,NAIL)):
    A=[np.array(q[:3]) for q in T]; r=[q[3]-(.0004 if j else 0) for j,q in enumerate(T)]; Q=P.copy(); ky=.90 if k==0 else .96; Q=Q*1.; e=poly(A[0],A[1],r[0],r[1],Q); e=smin(e,poly(A[1],A[2],r[1],r[2],Q),.0030); e=smin(e,poly(A[2],A[3],r[2],r[3],Q),.0030)
    for j,q in ((1,.0011),(2,.0007)): ax=unit(A[min(j+1,3)]-A[j-1]); s=(P-A[j])@ax; e=e-q*(.14 if k==0 else .17)*np.exp(-(s/.0045)**2)*np.clip((P[...,1]-A[j][1])/.004,0,1) # creases and knuckles
    Y=np.array([0,1.,0]); fw=unit((A[3]+Y*r[3])-(A[2]+Y*r[2])); up=unit(Y-fw*fw[1]); if_=.66 if k==0 else .58; ce=A[2]+(A[3]-A[2])*if_; ra=r[2]+(r[3]-r[2])*if_; top=ce+up*ra; sd=np.cross(up,fw); R_=P-top; al=R_@fw; ac=R_@sd
    bed=np.exp(-np.clip(np.abs(al)-hl*.7,0,None)**2/(hl*.9)**2); bed=bed*(k==0); e=e*(1-bed)+bed*smax(e,R_@up+.0002+ac*ac*26,.0014) # the nail bed: flat along, gently round across
    frames.append((top-up*.0003,fw,up,hw,hl))
    body_k=.0062 if k==0 else .0050; toes=e if toes is None else np.minimum(toes,e); body=body if k else body
S=smin(body,toes,.0045); blend=np.clip((P[...,2]-CUT-.004)/.032,0,1); blend=blend*blend*(3-2*blend); S=G*(1-blend)+S*blend
from scipy.ndimage import gaussian_filter; S=gaussian_filter(S,.7)
V,F,_,_=marching_cubes(S,0.,spacing=(st,)*3); V=V+lo; F=F if ((np.cross(V[F[:,1]]-V[F[:,0]],V[F[:,2]]-V[F[:,0]])*(V[F].mean(1)-[.195,.012,.10])).sum()>0) else F[:,::-1]
g=np.stack(np.gradient(S,st),-1); from scipy.ndimage import map_coordinates as mc; nor=lambda x:unit(np.stack([mc(g[...,k],((x-lo)/st).T,order=1,mode='nearest') for k in range(3)],1))
q=trimesh.Trimesh(V,F,process=False); parts=q.split(only_watertight=False); q=max(parts,key=lambda a:len(a.faces)); V,F=np.array(q.vertices),np.array(q.faces); keep=V[F][...,2].min(1)>CUT+.006; F=F[keep]; k_,i_=np.unique(F,return_inverse=True); V=V[k_]; F=i_.reshape(-1,3); n_=nor(V); print('sculpted',len(F),'triangles')
lib=si.lib; fn=lib.meshopt_simplifyWithAttributes; C_=ctypes.POINTER; fp,up_,ub=C_(ctypes.c_float),C_(ctypes.c_uint),C_(ctypes.c_ubyte); fn.argtypes=[up_,up_,ctypes.c_size_t,fp,ctypes.c_size_t,ctypes.c_size_t,fp,ctypes.c_size_t,fp,ctypes.c_size_t,ub,ctypes.c_size_t,ctypes.c_float,ctypes.c_uint,fp]; fn.restype=ctypes.c_size_t; A_=lambda a,t:a.ctypes.data_as(t)
i=np.ascontiguousarray(F.ravel(),np.uint32); dst=np.zeros_like(i); er=ctypes.c_float(0); pos=np.ascontiguousarray(V,np.float32); at=np.ascontiguousarray(n_,np.float32); w=np.array([.12]*3,np.float32); k=fn(A_(dst,up_),A_(i,up_),len(i),A_(pos,fp),len(pos),12,A_(at,fp),12,A_(w,fp),3,None,3000*3,.05,0,ctypes.byref(er)); F=dst[:k].reshape(-1,3).astype(int); k_,i_=np.unique(F,return_inverse=True); V=V[k_]; n_=n_[k_]; F=i_.reshape(-1,3); print('game weight',len(F),'triangles, error %.4f'%er.value)
def ring(F): # the one open edge, in order
    e=np.r_[F[:,[0,1]],F[:,[1,2]],F[:,[2,0]]]; s=set(map(tuple,e)); nx={a:b for a,b in e if (b,a) not in s}; best=[]
    while nx:
        a,b=nx.popitem(); q=[a]
        while b in nx: q.append(b); b=nx.pop(b)
        best=q if len(q)>len(best) else best
    return best
hole=ring(ft[foot&~front]); hole=[h for h in hole]; hp=v[hole]
rs=ring(ft[left]); new=ring(F); A0,B0=np.array(rs),np.array(new); a=v[A0]; b=V[B0]; ang=lambda p:np.unwrap(np.arctan2(p[:,1]-.022,p[:,0]-.190)); aa,ab=ang(a),ang(b); 
if aa[-1]<aa[0]: A0=A0[::-1]
if ab[-1]<ab[0]: B0=B0[::-1]
ta=np.arctan2(v[A0][:,1]-.022,v[A0][:,0]-.190); tb=np.arctan2(V[B0][:,1]-.022,V[B0][:,0]-.190); A0=np.roll(A0,-ta.argmin()); B0=np.roll(B0,-tb.argmin()); a,b=v[A0],V[B0]; la=np.r_[0,np.cumsum(np.linalg.norm(np.diff(np.r_[a,a[:1]],axis=0),axis=1))]; lb=np.r_[0,np.cumsum(np.linalg.norm(np.diff(np.r_[b,b[:1]],axis=0),axis=1))]; ta=np.unwrap(np.arctan2(np.r_[a,a[:1]][:,1]-.022,np.r_[a,a[:1]][:,0]-.190)); tb=np.unwrap(np.arctan2(np.r_[b,b[:1]][:,1]-.022,np.r_[b,b[:1]][:,0]-.190))
Z=[]; i=j=0; na,nb=len(A0),len(B0)
while i<na or j<nb: # sew the two open edges together
    if j>=nb or (i<na and ta[i+1]<=tb[j+1]): Z.append((A0[i%na],A0[(i+1)%na],nv+B0[j%nb])); i+=1
    else: Z.append((A0[i%na],nv+B0[(j+1)%nb],nv+B0[j%nb])); j+=1
Z=np.array(Z); X=np.r_[v,V]; ref=np.r_[N,n_]; 
if (np.cross(X[Z[:,1]]-X[Z[:,0]],X[Z[:,2]]-X[Z[:,0]])*ref[Z].mean(1)).sum()<0: Z=Z[:,::-1]
# colours and bones from the nearest skin of the scan
mir=lambda p:p*[-1,1,1]; FF=np.r_[F+nv,Z]; mv=__import__('anim').b.mir; nn=len(V)
import scipy.sparse as sp; from scipy.sparse.csgraph import connected_components as cc
def skin(V,FF,s):
    """Colours and bones from the nearest skin of the scan. Where the picture has a cut, a triangle stays on one side of it and its border points are doubled."""
    c_=v[ft].mean(1); fs=np.flatnonzero((c_[:,1]<.13)&(c_[:,0]*s>.05)); X=np.r_[v,V]; kd=cKDTree(c_[fs]); K=40
    def near(p):
        _,cand=kd.query(p,k=K); T=fs[cand]; cp=trimesh.triangles.closest_point(v[ft[T.ravel()]],np.repeat(p,K,0)); bc=np.clip(trimesh.triangles.points_to_barycentric(v[ft[T.ravel()]],cp),0,1); bc/=bc.sum(1,keepdims=True); return T,bc.reshape(-1,K,3),np.linalg.norm(cp.reshape(-1,K,3)-p[:,None],axis=2),(uv[T.ravel()]*bc[...,None]).sum(1).reshape(-1,K,2)
    Tc,bc_,dc,uc=near(X[FF].mean(1)); r=dc.argmin(1); ref=uc[np.arange(len(FF)),r]; Tv,Bv,Dv,Uv=near(V)
    old=np.full((len(FF),3,2),-1.); has={}; [has.setdefault(int(ft[t,c]),[]).append(uv[t,c]) for t in fs for c in range(3)]
    for t in np.flatnonzero((FF<nv).any(1)):
        for c in range(3):
            if FF[t,c]<nv: w=np.array(has[int(FF[t,c])]); old[t,c]=w[np.abs(w-ref[t]).max(1).argmin()]
        m=old[t][:,0]>=0; ref[t]=old[t][m].mean(0)
    idx={}; G=FF.copy(); pick=[]
    for t in range(len(FF)):
        for c in range(3):
            q=int(FF[t,c])
            if q<nv: continue
            q-=nv; j=int((Dv[q]+.25*np.clip(np.abs(Uv[q]-ref[t]).max(1)-.02,0,None)).argmin()); k=(q,)+tuple(np.round(Uv[q,j]*300).astype(int))
            if k not in idx: idx[k]=len(idx); pick.append((q,j))
            G[t,c]=nv+idx[k]
    q,j=np.array(pick).T; T=Tv[q,j]; print('points',len(V),'->',len(q)); return V[q],(n_of if s>0 else mir(n_of))[q],G,Uv[q,j],lay[T],ft[T],Bv[q,j],old
n_of=n_; V1,N1,G1,U1,L1,T1,B1,O1=skin(V,FF,1); Q=FF.copy(); old=Q<nv; Q[old]=mv[Q[old]]; Q=Q[:,::-1]; V2,N2,G2,U2,L2,T2,B2,O2=skin(mir(V),Q,-1); G2=np.where(G2>=nv,G2+len(V1),G2)
uu=np.r_[U1,U2]; G=np.r_[G1,G2]; ok=(G>=nv).all(1); sp_=uu[G[ok]-nv]; sp_=sp_.max(1)-sp_.min(1); print('hole',len(A0),'edge',len(B0),'triangles across a border',int((sp_.max(1)>.05).sum()),'layers',np.bincount(np.r_[L1,L2]))
np.savez('out/feet.npz',v=np.r_[V1,V2],n=np.r_[N1,N2],f=G,uv=uu,lay=np.r_[L1,L2],tri=np.r_[T1,T2],bary=np.r_[B1,B2],old=np.r_[O1,O2],frames=np.array([np.r_[a_,b_,c_,h_,l_] for a_,b_,c_,h_,l_ in frames])); print('nails',np.array([a_ for a_,*_ in frames]).round(4).tolist())
