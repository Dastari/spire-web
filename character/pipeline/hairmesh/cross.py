from check import *
import json
def crosses(m):
 # Explicit edge-triangle interior crossings. Use the accelerator with local
 # coordinates to minimize precision loss on the narrow grooves.
 m=m.copy();m.vertices-=[0,1630,0]
 a,b=m.vertices[m.edges_unique].transpose(1,0,2)
 t=b-a
 good=norm(t).ravel()>.02
 a=a[good];t=t[good]
 ri=RayMeshIntersector(m)
 hit,idx,face=ri.intersects_location(a+.002*unit(t),unit(t),multiple_hits=False)
 d=norm(hit-a[idx]).ravel();keep=(d>.004)&(d<norm(t[idx]).ravel()-.004)
 idx=idx[keep]; face=face[keep]
 # Only hits where the edge endpoints straddle the triangle plane
 n=m.face_normals[face]
 val=((a[idx]-m.triangles[face,0])*n).sum(1)
 val2=val+(t[idx]*n).sum(1)
 valid=(val*val2<0)&(np.minimum(abs(val),abs(val2))>1e-5)
 print('crossing edges',sum(valid), (a[idx[valid]][:15]+[0,1630,0]).round(2))
if __name__=='__main__':
 for name in ('hair-solid','lowres'):
  m=trimesh.load('out/'+name+'.obj',process=False);m.vertices*=1000
  print(name,m.is_volume,m.euler_number,m.body_count,m.area_faces.min())
  crosses(m)
 ri=RayMeshIntersector(h)
 for l in json.load(open('out/tendrils.json')):
  p=np.array(l['points'])*1000
  i=np.where(ri.contains_points(p))[0]
  if len(i[i>0]):print(l['name'],i,p[i].round(1))
