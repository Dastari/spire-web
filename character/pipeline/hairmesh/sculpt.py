"""All lengths in mm internally. Run with env.sh from hairmesh."""
# Edit these controls, then run bash run.sh. Bun axes are world X, Y and Z.
VOLUME=1.0                  # radial lift of the scalp locks
BUN_POSITION=(-3,1584,-91)
BUN_SIZE=(1.,.985,1.)
LOCK_DEPTH=1.0              # thickness of an individual lock at a fixed crest
FINE_DEPTH=1.13             # longitudinal carving strength in mm
STEP=.78                    # voxel pitch in mm
OUTPUT_FACES=115000
GAME_INSET=2.6              # room for strands above the reduced game layer
from scalp import *
from scipy import ndimage as ndi
from skimage.measure import marching_cubes
import fast_simplification as fs
import time
start=time.time()
def log(*a): print(round(time.time()-start,2),*a,flush=True)
lo=np.array([-118.,1490.,-175.])
shape=tuple(np.ceil(([118,1770,175]-lo)/STEP).astype(int))
@njit(cache=True,fastmath=True)
def sweep(F,lo,step,P,U,N,T,W,H,phase,grooves,depth,split):
 # Evaluate a sweep in a moving frame. Keep the strongest cross-section
 # before cutting the longitudinal flutes, so neighboring samples cannot fill them.
 for n in range(len(P)):
  p=P[n]; u=U[n]; v=N[n]; t=T[n]; w=W[n]; h=H[n]
  ext=np.sqrt(((w+2)*u)**2+((h+2)*v)**2+((h+2)*t)**2)
  a=np.maximum(0,np.floor((p-lo-ext)/step).astype(np.int64))
  b=np.minimum(np.array(F.shape),np.ceil((p-lo+ext)/step).astype(np.int64)+1)
  for i in range(a[0],b[0]):
   x=lo[0]+i*step-p[0]
   for j in range(a[1],b[1]):
    y=lo[1]+j*step-p[1]
    for k in range(a[2],b[2]):
     z=lo[2]+k*step-p[2]
     l=(x*t[0]+y*t[1]+z*t[2])/h
     if abs(l)>1.32:continue
     s=(x*u[0]+y*u[1]+z*u[2])/w
     d=(x*v[0]+y*v[1]+z*v[2])/h
     r2=s*s+d*d+l*l
     if r2>1.9:continue
     val=(1-np.sqrt(r2))*h
     if val<=F[i,j,k]:continue
     if val<3.8 and depth>0:
      theta=np.arctan2(s,d)
      ang=theta+phase[n]
      base=ang*grooves+.58*np.sin(ang*4+split)+.35*np.sin(ang*7)
      fl=.5+.5*np.cos(base)
      mid=.5+.5*np.sin(ang*5+split)
      val-=depth*min(1.,w/7)*(fl*fl*(.85+.32*np.sin(ang*3+split))+.82*mid**4)
     if val>F[i,j,k]:F[i,j,k]=val
def curve(p,spacing):
 t=np.r_[0,norm(np.diff(p[:,:3],axis=0)).ravel().cumsum()]
 return CubicSpline(t,p,bc_type='natural')(np.linspace(0,t[-1],int(t[-1]/spacing)+2))
