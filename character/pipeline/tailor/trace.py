"""Embroidery from a picture: flatten a strip of cloth, find its thread lines, follow them, write an SVG in millimetres.
trace.py <name>"""
import sys,os; os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)),'..'))
import numpy as np, cv2; from PIL import Image; from scipy import ndimage as nd; from scipy.interpolate import splprep,splev; from skimage.morphology import skeletonize,remove_small_objects; from skimage.filters import sato,apply_hysteresis_threshold
OUT=__import__('os').environ.get('DATA','../character/data/')+'../garments/'
# left and right edge of each strip in the picture (x,y), top to bottom, and its true size in mm
STRIPS={
 'lapel':dict(l=[(410,280),(420.5,305),(431,330),(441,355),(451,382),(461,410),(471,436.5)],r=[(424.5,232),(444,253),(459.5,275),(476.5,297),(494,330),(505.5,361),(512,395),(519.5,436.5)],size=(64,250)),
 'panel':dict(l=[(475,561),(471.5,620),(467.5,680),(462.5,740),(457,800),(452,860),(446,930),(439,1010),(434.5,1100),(431.5,1170),(429,1231)],r=[(500.5,561),(504,620),(507.5,680),(511.5,740),(514,800),(516.5,860),(519.5,930),(521.5,1010),(523.5,1100),(526,1170),(527.5,1236)],size=(112,735)),
}
def along(p,n):
    p=np.array(p,float); t=np.r_[0,np.cumsum(np.linalg.norm(np.diff(p,axis=0),axis=1))]; tk,_=splprep(p.T,u=t/t[-1],s=len(p)*.3,k=3); return np.array(splev(np.linspace(0,1,n),tk)).T
def flat(name,px=4):
    s=STRIPS[name]; w,h=s['size']; W,H=int(w*px),int(h*px); im=np.asarray(Image.open('hairmesh/in/concept-original.png').convert('RGB')).astype(np.float32); L,R=along(s['l'],H),along(s['r'],H); u=(np.arange(W)+.5)/W; X=L[:,None]*(1-u)[None,:,None]+R[:,None]*u[None,:,None]
    return cv2.remap(im,X[...,0].astype(np.float32),X[...,1].astype(np.float32),cv2.INTER_CUBIC),px
def follow(sk):
    """skeleton -> paths between ends and forks"""
    P=set(map(tuple,np.argwhere(sk))); N8=[(-1,0),(1,0),(0,-1),(0,1),(-1,-1),(-1,1),(1,-1),(1,1)]
    def nb(p):
        r=[(p[0]+a,p[1]+b) for a,b in N8 if (p[0]+a,p[1]+b) in P]; four=[q for q in r if q[0]==p[0] or q[1]==p[1]]; return four+[q for q in r if q not in four and not any(abs(q[0]-f[0])+abs(q[1]-f[1])==1 for f in four)]
    G={p:nb(p) for p in P}; node={p for p in P if len(G[p])!=2}; done=set(); out=[]
    for p in list(node)+list(P):
        if p not in node and any(frozenset((p,q)) in done for q in G[p]): continue
        for q in G[p]:
            if frozenset((p,q)) in done: continue
            path=[p,q]; done.add(frozenset((p,q)))
            while path[-1] not in node and path[-1]!=p:
                nx=[r for r in G[path[-1]] if frozenset((path[-1],r)) not in done]
                if not nx: break
                done.add(frozenset((path[-1],nx[0]))); path.append(nx[0])
            out.append(np.array(path,float)[:,::-1])
    return out
