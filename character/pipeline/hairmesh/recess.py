"""Let the visible strands sit above the game layer while preserving the scalp contact."""
from scalp import *
from scipy.spatial import cKDTree
def recess(m,depth):
 if not depth:return
 v=m.vertices.copy()
 n=m.vertex_normals
 # Wide local normal average avoids crossing the sides of a narrow groove.
 d,i=cKDTree(v).query(v,38)
 weight=np.exp(-.5*(d/8.)**2)
 avg=(weight[:,:,None]*n[i]).sum(1)/weight.sum(1)[:,None]
 offset=-avg/np.maximum(.71,norm(avg))*depth
 # Protect both the thin edge and all vertices adjacent to skin.
 r=norm(v-C)[:,0]-lookup(v)
 fade=np.clip((r-3)/8,0,1)
 m.vertices+=offset*fade[:,None]
def support(m):
 """Split the long chords that still sag too far under the scalp."""
 from trimesh.ray.ray_pyembree import RayMeshIntersector
 q=h.vertices[(h.vertices[:,1]>1555)&(abs(h.vertices[:,0])<73)]
 q=q[lookup(q,boundary())>5]
 for _ in range(5):
  p,ix,face=RayMeshIntersector(m).intersects_location(q,unit(C-q),multiple_hits=False)
  d=norm(p-q[ix]).ravel()
  if d.max()<=2.996:break
  pairs=set()
  for j in np.unique(face[d>2.996]):
   f=m.faces[j];a=np.argmax(norm(m.vertices[f]-m.vertices[np.roll(f,-1)]))
   pairs.add(tuple(sorted((f[a],f[(a+1)%3]))))
  v=m.vertices.copy();f=m.faces.copy()
  for a,b in sorted(pairs):
   i=len(v);center=.5*(v[a]+v[b]);mid=skin(center[None])[0]-1.85*unit(center-C)
   v=np.vstack([v,mid])
   rows=np.flatnonzero((f==a).any(1)&(f==b).any(1))
   assert len(rows)==2
   other=f[rows].copy();other[other==a]=i
   f[rows]=np.where(f[rows]==b,i,f[rows])
   f=np.vstack([f,other])
  m=trimesh.Trimesh(v,f,process=False)
 return m
