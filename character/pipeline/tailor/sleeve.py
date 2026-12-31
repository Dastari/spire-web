"""One sleeve: gathered head, loose body, rolled cuff. sleeve.py <1 left|-1 right>"""
import sys; sys.path.insert(0,'tailor'); from form import *; import time,trimesh; from scipy.interpolate import PchipInterpolator as PI
T0=time.time(); say=lambda *a:print('%5.1f'%(time.time()-T0),*a,flush=True); side=int(sys.argv[1]); rng=np.random.default_rng(5+side)
D=np.load('out/base-surface.npz'); ft=D['ft']; Z=np.load('out/tailor-form.npz'); v,N=Z['v'],Z['N']; J=D['J']; from gnm import *; b=Gnm('gnm_body'); ix=b.names.index; SH,EL,HN=J[ix('left_arm')],J[ix('left_elbow')],J[ix('left_hand')]; armw=D['armw']
if side<0: v=v*[-1,1,1]; N=N*[-1,1,1]; SH,EL,HN=[J[ix(n)]*[-1,1,1] for n in ('right_arm','right_elbow','right_hand')]
u=np.unique(ft); sel=u[(v[u,0]>.05)&(v[u,0]<.56)&(v[u,1]>.96)&(v[u,1]<1.56)]; F=Field(v[sel],N[sel],(.06,1.0,-.15),(.46,1.60,.17),.0035); say('field',F.shape,'shoulder',SH.round(3),'elbow',EL.round(3),'hand',HN.round(3))
fw=ft if side>0 else ft[:,::-1]; m=trimesh.Trimesh(v,fw,process=False); r=trimesh.ray.ray_pyembree.RayMeshIntersector(m)
na,nl=168,120; ph=np.arange(na)*2*np.pi/na  # 0 is up and outward, then to the front
ce=np.array([.1265,1.408,-.004]); dirs=np.stack([np.sin(ph)*0,np.cos(ph),np.sin(ph)],1); hit=np.full(na,.07)
for i,d in enumerate(dirs):
    p,_,_=r.intersects_location(ce[None],d[None],multiple_hits=False); hit[i]=np.linalg.norm(p[0]-ce) if len(p) else .08
from scipy.ndimage import gaussian_filter1d as g1
low=np.where(dirs[:,1]<-.3,(1.408-1.318)/np.maximum(.3,-dirs[:,1]),9.); hit=g1(np.minimum(np.minimum(hit,low),.10),3,mode='wrap')+.006; ring0=ce+dirs*hit[:,None]; ring0=ce+dirs*(hit-.0045)[:,None]; ring0[:,0]=edge(ring0[:,1])-.012; say('armhole %.3f m round'%np.linalg.norm(np.diff(ring0,axis=0,append=ring0[:1]),axis=1).sum())
fo=unit(HN-EL); end=EL+fo*.060; P=np.array([ce,ce+(SH-ce)*.8+unit(EL-SH)*.03,SH+(EL-SH)*.33,SH+(EL-SH)*.66,EL-unit(EL-SH)*.004,end]); s=np.r_[0,np.cumsum(np.linalg.norm(np.diff(P,axis=0),axis=1))]; t=np.linspace(0,1,nl); C=PI(s/s[-1],P)(t); T=unit(np.gradient(C,axis=0)); say('sleeve %.3f m long'%s[-1])
ref=np.array([.75,.66,0]); U=unit(ref-T*(T@ref)[:,None]); W_=np.cross(U,T)*1.0; W_*=np.sign(W_[0,2]) if abs(W_[0,2])>.1 else 1; 
rad=PI([0,.05,.16,.32,.50,.66,.80,.92,1],[.064,.070,.071,.067,.062,.060,.062,.057,.050])(t); up=PI([0,.06,.18,.4,1],[.000,.026,.024,.006,0])(t)
from scipy.ndimage import zoom,gaussian_filter
def noise(rows,cols,salt,s=1.): # smooth, closed round the arm
    r=np.random.default_rng(salt+(3 if side>0 else 0)); g=r.normal(size=(rows,cols)); g=np.concatenate([g[:,-2:],g,g[:,:3]],1); q=zoom(g,(nl/rows,na/cols),order=3,mode='nearest',grid_mode=True); o=int(round(2*na/cols)); q=q[:,o:o+na]; return q/q.std()*s
