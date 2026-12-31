"""Independent local flow check against surface curvature, insensitive to strand polarity."""
from info import *
from scipy.spatial import cKDTree
def flow():
 m=trimesh.load('out/hair-solid.obj',process=False);m.vertices*=1000
 v=m.vertices.view(np.ndarray);tree=cKDTree(v)
 # In the tangent plane, normal variation is greatest across a ridge.
 # The perpendicular direction estimates the axis of the lock.
 normals=m.vertex_normals
 u=unit(np.cross(normals,[.45,.16,.79]));w=np.cross(normals,u)
 D,I=tree.query(v,16)
 delta=normals[I]-normals[:,None]
 a=(delta*u[:,None]).sum(-1);b=(delta*w[:,None]).sum(-1)
 weight=np.exp(-.5*(D/3.8)**2)*((delta**2).sum(-1)<1.6)
 A=(weight*a*a).sum(1);B=(weight*b*b).sum(1);H=(weight*a*b).sum(1)
 angle=.5*np.arctan2(2*H,A-B)
 purity=np.hypot(A-B,2*H)/(A+B+1.e-12)
 axis=w*np.cos(angle[:,None])-u*np.sin(angle[:,None])
 z=np.load('work/run/strands.npz')
 p=z['xyz'][:,[0,2,1]]*[1000,1000,-1000]
 ok=np.ones(len(p),bool);ok[z['offsets'][1:].astype(int)-1]=False
 p0=p[ok];p1=p[np.flatnonzero(ok)+1]
 d,i=tree.query((p0+p1)*.5)
 t=p1-p0;n=normals[i];tangent=t-n*(t*n).sum(1)[:,None]
 incl=np.degrees(np.arccos(np.clip(abs((axis[i]*tangent).sum(1))/(norm(tangent)[:,0]+1.e-10),0,1)))
 mask=(d<=4)&(purity[i]>.5)&(norm(tangent)[:,0]>.5)
 print('curves',len(z['offsets'])-1,'segments',len(d),'within 4mm',sum(d<=4))
 for name,q in [('all',mask),('bun',mask&(p0[:,2]<-75)&(p0[:,1]<1647)),('top',mask&(p0[:,1]>1647))]:
  print(name,'distinct ridge samples',sum(q),'median angle',round(np.median(incl[q]),1),'within 30 degrees',round((incl[q]<=30).mean()*100,1))
if __name__=='__main__':flow()
