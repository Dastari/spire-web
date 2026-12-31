"""The chest of a normal adult figure, as a control over the scanned mean: fullest point level with the middle of the upper arm, round below, a long even slope above. Smooth, no detail. -> out/chest.npz"""
import sys; sys.path.insert(0,'tailor'); from form import *; from scipy import ndimage as nd; from scipy.interpolate import griddata, PchipInterpolator as PI
D=np.load('out/base-surface.npz'); v,N,ft,armw=[D[k] for k in ('v','N','ft','armw')]; used=np.zeros(len(v),bool); used[np.unique(ft)]=1; ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
A=sp.coo_matrix((np.ones(len(ft)*6),(np.r_[ft[:,0],ft[:,1],ft[:,2],ft[:,1],ft[:,2],ft[:,0]],np.r_[ft[:,1],ft[:,2],ft[:,0],ft[:,0],ft[:,1],ft[:,2]])),(len(v),)*2).tocsr(); A.data[:]=1; A=sp.diags(1/np.maximum(1,np.asarray(A.sum(1)).ravel()))@A
CY,CX,REACH=1.291,.077,.050 # fullest point: height, from the middle, how far it stands from the ribs
st=.0025; gx,gy=np.arange(0,.1501,st),np.arange(1.06,1.4701,st); GX,GY=np.meshgrid(gx,gy); s=used&(armw<.7)&(np.abs(v[:,0])<.155)&(v[:,2]>.0)&(N[:,2]>.10)&(v[:,1]>1.03)&(v[:,1]<1.50); H=griddata(np.c_[np.abs(v[s][:,0]),v[s][:,1]],v[s][:,2],(GX,GY),method='linear'); H=np.where(np.isfinite(H),H,griddata(np.c_[np.abs(v[s][:,0]),v[s][:,1]],v[s][:,2],(GX,GY),method='nearest')); H=nd.gaussian_filter(H,1.2,mode='nearest')
# the ribs beneath: from the belly to below the collar bones, without what lies on them
lo,hi=np.searchsorted(gy,1.135),np.searchsorted(gy,1.385); a0=nd.gaussian_filter1d(H[lo],4,mode='nearest'); a1=nd.gaussian_filter1d(H[hi],4,mode='nearest'); sl0,sl1=-.02,(H[hi+8]-H[hi-0])/(8*st); sl1=nd.gaussian_filter1d(sl1,6,mode='nearest'); L=gy[hi]-gy[lo]; t=np.clip((gy-gy[lo])/L,0,1)[:,None]; wall=(2*t**3-3*t**2+1)*a0+(t**3-2*t**2+t)*L*sl0+(-2*t**3+3*t**2)*a1+(t**3-t**2)*L*sl1; wall=np.where((gy<gy[lo])[:,None]|(gy>gy[hi])[:,None],H,wall); wall=nd.gaussian_filter(wall,(4,3),mode='nearest')
dy=GY-CY; dx=GX-CX-.10*np.clip(-dy,0,1)*0; ry=np.where(dy>0,.108,.050); rx=np.where(dx>0,.060,.064); r=np.hypot(dx/rx,dy/ry); up=ss(-.3,.6,dy/np.maximum(1e-6,np.hypot(dx,dy)+1e-6)); f=(1-up)*np.clip(1-r**2,0,1)**.58+up*np.clip(1-r**1.6,0,1)**1.45; rel=REACH*f; rel=np.maximum(rel,0); rel=nd.gaussian_filter(rel,(.0048/st,.0048/st),mode='nearest'); rel*=REACH*.97/rel.max()
new=wall+rel; mid=.010*np.exp(-(GX/.030)**2)*np.exp(-((GY-1.27)/.07)**2); new=np.maximum(new,wall+mid*0); fade=ss(1.105,1.150,GY)*(1-ss(1.395,1.450,GY)); new=H+(new-H)*fade
look=lambda M,x,y:nd.map_coordinates(M,((y-gy[0])/st,np.abs(x)/st),order=1,mode='nearest')
# skin goes up with what lies beneath it
m=used&(armw<.8)&(v[:,1]>1.08)&(v[:,1]<1.47)&(v[:,2]>-.01); x,y,z=v.T; side=1-ss(.112,.146,np.abs(x)); front=ss(.0,.045,z)*(1-ss(.45,.75,armw)); lift=.044*np.exp(-.5*((y-1.222)/np.where(y>1.222,.088,.040))**2)*front*side*(1-.55*np.exp(-(x/.035)**2)); q=v.copy(); q[:,1]+=lift
want=look(new,x,q[:,1]); was=look(H,x,y); d=np.zeros_like(v); w=front*side*m; d[:,1]=lift*m; d[:,2]=(want-was)*w
ap=look(rel,x,q[:,1])/REACH; d[:,0]=np.sign(x)*.009*ap*ss(.080,.120,np.abs(x))*w
for i in range(5): d=.4*d+.6*(A@d)
d[~used]=0; p=v+d
for i in range(10): p=p+(.5*(A@p-p))*np.clip(4*w*(ap>.02)+0,0,1)[:,None]*(.75)
d=p-v; d[np.linalg.norm(d,axis=1)<2e-5]=0; np.savez('out/chest.npz',d=d)
def at(p,y,xx): s=used&(armw<.3)&(np.abs(p[:,1]-y)<.007)&(np.abs(np.abs(p[:,0])-xx)<.009)&(p[:,2]>0); return p[s][:,2].max() if s.any() else np.nan
notch=v[used&(np.abs(v[:,0])<.008)&(np.abs(v[:,1]-1.4665)<.006)]; notch=notch[notch[:,2].argmax()]
for n,p in (('before',v),('after',v+d)):
    s=np.flatnonzero(used&(armw<.3)&(p[:,1]>1.15)&(p[:,1]<1.36)&(p[:,0]>.03)&(p[:,0]<.12)); k=s[p[s,2].argmax()]; b_=p[used&(np.abs(p[:,0])<.008)&(np.abs(p[:,1]-p[k,1])<.012)][:,2].max(); arc=0; P=[notch+(p[k]-notch)*t for t in np.linspace(0,1,30)]
    tr=cKDTree(p[used]); Q=np.array([p[used][tr.query(q_)[1]] for q_ in P]); Q=nd.gaussian_filter1d(Q,1.5,axis=0,mode='nearest'); arc=np.linalg.norm(np.diff(Q,axis=0),axis=1).sum(); print(n,'fullest at',p[k].round(3),'notch to it %.0f mm'%(1e3*arc),'down the way notch-navel %.0f%%'%(100*(notch[1]-p[k,1])/(notch[1]-1.06)),'beyond the breastbone %.0f mm'%(1e3*(p[k,2]-b_)),'widest shift %.0f mm'%(1e3*np.linalg.norm(p-v,axis=1).max()))