def render(F,data,seed,bun=False,detail=1):
 # guide layout: anatomical location, crest height, half-width
 p=curve(np.asarray(data,float),1.12)
 w=np.maximum(1.3,p[:,4])
 if bun:
  pts=p[:,:3]*BUN_SIZE+BUN_POSITION
  h=w*.87*LOCK_DEPTH
  t=unit(np.gradient(pts,axis=0)); n=np.zeros_like(t)
  n[0]=unit(np.cross(t[0],[0.15,1.,.43]))
  for i in range(1,len(t)):
   n[i]=unit(n[i-1]-t[i]*(t[i]@n[i-1]))
 else:
  lift=p[:,3]*VOLUME
  # Loosen the back half and vary the curl height along each sweep.
  x,y,z=p[:,:3].T
  lift+=np.clip((-z+15)/50,0,1)*np.clip((y-1610)/40,0,1)*np.clip((1718-y)/39,0,1)*11*np.minimum(lift/18,1.)
  lift+=np.clip((35-z)/55,0,1)*np.exp(-((y-1694)/21)**2)*4
  lift-=np.exp(-((y-1679)/17)**2-((x+56)/23)**2-((z+14)/33)**2)*7
  # Lift the hollow at the outer eyebrow. Let the hair fall back at the temples.
  y+=np.exp(-((np.abs(x)-48)/16)**2-((y-1655)/21)**2)*np.clip((z-75)/29,0,1)*8
  y+=np.exp(-((z-15)/29)**2-((y-1630)/9)**2)*2.4
  lift+=np.clip((x-38)/18,0,1)*np.clip((z-50)/24,0,1)*np.clip((y-1642)/32,0,1)*6
  lift-=np.clip((x-42)/16,0,1)*np.exp(-((y-1645)/16)**2)*4
  lift-=np.clip((x-12)/17,0,1)*np.exp(-((y-1694)/12)**2-((z-101)/23)**2)*6.4
  lift+=np.sin(np.arange(len(lift))*.053+seed*4)*np.minimum(1,lift/16)*1.9
  h=np.maximum(w*.71,lift*.55+1)*LOCK_DEPTH
  r=unit(p[:,:3]-C)
  pts=skin(p[:,:3])+r*(lift-h)[:,None]
  t=unit(np.gradient(pts,axis=0))
  n=r
 u=unit(np.cross(t,n));n=unit(np.cross(u,t))
 dist=np.r_[0,norm(np.diff(pts,axis=0)).ravel().cumsum()]
 phase=.115*np.sin(dist/33+seed*3.2)+.06*np.sin(dist/19-seed)+seed*1.9
 if bun: phase+=dist*.003
 sweep(F,lo,STEP,pts,u,n,t,w,h,phase,round(2*np.pi*np.percentile(w,65)/4.55),FINE_DEPTH*detail,seed*4.35)
