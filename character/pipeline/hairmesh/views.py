from info import *
from numba import njit
from PIL import Image
import cv2
cv2.setNumThreads(1)
@njit(cache=True)
def raster(buf,Z,P,z,N,F,col):
 for i,j,k in F:
  a,b=P[i];c,d=P[j];e,f=P[k];det=(c-a)*(f-b)-(d-b)*(e-a)
  if abs(det)<1.e-10:continue
  for y in range(max(0,int(min(b,d,f))),min(Z.shape[0],int(max(b,d,f))+1)):
   for x in range(max(0,int(min(a,c,e))),min(Z.shape[1],int(max(a,c,e))+1)):
    v=((x-a)*(f-b)-(y-b)*(e-a))/det;w=((y-b)*(c-a)-(x-a)*(d-b))/det;u=1-v-w
    if min(u,v,w)<-1e-7: continue
    dist=z[i]*u+z[j]*v+z[k]*w
    if dist>Z[y,x]: continue
    Z[y,x]=dist
    for l in range(3):buf[y,x,l]=N[i,l]*u+N[j,l]*v+N[k,l]*w
    buf[y,x,3]=col
def shot(meshes,yaw=0,top=0,camview=False,size=520):
 scale=2
 if camview:
  w=235*4; hh=240*4; origin=np.array([355,17]); rot=np.diag([1.,-1.,-1.])@cam.R
 else:
  w=hh=size
  a,b=np.deg2rad([yaw,top])
  rot=np.array([[1,0,0],[0,np.cos(b),-np.sin(b)],[0,np.sin(b),np.cos(b)]])@np.array([[np.cos(a),0,-np.sin(a)],[0,1,0],[np.sin(a),0,np.cos(a)]])
 buf=np.zeros((hh*scale,w*scale,4),np.float32);Z=np.full(buf.shape[:2],1e4,np.float32)
 for mesh,col in meshes:
  v=mesh.vertices;f=mesh.faces
  if camview:
   p,z=cam.project(v*.001);p=(p-origin)*4;z=z*1000
  else:
   p=(v-[0,1620,2])@rot.T;z=1300-p[:,2];p=p[:,:2]*[1,-1]*w/338*1300/z[:,None]+w*.5
  raster(buf,Z,p*scale,z,mesh.vertex_normals@rot.T,f,col)
 Z=Z[::2,::2];buf=buf.reshape(hh,2,w,2,4).mean((1,3));n=buf[:,:,:3];id=buf[:,:,3]
 ao=np.zeros_like(Z)
 for r in [3,7,14,28,49]:
  for a in np.arange(8)*np.pi/4+r:
   dx=int(round(np.sin(a)*r));dy=int(round(np.cos(a)*r))
   dz=Z-np.roll(Z,(-dy,-dx),(0,1));d=r*(.34 if camview else 338/w)
   ao+=np.clip((dz*n[:,:,2]+(dx*n[:,:,0]-dy*n[:,:,1])*d/r)/np.hypot(dz,d)-.04,0,1)*np.maximum(0,1-np.abs(dz)/55)
 ao=np.exp(-ao*.078)
 def dot(x,y,z):return np.maximum(0,n[:,:,0]*x+n[:,:,1]*y+n[:,:,2]*z)
 key=dot(-.52,.66,.54); rim=dot(.78,.4,-.47)
 sh=.23+.72*key+.42*rim+.10*dot(.6,-.5,.6)
 spec=dot(-.30,.38,.875)**22*.17+dot(.77,.38,.51)**28*.16
 colors=np.array([[.038,.045,.06],[.56,.43,.34],[.17,.122,.103],[.112,.071,.047]])
 img=colors[np.rint(id).astype(int)]*sh[...,None]+spec[...,None]*np.where(id>1.5,1,.21)[...,None]
 img*=ao[...,None]
 img[id==0]=colors[0]
 return (np.clip(img,0,1)**.4545*255).astype('u1'),id
def main():
 name=sys.argv[1] if len(sys.argv)>1 else 'hair-solid'
 hair=trimesh.load('out/'+name+'.obj',process=False);hair.vertices*=1000
 meshes=[(h,1),(hair,2)]
 # The OBJ omits the eyes. Restore the same eye interiors used by groomview.
 H=np.load("../out/her.npz"); g=np.load("../dl/models/gnm_body.npz")
 eyes=g["vertex_groups"][list(g["vertex_group_names"]).index("eye_interiors")]>.5;f=g["triangles"];f=f[eyes[f].all(1)]
 meshes.append((trimesh.Trimesh((H["v"]+H["rest"])*1000,f,process=False),1))
 # Back the open nostrils of the supplied head for display.
 plug=trimesh.creation.icosphere(subdivisions=2,radius=1.)
 plug.vertices=plug.vertices*[21.,18.,9.]+[0,1595,118]
 meshes.insert(1,(plug,1))
 import os
 if os.path.exists('out/tendrils.json'):
  import json
  for L in json.load(open('out/tendrils.json')):
   p=np.array(L['points'])*1000;r=np.array(L['radius'])*1000
   d=unit(np.gradient(p,axis=0));u=unit(np.cross(d,[0,0,1]));v=np.cross(d,u)
   a=np.arange(8)*np.pi/4
   q=p[:,None]+(np.cos(a[:,None])*u[:,None]+np.sin(a[:,None])*v[:,None])*r[:,None,None]
   i=np.arange((len(p)-1)*8);j=i+1-8*(i%8==7)
   meshes.append((trimesh.Trimesh(q.reshape(-1,3),np.r_[np.c_[i,j,j+8],np.c_[i,j+8,i+8]],process=False),3))
 pic,id=shot(meshes,camview=True)

 np.save('work/mask.npy',shot(meshes[:4],camview=True)[1])
 ref=np.asarray(Image.open('in/concept-original.png').convert('RGB').crop((355,17,590,257)).resize((940,960),Image.Resampling.LANCZOS))
 blend=np.where((id>1.5)[...,None],pic*.48+np.array([25,62,91])+ref*.38,ref).clip(0,255).astype('uint8')
 Image.fromarray(np.hstack([ref,blend,pic])).save('out/overlay.png')
 tiles=[shot(meshes,y,t)[0] for y,t in [(-42,0),(0,0),(42,0),(0,90),(-90,0),(-143,6),(180,0),(90,0)]]
 Image.fromarray(np.vstack([np.hstack(tiles[:4]),np.hstack(tiles[4:])])).save('out/turn.png')
if __name__=='__main__': main()
