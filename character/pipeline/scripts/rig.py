"""GNM's A-pose bound to the game's 65 joints: one matrix per joint takes the
A-pose into the game's T-pose bind, so a vertex is only ever skinned once."""
import sys; sys.path.insert(0,'scripts')
from gnm import *; from fig import load
b=Gnm('gnm_body'); H=np.load('out/her.npz'); plan,fm=load(); INV=np.array(plan['inverse']).reshape(-1,4,4).transpose(0,2,1); BIND=np.linalg.inv(INV); GJ=BIND[:,:3,3]; gid={n:i for i,n in enumerate(plan['joints'])}
MAP={'hips':'pelvis','spine_1':'spine_01','spine_2':'spine_02','spine_3':'spine_03','neck':'neck_01','head':'Head','left_eye':'Head','right_eye':'Head'}
for S,x in (('left','l'),('right','r')):
    MAP.update({f'{S}_shoulder':f'clavicle_{x}',f'{S}_arm':f'upperarm_{x}',f'{S}_elbow':f'lowerarm_{x}',f'{S}_hand':f'hand_{x}',f'{S}_leg':f'thigh_{x}',f'{S}_knee':f'calf_{x}',f'{S}_foot':f'foot_{x}',f'{S}_toe_base':f'ball_{x}'})
    for f in ('thumb','index','middle','ring','pinky'):
        for i in range(1,5): MAP[f'{S}_hand_{f}_{i}']=f'{f}_0{i}'+('_leaf' if i==4 else '')+f'_{x}'
g2=np.array([gid[MAP[n]] for n in b.names]); ix=b.names.index
def arc(a,c):
    a=a/np.linalg.norm(a);c=c/np.linalg.norm(c); return Ro.from_quat([*np.cross(a,c),1+a@c]).as_matrix()
def bindpose(J,eye=(0,1.638,.0815)):
    """rotation and position of every GNM joint in the game's bind pose"""
    n=len(J); G=np.tile(np.eye(3),(n,1,1)); p=np.zeros((n,3)); T=GJ[g2]
    legs=(J[ix('left_leg')]+J[ix('right_leg')])/2; root=(T[ix('left_leg')]+T[ix('right_leg')])/2-legs
    for i in range(n):
        nm=b.names[i]; q=b.par[i]
        if nm.startswith(('hips','spine')): p[i]=J[i]+root; continue
        if nm in ('neck','head','left_eye','right_eye'):
            e=(J[ix('left_eye')]+J[ix('right_eye')])/2+root; d=np.array(eye)-e; d[0]=0; p[i]=J[i]+root+d*(.5 if nm=='neck' else 1); continue
        S,part=nm.split('_',1); sgn=1 if S=='left' else -1
        if part=='shoulder': p[i]=J[i]+root; k=ix(S+'_arm'); G[i]=arc(J[k]-J[i],T[k]-p[i]); continue
        p[i]=T[i] if 'hand_' not in part else p[q]+G[q]@(J[i]-J[q])
        if part=='hand':
            m=[ix(f'{S}_hand_{f}_1') for f in ('index','middle','ring','pinky')]; A=J[m]-J[i]; B=T[m]-T[i]; U,_,Vt=np.linalg.svd(A.T@B); D=np.diag([1,1,np.sign(np.linalg.det(Vt.T@U.T))]); G[i]=Vt.T@D@U.T; continue
        ch=[k for k in range(n) if b.par[k]==i]
        if part=='elbow':   # keep the forearm's own roll as near to the hand as the shortest arc allows
            k=ix(S+'_hand')
        elif ch: k=ch[0]
        else: G[i]=G[q]; continue
        base=G[q] if part!='arm' else np.eye(3)
        if part in ('arm','leg'): base=np.eye(3)
        G[i]=arc(base@(J[k]-J[i]),T[k]-T[i])@base
    return G,p,root
if __name__=='__main__':
    J=H['j']; G,p,root=bindpose(J); T=GJ[g2]
    print('root',root.round(4)); 
    for i in range(len(J)):
        d=np.linalg.norm(p[i]-T[i])*1e3
        if d>2 and not b.names[i].endswith('eye'): print(f'{b.names[i]:24} off by {d:5.1f} mm', (p[i]-T[i]).round(3))
    np.savez('out/rig.npz',G=G,p=p,g2=g2)
