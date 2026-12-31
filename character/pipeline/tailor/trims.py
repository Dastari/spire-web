"""Collar, neck tab, belt with two straps, buckles, clasps, buttons, piping. After upper.py. -> out/tailor-trims.npz"""
import sys; sys.path.insert(0,'tailor'); from form import *; import time; from scipy.interpolate import PchipInterpolator as PI
T0=time.time(); say=lambda *a:print('%5.1f'%(time.time()-T0),*a,flush=True)
Z=np.load('out/tailor-form.npz'); v,N=Z['v'],Z['N']; D=np.load('out/base-surface.npz'); ft=D['ft']; armw=D['armw']; U=np.load('out/tailor-upper.npz'); Q=np.load('out/tailor-field.npz')
FB=Field.__new__(Field); FB.lo=Q['lo'];FB.step=float(Q['step']);FB.d=Q['body'];FB.shape=FB.d.shape; FW=Field.__new__(Field); FW.lo,FW.step,FW.shape=FB.lo,FB.step,FB.shape; FW.d=Q['coat']
import trimesh; m=trimesh.Trimesh(v,ft[(armw[ft].max(1)<.5)],process=False); ray=trimesh.ray.ray_pyembree.RayMeshIntersector(m)
pieces={}
def put(name,X,F=None,uv=None,closed=False,flip=None,n=None,**k):
    X=np.asarray(X,float)
    if F is None:
        R,C=X.shape[:2]
        if closed: X=np.concatenate([X,X[:,:1]],1); C+=1
        g=np.arange(R-1)[:,None]*C+np.arange(C-1); g=g.ravel(); F=np.r_[np.c_[g,g+1,g+C],np.c_[g+1,g+C+1,g+C]]; k['grid']=np.array([R,C])
        if uv is None: s=np.r_[0,np.cumsum(np.linalg.norm(np.diff(X,axis=0),axis=2).mean(1))]; c=np.r_[0,np.cumsum(np.linalg.norm(np.diff(X,axis=1),axis=2).mean(0))]; uv=np.stack(np.meshgrid(c,s),-1)
        V=X.reshape(-1,3); n_=normals(V,F)
        if closed: n_=n_.reshape(R,C,3); a=unit(n_[:,0]+n_[:,-1]); n_[:,0]=a;n_[:,-1]=a; n_=n_.reshape(-1,3)
        uv=np.asarray(uv).reshape(-1,2)
    else: V=X; n_=normals(V,F) if n is None else n
    if flip: F=F[:,::-1]; n_=-n_
    pieces[name]=dict(v=V,f=F,n=n_,uv=np.zeros((len(V),2)) if uv is None else uv,**k); say('%-13s %5d triangles'%(name,len(F)))
def outward(name,axis):
    p=pieces[name]; d=(p['n']*(p['v']-axis(p['v']))).sum()
    if d<0: p['f']=p['f'][:,::-1]; p['n']=-p['n']
def around(y,ang,field=None,c=(0,.012),lo=0): # surface round an upright axis
    o=np.stack([np.full(len(ang),c[0]),y,np.full(len(ang),c[1])],1); d=np.stack([np.sin(ang),0*ang,np.cos(ang)],1); p=np.full((len(ang),3),np.nan)
    for k in range(len(ang)):
        h,_,_=ray.intersects_location(o[k:k+1],d[k:k+1],multiple_hits=True); 
        if len(h): p[k]=h[np.argmax(np.linalg.norm(h-o[k],axis=1))]
    return p,d
def taut(r): # hull of a closed curve given as radius over angle: a strap bridges hollows
    n=len(r); a=np.arange(n)*2*np.pi/n; P=np.c_[r*np.sin(a),r*np.cos(a)]; from scipy.spatial import ConvexHull; h=P[ConvexHull(P).vertices]; e=np.roll(h,-1,0)-h; nn=np.c_[e[:,1],-e[:,0]]; nn/=np.linalg.norm(nn,axis=1,keepdims=True); q=(nn*h).sum(1); d=np.c_[np.sin(a),np.cos(a)]@nn.T; return np.min(np.where(d>1e-6,q/np.maximum(d,1e-6),9),1)
