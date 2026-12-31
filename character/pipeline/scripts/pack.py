"""Stage 4: everything the page needs -> character/data/body.gz"""
import sys,io,json,gzip,struct,ctypes; sys.path.insert(0,'scripts')
from anim import *; from rast import normals; from PIL import Image; import meshoptimizer as mo
OUT=__import__('os').environ.get('DATA','../character/data/'); rng=np.random.default_rng(4)
D=np.load('out/base-surface.npz'); v0,N0,J,ft=[D[k] for k in ('v','N','J','ft')]; L=np.load('out/low.npz'); F,Gp,src,uv,lay=[L[k] for k in ('F','G','src','uv','lay')]
ve=(H['v']+H['rest']).astype(float); fz=H['ident'][61:261]; se=b.g['skin_exterior']>.5; W88=DW.T.astype(np.float64); FT=np.load('out/feet.npz'); more=lambda A:np.concatenate([A,(A[FT['tri']]*FT['bary'][...,None]).sum(1) if A.ndim>1 else (A[FT['tri']]*FT['bary']).sum(1)]) # what the sculpted toes take from the skin under them
v1,N1=np.r_[v0,FT['v']],np.r_[N0,FT['n']]; hj=ix('head')
# ---- eyelid edges
q=b.quads[se[b.quads].all(1)]; e=np.sort(np.r_[q[:,[0,1]],q[:,[1,2]],q[:,[2,3]],q[:,[3,0]]],1); u,c=np.unique(e,axis=0,return_counts=True); E=u[c==1]
import scipy.sparse as sp; from scipy.sparse.csgraph import connected_components as cc
n_,lb=cc(sp.coo_matrix((np.ones(len(E)),(E[:,0],E[:,1])),(len(v0),len(v0))),directed=False); loops=[]
for i in np.unique(lb[E.ravel()]):
    k=E[lb[E[:,0]]==i]; nxt={}; [nxt.setdefault(a,[]).append(b_) or nxt.setdefault(b_,[]).append(a) for a,b_ in k]; s=k[0,0]; o=[s]; p=None; 
    while True:
        w=[t for t in nxt[o[-1]] if t!=p][0]; p=o[-1]
        if w==s: break
        o.append(w)
    loops.append(np.array(o))
lid={}; dark=[]
for o in loops:
    m=v0[o].mean(0)
    if abs(m[1]-J[ix('left_eye'),1])<.01: lid['left' if m[0]>0 else 'right']=o
    else: dark.append(o)
print('loops',[len(o) for o in loops])
# ---- morphs on the full mesh
A=sp.coo_matrix((np.ones(len(ft)*6),(np.r_[ft[:,0],ft[:,1],ft[:,2],ft[:,1],ft[:,2],ft[:,0]],np.r_[ft[:,1],ft[:,2],ft[:,0],ft[:,0],ft[:,1],ft[:,2]])),(len(v0),)*2).tocsr(); A.data[:]=1; A=sp.diags(1/np.maximum(1,np.asarray(A.sum(1)).ravel()))@A
fm_=np.clip(b.g['hockey_mask']+b.g['chin_region']+b.g['left_cheek_region']+b.g['right_cheek_region']+b.g['left_parotid_region']+b.g['right_parotid_region']+.55*b.g['ears'],0,1).astype(float); fm_[~se]=0
for i in range(14): fm_=np.maximum(A@fm_,fm_*.995) if i<4 else .5*fm_+.5*(A@fm_)
fm_*=np.clip((1.700-v0[:,1])/.03,0,1)*np.clip((v0[:,1]-1.495)/.03,0,1); mk=fm_[:,None]
Bf=b.B[161:261].astype(np.float64)*mk; Ba=b.B[61:261]
def near(x,y,z=None): 
    k=np.flatnonzero(se&(N0[:,2]>.0)) if z is None else np.flatnonzero(se); p=np.array([x,y] if z is None else [x,y,z]); return k[np.argmin(((v0[k][:,:len(p)]-p)**2).sum(1))]
