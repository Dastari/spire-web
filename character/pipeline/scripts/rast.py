import numpy as np
from numba import njit
@njit(cache=True)
def _r(P,z,F,C,w,h):
    img=np.zeros((h,w,3),np.float32)+.12; zb=np.full((h,w),1e9,np.float32)
    for t in range(len(F)):
        a,b,c=F[t]; x0,y0=P[a];x1,y1=P[b];x2,y2=P[c]
        ar=(x1-x0)*(y2-y0)-(x2-x0)*(y1-y0)
        if ar==0: continue
        for y in range(max(0,int(np.floor(min(y0,y1,y2)))),min(h-1,int(np.ceil(max(y0,y1,y2))))+1):
            for x in range(max(0,int(np.floor(min(x0,x1,x2)))),min(w-1,int(np.ceil(max(x0,x1,x2))))+1):
                u=((x1-x)*(y2-y)-(x2-x)*(y1-y))/ar; v=((x2-x)*(y0-y)-(x0-x)*(y2-y))/ar; q=1-u-v
                if u<-1e-6 or v<-1e-6 or q<-1e-6: continue
                d=u*z[a]+v*z[b]+q*z[c]
                if d<zb[y,x]: zb[y,x]=d; img[y,x]=u*C[a]+v*C[b]+q*C[c]
    return img,zb
def normals(v,f):
    n=np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]]); o=np.zeros_like(v)
    for i in range(3): np.add.at(o,f[:,i],n)
    return o/np.maximum(1e-12,np.linalg.norm(o,axis=1,keepdims=True))
def draw(P,z,F,C,w,h,ss=2):
    im,zb=_r((P*ss+(ss-1)/2).astype(np.float64),z.astype(np.float64),F.astype(np.int64),C.astype(np.float32),w*ss,h*ss); return im.reshape(h,ss,w,ss,3).mean((1,3)),zb
def view(v,f,yaw,centre,span,w=460,h=520,light=(.5,.6,.75),col=(.8,.62,.52),pitch=0):
    """orthographic-ish view from 1.2 m, y up, +z towards the viewer at yaw 0"""
    a=np.radians(yaw);b=np.radians(pitch);R=np.array([[np.cos(a),0,-np.sin(a)],[0,1,0],[np.sin(a),0,np.cos(a)]]);R=np.array([[1,0,0],[0,np.cos(b),-np.sin(b)],[0,np.sin(b),np.cos(b)]])@R
    x=(v-centre)@R.T; d=1.2-x[:,2]; s=h/span*1.2/d; P=np.stack([w/2+x[:,0]*s,h/2-x[:,1]*s],1); n=normals(v,f)@R.T; L=np.array(light)/np.linalg.norm(light)
    c=np.array(col); sh=(.12+.88*np.clip(n@L,0,1))[:,None]*c if c.ndim==1 else (.25+.75*np.clip(n@L,0,1))[:,None]*c
    return draw(P,d,f,sh,w,h)[0]
def save(p,*ims):
    from PIL import Image
    im=np.concatenate([np.clip(i,0,1) for i in ims],1); Image.fromarray((im**(1/2.2)*255).astype('u1')).save(p)
