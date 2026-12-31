import sys; sys.path.insert(0,'tailor'); from look import *
P=load(['out/tailor-upper.npz','out/tailor-sleeve-left.npz','out/tailor-sleeve-right.npz','out/tailor-trims.npz','out/tailor-boots.npz']); Q=load(['out/tailor-nets.npz'])
for n,p in Q.items():
    X=p['x']; X=np.concatenate([X,X[:,:1]],1) if p['closed'] else X; R,C=X.shape[:2]; g=(np.arange(R-1)[:,None]*C+np.arange(C-1)).ravel(); F=np.r_[np.c_[g,g+1,g+C],np.c_[g+1,g+C+1,g+C]]; V=X.reshape(-1,3); P[n]=dict(v=V,f=F,n=normals(V,F))
S=scene(P)
with ThreadPoolExecutor(6) as ex: I=list(ex.map(lambda a:view(S,*a),[((0,.86,0),0,1.86,620,900),((0,.86,0),-35,1.86,620,900),((0,.86,0),180,1.86,620,900),((0,.12,.05),-50,.42,620,900)]))
Image.fromarray(np.concatenate(I,1)).save(sys.argv[1])