def join(paths,reach,turn):
    """one thread runs on through a fork: join the two pieces that meet most nearly straight"""
    paths=[p for p in paths if len(p)>1]
    def end(p,e): k=min(len(p)-1,7); a=p[0] if e==0 else p[-1]; b=p[k] if e==0 else p[-1-k]; d=a-b; return a,d/(np.linalg.norm(d)+1e-9)
    E=[(i,e,*end(p,e)) for i,p in enumerate(paths) for e in (0,1)]; A=np.array([e[2] for e in E]); D=np.array([e[3] for e in E]); I=np.array([e[0] for e in E]); d=np.linalg.norm(A[:,None]-A[None],axis=2); c=-(D@D.T); gd=((A[None]-A[:,None])*D[:,None]).sum(2)/np.maximum(d,1e-6)
    ok=(d<reach)&(c>turn)&(I[:,None]!=I[None])&((d<2.5)|(gd>.75)); i,j=np.nonzero(np.triu(ok)); o=np.argsort(-(c[i,j]-d[i,j]/reach*.35)); mate={}; root=list(range(len(paths)))
    def top(k):
        while root[k]!=k: k=root[k]
        return k
    for k in o:
        a,b=int(i[k]),int(j[k])
        if a in mate or b in mate or top(a//2)==top(b//2): continue
        mate[a]=b; mate[b]=a; root[top(a//2)]=top(b//2)
    out=[]; seen=set()
    for q in range(len(paths)):
        for e in (0,1):
            if q in seen or 2*q+e in mate: continue
            cur=2*q+e; ch=[]
            while True:
                k=cur//2; seen.add(k); ch.append(paths[k] if cur%2==0 else paths[k][::-1]); nx=mate.get(cur^1)
                if nx is None: break
                cur=nx
            out.append(np.concatenate(ch))
    return out
def run(name):
    im,px=flat(name); g=im@np.array([.30,.45,.25],np.float32); w,h=STRIPS[name]['size']; bg=nd.gaussian_filter(nd.median_filter(g[::4,::4],13),3); bg=cv2.resize(bg,(g.shape[1],g.shape[0])); e=np.clip(g-bg,0,None)
    r=sato(e,sigmas=(1.6,2.2,3.),black_ridges=False); sc=nd.gaussian_filter(np.percentile(r,98)*np.ones_like(r),1); r=r/sc
    m=apply_hysteresis_threshold(r,.30,.75); H,W=m.shape; border=int(4.2*px); m[:,:border]=0; m[:,-border:]=0; m[:int(2*px)]=0; m[-int(4*px):]=0
    m=remove_small_objects(m,max_size=30); sk=skeletonize(m); P=follow(sk); P=join(P,2.6*px,.72); q=[]
    for p in P:
        l=np.linalg.norm(np.diff(p,axis=0),axis=1).sum()/px
        if l<2.6: continue
        t=np.r_[0,np.cumsum(np.maximum(1e-6,np.linalg.norm(np.diff(p,axis=0),axis=1)))]; keep=np.r_[True,np.diff(t)>1e-3]; p,t=p[keep],t[keep]; n=max(3,int(l/1.1)); s=np.stack([nd.gaussian_filter1d(p[:,k],2.2,mode='nearest') for k in (0,1)],1); s[0],s[-1]=p[0],p[-1]
        o=np.stack([np.interp(np.linspace(0,t[-1],n),t,s[:,k]) for k in (0,1)],1); ix=np.clip(o.astype(int),0,[W-1,H-1]); br=float(e[ix[:,1],ix[:,0]].mean()); wd=float(np.clip(nd.distance_transform_edt(m)[ix[:,1],ix[:,0]].mean()*2/px,.7,2.2)); q.append((o/px,wd,br))
    q.sort(key=lambda a:-len(a[0])); np.savez(f'out/trace-{name}.npz',n=np.array([len(a[0]) for a in q]),p=np.concatenate([a[0] for a in q]),w=[a[1] for a in q],b=[a[2] for a in q])
    def curve(o): # Catmull-Rom as cubic beziers
        a=np.r_[o[:1],o,o[-1:]]; s=f'M{o[0,0]:.2f} {o[0,1]:.2f}'
        for i in range(1,len(o)): c1=a[i]+(a[i+1]-a[i-1])/6; c2=a[i+1]-(a[i+2]-a[i])/6; s+=f'C{c1[0]:.2f} {c1[1]:.2f} {c2[0]:.2f} {c2[1]:.2f} {o[i,0]:.2f} {o[i,1]:.2f}'
        return s
    b0=np.median([a[2] for a in q]); body='\n'.join(f'<path stroke-width="{a[1]*.62:.2f}" d="{curve(a[0])}"/>' for a in q)
    open(OUT+name+'.svg','w').write(f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}mm" height="{h}mm" viewBox="0 0 {w} {h}" fill="none" stroke="#b9a79c" stroke-linecap="round" stroke-linejoin="round">\n{body}\n</svg>\n')
    # look
    k=2; can=np.zeros((H*k,W*k,3),np.uint8)+18
    for o,wd,br in q: cv2.polylines(can,[np.round(o*px*k*16).astype(np.int32)],False,(200,185,172),max(1,int(wd*.62*px*k)),cv2.LINE_AA,4)
    can=cv2.resize(can,(W,H),interpolation=cv2.INTER_AREA); a=np.concatenate([np.clip(im*1.25,0,255).astype(np.uint8),can],1); Image.fromarray(a).save(f'out/trace-{name}.png'); print(name,'threads',len(q),'metres %.2f'%(sum(np.linalg.norm(np.diff(a[0],axis=0),axis=1).sum() for a in q)/1e3),'svg kB',os.path.getsize(OUT+name+'.svg')//1024)
if __name__=='__main__': [run(n) for n in sys.argv[1:]]
