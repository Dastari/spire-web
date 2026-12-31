"""Photon records -> table of reflectance and radius against absorption."""
import numpy as np, sys
from numba import njit, prange, set_num_threads
set_num_threads(12)
TE=.0075; N=400000
TAU=np.r_[0,np.geomspace(.01,8,23)]      # epidermal absorption x thickness
MUD=np.r_[0,np.geomspace(.15,150,23)]     # dermal absorption, 1/cm
R0=np.geomspace(.0005,3,120)              # radius bins, cm
@njit(parallel=True,fastmath=True)
def run(rec,tau,mud,te,r0):
    a=np.zeros((len(tau),len(mud))); m1=np.zeros_like(a); h=np.zeros((len(tau),len(mud),len(r0)+1))
    for i in prange(len(tau)):
        me=tau[i]/te
        for p in range(len(rec)):
            r,le,ld,w=rec[p]; we=w*np.exp(-me*le); b=np.searchsorted(r0,r)
            for j in range(len(mud)):
                v=we*np.exp(-mud[j]*ld); a[i,j]+=v; m1[i,j]+=v*r; h[i,j,b]+=v
    return a,m1/a,h
out={}
for name in ('dry','wet'):
    f=open(f'mc/{name}.bin','rb'); A=[];M=[];H=[]
    while True:
        c=f.read(8)
        if not c: break
        c=np.frombuffer(c,'<i8')[0]; rec=np.frombuffer(f.read(16*c),'<f4').reshape(-1,4).astype(np.float32)
        a,m,h=run(rec,TAU.astype(np.float32),MUD.astype(np.float32),TE,R0.astype(np.float32)); A.append(a/N);M.append(m);H.append(h/N)
    out[name+'_A']=np.array(A); out[name+'_r']=np.array(M); out[name+'_h']=np.array(H)
np.savez('mc/table.npz',tau=TAU,mud=MUD,r0=R0,te=TE,lam=np.array([400,430,460,500,540,580,620,660,700]),**out)
print(out['dry_A'][4][::4,::4].round(4)); print((out['dry_r'][4][::4,::4]*10).round(3),'mm mean radius, 540nm'); print((out['dry_r'][7][::4,::4]*10).round(3),'660nm')
print('wet/dry',(out['wet_A'][4]/out['dry_A'][4])[::4,::4].round(3))
