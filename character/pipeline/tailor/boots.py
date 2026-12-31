"""Laced ankle boots, derby cut, stacked heel: one smooth shape from curves, with the creases leather gets where the foot bends. -> out/tailor-boots.npz
Built standing on their heels, then carried back to the flat foot of the resting body (heel() is the same bend the page puts on the foot)."""
import sys; sys.path.insert(0,'tailor'); from form import *; import trimesh,time; from skimage.measure import marching_cubes; from scipy.interpolate import PchipInterpolator as PI
T0=time.time(); say=lambda *a:print('%5.1f'%(time.time()-T0),*a,flush=True)
HEEL=.062
sm=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def heel(y,z): return -HEEL*sm(-.015,.095,z)*(1-sm(.05,.17,y)) # how far a point of the flat foot sinks when the heel is lifted
SHORT=.17 # the foot is this much shorter ahead of the ankle than GNM makes it
ahead=lambda y,z: -SHORT*np.clip(z+.053,0,None)*(1-sm(.08,.17,y))
def flat(P): # from the heeled boot (floor at -HEEL) to the flat foot
    Q=P.copy()
    for _ in range(80): Q[:,2]=P[:,2]-ahead(Q[:,1],Q[:,2]); Q[:,1]=P[:,1]-heel(Q[:,1],Q[:,2])
    return Q
ax=unit(np.array([.128,0,.992])); O=np.array([.1655,0,-.1035]); sd=np.array([ax[2],0,-ax[0]]) # along the foot, across it (outwards); left foot
L=.288; REAL=.234; um=lambda u:np.where(u<.06,u,.06+(u-.06)*(L-.06)/(REAL-.06)) # curves are drawn on a longer last
B=PI([-.02,0,.055,.10,.15,.190,.24,.27,.30],[.062,.062,.0598,.0428,.0200,.0085,.0075,.0100,.0165]); T=PI([-.02,.10,.118,.135,.155,.175,.20,.225,.25,.275,.30],[.169,.169,.147,.124,.1015,.0820,.0660,.0570,.0515,.0470,.0440])
W0=PI([-.02,0,.03,.07,.11,.15,.19,.215,.24,.30],[.0310,.0315,.0325,.0320,.0345,.0385,.0415,.0420,.0412,.0390]); mid_=PI([-.02,0,.05,.10,.15,.20,.25,.30],[0,0,.002,.006,.0080,.0060,.0008,-.0042])
TOE=.188
def width(u): e=np.where(u<.036,np.clip(1-(np.clip(.036-u,0,1)/.036)**1.8,0,1)**(1/1.75),1.)*np.where(u>TOE,np.clip(1-(np.clip(u-TOE,0,1)/(L-TOE))**1.55,0,1)**(1/1.75),1.); return W0(u)*e
GAP=lambda h:.0035+.0095*sm(.100,.166,h) # half the opening between the two quarters
SEAM=lambda h:.088+.074*sm(.012,.096,h) # where the quarters end on the vamp: a V in front, sweeping back and down to the sole
def leather(u,h,s,cu): # what lies over what: quarters over tongue and vamp, cap over the toe, counter round the heel
    x=(s-mid_(u))/.045; ed=lambda d:sm(-.0022,.0026,d); dv=SEAM(h)-u; dg=np.where(u>cu,np.abs(s-mid_(u)*.6)-GAP(h),1.); q=ed(np.minimum(dv,dg)); back=ed(.100-.050*np.clip(u/.078,0,2)**2-h)
    rolled=lambda d,w:np.exp(-((d-.0012)/w)**2)*(d>0) # a cut edge stands up a little
    return .0016*q+.0006*back*q
def shape(u,h,s):
    ur=u; u=um(u)
    w=W0(u); t=T(u); b=B(u); m=b+(t-b)*.40; y=np.where(h>m,(h-m)/(t-m),(h-m)/(m-b+.0015)); up=np.clip(y,0,1); a=np.abs(s-mid_(u))/(w*(1-.30*up**2*np.clip((.24-u)/.10,0,1)))
    e=np.where(u>TOE,(u-TOE)/(L-TOE),np.where(u<.036,(.036-u)/.036,0.)); f=(((a**1.75+np.abs(e)**np.where(u>.1,1.55,1.8))**1.42+np.where(y>0,np.abs(y)**2.3,np.abs(y)**22))**(1/2.4)-1)*np.minimum(w,.5*(t-b)); f=np.clip(f,-.05,.05)
    cu=PI([.0,.06,.10,.15,.20,.26,.32],[.052,.050,.0465,.0440,.0430,.0435,.0450])(h-.020); cs=PI([0,.06,.10,.20,.32],[.001,.001,.0,-.001,-.004])(h); ru=PI([.0,.05,.09,.14,.20,.26,.32],[.048,.050,.0500,.0460,.0445,.0485,.0525])(h-.020); rs=PI([.0,.05,.09,.14,.20,.26,.32],[.031,.0325,.0330,.0335,.0365,.0430,.0485])(h-.020)
    g=(np.hypot((ur-cu)/ru,(s-cs)/rs)-1)*np.minimum(ru,rs); g=np.maximum(g,.0610-h); g=np.maximum(g,h-.314); k=.020; q=np.clip(.5+.5*(g-f)/k,0,1); r=g*(1-q)+f*q-k*q*(1-q)
    return r-.0009
