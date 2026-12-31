import sys; sys.path.insert(0,'scripts')
from gnm import *; from rast import *; from fig import load
b=Gnm('gnm_body'); h=Gnm('gnm_head'); plan,m=load(); GJ=np.linalg.inv(np.array(plan['inverse']).reshape(-1,4,4))[:,3,:3]; gid={n:i for i,n in enumerate(plan['joints'])}
hv=np.load('out/corr.npy') 
def rigid(a,b_,scale=False,w=None):
    w=np.ones(len(a)) if w is None else w; w=w/w.sum(); ma,mb=w@a,w@b_; U,S,Vt=np.linalg.svd(((a-ma)*w[:,None]).T@(b_-mb)); D=np.diag([1,1,np.sign(np.linalg.det(Vt.T@U.T))]); R=Vt.T@D@U.T
    s=(S*np.diag(D)).sum()/(w@((a-ma)**2).sum(1)) if scale else 1; return s,R,mb-s*R@ma
# ---- names
F={'thumb':'thumb','index':'index','middle':'middle','ring':'ring','pinky':'pinky'}
MAP={'hips':'pelvis','spine_1':'spine_01','spine_2':'spine_02','spine_3':'spine_03','neck':'neck_01','head':'Head'}
for S,x in (('left','l'),('right','r')):
    MAP.update({f'{S}_shoulder':f'clavicle_{x}',f'{S}_arm':f'upperarm_{x}',f'{S}_elbow':f'lowerarm_{x}',f'{S}_hand':f'hand_{x}',f'{S}_leg':f'thigh_{x}',f'{S}_knee':f'calf_{x}',f'{S}_foot':f'foot_{x}',f'{S}_toe_base':f'ball_{x}'})
    for f in F:
        for i in range(1,5): MAP[f'{S}_hand_{f}_{i}']=f'{f}_0{i}'+('_leaf' if i==4 else '')+f'_{x}'
inv={v:k for k,v in MAP.items()}; assert all(v in gid for v in MAP.values()),[v for v in MAP.values() if v not in gid]
tgt=np.array([GJ[gid[MAP[n]]] if n in MAP else [np.nan]*3 for n in b.names]); J0=b.J; par=b.par; idx=b.names.index
SH=float(sys.argv[1]) if len(sys.argv)>1 else .163
for S,g in (('left',1),('right',-1)):
    d=np.array([g*(SH-abs(tgt[idx(S+'_arm')][0])),-.014,0])
    for i,n in enumerate(b.names):
        if n.startswith(S+'_') and any(k in n for k in ('_arm','_elbow','_hand')): tgt[i]=tgt[i]+d
# ---- bone lengths. unknown: the 61 skeletal numbers; only lengths of the limbs, positions of the torso
BJ=b.BJ[:61].astype(float); sig=np.linalg.norm(b.z['skeletal_pca_mapping'],axis=0)
limb=[i for i,n in enumerate(b.names) if n.split('_')[-1] in ('elbow','hand','knee','foot') or 'hand_' in n and not n.endswith('_1') or n.endswith('toe_base')]
c=np.zeros(61)
for it in range(12):
    J=J0+np.tensordot(c,BJ,1); A=[];r=[]
    for i in limb:
        p=par[i]; d=J[i]-J[p]; l=np.linalg.norm(d); want=np.linalg.norm(tgt[i]-tgt[p]); w=(1 if 'thumb' in b.names[i] else 4) if 'hand_' in b.names[i] else 20
        A.append(w*(BJ[:,i]-BJ[:,p])@(d/l)); r.append(w*(want-l))
    hip=(J[idx('left_leg')]+J[idx('right_leg')])/2; th=(tgt[idx('left_leg')]+tgt[idx('right_leg')])/2; Bh=(BJ[:,idx('left_leg')]+BJ[:,idx('right_leg')])/2
    for n,w in (('left_arm',(12,12,0)),('right_arm',(12,12,0)),('neck',(0,3,0)),('head',(0,2,0)),('left_leg',(12,0,0)),('right_leg',(12,0,0))):
        i=idx(n)
        for k in range(3):
            if w[k]: A.append(w[k]*(BJ[:,i,k]-Bh[:,k])); r.append(w[k]*((tgt[i]-th)[k]-(J[i]-hip)[k]))
    A=np.array(A);r=np.array(r); lam=2e-3/sig**2*1e-1; c=c+np.linalg.solve(A.T@A+np.diag(lam),A.T@r-lam*c)