ey=J[ix('left_eye'),1]; PT={}
def two(n,x,y,z=None): PT[n]=[near(x,y,z),near(-x,y,z)]
def one(n,x,y,z=None): PT[n]=[near(x,y,z)]
for n,f in (('EI',lambda o:o[np.argmin(abs(v0[o,0]))]),('EO',lambda o:o[np.argmax(abs(v0[o,0]))]),('LT',lambda o:o[np.argmax(v0[o,1])]),('LB',lambda o:o[np.argmin(v0[o,1])])): PT[n]=[f(lid['left']),f(lid['right'])]
two('B1',.011,ey+.0135);two('B2',.033,ey+.0205);two('B3',.055,ey+.012);one('NR',0,ey+.002);one('NB',0,1.612);one('NT',0,1.598);two('NA',.0175,1.592);one('NS',0,1.5825);two('MC',.0238,1.5635);one('LU',0,1.5712);one('LL',0,1.5565);one('CH',0,1.538);one('MN',0,1.527,.112);two('JW',.056,1.555,.045);two('JM',.042,1.537,.085);two('ZY',.063,1.607,.085);two('CK',.045,1.583);two('TE',.066,1.648,.072);two('EA',.073,1.60,.03)
CT={'face width':dict(ZY=(3.6,0,0),JW=(3.6,0,0),JM=(2.4,0,0),TE=(2.6,0,0),CK=(1.8,0,0)),'jaw width':dict(JW=(4.2,0,0),JM=(3,0,0)),'chin length':dict(CH=(0,-2.4,0),MN=(0,-3.8,0),JM=(0,-1.2,0)),'chin forward':dict(CH=(0,0,3.2),MN=(0,0,3)),'nose length':dict(NT=(0,-2.8,0),NS=(0,-2.4,0),NA=(0,-2.2,0)),'nose width':dict(NA=(2.6,0,0)),'nose forward':dict(NT=(0,0,3.4),NS=(0,0,1.4)),'nose bridge':dict(NB=(0,0,2.6),NR=(0,0,2)),'eye size':dict(LT=(0,1.3,0),LB=(0,-.8,0),EO=(.7,0,0)),'eye spacing':dict(EI=(1.8,0,0),EO=(1.8,0,0),LT=(1.8,0,0),LB=(1.8,0,0),B1=(1.2,0,0),B2=(1.2,0,0)),'eye tilt':dict(EO=(0,1.6,0),EI=(0,-.5,0)),'brow height':dict(B1=(0,2.6,0),B2=(0,3,0),B3=(0,2.4,0)),'mouth width':dict(MC=(2.8,0,0)),'lip fullness':dict(LU=(0,1.5,1),LL=(0,-1.8,1)),'cheeks':dict(CK=(1.6,0,3.2))}
names=[];deltas=[]
pi=np.concatenate([PT[k] for k in PT]); lab=[(k,s) for k in PT for s in range(len(PT[k]))]; Bp=Bf[:,pi].reshape(100,-1).T
wt=np.repeat([3. if k in ('EI','EO','LT','LB') else 1. for k,_ in lab],3)
for n,t in CT.items():
    g=np.zeros((len(pi),3)); w=wt.copy()
    for r,(k,s) in enumerate(lab):
        if k in t: g[r]=np.array(t[k])*[1 if s==0 else -1,1,1]; w[3*r:3*r+3]*=2.2
    A_=Bp*w[:,None]*1e3; c=np.linalg.solve(A_.T@A_+.010*np.eye(100),A_.T@(g.ravel()*w)); d=np.tensordot(c,Bf,1); d=(d+d[b.mir]*[-1,1,1])/2; got=[(d[PT[k][0]]*1e3).round(1).tolist() for k in t]; print(f'{n:13} |c| {np.linalg.norm(c):.1f}',list(t.values())[0],'->',got[0]); names.append(n); deltas.append(d)