st=.0019; g=[np.arange(a,b,st) for a,b in ((-.016,.248),(.0,.320),(-.062,.066))]; G=np.meshgrid(*g,indexing='ij'); f=shape(*G); V,F,_,_=marching_cubes(f.astype(np.float32),0.,spacing=(st,)*3); V=V+[g[0][0],g[1][0],g[2][0]]; F=F[:,::-1]
m=trimesh.Trimesh(V,F,process=True); m=max(m.split(only_watertight=False),key=lambda q:len(q.faces)); V,F=np.array(m.vertices),np.array(m.faces); say('boot',len(F))
e=5e-4; n=np.stack([shape(*(V+np.eye(3)[k]*e).T)-shape(*(V-np.eye(3)[k]*e).T) for k in range(3)],1); n=unit(n)
for _ in range(2): V=V-n*shape(*V.T)[:,None]*.8
F=F if (normals(V,F)*n).sum()>0 else F[:,::-1]
world=lambda q:O+ax*q[:,:1]+sd*q[:,2:3]+np.array([0,1.,0])*(q[:,1:2]-HEEL); turn=lambda n:unit(ax*n[:,:1]+sd*n[:,2:3]+np.array([0,1.,0])*n[:,1:2])
pieces={}
def put(name,V,F,n,uv,home): 
    for S,s in (('left',1),('right',-1)):
        k=np.array([s,1,1]); pieces[f'{name}_{S}']=dict(v=flat(world(V))*k,f=F if s>0 else F[:,::-1],n=turn(n)*k,uv=uv,home=home*np.array([1,1,1]))
    say(name,len(F))
put('boot',V,F,n,np.c_[V[:,0]+V[:,2]*.6,V[:,1]+V[:,2]*.4],np.c_[V[:,2]-mid_(um(V[:,0])),V[:,1],um(V[:,0])])
# ---- sole with a welt, stacked heel
def rings(R,capA,capB):
    R=np.array(R); m_=R.shape[1]; V=[];F=[];o=0; L_=len(R)
    for a in range(L_-1): # hard edges: every ring twice
        q=np.r_[R[a],R[a+1]]; i=np.arange(m_); j=(i+1)%m_; V.append(q); F.append(np.r_[np.c_[i,j,i+m_],np.c_[j,j+m_,i+m_]]+o); o+=2*m_
    for on,r in ((capA,R[0]),(capB,R[-1])):
        if on: V.append(np.r_[r,r.mean(0)[None]]); i=np.arange(m_); F.append(np.c_[i,(i+1)%m_,np.full(m_,m_)]+o); o+=m_+1
    V=np.concatenate(V);F=np.concatenate(F); cen=R.reshape(-1,3).mean(0)
    for k in range(0,len(F)): pass
    nf=np.cross(V[F[:,1]]-V[F[:,0]],V[F[:,2]]-V[F[:,0]]); return V,F
us=np.r_[.0002,.004,.011,.020,.030,np.linspace(.05,.225,8)]; ue=.228+(L-.0003-.228)*np.sin(np.linspace(.13,1,11)*np.pi/2); us=np.r_[us,ue]
def outline(grow,us=us): w=width(us)+grow; c=mid_(us); a=np.c_[us,c+w]; b=np.c_[us,c-w][::-1]; q=np.r_[a,b]; q[:,0]+=np.where(q[:,0]>.24,grow*(q[:,0]-.24)/.048,0)-np.where(q[:,0]<.03,grow*(.03-q[:,0])/.03,0); return q
def at_(q,y): return np.c_[q[:,0],y,q[:,1]]
base=lambda q:B(np.clip(q[:,0],0,L)); R=[]
for grow,y in ((.0004,-.0078),(.0018,-.0066),(.0018,-.0018),(.0027,-.0014),(.0027,.0018),(-.0050,.0036)): q=outline(grow); R.append(at_(q,base(q)+y+.0))
V1,F1=rings(R,True,False)
uh=np.r_[.0002,.004,.011,.020,.030,.045,.060,.076]; R=[]
for k,(grow,y) in enumerate(((-.0020,0.),(-.0012,.0012),(-.0008,.027),(.0014,.0535))): q=outline(grow,uh); q[:,0]=np.where(q[:,0]>.05,q[:,0]-(.0545-y)*.12,q[:,0]+(.0545-y)*.11*np.clip((.03-q[:,0])/.03,0,1)); R.append(at_(q,np.full(len(q),y) if k<3 else base(q)-.0064))
V2,F2=rings(R,True,False); V=np.r_[V1,V2]; F=np.r_[F1,F2+len(V1)]
def orient(V,F,cen):
    c=V[F].mean(1); n_=np.cross(V[F[:,1]]-V[F[:,0]],V[F[:,2]]-V[F[:,0]]); w=(n_*(c-cen)).sum(1)<0; F=F.copy(); F[w]=F[w][:,::-1]; return F
