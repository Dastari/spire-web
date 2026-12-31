"""All pieces -> character/data/apothecary.gz : skinned pieces (near, middle, far), nets for the live cloth, bindings to the body for any shape"""
import sys,io,json,gzip,struct,ctypes; sys.path.insert(0,'scripts'); sys.path.insert(0,'tailor'); from look import load; from form import *; import time
from meshoptimizer import simplifier as si
T0=time.time(); say=lambda *a:print('%5.1f'%(time.time()-T0),*a,flush=True); OUT=__import__('os').environ.get('DATA','../character/data/')
P=load(['out/tailor-upper.npz','out/tailor-sleeve-left.npz','out/tailor-sleeve-right.npz','out/tailor-trims.npz','out/tailor-boots.npz','out/tailor-under.npz']); NT=load(['out/tailor-nets.npz'])
from anim import DW,H,b
D=np.load('out/base-surface.npz'); body=D['v']+np.load('out/chest.npz')['d']; armw=D['armw']; form=np.load('out/tailor-form.npz')['v']; J=D['J']; ix=b.names.index; W88=DW.T.astype(float); L=np.load('out/low.npz'); src=L['src']; FT_=np.load('out/feet.npz'); bodyL,formL=[np.r_[q_,FT_['v']] for q_ in (body,form)]; used=np.unique(D['ft'])
KIND=dict(blouse=0,sleeve=0,cuff=0,collar=0,tab=5,waistcoat=1,band=2,belt=3,strap=3,brass=4,button=9,piping=9,boot=11,sole=10,lace=13,eyelet=4,bra=14,briefs=14,edging=15)
ORDER=list(P); TARGET=dict(blouse=1500,sleeve=5200,cuff=1700,collar=900,tab=900,waistcoat=2200,band=1100,belt=700,strap=760,brass=900,button=360,piping=1500,boot=3400,sole=800,lace=700,eyelet=900,bra=3600,briefs=2600,edging=2600)
lib=si.lib; fn=lib.meshopt_simplifyWithAttributes; C_=ctypes.POINTER; fp,up_,ub=C_(ctypes.c_float),C_(ctypes.c_uint),C_(ctypes.c_ubyte)
fn.argtypes=[up_,up_,ctypes.c_size_t,fp,ctypes.c_size_t,ctypes.c_size_t,fp,ctypes.c_size_t,fp,ctypes.c_size_t,ub,ctypes.c_size_t,ctypes.c_float,ctypes.c_uint,fp]; fn.restype=ctypes.c_size_t; A_=lambda a,t:a.ctypes.data_as(t)
def thin(V,n,uv,F,target,err=.05):
    if len(F)<=target: return F
    i=np.ascontiguousarray(F.ravel(),np.uint32); dst=np.zeros_like(i); e=ctypes.c_float(0); att=np.ascontiguousarray(np.c_[n,uv*4],np.float32); pos=np.ascontiguousarray(V,np.float32); w=np.array([.4,.4,.4,.5,.5],np.float32); k=fn(A_(dst,up_),A_(i,up_),len(i),A_(pos,fp),len(pos),12,A_(att,fp),20,A_(w,fp),5,None,target*3,err,0,ctypes.byref(e)); return dst[:k].reshape(-1,3).astype(int)
# ---- weights: from the body beneath, smooth
UNDER=('bra','briefs','edging'); tree_true=cKDTree(body[trunk_:=used[armw[used]<.45]]) # the first layer is cut on the body itself, without stays
tree_all=cKDTree(form[used]); arm=used[armw[used]>.35]; tree_arm=cKDTree(form[arm]); trunk=used[armw[used]<.3]; tree_tr=cKDTree(form[trunk]); cap=used[armw[used]<.62]; tree_cap=cKDTree(form[cap])
def take(V,tree,ids,k,s): d,i=tree.query(V,k=k,workers=8); w=np.exp(-.5*((d-d[:,:1])/s)**2)+1e-9; w/=w.sum(1,keepdims=True); return (W88[ids[i]]*w[...,None]).sum(1)
def parts(n,F):
    from scipy.sparse.csgraph import connected_components as cc; return cc(sp.coo_matrix((np.ones(len(F)*2),(np.r_[F[:,0],F[:,1]],np.r_[F[:,1],F[:,2]])),(n,n)),directed=False)[1]
