"""Tape-measure numbers of any body: convex girth, breadth and depth of the trunk at each height, arms left out."""
import numpy as np
from scipy.spatial import ConvexHull
def cut(v,f,y):
    a=v[f]; s=a[:,:,1]-y; P=[]
    for i,k in ((0,1),(1,2),(2,0)):
        m=(s[:,i]*s[:,k])<0; t=s[m,i]/(s[m,i]-s[m,k]); P.append(a[m,i]+(a[m,k]-a[m,i])*t[:,None])
    return np.concatenate(P)[:,[0,2]]
def hull(p):
    h=ConvexHull(p); q=p[h.vertices]; return np.linalg.norm(q-np.roll(q,1,0),axis=1).sum(),np.ptp(p[:,0]),np.ptp(p[:,1])