def mane(F):
 # Sweep from the part, then the hairline, toward the base of the rolls.
 # Each row has a different route, with deeper dips over the temples.
 for side in (-1,1):
  left=side==1
  guides=[
  [(7,1686,125,2,3),(-3,1696,122,14,8),(-19,1695,118,20,12),(-34,1680,117,20,12),(-46,1657,109,19,11),(-61,1646,86,21,10),(-72,1640,49,22,12),(-72,1645,14,24,11),(-66,1654,-23,17,8),(-51,1648,-44,8,3)],
  [(7,1693,118,5,4),(-7,1707,109,17,10),(-27,1700,102,23,13),(-45,1682,97,22,14),(-60,1660,78,21,13),(-69,1655,50,23,13),(-71,1660,13,21,11),(-62,1665,-24,18,10),(-50,1656,-46,16,9),(-33,1635,-60,8,5)],
  [(8,1702,105,6,5),(-9,1711,96,20,12),(-26,1707,86,23,14),(-50,1691,76,19,12),(-62,1676,54,21,12),(-68,1673,23,19,11),(-59,1679,-12,21,12),(-44,1673,-42,20,11),(-32,1649,-60,18,12),(-20,1617,-68,10,6)],
  [(7,1710,91,7,5),(-13,1718,78,22,12),(-36,1707,66,19,12),(-51,1699,48,20,13),(-58,1690,18,21,14),(-51,1693,-14,18,12),(-36,1687,-42,16,11),(-22,1668,-56,20,12),(-11,1635,-69,12,8)],
  [(6,1719,73,7,6),(-11,1720,58,20,11),(-33,1711,42,22,11),(-44,1708,19,21,12),(-35,1705,-10,22,14),(-24,1694,-40,20,12),(-15,1672,-60,16,10),(-8,1641,-68,15,8),(-6,1620,-69,8,5)],
  [(6,1722,55,8,6),(-10,1722,42,21,13),(-24,1719,17,22,13),(-21,1712,-9,19,13),(-10,1698,-36,17,12),(-6,1683,-55,18,10),(-3,1659,-66,16,9),(-5,1630,-68,9,6)],
  [(5,1722,36,9,5),(-4,1722,23,21,11),(-7,1715,-4,24,13),(-2,1703,-28,22,12),(1,1682,-56,18,11),(2,1645,-68,14,9),(0,1610,-68,7,5)],
  [(-32,1678,120,1,3),(-44,1658,115,9,7),(-55,1642,98,14,9),(-68,1633,66,16,10),(-72,1634,39,18,10),(-72,1638,11,16,10),(-70,1644,-15,18,10),(-60,1640,-37,22,13),(-43,1629,-57,19,13),(-21,1616,-66,12,8)],
  [(-55,1644,98,1,2),(-63,1634,80,8,6),(-70,1626,57,10,7),(-72,1631,37,13,8),(-73,1632,8,14,8),(-70,1630,-16,18,11),(-59,1625,-38,22,12),(-43,1613,-56,24,14),(-27,1602,-62,15,11)],
  [(-71,1629,32,2,2),(-72,1630,5,10,6),(-70,1623,-16,15,9),(-63,1610,-27,18,12),(-53,1602,-44,23,12),(-32,1592,-57,19,11),(-11,1583,-57,9,5)],
  [(-68,1619,-14,2,3),(-63,1600,-23,13,8),(-53,1587,-38,20,11),(-38,1577,-48,21,12),(-20,1576,-52,16,10),(0,1575,-48,9,6)],
  [(-62,1588,-23,1,2),(-53,1574,-31,10,8),(-39,1564,-40,18,11),(-22,1561,-45,16,10),(1,1567,-44,9,6)],
  [(-42,1559,-35,1,2),(-33,1554,-36,8,7),(-18,1550,-38,13,8),(-5,1549,-41,12,9),(5,1554,-39,6,5)]]
  for i,data in enumerate(guides):
   a=np.array(data,float)
   if left:
    x,y,z,d,w=a.T
    x[:]=-x+np.maximum(0,1-np.abs(x-6)/50)*np.clip((z+18)/62,0,1)*13
    f=np.clip((y-1634)/27,0,1)*np.clip((65-x)/25,0,1)
    y+=np.sin(z/33+i*.65)*f*4
    d*=.88 if i<7 else .99
    if i==0: y[2:5]-=[2,4,3]
    y+=np.clip((z+65)/50,0,1)*np.clip((x-27)/27,0,1)*np.sin(z*.055+i*.62)*4.7
    if i==6: x+=6
   render(F,a,i+13*left,detail=1.)
  # Narrow locks feather the hairline and crest the broad wave.
  ribbons=[
   [(-65,1625,66,1,2),(-69,1618,55,6,4),(-72,1625,42,12,6),(-73,1632,23,19,8),(-72,1634,4,23,9),(-68,1635,-19,22,9),(-55,1648,-43,24,7),(-36,1646,-58,14,5)],
   [(-48,1649,115,2,2),(-60,1634,96,10,5),(-69,1630,68,18,6),(-72,1630,39,23,7),(-72,1635,16,27,7),(-66,1648,-15,22,7),(-57,1655,-37,17,5),(-46,1653,-48,11,4)],
   [(-7,1689,122,2,2),(-17,1688,122,10,5),(-29,1677,120,16,6),(-39,1658,121,14,6),(-49,1649,112,14,5),(-61,1641,90,21,5),(-69,1637,61,22,4),(-72,1639,43,20,3)],
   [(6,1694,117,3,2),(-11,1700,116,22,6),(-31,1689,108,24,7),(-46,1670,105,21,6),(-59,1655,86,24,6),(-70,1655,58,21,6),(-71,1660,34,11,4)],
   [(-7,1717,81,12,2),(-22,1710,81,23,7),(-39,1701,75,24,8),(-53,1689,68,21,7),(-62,1685,42,22,6),(-64,1683,15,24,7),(-56,1686,-17,19,6),(-43,1682,-41,12,4),(-36,1670,-54,9,3)],
   [(-70,1631,21,4,2),(-72,1630,4,18,5),(-69,1624,-19,24,7),(-60,1624,-39,26,8),(-48,1634,-55,23,8),(-33,1639,-62,12,3)],
   [(-68,1617,-16,2,2),(-66,1606,-22,15,7),(-56,1595,-40,24,8),(-40,1595,-54,25,7),(-31,1605,-62,20,5),(-22,1614,-66,14,3)]]
  if not left:
   ribbons.extend([
    [(-43,1667,117,2,2),(-48,1657,115,11,4),(-56,1646,109,16,6),(-65,1638,90,19,5),(-70,1634,62,17,4),(-72,1636,42,13,2)],
    [(-69,1625,50,3,2),(-72,1629,32,15,5),(-73,1630,13,24,7),(-71,1628,-7,26,6),(-65,1627,-25,24,6),(-60,1634,-37,18,4)],
    [(-17,1716,64,15,4),(-34,1708,58,21,6),(-51,1697,41,23,8),(-57,1694,16,23,9),(-51,1694,-11,19,7),(-43,1688,-29,16,5)],
    [(-28,1687,115,8,2),(-37,1671,116,17,4),(-45,1658,114,21,5),(-57,1647,97,23,6),(-69,1645,70,25,5),(-72,1649,46,23,4),(-72,1654,17,17,2)]
   ])
  for j,data in enumerate(ribbons):
   a=np.array(data,float)
   if left:
    if j==2 or j==4: continue
    a[:,0]*=-1
    a[:,1]+=3*np.sin(a[:,2]/20+j)
    a[:,3]*=.9
   render(F,a,j+70+left*10,detail=.82)