yy=np.linspace(1.10,1.24,15); ringw=[]
for y in yy: s=trunk[np.abs(form[trunk,1]-y)<.012]; ringw.append(W88[s].mean(0))
ringw=np.array(ringw)
def ring(y): t=np.clip((y-1.10)/.14*14,0,14); j=np.minimum(t.astype(int),13); f=(t-j)[:,None]; return ringw[j]*(1-f)+ringw[j+1]*f
names=list(map(str,b.names)); 
def weigh(name,p):
    V=p['v']; g=name.split('_')[0]
    if g in UNDER: return take(V,tree_true,trunk_,8,.006)
    if g in ('sleeve','cuff'):
        s=1 if name.endswith('left') else -1; q=np.clip((np.abs(V[:,0])-edge(V[:,1])-.004)/.045,0,1)[:,None]; q=q*q*(3-2*q); return take(V,tree_cap,cap,16,.012)*(1-q)+take(V,tree_arm,arm,40,.022)*q
    if g in ('belt','strap') or name.startswith('brass_buckle'): return np.repeat(ring(np.array([V[:,1].mean()])),len(V),0) if g!='belt' else ring(np.full(len(V),1.168))
    if g in ('waistcoat','band','blouse') or name.startswith('piping'): return take(V,tree_cap,cap,18,.013)
    w=take(V,tree_tr if g not in ('boot','sole','lace','eyelet') else tree_all,trunk if g not in ('boot','sole','lace','eyelet') else used,14,.010 if g not in ('collar','band','piping','tab') else .016)
    if g=='sole': S='left' if name.endswith('left') else 'right'; w=take(np.c_[V[:,0],np.full(len(V),.045),V[:,2]],tree_all,used,24,.012)
    if g in ('button','brass'):
        c=parts(len(V),p['f']) if g=='button' else np.zeros(len(V),int)
        for k in range(c.max()+1): w[c==k]=w[c==k].mean(0)
    return w
# ---- what each point follows when the body changes its shape: eight points of the page's body, metres
skin=np.flatnonzero((L['lay']>0)|(bodyL[src][:,1]<1.56)); _,first=np.unique(src[skin],return_index=True); skin=skin[first]; tb=cKDTree(formL[src[skin]]); tb1=cKDTree(bodyL[src[skin]])
def bind_(V,s=.02,tb=tb): d,i=tb.query(V,k=8,workers=8); w=np.exp(-.5*((d-d[:,:1])/s)**2); w/=w.sum(1,keepdims=True); return skin[i],w
arr={}; plan=dict(pieces=[],nets=[],lods=[])
allv=dict(v=[],n=[],uv=[],w=[],fi=[],fw=[],pc=[],home=[]); lod=[[],[],[]]; base=0
for pi,name in enumerate(ORDER):
    p=P[name]; g=name.split('_')[0]; V,F,n,uv=p['v'],p['f'],p['n'],p['uv'] if len(p['uv']) else np.zeros((len(p['v']),2)); W=weigh(name,p); t=TARGET[g]
    if g=='sole': V=np.asarray(V)
    f0=thin(V,n,uv,F,t); f1=thin(V,n,uv,f0,max(12,int(t*.30)),.2) if g not in ('button','brass') else thin(V,n,uv,f0,int(t*.3),.3); f2=thin(V,n,uv,f1,max(8,int(t*.07)),.5) if g not in ('button','brass','piping','tab','sole') else np.zeros((0,3),int)
    if g in ('bra','briefs'): # its own rim ends under the turned edge
        V=np.array(V,float); e=np.r_[F[:,[0,1]],F[:,[1,2]],F[:,[2,0]]]; key=np.sort(e,1); uq,inv,cn=np.unique(key,axis=0,return_inverse=True,return_counts=True); rim=np.unique(e[cn[inv.ravel()]==1]); tr=cKDTree(V[rim]); near,_=tr.query(V); inner=near>.004; ti=cKDTree(V[inner]); _,j=ti.query(V[rim],k=6); d_=V[inner][j].mean(1)-V[rim]; V[rim]+=d_/np.linalg.norm(d_,axis=1,keepdims=True)*.0022
    k=np.unique(np.concatenate([f0.ravel(),f1.ravel(),f2.ravel()])); re=np.full(len(V),-1); re[k]=np.arange(len(k)); fi,fw=bind_(V[k],.02 if g!='sleeve' else .03) if g not in UNDER else bind_(V[k],.008,tb1)
    allv['v'].append(V[k]);allv['n'].append(unit(n[k]));allv['uv'].append(uv[k]);allv['w'].append(W[k]);allv['fi'].append(fi);allv['fw'].append(fw);allv['pc'].append(np.full(len(k),pi)); allv['home'].append(p['home'][k] if 'home' in p else V[k])
    for q,f in enumerate((f0,f1,f2)): lod[q].append(re[f]+base)
    plan['pieces'].append(dict(name=name,kind=KIND[g],count=[len(f0)*3,len(f1)*3,len(f2)*3])); base+=len(k)