tt,pp=np.meshgrid(t,ph,indexing='ij'); m_=tt*s[-1]; en=lambda x,v:PI(x,v)(tt)
crest=lambda f:np.abs(np.cos(f*.5))**.85*1.55-.98 # round on top, sharp below
# gathers at the head, uneven, running out down the arm
g0=crest(25*pp+1.7*np.sin(3*pp+.6)+1.1*np.sin(7*pp)+.7*noise(5,9,1)*(tt*8))*np.clip(1+.45*noise(3,14,2),.25,2)
# long drags from the shoulder round to the elbow
g1=crest(4*pp-8.5*tt+1.3*noise(4,5,3)+.8*np.sin(2*pp+1))*en([0,.10,.28,.48,.66,1],[0,.0024,.0062,.0088,.0062,0])*np.clip(.62+.75*noise(4,5,4),.0,1.9)
g2=crest(9*pp-24*tt+1.9*noise(7,8,5))*en([0,.2,.42,.6,.8,1],[0,.0008,.0028,.0044,.0024,0])*np.clip(.4+.8*noise(5,8,6),0,1.8)
# cloth pushed up the arm: rolls that run part of the way round and into one another
fall=2*np.pi*m_/.031; g3=crest(fall+1.5*np.sin(pp+.7)+1.0*np.sin(2*pp+2.1)+1.35*noise(6,6,7))*en([0,.46,.60,.72,.88,.96,1],[0,0,.0050,.0100,.0098,.0050,0])*np.clip(.85+.5*noise(6,6,8),.15,1.8)
g4=crest(1.9*fall+2.2*np.sin(pp+2.)+2.0*noise(9,9,9))*en([0,.55,.70,.88,.97,1],[0,0,.0022,.0034,.0020,0])*np.clip(.5+.8*noise(7,9,10),0,1.8)
low=.0045*noise(5,5,11)*en([0,.12,.5,.85,1],[0,.7,1,1.2,0]); over=en([0,.6,.78,.90,1],[0,0,.004,.005,0])*np.clip(-np.cos(pp-.5),0,1) # sags behind the elbow
d_=g1+g2+g3+g4+low+over
X=C[:,None]+(rad[:,None]+d_)[...,None]*(np.cos(ph)[None,:,None]*U[:,None]+np.sin(ph)[None,:,None]*W_[:,None])+up[:,None,None]*np.maximum(0,np.cos(ph))[None,:,None]*U[:,None]
X+=(.35*np.roll(g3,3,0))[...,None]*T[:,None] # the rolls lean over one another
k0=int(.25*nl); w0=(t[:k0+1]/t[k0])[:,None,None]; X[:k0+1]=ring0[None]*(1-w0)+X[k0][None]*w0+(X[:k0+1]-X[k0]-(C[:k0+1]-C[k0])[:,None])*w0*.6; X[0]=ring0 # from the armhole to the arm the cloth runs straight
nn=np.roll(X,-1,1)-np.roll(X,1,1); tt_=np.gradient(X,axis=0); no=unit(np.cross(nn,tt_)); no*=np.sign((no*(X-C[:,None])).sum()); hd=np.clip(np.where(X[...,1]>1.322,X[...,0]-edge(X[...,1]),X[...,0]-.134+np.clip(1.322-X[...,1],0,None)*.6),0,None)
X=X+no*(.011*np.sin(np.pi*np.clip(t/t[k0],0,1))[:,None]*(.35+.65*np.clip(np.cos(pp-.2),0,1))+g0*(.0100*(1-np.exp(-hd/.008))*np.exp(-hd/.052)))[...,None]
q=X[-1]; q=C[-1]+(np.cos(ph)[:,None]*U[-1]+np.sin(ph)[:,None]*W_[-1])*.052; X[-1]=push(F,q,.0085,8); X[-2]=X[-2]*.4+X[-1]*.6
idx=np.arange(nl*na).reshape(nl,na); a=idx[:-1].ravel();b_=np.roll(idx,-1,1)[:-1].ravel();c=idx[1:].ravel();d=np.roll(idx,-1,1)[1:].ravel(); Fq=np.r_[np.c_[a,b_,c],np.c_[b_,d,c]]
n_=normals(X.reshape(-1,3),Fq); out=((n_*(X.reshape(-1,3)-np.repeat(C,na,0))).sum(1).mean()); Fq=Fq if out>0 else Fq[:,::-1]
def press(X): # the bodice lies over the head of the sleeve and holds it down; past its edge the cloth springs out
    f=X.reshape(-1,3); d=far(None,F,f); g=np.stack([far(None,F,f+np.eye(3)[i]*.004)-far(None,F,f-np.eye(3)[i]*.004) for i in range(3)],1); e=np.where(f[:,1]>1.318,f[:,0]-edge(f[:,1]),1.); lim=np.where(e<0,.0036,.0036+1.05*np.clip(e,0,None)**.80); return (f-unit(g)*np.clip(d-lim,0,None)[:,None]).reshape(X.shape)