g1=lambda x,s:__import__('scipy.ndimage',fromlist=['x']).gaussian_filter1d(x,s,mode='wrap')
# ---------------------------------------------------------------- the collar: a stiff stand, split in front with rounded corners
na=97; gap=.030; a=np.linspace(gap*.55,2*np.pi-gap*.55,na); front=np.minimum(a,2*np.pi-a) # 0 in front
base=np.interp(np.abs(((a+np.pi)%(2*np.pi))-np.pi),[0,.6,1.2,1.7,2.4,3.14],[1.4665,1.4715,1.485,1.4945,1.500,1.5005]); tall=np.interp(front,[0,.03,.07,.16,.30,.6,1.4,3.14],[.008,.0105,.022,.038,.0465,.0480,.044,.042]); rows=9; col=[]
for s in np.linspace(0,1,rows):
    y=base+.001+tall*s; p,d=around(np.minimum(y,1.535),a); r=np.linalg.norm((p-np.c_[0*a,y,0*a+.012])*[1,0,1],axis=1); r=np.where(np.isfinite(r),r,np.nanmedian(r)); col.append(r)
col=np.array(col); floor=np.minimum.accumulate(col[::1],0); neck=np.median(col[4:],0); R=np.maximum(col[-3:].max(0)[None],0)+.0062+np.linspace(.0075,.0035,rows)[:,None]*np.ones(na); R=np.maximum(R,col+.0055); R=__import__('scipy.ndimage',fromlist=['x']).gaussian_filter(R,(1.2,3.)); lean=np.linspace(0,1,rows)[:,None]*np.interp(front,[0,.35,.9],[.0065,.002,0])
def ring(R,y): return np.stack([np.sin(a)*R,y,.012+np.cos(a)*R],-1)
out=np.array([ring(R[i]+lean[i],base+.001+tall*i/(rows-1)) for i in range(rows)]); inn=np.array([ring(R[i]+lean[i]-.0032,base+.001+tall*i/(rows-1)-.0002) for i in range(rows)])
lip=np.array([ring(R[-1]+lean[-1]-.0016,base+.0022+tall)]); C=np.concatenate([out,lip,inn[::-1][:7]]); put('collar',C); outward('collar',lambda p:np.c_[0*p[:,0],p[:,1],0*p[:,0]+.012]) 
# the band folded round its foot
low=np.array([ring(R[0]+.0008+.0042*np.sin(np.pi*min(1,s*1.02))**.6+.0010*np.sin(a*9+s*5)+.0007*np.sin(a*23+1)*(front<1.4),base-.004+.0165*s+.0012*np.sin(a*5+2*s)) for s in np.linspace(0,1,9)]); put('collar_band',low); outward('collar_band',lambda p:np.c_[0*p[:,0],p[:,1],0*p[:,0]+.012])
# ---------------------------------------------------------------- belt: broad leather base and two narrow straps
nb=128; ab=np.arange(nb)*2*np.pi/nb; lay=[]
bands=np.concatenate([U['band_left|v'],U['band_right|v']]); coat=U['waistcoat|v']; allp=np.concatenate([bands,coat])
def girth(y): # what is under the belt at this height
    s=np.abs(allp[:,1]-y)<.007; q=allp[s]; th=np.arctan2(q[:,0],q[:,2]-.03)%(2*np.pi); r=np.hypot(q[:,0],q[:,2]-.03); k=(th/(2*np.pi)*nb).round().astype(int)%nb; o=np.zeros(nb); np.maximum.at(o,k,r); i=np.flatnonzero(o>0); o=np.interp(np.arange(nb),np.r_[i-nb,i,i+nb],np.tile(o[i],3)); return taut(g1(np.maximum(o,np.roll(o,1)*.995),1.))