a={k:np.concatenate(v) for k,v in allv.items()}; tw=a['w']; t4=np.argsort(-tw,1)[:,:4]; w4=np.take_along_axis(tw,t4,1); say('weight lost %.3f'%(1-w4.sum(1)).max()); w4/=w4.sum(1,keepdims=True); w8=np.round(w4*255).astype(int); w8[:,0]+=255-w8.sum(1)
def put(n,x,t): arr[n]=np.ascontiguousarray(np.asarray(x).astype(t))
put('position',np.round(a['v']*16000),'<i2');put('home',np.round(a['home']*16000),'<i2');put('normal',np.round(a['n']*127),'i1');put('uv',np.round(a['uv']*20000).clip(-32767,32767),'<i2');put('bone',t4,'u1');put('weight',w8,'u1');put('piece',a['pc'],'u1');put('fitAt',a['fi'],'<u2');put('fitBy',np.round(a['fw']*255),'u1')
for q in range(3): put(f'index{q}',np.concatenate(lod[q]).ravel() if len(lod[q]) else [], '<u2')
say('skinned points',base,'triangles near/middle/far',[len(np.concatenate(x)) for x in lod])
# ---- the first layer moves exactly as the skin of the page's own mesh does; and what of the skin lies well under a garment
import trimesh; mW=np.r_[W88,(W88[FT_['tri']]*FT_['bary'][...,None]).sum(1)]; LF_=L['F']; LP=bodyL[src]; c_=LP[LF_].mean(1); LS=np.flatnonzero((c_[:,1]>.80)&(c_[:,1]<1.54)); kdl=cKDTree(c_[LS])
def onto(V,k=24): _,cand=kdl.query(V,k=k); T=LS[cand]; cp=trimesh.triangles.closest_point(LP[LF_[T.ravel()]],np.repeat(V,k,0)); d=np.linalg.norm(cp.reshape(-1,k,3)-V[:,None],axis=2); j=d.argmin(1); r=np.arange(len(V)); T=T[r,j]; bc=np.clip(trimesh.triangles.points_to_barycentric(LP[LF_[T]],cp.reshape(-1,k,3)[r,j]),0,1); return T,bc/bc.sum(1,keepdims=True),d[r,j]
under_=np.array([p['name'].split('_')[0] in UNDER for p in plan['pieces']])[a['pc']]; T,bc,dd=onto(a['v'][under_]); w_=(mW[src[LF_[T]]]*bc[...,None]).sum(1); t4u=np.argsort(-w_,1)[:,:4]; w4u=np.take_along_axis(w_,t4u,1); w4u/=w4u.sum(1,keepdims=True); w8u=np.round(w4u*255).astype(int); w8u[:,0]+=255-w8u.sum(1); t4[under_]=t4u; w8[under_]=w8u
fi_=a['fi'].copy(); fb=np.round(a['fw']*255).astype(int); fi_[under_]=np.c_[LF_[T],np.repeat(LF_[T][:,:1],5,1)]; q_=np.round(bc*255).astype(int); q_[:,0]+=255-q_.sum(1); fb[under_]=np.c_[q_,np.zeros((len(q_),5),int)]; put('bone',t4,'u1');put('weight',w8,'u1');put('fitAt',fi_,'<u2');put('fitBy',fb,'u1')
    # the same way off the page's skin as it was off the scan's
