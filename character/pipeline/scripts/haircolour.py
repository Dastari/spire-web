"""colours of the hair in the concept picture, by lightness band (linear sRGB), inside the mesh's own outline"""
import sys,numpy as np; sys.path.insert(0,'hairmesh/in'); import overlay as o; from PIL import Image, ImageDraw
im=np.asarray(Image.open('hairmesh/in/concept-original.png').convert('RGB')).astype(float)/255; lin=np.where(im<=.04045,im/12.92,((im+.055)/1.055)**2.4)
v,f=o.load('hairmesh/out/lowres.obj'); q,z=o.project(v); hv,hf=o.load('hairmesh/in/head.obj'); hq,hz=o.project(hv)
def cover(q,z,f):
    m=Image.new('F',(1024,1536),1e9); 
    zz=np.full((1536,1024),1e9); 
    for t in f:
        P=q[t]; lo=np.floor(P.min(0)).astype(int); hi=np.ceil(P.max(0)).astype(int)+1
        X,Y=np.meshgrid(np.arange(lo[0],hi[0]),np.arange(lo[1],hi[1])); d=(P[1,0]-P[0,0])*(P[2,1]-P[0,1])-(P[2,0]-P[0,0])*(P[1,1]-P[0,1])
        if abs(d)<1e-9 or X.size==0: continue
        u=((P[1,0]-X)*(P[2,1]-Y)-(P[2,0]-X)*(P[1,1]-Y))/d; w=((P[2,0]-X)*(P[0,1]-Y)-(P[0,0]-X)*(P[2,1]-Y))/d; k=1-u-w; ok=(u>=0)&(w>=0)&(k>=0); s=(slice(lo[1],hi[1]),slice(lo[0],hi[0])); zz[s]=np.where(ok,np.minimum(zz[s],u*z[t[0]]+w*z[t[1]]+k*z[t[2]]),zz[s])
    return zz
A=cover(q,z,f); keep=hv[:,1]>1.45; B=cover(hq,hz,hf[keep[hf].all(1)]); m=(A<B)&(A<1e8)
from scipy import ndimage as nd; m=nd.binary_erosion(m,iterations=2); np.save('out/hairmask.npy',m); c=lin[m]; L=c@[.2126,.7152,.0722]; print('pixels',m.sum())
enc=lambda c:np.where(c<=.0031308,12.92*c,1.055*c**(1/2.4)-.055)
for a,b in ((0,10),(10,30),(30,50),(50,70),(70,90),(90,98),(98,100)):
    k=(L>=np.percentile(L,a))&(L<=np.percentile(L,b)); r=c[k].mean(0); print(f'{a:3}-{b:3}% linear',r.round(4),'hex #%02x%02x%02x'%tuple(np.round(enc(r)*255).astype(int)),'r/g %.2f b/g %.2f'%(r[0]/r[1],r[2]/r[1]))
# skin beside it, as a measure of the light
for n,(x,y) in dict(cheek=(478,125),forehead=(505,95),jaw=(470,165),neck=(455,200)).items(): r=lin[y-3:y+4,x-3:x+4].reshape(-1,3).mean(0); print(n,r.round(3),'r/g %.2f b/g %.2f'%(r[0]/r[1],r[2]/r[1]))
