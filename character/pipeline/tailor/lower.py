"""Skirts, apron, tails of the bands as nets for the live cloth; boots; shears, ring and linen. -> out/tailor-nets.npz, out/tailor-lower.npz"""
import sys; sys.path.insert(0,'tailor'); from form import *; import trimesh; from scipy.interpolate import PchipInterpolator as PI
Z=np.load('out/tailor-form.npz'); v,N=Z['v'],Z['N']; D=np.load('out/base-surface.npz'); ft=D['ft']; armw=D['armw']; J=D['J']; from gnm import *; b=Gnm('gnm_body'); ix=b.names.index
P0=np.array([0,0,.018]) # the upright line the skirts hang round
def girth(y,n=64):
    s=(np.abs(v[:,1]-y)<.012)&(armw<.2)&np.isin(np.arange(len(v)),np.unique(ft)); q=v[s]-P0; th=np.arctan2(q[:,0],q[:,2])%(2*np.pi); k=(th/(2*np.pi)*n).round().astype(int)%n; o=np.zeros(n); np.maximum.at(o,k,np.hypot(q[:,0],q[:,2])); i=np.flatnonzero(o); o=np.interp(np.arange(n),np.r_[i-n,i,i+n],np.tile(o[i],3)); return nd.gaussian_filter1d(o,2.2,mode='wrap')
from scipy import ndimage as nd
TOP=1.158; YS=np.linspace(.70,TOP,14); G=np.array([girth(y) for y in YS]); G=nd.gaussian_filter1d(G,1.,axis=0)
def shape(a,y,off,hem,rx,rz,cz):
    """distance from the line at angle a and height y"""
    ell=1/np.sqrt((np.sin(a)/rx)**2+((np.cos(a))/np.where(np.cos(a)>0,rz*.76,rz*1.14))**2); k=(np.asarray(a)/(2*np.pi)*64)%64; i=np.floor(k).astype(int); f=k-i; gy=np.clip((np.asarray(y)-YS[0])/(YS[-1]-YS[0])*13,0,13); j=np.minimum(gy.astype(int),12); h=gy-j
    g=lambda jj:(G[jj,i%64]*(1-f)+G[jj,(i+1)%64]*f); body=g(j)*(1-h)+g(j+1)*h; top=G[-1,i%64]*(1-f)+G[-1,(i+1)%64]*f; t=np.clip((TOP-y)/(TOP-hem),0,1.1); cone=top+(ell-top)*(1-(1-np.minimum(t,1))**1.18)**.74; w=np.clip((y-.62)/.2,0,1); need=body+.010
    m=.5*(cone+need*w+np.sqrt((cone-need*w)**2+.012**2)); return np.where(t<=0,top,m)+off*np.clip((t-.006)*8,0,1)+.0030+.0045*np.exp(-((y-1.150)/.018)**2)
nets={}
HEM=.030; SH=dict(hem=HEM,rx=.360,rz=.318,cz=0)
def pt(a,y,off): r=shape(a,y,off,**SH); return np.stack([np.sin(a)*r,np.broadcast_to(y,np.shape(r)),np.cos(a)*r],-1)+P0
def skirt(name,hem,off,cols,rows,wide,lay,sink,part=0.):
    """a full skirt; part: how far (radians) it is left open to either side of the front"""
    a=np.arange(cols)*2*np.pi/cols if not part else np.linspace(part,2*np.pi-part,cols); t=np.linspace(0,1,rows); X=np.zeros((rows,cols,3))
    for i,q in enumerate(t):
        if part: p_=.62+(part-.62)*q**.8; a=np.linspace(p_,2*np.pi-p_,cols)
        y=TOP+(hem-TOP)*q; yy=y+sink*np.cos(a)*q; X[i]=pt(a,yy,off)
    nets[name]=dict(x=X,closed=int(not part),layer=lay,part=part,wide=np.linspace(.92,wide,rows),long=np.r_[0,np.cumsum(np.linalg.norm(np.diff(X,axis=0),axis=2).mean(1))])
skirt('under',.108,-.004,64,15,3.2,0,.040); skirt('skirt',.040,.006,58,15,3.0,1,.012,1.02)
def sheet_(name,left,right,ys,cols,rows,off,lay,round_=0.):
    """hangs in front: left and right edge as sideways distance at heights"""
    q=np.linspace(0,1,rows); y=np.interp(q,[0,1],[ys[0],ys[-1]]); Y=np.array(ys[::-1]); L=PI(Y,left[::-1])(y); R=PI(Y,right[::-1])(y); u=np.linspace(0,1,cols); X=np.zeros((rows,cols,3)); uv=np.zeros((rows,cols,2))
    for i in range(rows):
        x=L[i]+(R[i]-L[i])*u; yy=np.full(cols,y[i]); lift=round_*np.clip((np.abs(2*u-1)-.55)/.45,0,1)**2.6*(q[i]**6); yy=yy+lift; a=np.arcsin(np.clip(x/.36,-.95,.95))
        for k in range(12): r=shape(a%(2*np.pi),yy,off,**SH); a=np.arcsin(np.clip(x/r,-.98,.98))
        X[i]=pt(a%(2*np.pi),yy,off); uv[i]=np.c_[x-(L[i]+R[i])/2,TOP-yy]
    nets[name]=dict(x=X,closed=0,layer=lay,uv=uv,round=round_)
sheet_('apron',[-.100,-.150,-.185,-.200],[.100,.150,.185,.200],[TOP,.85,.45,.240],15,16,.0115,2,.015)
sheet_('flap',[-.098,-.140,-.168,-.176],[.098,.140,.168,.176],[TOP,.85,.50,.365],15,14,.0155,3,.055)
sheet_('tail_left',[.040,.050,.070,.082],[.102,.130,.178,.212],[TOP,.85,.45,.180],7,20,.0205,4); sheet_('tail_right',[-.102,-.130,-.178,-.212],[-.040,-.050,-.070,-.082],[TOP,.85,.45,.180],7,20,.0205,4)
np.savez('out/tailor-nets.npz',**{f'{n}|{k}':np.asarray(a) for n,p in nets.items() for k,a in p.items()}); print({n:p['x'].shape for n,p in nets.items()},'points',sum(p['x'].shape[0]*p['x'].shape[1] for p in nets.values()))