XF=body; fF=D['ft']; cF=XF[fF].mean(1); FS=np.flatnonzero((cF[:,1]>.80)&(cF[:,1]<1.54)); kF=cKDTree(cF[FS]); Vu=a['v'][under_]; _,cand=kF.query(Vu,k=20); TF=FS[cand]; cp=trimesh.triangles.closest_point(XF[fF[TF.ravel()]],np.repeat(Vu,20,0)).reshape(-1,20,3); jj=np.linalg.norm(cp-Vu[:,None],axis=2).argmin(1); full_=cp[np.arange(len(Vu)),jj]; low_=(LP[LF_[T]]*bc[...,None]).sum(1); mv_=low_-full_; mv_=mv_[cKDTree(Vu).query(Vu,k=16)[1]].mean(1); a['v'][under_]=Vu+mv_; put('position',np.round(a['v']*16000),'<i2'); print('moved onto the low skin, mm',np.percentile(np.linalg.norm(low_-full_,axis=1),[50,99]).round(5)*1e3)
say('first layer off the skin mm',(np.percentile(dd,[1,50,99])*1e3).round(2))
# where the first layer covers the skin, as a picture: distance to its hem, inside counted up
HW,HH=1024,512; uvF,layF=D['uv'],D['lay']; fb_=np.flatnonzero(layF==1); PX=np.zeros((HH,HW,3)); got=np.zeros((HH,HW),bool); q3=uvF[fb_]*[HW,HW]; p3=body[D['ft'][fb_]]
def raster(e_):
    for t in range(len(fb_)):
        q=q3[t]; lo=np.floor(q.min(0)-e_).astype(int); hi=np.ceil(q.max(0)+e_).astype(int); X,Y=np.meshgrid(np.arange(max(0,lo[0]),min(HW,hi[0])),np.arange(max(0,lo[1]),min(HH,hi[1]))); d1_,d2_=q[1]-q[0],q[2]-q[0]; dt=d1_[0]*d2_[1]-d1_[1]*d2_[0]
        if abs(dt)<1e-9 or X.size==0: continue
        rx,ry=X+.5-q[0,0],Y+.5-q[0,1]; u_=(rx*d2_[1]-ry*d2_[0])/dt; v_=(d1_[0]*ry-d1_[1]*rx)/dt; tol=e_*.5; m=(u_>=-tol)&(v_>=-tol)&(u_+v_<=1+tol)&~got[Y,X]
        if m.any(): PX[Y[m],X[m]]=p3[t][0]+u_[m][:,None]*(p3[t][1]-p3[t][0])+v_[m][:,None]*(p3[t][2]-p3[t][0]); done_[Y[m],X[m]]=1
for e_ in (0.,1.): done_=np.zeros_like(got); raster(e_); got|=done_
Q=PX[got]; pic=np.zeros((HH,HW,2),np.uint8)
def rims(V,F_):
    e=np.r_[F_[:,[0,1]],F_[:,[1,2]],F_[:,[2,0]]]; s_=set(map(tuple,e)); nx={x:y for x,y in e if (y,x) not in s_}; R=[];I_=[]; f_of={}
    for t in F_:
        for i in range(3): f_of[(t[i],t[(i+1)%3])]=t[(i+2)%3]
    for (x,y) in nx.items(): k=np.linspace(0,1,5)[:-1,None]; R.append(V[x]*(1-k)+V[y]*k); w=V[f_of[(x,y)]]-V[x]; t_=unit((V[y]-V[x])[None])[0]; w=w-t_*(w@t_); I_.append(np.repeat(w[None]/np.linalg.norm(w),4,0))
    return np.concatenate(R),np.concatenate(I_)