mean=-(np.tensordot(fz,Ba,1)+H['rest'])*mk; names.append('average face'); deltas.append(mean)
bd=b.B[61].astype(float); bd=(bd+bd[b.mir]*[-1,1,1])/2; sg=np.sign((bd*N0)[se&(v0[:,1]>1.0)&(v0[:,1]<1.1)].sum()); fd=np.clip((1.66-v0[:,1])/.05,0,1)[:,None]; names.append('build'); deltas.append(bd*sg*fd*np.where(v0[:,1:2]>1.50,.8,1))
X=Bf[:,se].reshape(100,-1); U_,S_,Vt=np.linalg.svd(X,full_matrices=False); print('random modes keep %.1f%%'%(100*(S_[:22]**2).sum()/(S_**2).sum()))
for i in range(22): d=np.zeros_like(v0); d[se]=(S_[i]*Vt[i]).reshape(-1,3); names.append(f'mode {i}'); deltas.append(d)
deltas=np.array(deltas)
# ---- vertices: skin, then eyes, lashes, the dark behind lips and nostrils
pos=[v1[src]];nor=[N1[src]];tex=[uv];part=[np.zeros(len(src),int)];ly=[lay];wg=[more(W88)[src]];dl=[np.stack([more(d)[src] for d in deltas])];idx=[F[Gp==0],F[Gp==1],F[Gp==2]];cnt=[len(i) for i in idx]; base=len(src); one88=lambda j:np.eye(88)[j]
BK=np.load('out/blink.npz'); S1,D2,SQ=BK['S1'],BK['D2'],BK['SQ']; CC=dict(left=BK['C'][0],right=BK['C'][1]); RS,RC,OC=float(BK['RS']),float(BK['RC']),BK['OC']; ld=[np.stack([more(q_)[src] for q_ in (S1,D2,SQ)])]; eyT=[]; shift=[]
for S in ('left','right'):
    c=CC[S]; t=np.radians([0,10,20,27,34,44,56,70]); m=20; pv=[[0,0,1.]]+[[np.sin(q_)*np.cos(a_),np.sin(q_)*np.sin(a_),np.cos(q_)] for q_ in t[1:] for a_ in np.arange(m)*2*np.pi/m]; pv=np.array(pv); tr=[(0,1+k,1+(k+1)%m) for k in range(m)]
    for r_ in range(len(t)-2):
        for k in range(m): a0,a1=1+r_*m+k,1+r_*m+(k+1)%m; tr+=[(a0,a0+m,a1),(a1,a0+m,a1+m)]
    dm=deltas[:,lid[S]].mean(1); shift.append(dm); n0=len(pv); pos.append(c+pv*(RS+.00004));nor.append(pv);tex.append((pv[:,:2]*.5+.5)*65535);part.append(np.full(n0,1));ly.append(np.zeros(n0,int));wg.append(np.tile(one88(hj),(n0,1)));dl.append(np.repeat(dm[:,None],n0,1));ld.append(np.zeros((3,n0,3)));eyT.append(np.array(tr)+base);base+=n0
