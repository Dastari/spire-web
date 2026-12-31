from check import *
import json
for name in ['hair-solid','lowres']:
 m=trimesh.load('out/'+name+'.obj')
 print(name,m,m.is_volume,m.euler_number,m.body_count,'min area',m.area_faces.min()*1e6)
 print('unique triangles',m.unique_faces().all(),'min edge',m.edges_unique_length.min()*1000)
 m.vertices*=1000;ri=RayMeshIntersector(m)
 H=np.load('../out/her.npz');v=(H['v']+H['rest'])*1000
 g=np.load('../dl/models/gnm_body.npz'); n=list(g['vertex_group_names']);w=g['vertex_groups']
 for nm in ['ears','right_brow_region','left_brow_region','middle_brow_region']:
  p=v[w[n.index(nm)]>.5];a=p[ri.contains_points(p)];print(nm,len(p),len(a),a[:3])
 curves=json.load(open('out/tendrils.json'))
 roots=np.array([l['points'][0] for l in curves])*1000
 print('unattached roots',[l['name'] for l,b in zip(curves,ri.contains_points(roots)) if not b])
