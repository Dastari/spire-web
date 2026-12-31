"""Eyelids: closed, half closed and squinting shapes, solved in the model's own eye-region space and kept off the eyeball -> out/blink.npz"""
import sys; sys.path.insert(0,'scripts')
from gnm import *; from rast import *
import scipy.sparse as sp; from scipy.sparse.csgraph import connected_components as cc
b=Gnm('gnm_body'); D=np.load('out/base-surface.npz'); v0,N0,ft=D['v'],D['N'],D['ft']; se=b.g['skin_exterior']>.5; nm=[str(x) for x in b.z['expression_names']]
C_={'left':np.array([.0306,1.6274,.1092]),'right':np.array([-.0306,1.6274,.1092])}; RS,RC,OC=.0143,.00725,np.array([0,-.0005,.00865])
q=b.quads[se[b.quads].all(1)]; e=np.sort(np.r_[q[:,[0,1]],q[:,[1,2]],q[:,[2,3]],q[:,[3,0]]],1); u,c=np.unique(e,axis=0,return_counts=True); E=u[c==1]; n_,lb=cc(sp.coo_matrix((np.ones(len(E)),(E[:,0],E[:,1])),(len(v0),len(v0))),directed=False)
def ring(i):
    k=E[lb[E[:,0]]==i]; nx={}
    for a,b_ in k: nx.setdefault(a,[]).append(b_); nx.setdefault(b_,[]).append(a)
    o=[k[0,0]];p=None
    while True:
        w=[t for t in nx[o[-1]] if t!=p][0]; p=o[-1]
        if w==o[0]: return np.array(o)
        o.append(w)
loops=[ring(i) for i in np.unique(lb[E.ravel()])]
A=sp.coo_matrix((np.ones(len(ft)*6),(np.r_[ft[:,0],ft[:,1],ft[:,2],ft[:,1],ft[:,2],ft[:,0]],np.r_[ft[:,1],ft[:,2],ft[:,0],ft[:,0],ft[:,1],ft[:,2]])),(len(v0),)*2).tocsr(); A.data[:]=1; A=sp.diags(1/np.maximum(1,np.asarray(A.sum(1)).ravel()))@A
def clear(p,c,gap):
    """push points out of eyeball and cornea"""
    for o,r in ((c,RS+gap),(c+OC,RC+gap)):
        d=p-o; l=np.linalg.norm(d,axis=1,keepdims=True); m=(l<r)&(d[:,2:3]>0); p=np.where(m,o+d/l*r,p)
    return p