idx.append(np.concatenate(eyT)); ls=[]
from sculpt import spline
for S,g in (('left',1),('right',-1)):
    c=CC[S]; dA=dict(up=BK[S+'_up'],lo=BK[S+'_lo'])
    shapes=[0*S1,S1,.5*S1+D2,SQ]
    for arc,m,ln,upd in ((dA['up'],70,.0092,1),(dA['lo'],34,.0050,-1)):
        P=v0[arc]; t=np.r_[0,np.cumsum(np.linalg.norm(np.diff(P,axis=0),axis=1))]; t/=t[-1]
        for k in range(m):
            s=np.clip((k+.5)/m+rng.normal()*.004,.03,.985); s=.07+.915*s; i=min(len(t)-2,np.searchsorted(t,s)-1); f=(s-t[i])/(t[i+1]-t[i]); own=arc[i],arc[i+1]; lk=ln*(.55+.55*np.sin(np.pi*min(1,s*.62+.20)))*rng.uniform(.80,1.08); jx,jy=rng.normal()*.07,rng.normal()*.06; sgm=3 if upd>0 else 2; res=[]
            for q3,sh in enumerate(shapes):
                X=v0+0; root=(v0[own[0]]+sh[own[0]])*(1-f)+(v0[own[1]]+sh[own[1]])*f; out=root-c; out/=np.linalg.norm(out); el=np.arcsin(out[1]); tilt=(1.05 if upd>0 else -.55)
                if upd>0: tilt=np.interp(el,[-.45,.0,.35],[-.35,.45,1.05])   # a lowered lid carries its lashes down
                fw=np.array([out[0]*.75+g*(-.30+1.05*s)*.45+jx,0,out[2]]); fw/=np.linalg.norm(fw); el0=el*.35-.10 if upd>0 else -.45
                e0=el0+jy; up1=np.array([0,1.,0]); d0=fw*np.cos(e0)+up1*np.sin(e0); d1=fw*np.cos(e0+tilt)+up1*np.sin(e0+tilt); pts=[root+out*.0001]
                for q_ in range(sgm): z_=(q_+.5)/sgm; dd_=d0*(1-z_)+d1*z_; pts.append(pts[-1]+lk/sgm*dd_/np.linalg.norm(dd_))
                pts=np.array(pts); side=np.cross(d0,up1); side/=np.linalg.norm(side)+1e-9; wd=np.linspace(1,.12,sgm+1)*(.00012 if upd>0 else .00009); res.append(np.concatenate([[pt-side*w_,pt+side*w_] for pt,w_ in zip(pts,wd)]))
            pv=res[0]; n0=len(pv); tr=[]
            for q_ in range(sgm): tr+=[(2*q_,2*q_+1,2*q_+2),(2*q_+1,2*q_+3,2*q_+2)] if q_<sgm-1 else [(2*q_,2*q_+1,2*q_+2)]
            f1=res[1]-pv; ld.append(np.stack([f1,res[2]-pv-.5*f1,res[3]-pv])); out=pv[0]-c
            pos.append(pv);nor.append(np.tile(out/np.linalg.norm(out),(n0,1)));tex.append(np.array([[z_/sgm*65535,s*65535] for z_ in range(sgm+1) for _ in (0,1)]));part.append(np.full(n0,2));ly.append(np.zeros(n0,int));wg.append(np.tile(one88(hj),(n0,1)));dl.append(np.repeat((deltas[:,own[0]]*(1-f)+deltas[:,own[1]]*f)[:,None],n0,1)); ls.append(np.array(tr)+base); base+=n0
idx.append(np.concatenate(ls)); dk=[]
# the tear line: a wet strip from the lid edge onto the ball
wt_=[]
for S in ('left','right'):
    c=CC[S]
    for arc in (BK[S+'_up'],BK[S+'_lo']):
        def strip(sh):
            r_=v0[arc]+sh[arc]; mid=(v0+sh)[np.r_[BK[S+'_up'],BK[S+'_lo']]].mean(0); d_=mid-r_; d_/=np.linalg.norm(d_,axis=1,keepdims=True); a_=r_-d_*.0002; q_=r_+d_*.00055-c; x_=q_/np.linalg.norm(q_,axis=1,keepdims=True); xo=(x_@OC); rr_=np.where(xo**2-OC@OC+RC**2>0,np.maximum(RS,xo+np.sqrt(np.maximum(0,xo**2-OC@OC+RC**2))),RS); q_=c+x_*(rr_+.00006)[:,None]; m_=(a_+q_)/2; mm=m_-c; m_=m_-mm/np.linalg.norm(mm,axis=1,keepdims=True)*.00012; return np.concatenate([a_,m_,q_])
        s0,s1,s2,s3=[strip(k_) for k_ in (0*S1,S1,.5*S1+D2,SQ)]; k=len(arc); r=np.arange(k-1); f=np.concatenate([np.r_[np.c_[r+o_,r+o_+1,r+o_+k],np.c_[r+o_+1,r+o_+1+k,r+o_+k]] for o_ in (0,k)]); n0=3*k; nn=s0-c; nn/=np.linalg.norm(nn,axis=1,keepdims=True); nn[:k]*=.5; nn[:k]+=(v0[np.r_[BK[S+'_up'],BK[S+'_lo']]].mean(0)-s0[:k])*60; nn/=np.linalg.norm(nn,axis=1,keepdims=True)
        pos.append(s0);nor.append(nn);tex.append(np.c_[np.repeat([0,32767,65535],k),np.tile(np.linspace(0,65535,k),3)]);part.append(np.full(n0,4));ly.append(np.zeros(n0,int));wg.append(np.tile(one88(hj),(n0,1)));dl.append(np.tile(deltas[:,arc],(1,3,1)));ld.append(np.stack([s1-s0,s2-s0-.5*(s1-s0),s3-s0]));wt_.append(f+base);base+=n0
