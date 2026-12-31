import numpy as np,sys,trimesh
sys.path.insert(0,'in')
import overlay as cam
h=trimesh.load('in/head.obj',process=False);h.vertices*=1000
C=np.array([0,1630,30])
def norm(p):return np.linalg.norm(p,axis=-1,keepdims=True)
def unit(p):return p/norm(p)
def project(v):return cam.project(np.array(v)*.001)[0]
def ray(uv):
 d=unit(np.c_[uv,np.ones(len(uv))]@np.linalg.inv(cam.K.T)@cam.R)
 return np.broadcast_to(-1000*cam.t@cam.R,d.shape),d