def bun(F):
 # Hand-placed, interlocking rolls. Relative centerline points and section radius.
 rolls=[
 [(-4,31,8,16),(-25,41,6,16),(-51,53,2,16),(-72,43,-4,17),(-68,20,-15,15),(-44,9,-22,16),(-27,17,-20,12),(-26,32,-8,8)],
 [(-44,27,6,13),(-65,20,5,14),(-77,10,2,16),(-61,-8,-4,14),(-54,-23,-18,16),(-43,-14,-23,15),(-39,8,-17,12)],
 [(-34,6,10,14),(-47,-13,16,14),(-54,-29,3,15),(-51,-42,-4,15),(-34,-48,-9,15),(-20,-41,-17,16),(-16,-23,-19,14),(-20,-7,-9,10)],
 [(-57,-9,20,10),(-50,-31,24,13),(-35,-48,25,15),(-19,-50,22,14),(-4,-40,3,15),(3,-14,7,17)],
 [(48,8,14,17),(61,23,2,15),(56,37,-7,15),(36,43,-12,16),(18,33,-22,15),(22,17,-24,16),(39,2,-19,14),(56,-5,-4,11)],
 [(47,16,14,12),(65,3,6,14),(66,-14,4,14),(53,-29,-6,14),(32,-30,-19,16),(18,-15,-24,14),(12,4,-24,10)],
 [(33,-12,11,13),(46,-32,10,16),(37,-45,-1,15),(17,-52,-6,15),(4,-45,-12,16),(-9,-30,-10,12),(-6,-4,-4,14)],
 [(19,32,4,15),(5,47,-4,17),(-15,48,-14,16),(-30,39,-23,13),(-26,23,-28,14),(-8,15,-32,16),(12,18,-28,16),(26,30,-12,12)],
 [(-44,5,-14,11),(-31,-9,-29,15),(-16,-21,-34,17),(4,-19,-37,15),(16,-7,-28,13),(11,4,-19,11),(-4,5,-18,9)],
 [(-15,-36,-12,10),(-7,-43,-24,12),(12,-42,-30,14),(29,-30,-30,13),(35,-12,-26,11),(32,2,-17,9)]
 , [(-59,4,22,9),(-57,-14,28,12),(-46,-33,31,13),(-30,-42,32,12),(-7,-42,33,14),(19,-32,33,15),(34,-8,23,12)],
 [(-35,43,9,9),(-49,54,-3,12),(-72,53,-10,12),(-80,39,-8,12),(-73,28,-3,10),(-60,23,4,7)],
 [(-46,30,9,7),(-54,14,9,10),(-62,5,3,11),(-51,-11,-12,11),(-40,-20,-24,11),(-31,-17,-28,9),(-29,-1,-23,7)],
 [(38,-26,20,7),(47,-18,13,10),(58,0,1,13),(60,23,-13,11),(49,38,-19,10),(33,37,-22,8),(23,28,-16,6)],
 [(8,43,8,9),(18,39,-13,10),(13,22,-30,12),(-3,10,-36,12),(-25,8,-34,11),(-38,0,-20,8),(-39,-14,-11,6)],
 [(-28,-27,-6,9),(-16,-39,-18,10),(6,-45,-24,10),(22,-40,-21,10),(30,-29,-15,9)]
 ]
 rolls.extend([
 [(-43,47,25,9),(-59,38,22,13),(-64,22,21,16),(-58,12,18,13),(-45,10,16,11)],
 [(-40,40,25,6),(-63,29,25,9),(-73,12,20,10),(-70,1,5,9),(-55,-6,-8,8),(-43,-2,-14,6)],
 [(-22,-5,-17,7),(-36,-14,-31,10),(-35,-29,-35,9),(-21,-39,-33,11),(-2,-36,-26,10),(10,-23,-17,7)],
 [(39,22,0,8),(54,7,-7,10),(60,-11,-18,11),(48,-25,-26,10),(25,-26,-25,7),(16,-18,-19,4)],
 [(-38,-1,17,13),(-51,-7,23,13),(-49,-24,22,14),(-38,-35,18,12),(-28,-30,12,10)],
 [(-9,33,-2,9),(-11,41,-16,12),(-24,38,-32,13),(-35,26,-36,13),(-34,14,-30,10),(-30,11,-22,7)],
 [(40,34,9,10),(51,30,-8,13),(54,16,-23,13),(41,1,-30,15),(27,-2,-28,12),(19,10,-17,8)]
 ])
 rolls.extend([
 [(-62,18,15,10),(-71,34,12,14),(-69,43,11,15),(-56,48,6,13)],
 [(-48,-4,-15,10),(-65,5,-13,12),(-68,16,-10,12),(-61,30,-6,9)],
 [(36,-2,-9,10),(51,-14,-10,13),(50,-24,-10,11),(39,-34,-11,8)]
 ])
 for j,a in enumerate(rolls):
  p=np.array(a,float)
  # Break up the outline, let the lowest coils fold under.
  x,y,z,r=p.T
  y+=np.sin(x/19+z/26)*3+np.clip((-y-22)/23,0,1)*3.2
  x+=np.sin(y/16+z/21)*2
  r*=.96+.09*np.sin(x/16+y/26+(j if j<16 else j-4))
  render(F,np.c_[p[:,:3],p[:,3],p[:,3]],j+35,True,1.2)
 # continuous underlying core
 for i in range(shape[0]):
  x,y,z=np.ogrid[i:i+1,:shape[1],:shape[2]]
  q=sum(((lo[k]+v*STEP-BUN_POSITION[k])/(r*BUN_SIZE[k]))**2 for k,(v,r) in enumerate(zip((x,y,z),(61,52,40))))
  F[i]=np.maximum(F[i],(1-np.sqrt(q[0]))*32)
