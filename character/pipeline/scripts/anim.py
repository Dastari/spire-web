from rig import *
JN=len(plan['joints']); restQ=np.array(plan['turn']).reshape(-1,4); restT=np.array(plan['move']).reshape(-1,3)
def clip(name):
    c=[k for k in plan['clips'] if k['name']==name][0]; F=c['frames']; q=np.tile(restQ,(F,1,1)); t=np.tile(restT,(F,1,1)); at=c['at']; s=fm['stream']
    for key,o,w,sc in (('turn',q,4,32767),('move',t,3,10000)):
        for j in c[key]:
            for k in range(w): o[:,j,k]=np.cumsum(s[at:at+F].astype(np.int64)).astype(np.int16)/sc; at+=F
    return c,q/np.linalg.norm(q,axis=2,keepdims=True),t
def world(q,t):
    W=np.zeros((JN,4,4)); 
    for j in range(JN):
        M=np.eye(4); M[:3,:3]=Ro.from_quat(q[j]).as_matrix(); M[:3,3]=t[j]; p=plan['parents'][j]; W[j]=M if p<0 else W[p]@M
    return W
DR=b.z; dj=DR['deformation_rig/control_joint_indices'];dd=DR['deformation_rig/twist_driver_indices'];dfr=DR['deformation_rig/twist_fractions']; DW=DR['deformation_rig/skinning_weights']
own=[('hand_' in n) or n.endswith('shoulder') for n in b.names]
def bones(W,J,G,p):
    """88 matrices, A-pose -> posed (Y up)"""
    n=len(J); R=np.zeros((n,3,3)); P=np.zeros((n,3)); 
    for i in range(n):
        M=W[g2[i]]@INV[g2[i]]; R[i]=M[:3,:3]@G[i]
        q=b.par[i]; P[i]=P[q]+R[q]@(J[i]-J[q]) if own[i] else M[:3,:3]@p[i]+M[:3,3]
    A=np.zeros((88,3,4))
    for k in range(88):
        i=dj[k]; Rk=R[i]
        ch=[c for c in range(n) if b.par[c]==i]
        if dd[k]>=0 and ch:
            ax=J[ch[0]]-J[i]; ax=ax/np.linalg.norm(ax); q=b.par[i] if dd[k]==i else i
            # twist of the driver against its parent about the bone
            rel=(R[q].T@R[i] if dd[k]==i else R[i].T@R[dd[k]]); u=Ro.from_matrix(rel).as_quat(); th=2*np.arctan2(u[:3]@ax,u[3]); th=(th+np.pi)%(2*np.pi)-np.pi
            Rk=R[i]@Ro.from_rotvec(ax*((dfr[k]-1)*th if dd[k]==i else dfr[k]*th)).as_matrix()
        A[k,:,:3]=Rk; A[k,:,3]=P[i]-Rk@J[i]
        if k>=64:  # helpers keep the pivot of their own bone
            A[k,:,3]=P[i]-Rk@J[i]
    return A
def pose(A,v,w): return np.einsum('kv,kab,vb->va',w,A[:,:,:3],v)+w.T@A[:,:,3]
if __name__=='__main__':
    from rast import *
    v=(H['v']+H['rest']).astype(float); J=H['j'].astype(float); G,p,_=bindpose(J); part=fm['position'][:,3]
    # only what the dress leaves open, over the game's own dress
    fs=b.tri[(b.g['skin_exterior'][b.tri]>.5).all(1)|(b.g['eyes'][b.tri]>.5).all(1)]; arm=(b.W[[ix('left_elbow'),ix('right_elbow')]].sum(0)+b.g['left_hand']+b.g['right_hand'])>.5; hd=(b.g['head']>.5)|(b.g['eyes']>.5); keep=arm|hd; fs=fs[keep[fs].all(1)]
    gp=fm['position'][:,:3]/8192.; gf=fm['index'].astype(int); pt=part[gf[:,0]]; det=fm['detail'][:,3]/4096
    gf=gf[~np.isin(pt,(0,8,9,11))&(det[gf[:,0]]<10)&~((pt==10)&(gp[gf[:,0]][:,1]>1.5))]
    ims=[]
    def scene(W,cen,span,yaws):
        A=bones(W,J,G,p); x=pose(A,v,DW); M=np.array([W[j]@INV[j] for j in range(JN)]); w=fm['weight']/255.; B=fm['bone']; y=np.einsum('nk,nkab,nb->na',w,M[B][:,:,:3],np.c_[gp,np.ones(len(gp))])
        allv=np.r_[x,y]; F=np.r_[fs,gf+len(x)]; col=np.r_[np.tile([.8,.62,.52],(len(x),1)),np.where((part==6)[:,None],[.10,.08,.07],np.where(np.isin(part,(4,))[:,None],[.6,.4,.1],[.17,.16,.18]))]
        for yaw in yaws: ims.append(view(allv,F,yaw,np.array(cen),span,460,520,col=col))
    c,q,t=clip('Idle_Loop'); W=world(q[0],t[0]); scene(W,(0,1.6,0),.42,(0,40)); scene(W,(0,1.1,.1),.6,(0,40))
    c,q,t=clip('Walk_Formal_Loop'); k=7; scene(world(q[k],t[k]),(0,1.1,0),1.3,(50,)); save('out/dressed.png',*ims)