for o in dark:
    p=v0[o]; c_=p.mean(0); inn=np.array([0,.0015,-.0045]) if len(o)<40 else np.array([0,0,-.003]); pv=np.r_[p,(p*.5+c_*.5+inn)[:],[c_+inn*1.3]]; k=len(o); r=np.arange(k); s=np.roll(r,-1); f=np.r_[np.c_[r,s,r+k],np.c_[s,s+k,r+k],np.c_[r+k,s+k,np.full(k,2*k)]]
    pos.append(pv);nor.append(np.tile([0,0,1.],(len(pv),1)));tex.append(np.zeros((len(pv),2)));part.append(np.full(len(pv),3));ly.append(np.zeros(len(pv),int));wg.append(np.r_[W88[o],W88[o],W88[o[:1]]]);d_=deltas[:,o]; dl.append(np.concatenate([d_,d_,d_.mean(1,keepdims=True)],1)); ld.append(np.zeros((3,len(pv),3))); dk.append(f+base); base+=len(pv)
idx.append(np.concatenate(dk)); idx.append(np.concatenate(wt_)); cnt=[len(i) for i in idx]
pos,nor,tex,part,ly,wg=[np.concatenate(a) for a in (pos,nor,tex,part,ly,wg)]; dl=np.concatenate(dl,1); ld=np.concatenate(ld,1); I=np.concatenate(idx); print('verts',len(pos),'tris',cnt,'dressed total',cnt[0]+cnt[1]+sum(cnt[3:]))
t4=np.argsort(-wg,1)[:,:4]; w4=np.take_along_axis(wg,t4,1); print('weight lost by keeping four %.4f'%(1-w4.sum(1)).max()); w4/=w4.sum(1,keepdims=True); w8=np.round(w4*255).astype(int); w8[:,0]+=255-w8.sum(1)
sc=np.abs(dl).max((1,2))/127; dl8=np.round(dl/sc[:,None,None]).astype(np.int8)
G,p,root=bindpose(J)
# children for the twist axis
ch=[-1]*64
for i in range(63,0,-1): ch[b.par[i]]=i
ch=[min([c for c in range(64) if b.par[c]==i],default=-1) for i in range(64)]
arr={}; 
def put(n,a,t): arr[n]=np.ascontiguousarray(np.asarray(a).astype(t))
put('position',np.round(pos*16000),'<i2');put('normal',np.round(nor*127),'i1');put('uv',np.clip(tex,0,65535),'<u2');put('part',part*4+ly,'u1');put('bone',t4,'u1');put('weight',w8,'u1');put('index',I,'<u2');put('morph',dl8,'i1');put('lid',np.round(ld*2e6),'<i2');print('lid reach mm',(np.abs(ld).max((1,2))*1e3).round(1),'moving vertices',int((np.abs(ld).max((0,2))>2e-5).sum())); put('J',J,'<f4');put('G',G,'<f4');put('p',p,'<f4');put('used',np.r_[src],'<u4')
put('chest',np.round(more(np.load('out/chest.npz')['d'])[src]*5e5),'<i2')
SY=np.load('out/tailor-form.npz')['v']-v0-np.load('out/chest.npz')['d']; SY[(v0[:,1]<.9)|(v0[:,1]>1.52)]=0; put('stays',np.round(more(SY)[src]*5e5),'<i2') # what the dress is laced to
ear_=np.clip(more(np.asarray(b.g['ears'],float))[src],0,1); ear_=np.r_[ear_,np.zeros(len(pos)-len(ear_))]; put('ear',np.round(ear_*255),'u1'); print('ear verts',int((ear_>.5).sum()),'span',(pos[ear_>.5].min(0)*1e3).round(1),(pos[ear_>.5].max(0)*1e3).round(1))
ims={}
def img(n,chs,q=None):
    a=np.stack([np.concatenate([M_[l] for l in range(3)],0) for M_ in chs],-1); a=np.clip(np.round(a),0,255).astype('u1'); f=io.BytesIO(); im=Image.fromarray(a); im.save(f,'WEBP',lossless=q is None,quality=q or 80,method=4); arr['image '+n]=np.frombuffer(f.getvalue(),'u1'); ims[n]=im.size; print(n,im.size,len(f.getvalue())//1024,'KB')
Z=[np.load(f'out/map-{l}.npz') for l in range(3)]; ch_=lambda k,a,s:[(z[k]*s+a) for z in Z]; zero=[z['a0']*0 for z in Z]
hs=[np.round((z['sc']+.008)/.016*65535) for z in Z]
img('light',[ch_('a0',0,255),ch_('a1',0,255),[np.sqrt(np.clip(z['th']/.030,0,1))*255 for z in Z]],92); img('form',[ch_('cur',76.5,255/500),ch_('lip',0,255),ch_('nail',0,255)],92); img('oil',[ch_('seb',0,255),ch_('sun',0,255),ch_('thick',0,255)],90); img('tone',[ch_('mel',0,127.5),ch_('blood',0,100),ch_('scalp',0,255)],93); img('hue',[ch_('dark',0,255),ch_('blush',0,255),ch_('vein',0,255)],90); img('sculpt',[[np.floor(h_/256) for h_ in hs],[h_%256 for h_ in hs],zero])
img('fine',[[(z['wr']+.0005)/.001*255 for z in Z],ch_('brow',0,255),[z['wr']*0 for z in Z]],95)
head=dict(names=names,scale=sc.tolist(),counts=cnt,groups=['head','arms','body','eyes','lashes','dark','tears'],par=b.par.tolist(),g2=g2.tolist(),joints=list(map(str,b.names)),child=ch,dj=dj.tolist(),dd=dd.tolist(),df=dfr.tolist(),height=float(np.ptp(v0[:,1])),images={k:list(s) for k,s in ims.items()},skins=int(len(src)),nails=FT['frames'].round(5).tolist(),eye=dict(centre=[CC['left'].tolist(),CC['right'].tolist()],ball=RS,cornea=RC,offset=OC.tolist(),shift=np.array(shift).transpose(1,0,2).round(6).tolist()),arrays={})
at=0; blob=[]
for n,a in arr.items(): pad=(-at)%4; blob.append(b'\0'*pad); at+=pad; head['arrays'][n]=[a.dtype.str.strip('<|=').replace('>',''),at,int(a.size)]; blob.append(a.tobytes()); at+=a.nbytes
j=json.dumps(head).encode(); j+=b' '*((-4-len(j))%4); raw=struct.pack('<I',len(j))+j+b''.join(blob); z=gzip.compress(raw,9); open(OUT+'body.gz','wb').write(z); print('body.gz %.2f MB'%(len(z)/1e6))