def simplify(m,count,aggression=7.):
 v,f=fs.simplify(m.vertices.copy(),m.faces.astype(np.int32),target_count=count,agg=aggression)
 return trimesh.Trimesh(v,f,process=False)
def save(m,name):
 print(name,len(m.faces),m.is_watertight,m.is_winding_consistent,m.euler_number,m.body_count,round(m.volume/1e6,3),m.bounds)
 assert m.is_volume and m.body_count==1 and m.euler_number==2 and m.area_faces.min()>0
 m=m.copy();m.vertices*=.001
 m.export('out/'+name+'.obj',include_normals=False, digits=9)
def refit(small):
 # Counteract the sag of large triangles under the scalp after reduction.
 from trimesh.ray.ray_pyembree import RayMeshIntersector
 v=h.vertices
 q=v[(v[:,1]>1555)&(np.abs(v[:,0])<73)]
 q=q[lookup(q,boundary())>5]
 d=unit(C-q)
 for _ in range(5):
  a,i,f=RayMeshIntersector(small).intersects_location(q,d,multiple_hits=False)
  depth=norm(a-q[i])[:,0]
  delta=np.maximum(0.,depth-2.85)
  weights=trimesh.triangles.points_to_barycentric(small.triangles[f],a)
  change=np.zeros(len(small.vertices))
  for j in range(3):
   idx=small.faces[f,j]
   np.maximum.at(change,idx,delta*weights[:,j])
  axes=unit(small.vertices-C)
  change=np.minimum(change*1.6,np.maximum(0,lookup(small.vertices)-norm(small.vertices-C)[:,0]-1.08))
  small.vertices+=axes*change[:,None]
