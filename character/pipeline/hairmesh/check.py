from info import *
from scipy.spatial import cKDTree
from trimesh.ray.ray_pyembree import RayMeshIntersector
def outline():
 # hand trace of visible outer boundary from 1024x1536 plate
 pts=np.array([(552,130),(558,119),(558,112),(563,103),(565,96),(563,89),(559,82),(548,75),(547,69),(542,62),(534,55),(527,51),(520,45),(510,40),(501,37),(495,37),(485,39),(476,41),(465,42),(453,45),(445,50),(438,57),(433,65),(423,72),(416,79),(413,86),(413,94),(406,99),(404,104),(396,107),(390,112),(386,119),(386,126),(389,132),(386,138),(383,144),(384,152),(388,159),(394,164),(392,170),(391,178),(394,186),(399,192),(405,197),(412,198),(420,201),(428,203),(434,202)])
 from scipy.ndimage import binary_erosion
 mask=np.load('work/mask.npy')>1.5
 edge=mask&~binary_erosion(mask)
 p=np.array(np.where(edge)).T[:,::-1]/4+[355,17]
 err=cKDTree(p).query(pts)[0]*1.35
 print('contour median/95/max, mm',np.percentile(err,[50,95,100]))
 for xy,e in zip(pts,err):
  if e>5: print(xy,round(e,1))
def test(name):
 m=trimesh.load('out/'+name+'.obj',process=False);m.vertices*=1000
 print(name,m,m.is_watertight,m.is_winding_consistent,m.euler_number,m.body_count,round(m.volume/1e6,3),m.bounds)
 e,c=np.unique(m.edges_sorted,axis=0,return_counts=True)
 if not m.is_watertight: print(m.vertices[e[c!=2,0]][:12])
 ri=RayMeshIntersector(m)
 v=np.asarray(h.vertices);x,y,z=v.T
 facemask=(y>1515)&(y<1651)&(z>90)&(np.abs(x)<56)
 masks={'face':facemask,'ear':(np.abs(x)>73)&(y<1626)&(y>1567)&(z<40)&(z>-13),'neck':(y>1450)&(y<1545)&(z>0)}
 for name,mask in masks.items():
  p=v[mask];inside=ri.contains_points(p)
  print(name,len(p),inside.sum(),p[inside][:3])
 if m.is_watertight:
  from scalp import lookup,boundary
  q=v[(y>1555)&(np.abs(x)<73)]
  q=q[lookup(q,boundary())>5]
  d=unit(C-q)
  a,idx,_=ri.intersects_location(q,d,multiple_hits=False)
  print('scalp',len(q),len(idx),np.percentile(norm(a-q[idx]),[0,1,50,99,100]))
if __name__=='__main__':
 outline()
 for n in ('hair-solid','lowres'):test(n)