print('skeletal numbers in sigma: rms %.2f max %.2f'%(np.std(c/sig),abs(c/sig).max()),[ (b.idn[i],round(float(c[i]/sig[i]),1)) for i in np.argsort(-abs(c/sig))[:8]])
J=J0+np.tensordot(c,BJ,1)
# ---- soft tissue: measures at joints, minimum norm
V=b.V+np.tensordot(c,b.B[:61],1); B2=b.B[61:161]
def ring(j,off,part,axis):  # vertices near a plane across a limb
    i=idx(j);k=idx(axis);o=J[i]+(J[k]-J[i])*off;d=(J[k]-J[i]);d/=np.linalg.norm(d);q=(V-o)@d; near=np.where((abs(q)<.012)&(b.W[[idx(p) for p in part]].sum(0)>.4))[0]; e=V[near]-o; e-=np.outer(e@d,d); return near,e/np.linalg.norm(e,axis=1,keepdims=True),np.linalg.norm(e,axis=1)

arm=b.W[[i for i,n in enumerate(b.names) if any(k in n for k in ('arm','elbow','hand'))]].sum(0); skin=b.g['skin_exterior']>.5; trunk=skin&(arm<.35)
legs=[skin&(b.W[[idx(S+'_leg'),idx(S+'_knee'),idx(S+'_foot')]].sum(0)>.3)&(b.V[:,0]*g>0) for S,g in (('left',1),('right',-1))]
#        height breadth depth  weight
LEVEL=[(1.320,None,.184,30),(1.285,None,.190,30),(1.235,.252,.184,35),(1.180,.232,.166,35),(1.125,.214,.156,40),(1.090,.212,.156,40),(1.040,.238,.168,30),(.985,.284,.190,30),(.930,.326,.212,30),(.880,.354,.230,35),(.835,.366,.216,30)]
RINGS=[('_elbow',.25,('_elbow',),'_hand',.0372,60),('_elbow',.92,('_elbow','_hand'),'_hand',.0243,60),('_arm',.30,('_arm',),'_elbow',.0405,60),('_arm',.50,('_arm',),'_elbow',.0380,60),('_arm',.80,('_arm',),'_elbow',.0350,50),('_leg',.25,('_leg',),'_knee',.0890,40),('_leg',.50,('_leg',),'_knee',.0765,40),('_leg',.80,('_leg',),'_knee',.0585,40),('_knee',.27,('_knee',),'_foot',.0525,50),('_knee',.60,('_knee',),'_foot',.0410,40),('_knee',.88,('_knee','_foot'),'_foot',.0310,50)]
def rows(V,say=False):
    A=[];r=[];out=[]
    def add(nm,g,now,goal,w): A.append(w*g); r.append(w*(goal-now)); out.append((nm,now*1e3,goal*1e3))
    for S in ('left','right'):
        for a,o,part,ax,rad,w in RINGS:
            i=idx(S+a);k=idx(S+ax);oo=J[i]+(J[k]-J[i])*o;d=(J[k]-J[i]);d=d/np.linalg.norm(d);q=(V-oo)@d
            n=np.where((abs(q)<.012)&(b.W[[idx(S+p) for p in part]].sum(0)>.4))[0]; e=V[n]-oo; e=e-np.outer(e@d,d); cen=(e.max(0)+e.min(0))/2; e=e-cen; l=np.linalg.norm(e,axis=1); add(S+a+str(o),np.einsum('kvi,vi->k',B2[:,n],e/l[:,None])/len(n),l.mean(),rad,w)
    i=idx('neck');k=idx('head');oo=J[i]+(J[k]-J[i])*.45;d=J[k]-J[i];d=d/np.linalg.norm(d);q=(V-oo)@d;n=np.where((abs(q)<.012)&(b.W[[i,k]].sum(0)>.4)&skin)[0];e=V[n]-oo;e=e-np.outer(e@d,d);l=np.linalg.norm(e,axis=1);add('neck',np.einsum('kvi,vi->k',B2[:,n],e/l[:,None])/len(n),l.mean(),.0520,90)
    for y,br,dp,w in LEVEL:
        n=np.where((abs(V[:,1]-y)<.011)&trunk)[0]; P=V[n]
        def ext(k,g,m=5): o=n[np.argsort(-g*P[:,k])[:m]]; return g*V[o][:,k].mean(),g*B2[:,o,k].mean(1)
        a,ga=ext(0,1);c_,gc=ext(0,-1); br and add('breadth %.3f'%y,ga+gc,a+c_,br,w); f_,gf=ext(2,1);k_,gk=ext(2,-1); add('depth   %.3f'%y,gf+gk,f_+k_,dp,w)
    # the bust stands proud of the breastbone and of the ribs below it; the upper chest does not
    def at(y,x,side=1):
        n=np.where((abs(V[:,1]-y)<.010)&(abs(V[:,0]-x)<.012)&trunk&(side*(V[:,2]-J[idx('spine_2')][2])>0))[0]; return V[n][:,2].mean(),B2[:,n,2].mean(1)
    for g in (1,-1):
        p,gp=at(1.225,g*.078); s0,gs=at(1.235,0.); u,gu=at(1.155,g*.078); add('bust over breastbone',gp-gs,p-s0,.007,40); add('bust over ribs',gp-gu,p-u,.010,40)
    if say:
        for n_,x_,y_ in out: print(f'  {n_:22} {x_:6.1f}  wanted {y_:6.1f}')
    return np.array(A),np.array(r)