def deliver(m):
 # A second reduction can change how the strand solver samples ridges.
 if OUTPUT_FACES<len(m.faces):
  for a in (7.,6.75,7.25,6.5):
   candidate=simplify(m,OUTPUT_FACES,a)
   if candidate.is_volume and candidate.euler_number==2:
    m=candidate
    break
 save(m,'hair-solid')
 for a in (7.,6.25,7.5,6.75,6.5,6.,8.,8.5):
  small=simplify(m,6000,a)
  if small.is_volume and small.euler_number==2 and small.body_count==1: break
 refit(small)
 from recess import support,recess
 small=support(small)
 recess(small,GAME_INSET)
 save(small,'lowres')
def main():
 F,S=field(shape,lo,STEP,R,boundary(),VOLUME);log('scalp',shape)
 mane(F);log('locks')
 bun(F);log('rolls')
 np.minimum(F,S,out=F);del S
 np.clip(F,-8,8,out=F)
 # Seal fine interior fissures between sweeps without rounding off the surface.
 layer=ndi.gaussian_filter(F,2.65)
 np.maximum(F,layer-1.05,out=F)
 del layer
 F=ndi.gaussian_filter(F,.72)
 labels,c=ndi.label(F>0);k=np.argmax(np.bincount(labels.ravel())[1:])+1
 keep=labels==k
 labels,c=ndi.label(~keep)
 keep=labels!=labels[0,0,0]
 F[(F>0)&~keep]=-1;F[(F<=0)&keep]=1;del keep,labels
 log('extract')
 # Keep isosurface crossings off cell corners before reducing to game precision.
 near=np.abs(F)<.025
 F[near]=np.where(F[near]>0,.025,-.025)

 v,f,_,_=marching_cubes(F,0,allow_degenerate=True)
 m=trimesh.Trimesh(v.astype(float)*STEP+lo,f[:,::-1],process=False)
 log(len(f),m.volume)
 m=simplify(m,144000)
 # Round-trip the intermediate sculpt to make the second reduction reproducible.
 m.vertices*=.001
 m.export("work/master.obj",include_normals=False,digits=9)
 m=trimesh.load("work/master.obj",process=False)
 m.vertices*=1000
 deliver(m)
if __name__=='__main__':main()
