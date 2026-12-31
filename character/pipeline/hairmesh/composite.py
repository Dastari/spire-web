"""Preview of the reduced shell under the solver output and the separate tendrils.
Run with character as working directory, like scripts/groomview.py.
"""
import sys,json
sys.path.insert(0,'scripts')
from groomview import *
import trimesh
from pathlib import Path
root=Path(__file__).resolve().parent
def wisps():
    pieces=[]
    for l in json.load(open(root/'out/tendrils.json')):
        p=np.array(l['points'])
        d=np.gradient(p,axis=0)
        d/=np.linalg.norm(d,axis=1,keepdims=True)
        x=np.cross(d,[0.,0,1.])
        x/=np.linalg.norm(x,axis=1,keepdims=True)
        y=np.cross(d,x)
        a=np.arange(8)*np.pi/4
        q=p[:,None]+(np.cos(a[:,None])*x[:,None]+np.sin(a[:,None])*y[:,None])*np.array(l['radius'])[:,None,None]
        i=np.arange((len(p)-1)*8)
        j=i+1-8*(i%8==7)
        pieces.append(solid(q.reshape(-1,3),np.r_[np.c_[i,j,j+8],np.c_[i,j+8,i+8]],(.040,.022,.014)))
    return pieces
if __name__=='__main__':
    v=(H['v']+H['rest']).astype(float)
    f=b.tri[(b.g['skin_exterior'][b.tri]>.5).all(1)&(v[b.tri][:,:,1]>1.38).all(1)&(abs(v[b.tri][:,:,0])<.2).all(1)]
    eyes=b.tri[(b.g['eye_interiors'][b.tri]>.5).all(1)]
    low=trimesh.load(root/'out/lowres.obj',process=False)
    base=[solid(v,f,(.52,.36,.27)),solid(v,eyes,(.4,.38,.35)),solid(low.vertices,low.faces,(.042,.025,.017))]+wisps()
    views=[job((str(root/'work/run/strands.npz'),y,base)) for y in (-37,0,90,180)]
    Image.fromarray((np.clip(np.concatenate(views,1)*1.6,0,1)**(1/2.2)*255).astype('u1')).save(root/'out/composite.png')