for ch,n in enumerate(('bra','briefs')):
    V,F_=P[n]['v'],P[n]['f']; R,In=rims(V,F_); d1_,j=cKDTree(R).query(Q,k=6,workers=8); w=np.exp(-((d1_-d1_[:,:1])/.003)**2); side=(((Q[:,None]-R[j])*In[j]).sum(2)*w).sum(1)/w.sum(1); d0=cKDTree(V).query(Q,workers=8)[0]; far_=d1_[:,0]>.010; ins=np.where(far_,(d0<.016)&(d0<.7*d1_[:,0]),side>0); sd=np.where(far_,d1_[:,0]*np.where(ins,1,-1),np.clip(side,-.010,.010)); pic[...,ch][got]=np.round(np.clip(sd/.012*.5+.5,0,1)*255)
put('hide',pic,'u1'); plan['hide']=[HW,HH]; say('skin under the first layer',(pic>140).mean((0,1)).round(3))
# ---- nets
at=0; th=[ix('left_leg'),ix('right_leg')]; X=[];WN=[];FI=[];FB_=[]
dj=__import__('anim').dj if hasattr(__import__('anim'),'dj') else None
legW=[W88[used[(np.abs(form[used]-(J[ix(S+'_leg')]*.55+J[ix(S+'_knee')]*.45)).max(1)<.07)]].mean(0) for S in ('left','right')]; pelW=W88[used[(np.abs(form[used,1]-.98)<.03)&(armw[used]<.1)]].mean(0)
for n,p in NT.items():
    x=p['x']; R,C=x.shape[:2]; V=x.reshape(-1,3); y=V[:,1]; w=ring(np.clip(y,1.10,1.24)); k=np.clip((1.13-y)/.12,0,1)[:,None]; w=w*(1-k)+pelW*k; t=np.clip((.98-y)/.75,0,1)[:,None]*.62; s=np.clip(V[:,0]/.20*.5+.5,0,1)[:,None]; s=s*s*(3-2*s); w=w*(1-t)+(legW[0]*s+legW[1]*(1-s))*t
    q=V-[0,0,.018]; hip=np.clip(y,.84,1.2); f=np.where(y<.84,.165/np.maximum(.165,np.hypot(q[:,0],q[:,2])),1.); fi,fw=bind_(np.c_[q[:,0]*f,hip,q[:,2]*f+.018],.035); X.append(V);WN.append(w);FI.append(fi);FB_.append(fw)
    e=dict(name=n,rows=R,cols=C,closed=int(p['closed']),layer=int(p['layer']),first=at)
    if 'part' in p: e['part']=float(p['part'])
    if 'wide' in p: e['wide']=np.round(p['wide'],4).tolist(); e['long']=np.round(p['long'],4).tolist()
    else: put('net uv '+n,np.round(p['uv']*20000).reshape(-1,2),'<i2'); e['round']=float(p['round'])
    plan['nets'].append(e); at+=R*C
X,WN,FI,FB_=map(np.concatenate,(X,WN,FI,FB_)); t4=np.argsort(-WN,1)[:,:4]; w4=np.take_along_axis(WN,t4,1); w4/=w4.sum(1,keepdims=True); put('net position',X,'<f4');put('net bone',t4,'u1');put('net weight',w4,'<f4');put('net fitAt',FI,'<u2');put('net fitBy',np.round(FB_*255),'u1')
for n,j in dict(leg='leg',knee='knee',foot='foot').items(): pass
at=0; blob=[]; plan['arrays']={}
for n,x in arr.items(): pad=(-at)%4; blob.append(b'\0'*pad); at+=pad; plan['arrays'][n]=[x.dtype.str.strip('<|=').replace('>',''),at,int(x.size)]; blob.append(x.tobytes()); at+=x.nbytes
j=json.dumps(plan).encode(); j+=b' '*((-4-len(j))%4); z=gzip.compress(struct.pack('<I',len(j))+j+b''.join(blob),9); open(OUT+'apothecary.gz','wb').write(z); say('apothecary.gz %.0f kB'%(len(z)/1e3)); print({p['name']:[c//3 for c in p['count']] for p in plan['pieces']})