S1=np.zeros_like(v0);SH=np.zeros_like(v0);SQ=np.zeros_like(v0); info={}
for S,g in (('left',1),('right',-1)):
    c=C_[S]; o=[l for l in loops if len(l)==40 and v0[l][:,0].mean()*g>0][0]; p=v0[o]; ci,co=np.argmin(p[:,0]*g),np.argmax(p[:,0]*g); r=np.roll(np.arange(40),-ci); k=int(np.where(r==co)[0][0]); a1=r[:k+1]; a2=np.r_[r[k:],r[0]][::-1]; up,lo=(a1,a2) if p[a1,1].mean()>p[a2,1].mean() else (a2,a1); info[S+'_up']=o[up];info[S+'_lo']=o[lo]
    arc=lambda P:np.r_[0,np.cumsum(np.linalg.norm(np.diff(P,axis=0),axis=1))]/np.linalg.norm(np.diff(P,axis=0),axis=1).sum(); U,L=v0[o[up]],v0[o[lo]]; su,sl=arc(U),arc(L); at=lambda s,P,sp_:np.stack([np.interp(s,sp_,P[:,i]) for i in range(3)],1)
    B=b.E[[i for i,n in enumerate(nm) if n.startswith(S+'_eye_region')]].astype(np.float64); B[:,~se]=0
    def onball(P,ref):  # keep each margin point as far from the ball centre as it was
        d=P-c; return c+d/np.linalg.norm(d,axis=1,keepdims=True)*np.maximum(np.linalg.norm(ref-c,axis=1),RS+.0006)[:,None]
    def solve(tu,tl,gap=.00035):
        idx=np.r_[o[up],o[lo][1:-1]]; t=np.r_[tu,tl[1:-1]]-v0[idx]; M=B[:,idx].reshape(len(B),-1).T*1e3; x=np.linalg.solve(M.T@M+.02*np.eye(len(B)),M.T@(t.ravel()*1e3)); d=np.tensordot(x,B,1); res=t-d[idx]
        # what the model leaves over is spread smoothly from the lid edge
        w=np.zeros((len(v0),4)); near=np.flatnonzero(se&(np.linalg.norm(v0-c,axis=1)<.030)); D2=((v0[near][:,None]-v0[idx][None])**2).sum(2); K=np.exp(-D2/(2*.0042**2)); K0=np.exp(-((v0[idx][:,None]-v0[idx][None])**2).sum(2)/(2*.0042**2)); co_=np.linalg.solve(K0+3e-3*np.eye(len(idx)),res); d[near]+=K@co_
        s=v0+d; near=np.flatnonzero(se&(np.linalg.norm(v0-c,axis=1)<.026)&(v0[:,2]>c[2])); 
        for _ in range(4): s[near]=clear(s[near],c,gap)
        s[idx[:len(up)]]=clear(s[idx[:len(up)]],c,gap)
        return s-v0,np.linalg.norm(res,axis=1).mean()*1e3,np.linalg.norm(x)
    open_=at(su,L,sl); hgt=(U-open_)[:,1:2]; meet=open_+np.array([0,1,0])*np.clip(hgt,0,None)*.10
    low=at(sl,meet,su); sq=L+np.array([0,1,0])*np.interp(sl,su,hgt[:,0])[:,None]*.26
    full,r1,n1=solve(onball(meet+[0,.00005,.0002],U),onball(low,L)); mid=onball(U*.5+meet*.5,U); mid+=0
    half,r2,n2=solve(mid,onball(L*.5+low*.5,L)); squ,r3,n3=solve(U-np.array([0,1,0])*np.clip(hgt,0,None)*.10,onball(sq,L))
    side=(np.clip(v0[:,0]*g/.004,0,1))[:,None]; S1+=full*side; SH+=half*side; SQ+=squ*side; s=v0+full; gapv=np.linalg.norm(s[o[up]]-at(su,s[o[lo]],sl),axis=1)*1e3; print(S,'left over mm %.2f %.2f %.2f'%(r1,r2,r3),'size',round(n1,1),round(n2,1),'opening mm %.1f'%(hgt.max()*1e3),'gap when shut mm mean %.2f max %.2f'%(gapv.mean(),gapv.max()))
D2=SH-.5*S1; np.savez('out/blink.npz',S1=S1,D2=D2,SQ=SQ,C=np.array([C_['left'],C_['right']]),RS=RS,RC=RC,OC=OC,**info)
def ball(c):
    t=np.linspace(0,np.pi*.5,40);a=np.linspace(0,2*np.pi,61); d=np.stack([np.outer(np.sin(t),np.cos(a)),np.outer(np.sin(t),np.sin(a)),np.outer(np.cos(t),np.ones(61))],-1).reshape(-1,3); x=(d@OC); r=np.where(True,np.maximum(RS,x+np.sqrt(np.maximum(0,x*x-OC@OC+RC*RC))),0); p=c+d*r[:,None]; i=np.arange(39*61).reshape(39,61)[:,:-1].ravel(); return p,np.r_[np.c_[i,i+61,i+1],np.c_[i+1,i+61,i+62]]
ims=[]
f=ft[(np.linalg.norm(v0[ft].mean(1)-[0,1.62,.12],axis=1)<.075)]
for t,sq in ((0,0),(.5,0),(1,0),(0,1)):
    x=v0+t*S1+4*t*(1-t)*D2+sq*SQ; P=[x];Fs=[f];col=[np.tile([.8,.62,.52],(len(x),1))]; n=len(x)
    for c in C_.values(): p,ff=ball(c); P.append(p);Fs.append(ff+n);n+=len(p);col.append(np.tile([.85,.85,.82],(len(p),1)))
    ims.append(np.concatenate([view(np.concatenate(P),np.concatenate(Fs),y,np.array([.0,1.625,.12]),.11,560,300,col=np.concatenate(col)) for y in (0,-45)],1))
save('out/blink.png',np.concatenate(ims,0))
