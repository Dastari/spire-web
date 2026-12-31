"""Blouse, waistcoat, shoulder bands and belt, cut to the body in its A-pose. Metres, Y up, +Z ahead, +X her left. -> out/tailor-upper.npz"""
import sys; sys.path.insert(0,'tailor'); from form import *; import time,trimesh
from scipy import ndimage as nd
T0=time.time(); say=lambda *a:print('%5.1f'%(time.time()-T0),*a,flush=True)
D=np.load('out/base-surface.npz'); v,N,J,ft=[D[k] for k in ('v','N','J','ft')]; from gnm import *; b=Gnm('gnm_body'); ix=b.names.index; armw=D['armw']
used=np.unique(ft)
A=sp.coo_matrix((np.ones(len(ft)*6),(np.r_[ft[:,0],ft[:,1],ft[:,2],ft[:,1],ft[:,2],ft[:,0]],np.r_[ft[:,1],ft[:,2],ft[:,0],ft[:,0],ft[:,1],ft[:,2]])),(len(v),)*2).tocsr(); A.data[:]=1; A=sp.diags(1/np.maximum(1,np.asarray(A.sum(1)).ravel()))@A
def foundation(p,armw):
    """what lies under the clothes: stays that lift the front and draw in the waist"""
    q=p.copy(); tr=1-np.clip((armw-.25)/.3,0,1); front=np.clip((p[:,2]+.01)/.07,0,1); side=np.clip(np.abs(p[:,0])/.02,0,1)
    q[:,1]+=.046*np.exp(-.5*((p[:,1]-1.222)/.040)**2)*front*tr; r=1-.165*np.exp(-.5*((p[:,1]-1.150)/.045)**2)*tr; q[:,0]*=r; z0=.040; f=1-.18*np.exp(-.5*((p[:,1]-1.165)/.040)**2)*tr*front; q[:,2]=z0+(q[:,2]-z0)*f*(1-.03*np.exp(-.5*((p[:,1]-1.150)/.05)**2)*tr); return q
body=v; v=foundation(v,armw)
def bell(x,c,s,p=2.4): return np.exp(-.5*np.abs((x-c)/s)**p)
# The front as stays make it: the figure's own relief is smoothed away and one broad, round front laid in its place.
from scipy.interpolate import griddata; av=np.abs(v[:,0]); st_=.003; gx,gy=np.arange(-.15,.1501,st_),np.arange(1.08,1.4801,st_); s_=np.isin(np.arange(len(v)),used)&(armw<.35)&(normals(v,ft)[:,2]>.12)&(v[:,1]>1.05)&(v[:,1]<1.50)&(v[:,2]>.02)
GX,GY=np.meshgrid(gx,gy); H=griddata(v[s_][:,:2],v[s_][:,2],(GX,GY),method='linear'); H=np.where(np.isfinite(H),H,griddata(v[s_][:,:2],v[s_][:,2],(GX,GY),method='nearest')); H=.5*(H+H[:,::-1]); H=nd.gaussian_filter(H,(.026/st_,.022/st_),mode='nearest')
H+=.047*bell(GY,1.286,np.where(GY>1.286,.062,.038))*np.where(np.abs(GX)<.045,.84+.16*(np.abs(GX)/.045)**2,bell(np.abs(GX),.045,.056,2.3))-.004*bell(GY,1.222,.014,2)
H=nd.gaussian_filter(H,(.007/st_,.007/st_),mode='nearest'); new=nd.map_coordinates(H,((v[:,1]-gy[0])/st_,(v[:,0]-gx[0])/st_),order=1,mode='nearest'); ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
mk=ss(1.165,1.215,v[:,1])*(1-ss(1.385,1.445,v[:,1]))*(1-ss(.088,.128,av))*ss(.02,.06,v[:,2])*(1-ss(.10,.35,armw)); v=v.copy(); v[:,2]+=(new-v[:,2])*mk
n0=normals(v,ft); q=v.copy()
for i in range(40): q=q+n0*(.6*((A@q-q)*n0).sum(1,keepdims=True))
w_=(np.exp(-.5*((body[:,1]-1.275)/.075)**2)*np.clip((body[:,2]-.02)/.05,0,1)*(armw<.3))[:,None]; v=v+(q-v)*w_*.7; N=normals(v,ft); np.savez('out/tailor-form.npz',v=v,N=N,body=body)
SH,EL,HN=J[ix('left_arm')],J[ix('left_elbow')],J[ix('left_hand')]
pieces={}
def put(name,V,F,uv,Nn=None,**k): pieces[name]=dict(v=np.asarray(V,float),f=np.asarray(F,int),uv=np.asarray(uv,float),n=normals(V,F) if Nn is None else Nn,**k); say('%-12s %5d points %5d triangles'%(name,len(V),len(F)))
# ---------------------------------------------------------------- shells: cloth drawn taut over the body
def shell(gap,rounds=90,spring=.55):
    s=v+N*gap
    for i in range(rounds): s=s+N*(spring*((A@s-s)*N).sum(1,keepdims=True)); d=((s-v)*N).sum(1,keepdims=True); s=s+N*np.clip(gap-d,0,None)
    return s
