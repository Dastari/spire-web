"""GNM v4 evaluated with plain numpy."""
import numpy as np
import os; C=os.environ.get('WORK','.')+'/'
from scipy.spatial.transform import Rotation as Ro
class Gnm:
    def __init__(s,f):
        z=np.load(C+f'dl/models/{f}.npz',allow_pickle=False); s.z={k:z[k] for k in z.files}; z=s.z
        s.V=z['template_vertex_positions'];s.J=z['template_joint_positions'];s.B=z['vertex_identity_basis'];s.BJ=z['joint_identity_basis'];s.E=z['expression_basis']
        s.par=z['joint_parent_indices'];s.names=list(z['joint_names']);s.W=z['skinning_weights'];s.O=z['bone_aligned_template_joint_orientations']
        s.tri=z['triangles'];s.quads=z['quads'];s.quv=z['quad_uvs'];s.idn=list(z['identity_names']);s.g={n:z['vertex_groups'][i] for i,n in enumerate(z['vertex_group_names'])};s.mir=z['mirror_indices']
        s.PC=z.get('pose_correctives_regressor')
    def bind(s,c=None,e=None):
        v=s.V.copy();j=s.J.copy()
        if c is not None: v=v+np.tensordot(c,s.B[:len(c)],1); j=j+np.tensordot(c,s.BJ[:len(c)],1)
        if e is not None: v=v+np.tensordot(e,s.E[:len(e)],1)
        return v,j
    def fk(s,j,G,root=None):
        """G: world rotation of every joint relative to the template pose"""
        p=j.copy(); 
        if root is not None:p[0]=root
        for i in range(1,len(j)): p[i]=p[s.par[i]]+G[s.par[i]]@(j[i]-j[s.par[i]])
        return p
    def skin(s,v,j,G,p,W=None):
        W=s.W if W is None else W
        o=np.zeros_like(v)
        for i in range(len(j)):
            k=W[i]>0
            o[k]+=W[i][k,None]*((v[k]-j[i])@G[i].T+p[i])
        return o