lo,hi=1.1520,1.2060; ys=np.linspace(lo,hi,7); G=np.array([girth(y) for y in ys]); G=G*.72+.28*G.max(0)[None]*np.array([1.012,1.004,.999,.997,.997,.999,1.0])[:,None]; G=np.maximum(G,np.array([girth(y) for y in ys])); G=g1(G.T,.1).T if False else G
dip=lambda a:-.004*np.cos(a) # sits a little lower in front
def belt(y0,y1,off,thick,n,edge=.0012):
    t=np.linspace(0,1,n); f=[(y0+(y1-y0)*q,off+thick-edge*(2*q-1)**10) for q in t]; pr=[(y0,off-.002)]+f+[(y1,off-.002)]; X=[]
    for y,o in pr: r=np.array([np.interp(y,ys,G[:,k]) for k in range(nb)])+o; X.append(np.stack([np.sin(ab)*r,y+dip(ab),.03+np.cos(ab)*r],-1))
    return np.array(X)
B=belt(lo+.0012,hi-.0012,.0022,.0022,9); put('belt',B,closed=True); outward('belt',lambda p:np.c_[0*p[:,0],p[:,1],0*p[:,0]+.03])
straps=((1.1800,1.2058),(1.1522,1.1782))
for i,(y0,y1) in enumerate(straps): put(f'strap_{i}',belt(y0,y1,.0034,.0034,7,.0016),closed=True); outward(f'strap_{i}',lambda p:np.c_[0*p[:,0],p[:,1],0*p[:,0]+.03]); say('strap %.3f m round'%np.linalg.norm(np.diff(pieces[f'strap_{i}']['v'].reshape(9,nb+1,3)[4],axis=0),axis=1).sum())
# ---------------------------------------------------------------- metal
def tube(P,r,n=8,closed=False,flat=1.,cap=True):
    """round bar along a path"""
    P=np.asarray(P,float); T=unit(np.roll(P,-1,0)-np.roll(P,1,0)) if closed else unit(np.gradient(P,axis=0)); u=np.cross(T[0],[0,0,1.]); u=u if np.linalg.norm(u)>.1 else np.cross(T[0],[0,1.,0]); Us=[unit(u)]
    for t in T[1:]: w=Us[-1]-t*(Us[-1]@t); Us.append(unit(w))
    Us=np.array(Us); Ws=np.cross(T,Us); th=np.arange(n)*2*np.pi/n; r=np.broadcast_to(r,len(P)); X=P[:,None]+r[:,None,None]*(np.cos(th)[None,:,None]*Us[:,None]+flat*np.sin(th)[None,:,None]*Ws[:,None]); L=len(P); i=np.arange(L if closed else L-1)[:,None]*n+np.arange(n); j=np.arange(L if closed else L-1)[:,None]*n+(np.arange(n)+1)%n; k=lambda q:(q+n)%(L*n); F=np.r_[np.c_[i.ravel(),j.ravel(),k(i.ravel())],np.c_[j.ravel(),k(j.ravel()),k(i.ravel())]]; V=X.reshape(-1,3)
    c=np.repeat(P,n,0)
    if (normals(V,F)*(V-c)).sum()<0: F=F[:,::-1]
    return V,F
def lathe(prof,at,ax,n=16):
    """turned about ax from (radius,height) points"""
    ax=unit(np.array(ax,float)); u=unit(np.cross(ax,[.1,1,.2])); w=np.cross(ax,u); th=np.arange(n)*2*np.pi/n; X=np.array([[np.array(at)+ax*h+r*(np.cos(t)*u+np.sin(t)*w) for t in th] for r,h in prof]); L=len(prof); i=np.arange(L-1)[:,None]*n+np.arange(n); j=np.arange(L-1)[:,None]*n+(np.arange(n)+1)%n; F=np.r_[np.c_[i.ravel(),j.ravel(),i.ravel()+n],np.c_[j.ravel(),j.ravel()+n,i.ravel()+n]]; V=X.reshape(-1,3); 
    if (normals(V,F)*(V-(np.array(at)-ax*.004))).sum()<0: F=F[:,::-1]
    return V,F