def clip(V,F,att,h):
    """keep h>0, cut through triangles; att per point travels along"""
    k=h>0; c=k[F].sum(1); X=np.c_[V,att,h]; out=[F[c==3]]; new=[]; key={}; base=len(V)
    def mid(i,j):
        q=(min(i,j),max(i,j))
        if q not in key: t=h[q[0]]/(h[q[0]]-h[q[1]]); key[q]=base+len(new); new.append(X[q[0]]*(1-t)+X[q[1]]*t)
        return key[q]
    ex=[]
    for f in F[(c==1)|(c==2)]:
        r=[i for i in range(3) if k[f[i]]]
        if len(r)==1: i=r[0]; a,p,q=f[i],f[(i+1)%3],f[(i+2)%3]; ex.append((a,mid(a,p),mid(a,q)))
        else: i=[i for i in range(3) if i not in r][0]; a,p,q=f[i],f[(i+1)%3],f[(i+2)%3]; m,n=mid(p,a),mid(q,a); ex+=[(p,q,m),(q,n,m)]
    F2=np.concatenate(out+([np.array(ex)] if ex else [])).astype(int); X=np.r_[X,np.array(new)] if new else X; u,i=np.unique(F2,return_inverse=True); return X[u,:3],i.reshape(-1,3),X[u,3:-1]
zc=lambda y:np.interp(y,[1.05,1.15,1.25,1.35,1.45,1.52],[.035,.040,.038,.018,.0,.012])
def plane_arm(x,y): a,c=edge(y)-np.abs(x),1.322-y; return .5*(a+c+np.sqrt((a-c)**2+.022**2))-.004     # inside the armhole
def vneck(x,y,z): # >0 where the waistcoat has cloth
    e=np.interp(np.abs(x),[0,.012,.03,.06,.090,.112,.135],[0,.003,.0145,.0375,.075,.125,.19]); return np.where(z>.004,(1.322+e-y)*.8,9.)
def collar_line(x,z): # height at which the collar stands on the shoulders
    a=np.arctan2(np.abs(x),z-.012); return np.interp(a,[0,.6,1.2,1.7,2.4,3.14],[1.4665,1.4715,1.485,1.4945,1.500,1.5005])
torso=(armw[ft].min(1)<.80)&(v[ft][...,1].min(1)>1.06)&(v[ft][...,1].max(1)<1.56)&(np.abs(v[ft][...,0]).max(1)<.225); F0=ft[torso]
def round_uv(V,home):
    """grain straight down: across from the middle of the front, down along the cloth"""
    a=np.arctan2(home[:,0],home[:,2]-zc(home[:,1])); r=np.interp(home[:,1],[1.05,1.2,1.3,1.4,1.5],[.118,.115,.135,.150,.135]); return np.c_[a*r,-home[:,1]*1.0]
for name,gap,fn in (('blouse',.0032,lambda x,y,z:np.minimum.reduce([plane_arm(x,y)+.012,collar_line(x,z)-y+.002,y-1.1505])),('waistcoat',.0070,lambda x,y,z:np.minimum.reduce([plane_arm(x,y),collar_line(x,z)-.005-y,vneck(x,y,z),y-1.150]))):
    S=shell(gap); V1,F1,_=split(S,F0,[]) if name=='none' else (S,F0,0); u,i=np.unique(F1,return_inverse=True); V1=V1[u]; F1=i.reshape(-1,3); home=v[u]
    # the cut follows the body, not the shell: pattern lines stay in place on any body
    h=fn(home[:,0],home[:,1],home[:,2]); V2,F2,at=clip(V1,F1,home,h); put(name,V2,F2,round_uv(V2,at),home=at)
