# blue marks in a marked copy of the picture -> concept pixels -> rays -> points on the page's body (rest space, metres)
import numpy as np,json,sys; from PIL import Image; from scipy import ndimage as nd
I=np.asarray(Image.open(sys.argv[1]).convert('RGB')).astype(int)[:667,:667]; m=(I[...,2]>200)&(I[...,0]<90)&(I[...,1]<140); l,n=nd.label(nd.binary_closing(m,iterations=3)); c=json.load(open('hairmesh/in/concept-camera.json')); print({k:np.array(v).shape for k,v in c.items() if isinstance(v,list)}, n)
O=np.asarray(Image.open('hairmesh/in/concept-original.png').convert('RGB')).astype(float)
# where the crop lies in the picture: match by scale search
import cv2
T=I.astype(np.uint8); best=(-1,)
for s in np.arange(120,200,1.):
    t=cv2.resize(T,(int(s),int(s)),interpolation=cv2.INTER_AREA); mm=cv2.resize((~nd.binary_dilation(m,iterations=4)).astype(np.uint8)*255,(int(s),int(s)),interpolation=cv2.INTER_NEAREST); r=cv2.matchTemplate(O[:400,300:700].astype(np.uint8),t,cv2.TM_CCORR_NORMED,mask=mm); _,v,_,p=cv2.minMaxLoc(r)
    if np.isfinite(v) and v>best[0]: best=(v,s,p[0]+300,p[1])
print('crop',best); _,s,x0,y0=best; k=s/667
R=np.array([[.87425,.18420,.44917],[.06889,-.96293,.26081],[.48056,-.19707,-.85453]]);t=np.array([-.35053,.68086,2.68161]); C=-R.T@t
import trimesh; D=np.load('out/base-surface.npz'); mesh=trimesh.Trimesh(D['v'],D['ft'],process=False); ray=trimesh.ray.ray_pyembree.RayMeshIntersector(mesh); out={}
for i in range(1,n+1):
    y,x=np.nonzero(l==i)
    if len(x)<60: continue
    horizontal=np.ptp(x)>np.ptp(y); a,b_=(x,y) if horizontal else (y,x); q=np.linspace(a.min(),a.max(),9); pts=[]
    for u in q: w=np.abs(a-u)<4; pts.append((a[w].mean(),b_[w].mean()))
    pts=np.array(pts); pts=pts if horizontal else pts[:,::-1]; px=pts*k+[x0,y0]; d=np.c_[(px[:,0]-512)/1698.65,(px[:,1]-768)/1698.65,np.ones(len(px))]@R; d/=np.linalg.norm(d,axis=1,keepdims=True); loc,ri,_=ray.intersects_location(np.repeat(C[None],len(d),0),d,multiple_hits=False); P=np.full((len(d),3),np.nan); P[ri]=loc; print(i,'px',px.round(1).tolist()); print('   P',P.round(4).tolist())