def join(L):
    o=0;V=[];F=[]
    for a_,b_ in L: V.append(a_);F.append(b_+o);o+=len(a_)
    return np.concatenate(V),np.concatenate(F)
def frame(X,k,row): # place, outward, along, up on a strap
    g=X.reshape(9,nb+1,3); p=(g[3,k]+g[4,k]+g[5,k])/3; al=unit(g[4,(k+1)%nb]-g[4,(k-1)%nb]); up=np.array([0,1.,0]); up=unit(up-al*(up@al)); o=np.cross(al,up); c=np.array([0,p[1],.03]); o=o*np.sign(o@(p-c)); return p,o,al,up
def ball(at,ax,r,n=10): return lathe([(0,r),(.38*r,.92*r),(.71*r,.71*r),(.95*r,.3*r),(r,0),(.9*r,-.45*r),(.55*r,-.83*r)],at,ax,n)
for i in range(2):
    p,o,al,up=frame(pieces[f'strap_{i}']['v'],2,3); p=(p+frame(pieces[f'strap_{i}']['v'],0,3)[0])/2; parts=[]; c=p+o*.0016; w,h=.0092,.0106; th=np.arange(40)*2*np.pi/40
    q=np.stack([np.sign(np.cos(th))*np.abs(np.cos(th))**.42,np.sign(np.sin(th))*np.abs(np.sin(th))**.42],1); sc=1+(.055*np.cos(8*th)-.02*np.cos(4*th) if i==0 else -.02*np.cos(4*th)); rim=c+al*(q[:,:1]*w*sc[:,None])+up*(q[:,1:]*h*sc[:,None])+o*(.0010*np.cos(2*th))[:,None]
    parts.append(tube(rim,.0016+.00045*np.abs(np.cos(2*th))**2,7,closed=True,flat=.85)); parts.append(tube(np.array([c+al*(w*.30)+up*x for x in np.linspace(-h,h,5)]),.0013,6))
    parts.append(tube(np.array([c+al*(w*.3-t_*(w*1.3+.0075))+o*(.0016+.0014*np.sin(np.pi*t_)-.0010*t_) for t_ in np.linspace(0,1,8)]),np.linspace(.0014,.0010,8),6)); parts.append(ball(c-al*(w+.0083)+o*.0012,o,.0025))
    for x,y_,r in ((w+.0042,0,.0015),(0,-h-.0014,.0015),(0,h+.0006,.0011),(-w*.30,h*.42,.0012),(-w*.30,-h*.42,.0012)): parts.append(ball(c+al*x+up*y_+o*.0002,o,r,8))
    V,F=join(parts); put(f'brass_buckle{i}',V,F)
