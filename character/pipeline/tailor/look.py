"""look.py out.png piecefile... : front, three-quarter, side, back of all pieces over the body"""
import sys; sys.path.insert(0,'tailor'); from form import *; import trimesh; from PIL import Image
from concurrent.futures import ThreadPoolExecutor
COL=dict(skin=(214,170,146),blouse=(96,98,110),waistcoat=(70,62,60),band=(150,105,70),sleeve=(104,106,120),cuff=(120,122,136),collar=(110,112,126),belt=(140,80,45),strap=(170,100,55),brass=(220,180,80),tab=(130,122,120),skirt=(88,84,96),under=(64,62,72),apron=(76,86,84),flap=(96,108,104),tail=(150,105,70),piping=(200,140,70),button=(210,190,150))
def load(fs):
    P={}
    for f in fs:
        z=np.load(f,allow_pickle=False)
        for k in z.files: n,a=k.split('|'); P.setdefault(n,{})[a]=z[k]
    return P
def scene(P,body=True):
    D=dict(np.load('out/base-surface.npz')); q=np.load('out/tailor-form.npz'); D['v'],D['N']=q['v'],q['N']; V=[];F=[];N=[];C=[];o=0; it=[('skin',dict(v=D['v'],f=D['ft'],n=D['N']))] if body else []
    for n,p in it+list(P.items()): V.append(p['v']);F.append(p['f']+o);N.append(p['n']);c=COL.get(n.split('_')[0],(200,60,200));C.append(np.tile(c,(len(p['f']),1)));o+=len(p['v'])
    V,F,N,C=map(np.concatenate,(V,F,N,C)); return V,F,N,C,trimesh.ray.ray_pyembree.RayMeshIntersector(trimesh.Trimesh(V,F,process=False))
def view(S,at,yaw,span,w,h,pitch=0,ss=2):
    V,F,N,C,r=S; a=np.radians(yaw);p=np.radians(pitch); d=-np.array([np.sin(a)*np.cos(p),np.sin(p),np.cos(a)*np.cos(p)]); x=unit(np.cross(d,[0,1.,0])); y=np.cross(x,d); W,H=w*ss,h*ss; gx=((np.arange(W)+.5)/W-.5)*span*w/h; gy=-((np.arange(H)+.5)/H-.5)*span; O=np.array(at)-d*3+gx[None,:,None]*x+gy[:,None,None]*y; O=O.reshape(-1,3)
    loc,ir,it=r.intersects_location(O,np.tile(d,(len(O),1)),multiple_hits=False); im=np.full((W*H,3),[38,36,40.]); f=F[it]; e0,e1=V[f[:,1]]-V[f[:,0]],V[f[:,2]]-V[f[:,0]]; q=loc-V[f[:,0]]; d00=(e0*e0).sum(1);d01=(e0*e1).sum(1);d11=(e1*e1).sum(1);d20=(q*e0).sum(1);d21=(q*e1).sum(1);dn=d00*d11-d01**2+1e-20; b1=(d11*d20-d01*d21)/dn;b2=(d00*d21-d01*d20)/dn
    n=unit(N[f[:,0]]*(1-b1-b2)[:,None]+N[f[:,1]]*b1[:,None]+N[f[:,2]]*b2[:,None]); s=np.sign(-(n@d)); s[s==0]=1; n=n*s[:,None]; L=unit(x*-.55+y*.6-d*.6); L2=unit(x*.9+y*.1-d*.1); g=.18+.75*np.clip(n@L,0,1)+.22*np.clip(n@L2,0,1); im[ir]=C[it]*g[:,None]*1.15; return np.clip(im,0,255).reshape(H,W,3).reshape(h,ss,w,ss,3).mean((1,3)).astype(np.uint8)
def sheet(out,P,views,body=True):
    S=scene(P,body); 
    with ThreadPoolExecutor(6) as ex: I=list(ex.map(lambda a:view(S,*a),views))
    Image.fromarray(np.concatenate(I,1)).save(out)
if __name__=='__main__': P=load(sys.argv[2:]); sheet(sys.argv[1],P,[((0,1.33,0),a,.52,560,560) for a in (0,-35,180,90)])