# ---- face: head mesh (symmetrised) -> face numbers of the body
z=np.load('out/head-gn-1.0.npz'); hvv,_=h.bind(z['c']); ms=h.mir; sym=(hvv+hvv[ms]*[-1,1,1])/2; hvv=.8*sym+.2*hvv
Vb=V; Bf=b.B[61:261][:,hv].reshape(200,-1).T.astype(float); fz=np.zeros(200)
mask=np.zeros(len(b.V)); 
for n,w in (('hockey_mask',1.),('nose_region',2.),('upper_lip_region',2.5),('lower_lip_region',2.5),('left_orbital_region',2.),('right_orbital_region',2.),('chin_region',1.5),('ears',.3)): mask=np.maximum(mask,b.g[n]*w)
w=.06+mask[hv]; inside=b.g['mouth_sock']+b.g['teeth']+b.g['gums']+b.g['tongue']+b.g['eye_sockets']; w[inside[hv]>.3]*=.02
w[(b.V[hv][:,1]<1.47)]=.002
w/=w.sum()/1000.
W3=np.repeat(w,3); HF=(Bf*W3[:,None]).T@Bf*150; REG=np.r_[np.full(100,float(sys.argv[2]) if len(sys.argv)>2 else 2.5e-3),np.full(100,2.5e-3)]
for it in range(16):
    cur=Vb[hv]+(Bf@fz).reshape(-1,3); _,R,t0=rigid(hvv*.98,cur,False,w); s=.98; t=t0; goal=s*hvv@R.T+t
    if it<14:
        Vn=Vb+np.tensordot(fz.astype('f4'),b.B[61:261],1); A,r=rows(Vn); A=np.c_[A,np.zeros((len(A),100))]; rr=r+A@fz
    x=np.linalg.solve(HF+A.T@A+np.diag(REG),(Bf*W3[:,None]).T@(goal-Vb[hv]).ravel()*150+A.T@rr); fz=fz+(x-fz)*.85
rows(Vb+np.tensordot(fz.astype('f4'),b.B[61:261],1),True); print('body numbers rms %.2f max %.2f'%(fz[:100].std(),abs(fz[:100]).max()),[(int(k),round(float(fz[k]),1)) for k in np.argsort(-abs(fz[:100]))[:8]])
cur=Vb[hv]+(Bf@fz).reshape(-1,3); er=np.linalg.norm(cur-goal,axis=1)*1e3; print('head scale %.3f'%s,'face numbers rms %.2f max %.2f'%(fz.std(),abs(fz).max()))
for n in ('hockey_mask','nose_region','upper_lip_region','lower_lip_region','left_orbital_region','chin_region','left_cheek_region','forehead_region','ears'):
    k=b.g[n][hv]>.5; print(f'  {n}: mean {er[k].mean():.2f} mm, p95 {np.percentile(er[k],95):.2f}')
ident=np.zeros(352); ident[:61]=c; ident[61:261]=fz
# the teeth and eyeballs follow the head numbers through the eye joints
v,j=b.bind(ident); np.savez((sys.argv[3] if len(sys.argv)>3 else 'out/her2.npz'),ident=ident,v=v,j=j,scale=s,goal=goal,hv=hv)
print('height %.3f'%(v[:,1].max()-v[:,1].min()),'eyes',j[idx('left_eye')],j[idx('right_eye')])
# her own layer: what is left between GNM Body and her GNM Head mesh, faded out down the neck
rest=np.zeros_like(v); y=b.V[hv][:,1]; back=b.V[hv][:,2]; fade=np.clip((y-1.455-.03*(back<.02))/.05,0,1); fade=fade*fade*(3-2*fade); rest[hv]=(goal-v[hv])*fade[:,None]
np.savez((sys.argv[3] if len(sys.argv)>3 else 'out/her2.npz'),ident=ident,v=v,j=j,scale=s,goal=goal,hv=hv,rest=rest); print('own layer: mean %.2f mm max %.2f'%(np.linalg.norm(rest[hv],axis=1)[fade>.5].mean()*1e3,np.linalg.norm(rest,axis=1).max()*1e3))
f=b.tri[(b.g['skin'][b.tri]>.5).all(1)|(b.g['eyes'][b.tri]>.5).all(1)]; hf=f[(v[f][:,:,1].min(1)>1.36)&(abs(v[f][:,:,0]).max(1)<.12)]; cen=(j[idx('left_eye')]+j[idx('right_eye')])/2*[0,1,1]+[0,-.03,-.03]
vg=v+rest