# ---- clasps at the collar, and the pin on the neck tab
fp=lambda y,x=0.:push(FB,np.array([[x,y,.13]]),.0115,10)[0]
cl=[]; top=np.array([0,1.4705,.012+R[0].min()+.0]); zf=pieces['collar_band']['v']; q=zf[(np.abs(zf[:,0])<.02)]; z_=q[:,2].max() if len(q) else .085; at=np.array([0,base[0]+.004,z_+.0015]); say('clasp at',at.round(3))
def plate(c,al,up,o,w,h):
    """a small brass plate: rim, sunk field, a knob in the middle, and a bar that ends in a ball"""
    th=np.arange(24)*2*np.pi/24; q=np.stack([np.sign(np.cos(th))*np.abs(np.cos(th))**.6,np.sign(np.sin(th))*np.abs(np.sin(th))**.6],1); R=[]
    for k,d in ((1.0,-.0016),(1.03,.0004),(.94,.0015),(.80,.0012),(.70,.0003),(.40,.0004),(.001,.0004)): R.append(c+al*(q[:,:1]*w*k)+up*(q[:,1:]*h*k)+o*d)
    X=np.array(R); n=24; L=len(R); i=np.arange(L-1)[:,None]*n+np.arange(n); j=np.arange(L-1)[:,None]*n+(np.arange(n)+1)%n; F=np.r_[np.c_[i.ravel(),j.ravel(),i.ravel()+n],np.c_[j.ravel(),j.ravel()+n,i.ravel()+n]]; V=X.reshape(-1,3); F=F if (normals(V,F)@o).sum()>0 else F[:,::-1]
    return [(V,F),ball(c+o*.0008,o,w*.36,10),tube(np.array([c-al*(w*.9+t_*w*1.25)+o*(.0004-.0006*t_) for t_ in np.linspace(0,1,5)]),.0010,6),ball(c-al*(w*2.35)+o*.0002,o,w*.50,10),ball(c+al*(w*1.35)+o*.0002,o,w*.28,8)]
X_,Y_,Z_=np.eye(3); V,F=join(plate(at+[0,.0005,.0012],unit(X_+Z_*.0),unit(Y_-Z_*.1),unit(Z_+Y_*.1),.0050,.0042)); put('brass_clasp',V,F)
# ---------------------------------------------------------------- neck tab: folded satin, caught twice
def chest(x,y,off): # the front of her at (x,y), off metres ahead of it
    x,y=np.broadcast_arrays(np.asarray(x,float),np.asarray(y,float)); o=np.stack([x.ravel(),y.ravel(),np.full(x.size,.35)],1); l,ir,it=ray.intersects_location(o,np.tile([0,0,-1.],(len(o),1)),multiple_hits=False); z=np.full(x.size,np.nan); z[ir]=l[:,2]; z=np.interp(np.arange(len(z)),np.flatnonzero(np.isfinite(z)),z[np.isfinite(z)]); return np.stack([x.ravel(),y.ravel(),z+np.broadcast_to(off,x.shape).ravel()],1)
c0=at+[0,-.0045,-.0005]; pin=chest(.004,1.413,.012)[0]; end=chest(.008,1.300,.006)[0]; yy=np.linspace(0,1,34); ctr=[]
for t in yy:
    y=c0[1]*(1-t)+end[1]*t; g=chest(.008*t**.7,y,np.interp(t,[0,.5,.70,.80,1],[.0125,.0115,.0085,.0058,.0052]))[0]; k=np.clip(t/.10,0,1); ctr.append(g*k+c0*(1-k))