for k in range(6): # never into the arm; edges soft
    f=X.reshape(-1,3); dd=far(None,F,f); g=np.stack([far(None,F,f+np.eye(3)[i]*.004)-far(None,F,f-np.eye(3)[i]*.004) for i in range(3)],1); f=f+unit(g)*(np.clip(.0055-dd,0,None)*np.repeat(np.clip((t-.03)/.08,0,1),na))[:,None]; Y=f.reshape(nl,na,3); Y[0]=ring0; X=Y.copy(); X[1:-1]=Y[1:-1]*.82+.045*(np.roll(Y,1,1)+np.roll(Y,-1,1))[1:-1]+.045*(Y[2:]+Y[:-2]); X=press(X)
bad=(far(None,F,X.reshape(-1,3))<.002).sum(); n=normals(X.reshape(-1,3),Fq).reshape(nl,na,3); say('inside the body',int(bad))
# ---- cuff: turned back twice, two soft rolls, a little uneven
prof=np.array([(-.004,.0035),(-.010,.0085),(-.006,.0125),(.004,.0135),(.022,.0130),(.044,.0120),(.060,.0112),(.0655,.0085),(.0640,.0042),(.050,.0026)]); q=np.r_[0,np.cumsum(np.linalg.norm(np.diff(prof,axis=0),axis=1))]; pr=PI(q/q[-1],prof)(np.linspace(0,1,24)); m2=72; p2=np.arange(m2)*2*np.pi/m2; base=C[-1]-fo*.006; cu=np.zeros((24,m2,3))
for i,(a_,h) in enumerate(pr):
    saw=lambda f:(lambda x:np.where(x<.86,x/.86,(1-x)/.14))(np.mod(f,1.)); wob=.0052*(saw(p2/(2*np.pi)*2+a_*7.+.15*np.sin(p2+1))-.45)+.0022*(saw(p2/(2*np.pi)*3-a_*11.+.3)-.45)+.0012*np.sin(3*p2+1.3+side); c_=base+fo*(a_+.0035*np.sin(2*p2+.5)*(a_>0))[:,None]; di=np.cos(p2)[:,None]*U[-1]+np.sin(p2)[:,None]*W_[-1]; s0=push(F,c_+di*.05,.0065,8); o_=unit(s0-c_-((s0-c_)@fo)[:,None]*fo); cu[i]=s0+o_*(h+wob*(h/.018))[:,None]
