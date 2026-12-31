"""Her own body layer over GNM: symmetric, set from the outline of the reference figure. shape.py base.npz out.npz"""
import sys; sys.path.insert(0,'scripts')
from gnm import *; from scipy.interpolate import PchipInterpolator as Pc; from scipy.ndimage import gaussian_filter1d as gf; from rast import normals
b=Gnm('gnm_body'); H=np.load(sys.argv[1]); v=H['v'].astype(float).copy(); J=H['j'].astype(float).copy(); T=b.V; ix=b.names.index
# --- both sides alike below the jaw
mj=np.array([ix(n.replace('left','#').replace('right','left').replace('#','right')) for n in b.names]); sJ=(J+J[mj]*[-1,1,1])/2; body=[i for i,n in enumerate(b.names) if not ('eye' in n or n=='head')]; J[body]=sJ[body]
k=np.clip((1.50-T[:,1])/.05,0,1)[:,None]; k=k*k*(3-2*k); v=v+k*((v+v[b.mir]*[-1,1,1])/2-v)
arm=b.W[[i for i,n in enumerate(b.names) if any(q in n for q in ('_arm','elbow','hand'))]].sum(0); skin=b.g['skin_exterior']>.5; f=b.tri[skin[b.tri].all(1)]
free=np.clip(1-arm*1.6,0,1); free=free*free*(3-2*free)
# --- trunk: breadth and depth at every height
yk=np.array([.80,.835,.88,.93,.985,1.04,1.09,1.125,1.18,1.235,1.29,1.34,1.40])
br=np.array([.362,.368,.358,.330,.284,.238,.211,.212,.232,.250,.262,.272,.29]); fr=np.array([np.nan]*13)
dp=np.array([.206,.220,.232,.214,.190,.168,.156,.156,.168,.178,.182,.176,.158])
full=np.interp(yk,[.93,1.04,1.24,1.33],[1,1.04,1.035,1.0]); br=br*full; dp=dp*full
ys=np.arange(.70,1.46,.005); a=[];c=[];d=[]
for y in ys:
    n=np.where((abs(v[:,1]-y)<.009)&skin&(arm<.12))[0]; q=v[n]; a.append(np.ptp(q[:,0])); c.append((q[:,2].max()+q[:,2].min())/2); d.append(np.ptp(q[:,2]))
A=Pc(yk,br)(np.clip(ys,.80,1.40))/np.array(a); D=Pc(yk,dp)(np.clip(ys,.80,1.40))/np.array(d)
fade=np.clip((ys-.76)/.07,0,1)*np.clip((1.33-ys)/.08,0,1); A=1+(gf(A,2.5)-1)*fade; D=1+(gf(D,2.5)-1)*np.clip((ys-.76)/.07,0,1)*np.clip((1.39-ys)/.08,0,1); c=gf(np.array(c),4)
hand=b.W[[i for i,n in enumerate(b.names) if 'hand' in n or 'elbow' in n]].sum(0)>.01; w=free*(~hand)
sx=np.interp(v[:,1],ys,A,1,1);sz=np.interp(v[:,1],ys,D,1,1);cz=np.interp(v[:,1],ys,c); v[:,0]*=1+(sx-1)*w; v[:,2]=cz+(v[:,2]-cz)*(1+(sz-1)*w)
# --- limbs: radius along the bone
def limb(j,k,keys,rad,own,xmin=0.):
    global v
    for g,S in ((1,'left'),(-1,'right')):
        o=J[ix(S+j)];e=J[ix(S+k)]-o;L=np.linalg.norm(e);e/=L; m=(own(S))&skin; t=(v-o)@e/L; r=v-o-np.outer(t*L,e); 
        ts=np.linspace(keys[0],keys[-1],24); cs=[];rs=[]
        for q in ts:
            n=np.where(m&(abs(t-q)<.03)&(np.linalg.norm(r,axis=1)<.16))[0]; p=r[n]; ce=(p.max(0)+p.min(0))/2; cs.append(ce); rs.append(np.linalg.norm(p-ce,axis=1).mean())
        cs=np.array(cs); s=gf(Pc(keys,rad)(ts)/np.array(rs),1.2); s=1+(s-1)*np.clip((ts-keys[0])/.12,0,1)*(np.clip((keys[-1]-ts)/.06,0,1) if keys[-1]<.93 else 1)
        k_=np.interp(t,ts,s,1,1); ce=np.stack([np.interp(t,ts,cs[:,i]) for i in range(3)],1); W=np.clip(b.W[[ix(S+j)]+([ix(S+k)] if k!='_elbow' else [])].sum(0)*1.3-.15,0,1)*(np.linalg.norm(r,axis=1)<.2)*(v[:,0]*g>0); v=v+((r-ce)*(k_-1)[:,None])*W[:,None]
limb('_leg','_knee',[.20,.32,.50,.68,.82,.95],[.0885,.0850,.0765,.0665,.0585,.0560],lambda S:b.W[[ix(S+'_leg'),ix(S+'_knee')]].sum(0)>.5)
limb('_knee','_foot',[.05,.15,.27,.42,.60,.78,.90],[.0535,.0520,.0535,.0500,.0410,.0335,.0315],lambda S:b.W[[ix(S+'_knee'),ix(S+'_foot')]].sum(0)>.5)
# --- bust: small, set on the ribs, fuller below than above
B0=v.copy(); N=normals(v,f); hgt=float(sys.argv[3]) if len(sys.argv)>3 else .024
for g in (1,-1):
    x=v[:,0]*g-.074; y=v[:,1]-1.230; rx=np.where(x>0,.066,.056); ry=np.where(y>0,.092,.056); r=np.sqrt((x/rx)**2+(y/ry)**2); low=np.clip(.5-y/.06,0,1); low=low*low*(3-2*low)
    up=np.where(r<1,(1-r**2)**2,0); lo=np.where(r<1,(1-r**2)**1.15,0); h=(up*(1-low)+lo*low)*hgt*(N[:,2]>.05)*np.clip(1-arm*2.5,0,1)*skin
    v=v+h[:,None]*np.array([g*.20,-.10,1.])
lay=v-H['v']; lay[~(k[:,0]>0)]=0; rest=H['rest']+lay; np.savez(sys.argv[2],ident=H['ident'],v=H['v'],j=J,scale=H['scale'],goal=H['goal'],hv=H['hv'],rest=rest)
m=skin&(T[:,1]<1.44); print('own layer below the jaw: mean %.1f mm, 95%% %.1f, max %.1f'%tuple(1e3*q for q in (np.linalg.norm(lay[m],axis=1).mean(),np.percentile(np.linalg.norm(lay[m],axis=1),95),np.linalg.norm(lay[m],axis=1).max())))
from girth import *; fa=b.tri[(skin[b.tri]).all(1)&(arm[b.tri]<.5).all(1)]
for nm,y in (('bust',1.225),('under bust',1.165),('waist',1.10),('hips',.865)): print(nm,np.round(np.array(hull(cut(v,fa,y)))*100,1),end='  ')
print()