c1=np.c_[V1[F1].mean(1)[:,0],B(np.clip(V1[F1].mean(1)[:,0],0,L))-.002,mid_(V1[F1].mean(1)[:,0])]; F1=orient(V1,F1,c1); F2=orient(V2,F2,V2.mean(0)); F=np.r_[F1,F2+len(V1)]; ur_=lambda V:np.c_[np.where(V[:,0]<.06,V[:,0],.06+(V[:,0]-.06)*(REAL-.06)/(L-.06)),V[:,1:]]; V=ur_(V); put('sole',V,F,normals(V,F),np.c_[V[:,0]+V[:,2],V[:,1]],np.c_[V[:,2],V[:,1],V[:,0]])
# ---- eyelets and laces, set on the leather
M=trimesh.Trimesh(np.array(m.vertices),F0:=np.array(m.faces),process=False); ray=trimesh.ray.ray_pyembree.RayMeshIntersector(M)
def on(h,s): # where the front of the boot is, looking from ahead and, low down, from above
    k=np.clip((h-.110)/.05,0,1); d=unit(np.array([-(.45+.55*k),-(1-k)*.85,0])); tgt=np.array([.062+.050*(1-k),h,s]); p,_,i=ray.intersects_location((tgt-d*.2)[None],d[None],multiple_hits=False); return p[0]
UV={}; keep=[]
def bar(P,r,k=5):
    P=np.asarray(P,float); T_=unit(np.gradient(P,axis=0)); u=np.cross(T_[0],[0,1.,.3]); Us=[unit(u)]
    for t_ in T_[1:]: w=Us[-1]-t_*(Us[-1]@t_); Us.append(unit(w))
    Us=np.array(Us);Ws=np.cross(T_,Us);th=np.arange(k)*2*np.pi/k; X=P[:,None]+r*(np.cos(th)[None,:,None]*Us[:,None]+np.sin(th)[None,:,None]*Ws[:,None]); i=np.arange(len(P)-1)[:,None]*k+np.arange(k); j=np.arange(len(P)-1)[:,None]*k+(np.arange(k)+1)%k; F=np.r_[np.c_[i.ravel(),j.ravel(),i.ravel()+k],np.c_[j.ravel(),j.ravel()+k,i.ravel()+k]]; V=X.reshape(-1,3); run=np.r_[0,np.cumsum(np.linalg.norm(np.diff(P,axis=0),axis=1))]; UV[id(V)]=np.c_[np.repeat(run,k),np.tile(np.arange(k)/k,len(P))]; keep.append(V); return V,(F if (normals(V,F)*(V-np.repeat(P,k,0))).sum()>0 else F[:,::-1])
def join(L_):
    o=0;V=[];F=[]
    for a_,b_ in L_: V.append(a_);F.append(b_+o);o+=len(a_)
    return np.concatenate(V),np.concatenate(F)
hs=np.array([.0990,.1125,.1265,.1430,.1660,.1920,.2210,.2520]); half=GAP(hs)+.0052; nrm=lambda p:unit(np.array([shape(*(p+np.eye(3)[k]*1e-3))-shape(*(p-np.eye(3)[k]*1e-3)) for k in range(3)]).ravel())
P={ (i,s):on(h,s*half[i]) for i,h in enumerate(hs) for s in (1,-1)}; Nn={k:nrm(p) for k,p in P.items()}; ey=[]; la=[]
for k,p in P.items():
    n_=Nn[k]; a=unit(np.cross(n_,[0,1.,0])); b=np.cross(n_,a); th=np.arange(13)*2*np.pi/12; ey.append(bar(p+n_*.0007+.0040*(np.cos(th)[:,None]*a+np.sin(th)[:,None]*b),.0010,5))
def cord(p,q,np_,nq,rise): t_=np.linspace(0,1,8)[:,None]; o=unit(np_+nq); c=p*(1-t_)+q*t_; w=np.array([max(0,-shape(*x)) for x in c]); return bar(c+np_*0+o*(.0016+rise*np.sin(np.pi*t_)+w[:,None]),.00105,5)
for i in range(len(hs)-1):
    for s in (1,-1): la.append(cord(P[(i,s)],P[(i+1,-s)],Nn[(i,s)],Nn[(i+1,-s)],.0014 if s>0 else .0028))
la.append(cord(P[(0,1)],P[(0,-1)],Nn[(0,1)],Nn[(0,-1)],.0010))
for nm,l in (('eyelet',ey),('lace',la)): V,F=join(l); put(nm,V,F,normals(V,F),np.concatenate([UV[id(q[0])] for q in l]),np.c_[V[:,2],V[:,1],V[:,0]])
np.savez('out/tailor-boots.npz',**{f'{n}|{k}':np.asarray(a) for n,p in pieces.items() for k,a in p.items()}); say('done')