i=np.arange(23)[:,None]*m2+np.arange(m2); j=np.arange(23)[:,None]*m2+(np.arange(m2)+1)%m2; Fc=np.r_[np.c_[i.ravel(),j.ravel(),i.ravel()+m2],np.c_[j.ravel(),j.ravel()+m2,i.ravel()+m2]]; nc=normals(cu.reshape(-1,3),Fc); cen=np.repeat(cu.mean((0,1))[None],len(nc),0)
mid_=cu.reshape(-1,3)-(base+np.outer((cu.reshape(-1,3)-base)@fo,fo)); sg=np.sign((nc*mid_)[24*m2//4:24*m2//2].sum())
if sg<0: Fc=Fc[:,::-1]; nc=-nc
S=[side,1,1]
def fl(F_): return F_ if side>0 else F_[:,::-1]
# thinned for the page: every second column and row, true normals kept
st=(1,1); Xs,ns=X[::st[0],::st[1]],n[::st[0],::st[1]]; Xs=np.concatenate([Xs,X[-1:,::st[1]]]) if (nl-1)%st[0] else Xs; ns=np.concatenate([ns,n[-1:,::st[1]]]) if (nl-1)%st[0] else ns
R_,Cc=Xs.shape[:2]; Xs=np.concatenate([Xs,Xs[:,:1]],1); ns=np.concatenate([ns,ns[:,:1]],1); s2=np.cumsum(np.r_[0,np.linalg.norm(np.diff(Xs,axis=0),axis=2).mean(1)]); uv=np.stack([np.linspace(0,.60,Cc+1)[None].repeat(R_,0),np.repeat(s2[:,None],Cc+1,1)],-1)
gi=np.arange(R_-1)[:,None]*(Cc+1)+np.arange(Cc); Fs=np.r_[np.c_[gi.ravel(),gi.ravel()+1,gi.ravel()+Cc+1],np.c_[gi.ravel()+1,gi.ravel()+Cc+2,gi.ravel()+Cc+1]]; Fs=Fs if (normals(Xs.reshape(-1,3),Fs)*ns.reshape(-1,3)).sum()>0 else Fs[:,::-1]
cu=np.concatenate([cu,cu[:,:1]],1); nc=nc.reshape(24,m2,3); nc=np.concatenate([nc,nc[:,:1]],1); i=np.arange(23)[:,None]*(m2+1)+np.arange(m2); Fc2=np.r_[np.c_[i.ravel(),i.ravel()+1,i.ravel()+m2+1],np.c_[i.ravel()+1,i.ravel()+m2+2,i.ravel()+m2+1]]; Fc2=Fc2 if (normals(cu.reshape(-1,3),Fc2)*nc.reshape(-1,3)).sum()>0 else Fc2[:,::-1]
uc=np.stack([np.linspace(0,.36,m2+1)[None].repeat(24,0),np.repeat((np.linspace(0,1,24)*q[-1])[:,None],m2+1,1)],-1); nm='left' if side>0 else 'right'
np.savez(f'out/tailor-sleeve-{nm}.npz',**{f'sleeve_{nm}|v':Xs.reshape(-1,3)*S,f'sleeve_{nm}|n':ns.reshape(-1,3)*S,f'sleeve_{nm}|f':fl(Fs),f'sleeve_{nm}|uv':uv.reshape(-1,2),f'sleeve_{nm}|grid':np.array([R_,Cc+1]),f'cuff_{nm}|v':cu.reshape(-1,3)*S,f'cuff_{nm}|n':nc.reshape(-1,3)*S,f'cuff_{nm}|f':fl(Fc2),f'cuff_{nm}|uv':uc.reshape(-1,2),f'cuff_{nm}|grid':np.array([24,m2+1])}); say('sleeve',len(Fs),'cuff',len(Fc2),'triangles')
