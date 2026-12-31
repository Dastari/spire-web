"""Where the brows of the original picture lie on her face, in rest space."""
import sys,json; import numpy as np, cv2, trimesh
from PIL import Image; from scipy import ndimage as nd
im=np.asarray(Image.open('hairmesh/in/concept-original.png').convert('RGB')).astype(np.float32)/255; lin=np.where(im<=.04045,im/12.92,((im+.055)/1.055)**2.4)
c=json.load(open('hairmesh/in/concept-camera.json')); print(list(c.keys()))
R=np.array([[.87425,.18420,.44917],[.06889,-.96293,.26081],[.48056,-.19707,-.85453]]); t=np.array([-.35053,.68086,2.68161]); f=1698.65; K0=np.array([512,768.])
D=np.load('out/hi.npz'); V,F=D['HV'],D['F']; pj=lambda p:(lambda q:q[:,:2]/q[:,2:]*f+K0)(p@R.T+t)
J=np.load('out/base-surface.npz')['J']; sys.path.insert(0,'scripts')
m=(V[:,1]>1.60)&(V[:,1]<1.70)&(V[:,2]>.05); print('face pts',m.sum(),'px box',pj(V[m]).min(0),pj(V[m]).max(0))
x0,y0,x1,y1=470,98,565,150; k=12; crop=cv2.resize((im[y0:y1,x0:x1]*255).astype('u1'),None,fx=k,fy=k,interpolation=cv2.INTER_CUBIC)
g=cv2.resize(lin[y0:y1,x0:x1].mean(-1),None,fx=k,fy=k,interpolation=cv2.INTER_CUBIC)
tr=trimesh.Trimesh(V,F[(V[F][:,:,1].min(1)>1.58)&(V[F][:,:,1].max(1)<1.72)],process=False)
from trimesh.ray.ray_pyembree import RayMeshIntersector as RM
yy,xx=np.mgrid[0:g.shape[0],0:g.shape[1]]; px=np.c_[(xx.ravel()+.5)/k+x0,(yy.ravel()+.5)/k+y0]; d=np.c_[(px-K0)/f,np.ones(len(px))]@R; d/=np.linalg.norm(d,axis=1,keepdims=True); eye=-R.T@t
r=RM(tr); 
from embreex import rtcore_scene as rs; from embreex.mesh_construction import TriangleMesh
s=rs.EmbreeScene(); TriangleMesh(s,V[F].astype(np.float32)); dist=s.run(np.repeat(eye[None],len(d),0).astype(np.float32),d.astype(np.float32),query='DISTANCE'); P=eye+d*dist[:,None]; P[dist>9]=np.nan
np.savez('out/browcrop.npz',g=g,P=P.reshape(*g.shape,3)); 
# rest-space grid lines over the crop: every 10 mm in x, 5 mm in y
o=crop.copy(); PX=P.reshape(*g.shape,3)
for a,st,col in ((0,.01,(255,220,0)),(1,.005,(0,220,255))):
    q=np.floor(PX[...,a]/st); e=(q!=np.roll(q,1,axis=1-a if a else 1))|(q!=np.roll(q,1,axis=0)); e&=np.isfinite(PX[...,0]); o[e]=(.6*o[e]+.4*np.array(col)).astype('u1')
print('eye centres',J[[i for i in range(len(J)) if 1.6<J[i][1]<1.66 and abs(J[i][0])>.02 and J[i][2]>.05]])
Image.fromarray(np.vstack([crop,o])).save('out/browcrop.png'); print(crop.shape)