ctr=np.array(ctr); tp=(c0[1]-pin[1])/(c0[1]-end[1]); wid=PI([0,.05,.18,tp-.03,tp,tp+.05,.7,.93,1],[.0045,.0065,.0145,.0085,.0060,.0085,.020,.0275,.0270])(yy); puff=PI([0,.05,.2,tp-.02,tp,tp+.06,.7,1],[.002,.005,.0085,.004,.002,.0045,.0035,.0015])(yy); m_=21; u=np.linspace(-1,1,m_); X=[]
for i in range(34):
    x=wid[i]*np.sin(u*np.pi/2*.92); loop=np.clip((yy[i]-.05)/.05,0,1)*np.clip((tp-.04-yy[i])/.06,0,1); f=puff[i]*(np.cos(u*np.pi/2)**.7)*(1-loop)+loop*puff[i]*(1.5*np.sin(np.pi*np.abs(u))**.7-.55*(np.abs(u)<.25))+puff[i]*.42*np.cos(u*7.5+1.1+yy[i]*2.2)*(1-u*u)+.0008*np.cos(u*17+yy[i]*4); g=chest(ctr[i,0]+x,np.full(m_,ctr[i,1]),0.); k=np.clip(yy[i]/.14,0,1); g[:,2]=(g[:,2]-g[m_//2,2])*k+ctr[i,2]-.0045; f=f*np.interp(yy[i],[0,.68,.82,1],[1,1,.25,.1])+.0045*(1-np.abs(u)**4)*.0+.0015; g=g+np.array([0,.08,1.])*f[:,None]; X.append(g)
put('tab',np.array(X)); P=pieces['tab']; 
if P['n'][:,2].mean()<0: P['f']=P['f'][:,::-1]; P['n']=-P['n']
p=np.array(X)[int(round(tp*33)),m_//2]; cl=plate(p+[0,0,.0012],unit(X_+Y_*-.15),unit(Y_+X_*.15),unit(Z_+Y_*.1),.0036,.0036); V,F=join(cl); put('brass_pin',V,F)
# ---------------------------------------------------------------- buttons
def button(at,ax,r,n=14): return lathe([(0,.62*r),(.35*r,.60*r),(.62*r,.42*r),(.72*r,.46*r),(.92*r,.40*r),(1.0*r,.18*r),(.95*r,-.1*r)],at,ax,n)
bt=[]; 
for y in (1.3105,1.2835,1.2685,1.2500,1.2360,1.2160): p=push(FW,np.array([[0,y,.17]]),.0012,10)[0]; e=np.eye(3)*.004; g=np.array([far(None,FW,(p+e[k])[None])[0]-far(None,FW,(p-e[k])[None])[0] for k in range(3)]); bt.append(button(p,unit(g),.0028,12))
V,F=join(bt); put('button_coat',V,F); bt=[]
for y in (1.4460,1.4390): p=push(FB,np.array([[0,y,.17]]),.0052,10)[0]; e=np.eye(3)*.004; g=np.array([far(None,FB,(p+e[k])[None])[0]-far(None,FB,(p-e[k])[None])[0] for k in range(3)]); bt.append(button(p,unit(g),.0020,8))

# ---------------------------------------------------------------- piping: a thin cord along the edges of the bands and the V of the waistcoat
cords=[]
for s in ('left','right'):
    g=U[f'band_{s}|v'].reshape(96,11,3); n=U[f'band_{s}|n'].reshape(96,11,3)
    for e in (0,10): cords.append(tube((g[:,e]+n[:,e]*.0002)[::2],.00062,5))
V,F=join(cords); put('piping_band',V,F)
def border(V,F):
    e=np.r_[F[:,[0,1]],F[:,[1,2]],F[:,[2,0]]]; k=np.sort(e,1); u,i,c=np.unique(k,axis=0,return_index=True,return_counts=True); nx=dict(map(tuple,e[i[c==1]])); L=[]
    while nx:
        s,q=nx.popitem(); r=[s,q]
        while r[-1] in nx: r.append(nx.pop(r[-1]))
        L.append(r)
    return L
Vw,Fw,Nw,hw=[U['waistcoat|'+k] for k in ('v','f','n','home')]; edges_=[r for r in border(Vw,Fw) if len(r)>20]; cords=[]
for r in edges_:
    P=Vw[r]; h=hw[r]; ok=h[:,1]>1.165
    if ok.sum()<10: continue
    P=P[ok]+Nw[r][ok]*.0003; closed=np.linalg.norm(P[0]-P[-1])<.01; s_=np.r_[0,np.cumsum(np.linalg.norm(np.diff(P,axis=0),axis=1))]; n_=int(s_[-1]/.007); P=np.stack([np.interp(np.linspace(0,s_[-1],n_),s_,P[:,k]) for k in range(3)],1); P[1:-1]=P[1:-1]*.5+.25*(P[2:]+P[:-2]); cords.append(tube(P[:-1] if closed else P,.0009,5,closed=closed))
V,F=join(cords); put('piping_coat',V,F)
np.savez('out/tailor-trims.npz',**{f'{n}|{k}':np.asarray(a) for n,p in pieces.items() for k,a in p.items()}); say('done, triangles',sum(len(p['f']) for p in pieces.values()))
