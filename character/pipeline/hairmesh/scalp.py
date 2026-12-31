from info import *
from scipy.ndimage import map_coordinates, gaussian_filter, distance_transform_edt
from scipy.interpolate import CubicSpline
from pathlib import Path
from numba import njit,prange
import cv2
cv2.setNumThreads(1)
A=240 # angular sample rate per radian
# Spherical coordinates about a point near the center of the skull.
def angles(p):
 x,y,z=(np.array(p)-C).T
 return np.c_[np.arctan2(x,z),np.arctan2(y,np.hypot(x,z))]
def table():
 path=Path('work/skull.npy')
 if not path.exists():
  from trimesh.ray.ray_pyembree import RayMeshIntersector
  ri=RayMeshIntersector(h)
  u,b=np.mgrid[-np.pi:np.pi+.01:1/A,-1.15:np.pi/2+.01:1/A]
  d=np.stack([np.sin(u)*np.cos(b),np.sin(b),np.cos(u)*np.cos(b)],2).reshape(-1,3)
  radius=np.zeros(len(d))
  for i in range(0,len(d),50000):
   sub=d[i:i+50000]; q,idx,_=ri.intersects_location(np.tile(C,(len(sub),1)),sub,multiple_hits=False)
   radius[i+idx]=norm(q-C)[:,0]
  r=radius.reshape(u.shape)
  print('ray misses',(r==0).sum())
  np.save(path,gaussian_filter(r,1.5))
 return np.load(path)
R=table()
def lookup(p,grid=R):
 return map_coordinates(grid,((angles(p)+[np.pi,1.15])*A).T,order=1,mode='nearest')
def skin(p):
 return C+unit(p-C)*lookup(p)[:,None]
# drawn on skin. Match peak, arched right forehead, temple point and nape.
def boundary():
 line=np.array([[7,1685,125],[3,1688,123],[-8,1690,121],[-21,1688,120],[-30,1683,120],[-36,1672,119],[-41,1666,116],[-49,1659,109],[-55,1653,101],[-61,1646,91],[-64,1636,78],[-68,1620,62],[-70,1609,52],[-71,1624,45],[-73,1631,34],[-73,1634,13],[-73,1632,-3],[-71,1619,-12],[-66,1596,-18],[-57,1575,-23],[-44,1559,-36],[-28,1550,-40],[0,1545,-37]])
 left=line[4:-1][::-1]*[-1,1,1]
 L=np.vstack([line,left,[20,1690,118],[14,1689,121],line[0]])
 t=np.r_[0,norm(np.diff(L,axis=0)).ravel().cumsum()]
 pts=CubicSpline(t,L,bc_type='periodic')(np.linspace(0,t[-1],1800))
 a=angles(pts); a[:,0]=np.unwrap(a[:,0]); m=np.zeros(R.shape,np.uint8)
 for shift in [0,2*np.pi]:
  p=(a+[np.pi+shift,1.15])*A
  cv2.fillPoly(m,[np.rint(np.vstack([p,[p[-1,0],800],[p[0,0],800]])[:,::-1]).astype('i4')],1)
 return gaussian_filter((distance_transform_edt(m)-distance_transform_edt(1-m))*(90/A),2)
@njit(parallel=True,cache=True)
def field(shape,lo,step,R,B,vol):
 F=np.empty(shape,np.float32);S=np.empty(shape,np.float32)
 for i in prange(shape[0]):
  x=lo[0]+i*step
  for k in range(shape[2]):
   z=lo[2]-30+k*step; a=(np.arctan2(x,z)+np.pi)*A; ii=int(a); u=a-ii; rho=np.hypot(x,z)
   for j in range(shape[1]):
    y=lo[1]-1630+j*step; b=(np.arctan2(y,rho)+1.15)*A
    if b<0: S[i,j,k]=9; F[i,j,k]=-20;continue
    jj=int(b);v=b-jj
    r=(R[ii,jj]*(1-u)+R[ii+1,jj]*u)*(1-v)+(R[ii,jj+1]*(1-u)+R[ii+1,jj+1]*u)*v
    l=(B[ii,jj]*(1-u)+B[ii+1,jj]*u)*(1-v)+(B[ii,jj+1]*(1-u)+B[ii+1,jj+1]*u)*v
    dist=np.hypot(y,rho)-r
    # smooth shell, thin feathered edge
    # Over the ears and forehead, a lip can curl away from the head,
    # but only the part inside the traced outline is allowed to enter the skin.
    gap=min(6.,max(0.,(-l-.25)*1.48)) if z>-52 and y>-80 else 0.
    S[i,j,k]=dist+2.1-gap
    F[i,j,k]=min(l+.45,.45+min(9.5*vol,l*.40)-dist)
 return F,S