np.savez('out/tailor-shell.npz',blouse=shell(.0032),waistcoat=shell(.0070)); say('shells kept')
# ---------------------------------------------------------------- the form, layer by layer
sel=(v[:,1]>1.02)&(v[:,1]<1.60)&np.isin(np.arange(len(v)),used); fs=ft[sel[ft].all(1)]; FB=Field(*dense(v,N,fs),(-.40,1.03,-.20),(.40,1.58,.24),.004); say('body field',FB.shape)
w=pieces['waistcoat']; FW=Field.__new__(Field); FW.lo,FW.step,FW.shape=FB.lo,FB.step,FB.shape; sW=np.load('out/tailor-shell.npz')['waistcoat']; keep=sel&(armw<.85); FW.d=np.full(FB.shape,9.,np.float32); FW.add(*dense(sW,normals(sW,ft),ft[keep[ft].all(1)]),0.)
np.savez('out/tailor-field.npz',body=FB.d,coat=FW.d,lo=FB.lo,step=FB.step); say('fields')
# ---------------------------------------------------------------- strips
def strip(path,width,field,off,n,m,twist=0):
    """a band along a path; path: rows of (inner x,y,z guess) and (outer) ; pressed to distance off from the field"""
    P=np.array(path,float); t=np.r_[0,np.cumsum(np.linalg.norm(np.diff(P.mean(1),axis=0),axis=1))]; from scipy.interpolate import PchipInterpolator as PI; q=np.linspace(0,t[-1],n); C=PI(t,P.reshape(len(P),-1))(q).reshape(n,2,3); u=np.linspace(0,1,m)[None,:,None]; G=C[:,None,0]*(1-u)+C[:,None,1]*u; X=push(field,G.reshape(-1,3),off,8).reshape(n,m,3)
    for k in range(14): # taut along its length, always outside
        Y=X.copy(); Y[1:-1]=X[1:-1]+.5*((X[:-2]+X[2:])/2-X[1:-1]); Y[:,1:-1]+=.25*((Y[:,:-2]+Y[:,2:])/2-Y[:,1:-1]); f=Y.reshape(-1,3); d=far(None,field,f); g=np.stack([far(None,field,f+np.eye(3)[a]*.004)-far(None,field,f-np.eye(3)[a]*.004) for a in range(3)],1); f=f+unit(g)*np.clip(off-d,0,None)[:,None]; X=f.reshape(n,m,3)
    return X
def grid(n,m,closed=False,flip=False):
    i=np.arange(n-1)[:,None]*m+np.arange(m-1 if not closed else m); j=(np.arange(m)+1)%m if closed else np.arange(1,m); a=i.ravel(); b_=(np.arange(n-1)[:,None]*m+j).ravel(); f=np.r_[np.c_[a,b_,a+m],np.c_[b_,b_+m,a+m]]; return f[:,::-1] if flip else f
def lengths(X): # metres along and across a grid
    s=np.r_[0,np.cumsum(np.linalg.norm(np.diff(X,axis=0),axis=2).mean(1))]; c=np.c_[np.zeros(len(X)),np.cumsum(np.linalg.norm(np.diff(X,axis=1),axis=2),1)]; return s,c
for s,nm in ((1,'left'),(-1,'right')):
    # inner and outer edge from the belt in front, over the shoulder, to the belt behind
    path=[[(s*.034,1.160,.14),(s*.098,1.160,.13)],[(s*.038,1.205,.15),(s*.106,1.205,.13)],[(s*.046,1.270,.15),(s*.121,1.270,.12)],[(s*.0535,1.330,.14),(s*.1315,1.330,.11)],[(s*.0600,1.395,.10),(s*.1385,1.388,.085)],[(s*.0645,1.445,.062),(s*.1420,1.433,.050)],[(s*.0685,1.484,.022),(s*.1470,1.464,.016)],[(s*.0700,1.4935,-.012),(s*.1480,1.467,-.014)],[(s*.0690,1.484,-.048),(s*.1430,1.457,-.050)],[(s*.0640,1.440,-.085),(s*.1360,1.420,-.082)],[(s*.0560,1.370,-.10),(s*.1150,1.357,-.095)],[(s*.0460,1.290,-.10),(s*.1000,1.283,-.095)],[(s*.0370,1.205,-.09),(s*.0850,1.205,-.085)],[(s*.0350,1.160,-.09),(s*.0800,1.160,-.085)]]
    X=strip(path,None,FW,.0036,96,11); lift=np.clip((X[...,1]-1.36)/.08,0,1)[...,None]*np.linspace(0,1,11)[None,:,None]**2; X=X+lift*np.array([0,.0008,0]); al,ac=lengths(X); uv=np.stack([ac-ac[:,-1:]/2,np.repeat(al[:,None],11,1)],-1).reshape(-1,2); put('band_'+nm,X.reshape(-1,3),grid(96,11,flip=s<0),uv,grid=(96,11))
np.savez('out/tailor-upper.npz',**{f'{n}|{k}':np.asarray(a) for n,p in pieces.items() for k,a in p.items()}); say('done')
