"""Stage 2: maps in texture space, three layers (head, body, arms). maps.py <layer>  -> out/map-<layer>.npz"""
import sys; sys.path.insert(0,'scripts')
from anim import *; from sculpt import curve,spline; from numba import njit; from scipy import ndimage as nd
@njit(cache=True)
def ras(P,F,A,h,w,k):
    o=np.zeros((h,w,k),np.float32); m=np.zeros((h,w),np.uint8)
    for t in range(len(F)):
        x0,y0=P[t,0];x1,y1=P[t,1];x2,y2=P[t,2]; ar=(x1-x0)*(y2-y0)-(x2-x0)*(y1-y0)
        if abs(ar)<1e-12: continue
        for y in range(max(0,int(np.floor(min(y0,y1,y2)))),min(h-1,int(np.ceil(max(y0,y1,y2))))+1):
            for x in range(max(0,int(np.floor(min(x0,x1,x2)))),min(w-1,int(np.ceil(max(x0,x1,x2))))+1):
                u=((x1-x)*(y2-y)-(x2-x)*(y1-y))/ar; v=((x2-x)*(y0-y)-(x0-x)*(y2-y))/ar; q=1-u-v
                if u<-.02 or v<-.02 or q<-.02: continue
                a,b,c=F[t]
                for i in range(k): o[y,x,i]=u*A[a,i]+v*A[b,i]+q*A[c,i]
                m[y,x]=1
    return o,m
def ss(a,b_,x): t=np.clip((x-a)/(b_-a),0,1); return t*t*(3-2*t)
def main(L):
    D=np.load('out/hi.npz'); g=np.load('out/hi-groups.npz'); J=np.load('out/base-surface.npz')['J']; S=2048; rng=np.random.default_rng(11+L)
    F=D['F'][D['FL']==L]; FU=D['FU'][D['FL']==L]*S-.5; W=g['W']; names=b.names; jw=lambda *k:W[:,[ix(n) for n in names if any(q in n for q in k)]].sum(1)
    att=np.c_[D['V'],D['Na'],D['sc'],D['cur'],D['a0'],D['a1'],D['th'],np.clip(g['upper_lip']+g['lower_lip'],0,1),g['ears'],g['nose_region'],g['head'],jw('hand'),jw('elbow'),jw('_arm'),D['scalp']].astype(np.float32)
    O,m=ras(FU,F.astype(np.int64),att,S,S,att.shape[1]); i=nd.distance_transform_edt(m==0,return_distances=False,return_indices=True); O=O[tuple(i)]
    P=O[...,:3];N=O[...,3:6]; N=N/np.linalg.norm(N,axis=2,keepdims=True); sc,cur,a0,a1,th,lip,ear,nose,head,hand,elb,uarm,scalp_=[O[...,k] for k in range(6,19)]
    x,y,z=P[...,0],P[...,1],P[...,2]; ax=np.abs(x); wr=np.zeros((S,S),np.float32); vein=np.zeros((S,S),np.float32); nail=np.zeros((S,S),np.float32); thick=np.zeros((S,S),np.float32)
    def line(pts,depth,r,box=None,taper=(1,1),out=None):
        """engraved line through 3-D points, metres"""
        pts=np.asarray(pts,float); lo,hi=pts.min(0)-4*r,pts.max(0)+4*r; k=np.flatnonzero(((P>lo)&(P<hi)).all(2).ravel())
        if not len(k): return
        (wr if out is None else out).ravel()[k]+=depth*curve(P.reshape(-1,3)[k],pts,r,taper)
    ip=P[::4,::4].reshape(-1,3); iN=N[::4,::4].reshape(-1,3); im=m[::4,::4].ravel()>0; ip,iN=ip[im],iN[im]
    def on(px,py,face=1):
        k=iN[:,2]*face>.1; q=ip[k]; j=np.argsort((q[:,0]-px)**2+(q[:,1]-py)**2)[:3]; return q[j].mean(0)
    def srf(pts,face=1): return spline([on(a,c,face) for a,c in pts],18)
    e=(J[ix('left_eye')]*[1,1,1]+J[ix('right_eye')]*[-1,1,1])/2; mel=np.ones((S,S),np.float32); blood=np.ones((S,S),np.float32); dark=np.zeros((S,S),np.float32); blush=np.zeros((S,S),np.float32); seb=np.full((S,S),.15,np.float32); sun=np.zeros((S,S),np.float32); brow=np.zeros((S,S),np.float32); scalp=np.zeros((S,S),np.float32)
    G2=lambda p,r:np.exp(-.5*((P-np.asarray(p))**2/np.square(r)).sum(2))
    if L==0:
        eye=lambda gx,gy,s:np.array([s*(e[0]+gx),e[1]+gy])
        for k,yy in enumerate((.036,.0445,.0535)): line(srf([(-.036+.004*k,e[1]+yy-.002),(-.018,e[1]+yy+.001),(0,e[1]+yy-.0008),(.018,e[1]+yy+.001),(.036-.004*k,e[1]+yy-.002)]),-.00016,.0011)
        for s in (1,-1):
            line(srf([(s*.0085,e[1]+.0105),(s*.0068,e[1]+.018),(s*.0085,e[1]+.025)]),-.00016,.0010)
            for a in (-.9,-.35,.15,.6): c0=eye(.0185,-.001+.004*a,s); line(srf([c0,(c0[0]+s*.007,c0[1]+.0045*a-.001),(c0[0]+s*.0135,c0[1]+.0095*a-.0022)]),-.00015,.0007)
            for k,(d,a) in enumerate(((-.0088,.8),(-.0125,1.))): line(srf([eye(-.013,d+.002,s),eye(-.004,d-.0015,s),eye(.006,d-.001,s),eye(.014,d+.003,s)]),-.00016*a,.0009)
            line(srf([(s*.0195,1.5945),(s*.0255,1.5855),(s*.0300,1.5745),(s*.0315,1.566)]),-.00042,.0022); line(srf([(s*.0258,1.5625),(s*.0285,1.555),(s*.0290,1.547)]),-.00022,.0016)
        for yy,q in ((1.505,.0003),(1.482,.00034)): line([(.055*np.sin(t),yy+.006*(1-np.cos(t))*1.2+.0015*np.sin(3*t),on(.055*np.sin(t),yy)[2]) for t in np.linspace(-1.0,1.0,22)],-q,.0013)
        # lips: upright furrows
        l=np.clip(lip,0,1); l=nd.gaussian_filter(l,2.); u=x*1000; n1=np.interp(u.ravel(),np.arange(-40,40,.42),nd.gaussian_filter1d(rng.standard_normal(191),.6)).reshape(S,S); wr+=(l*(np.clip(n1,-2,2)*.00007-.00003)).astype(np.float32)
        lipm=ss(.25,.75,l)
        # regions, from the measured site differences
        mel*=1-.12*G2((0,1.602,.15),(.02,.03,.03)); eyem=sum(G2((s*(e[0]+.002),e[1]-.004,e[2]+.012),(.017,.011,.02)) for s in (1,-1)); mel*=1+.22*np.clip(eyem,0,1); neck=ss(1.545,1.515,y)*ss(.02,.0,ear); mel*=1-.10*neck
        nz=G2((0,1.592,.152),(.016,.013,.022)); ck=sum(G2((s*.043,1.597,.112),(.020,.017,.03)) for s in (1,-1)); ch=G2((0,1.535,.12),(.018,.012,.03)); fh=G2((0,1.665,.125),(.045,.02,.04)); ea=np.clip(ear,0,1)
        blood*=1+.62*nz+.36*ck+.30*ch+.05*fh+.22*ea; mel*=1+.16*ea; blood*=1-.42*neck; blood*=1+.25*np.clip(eyem,0,1)
        dark=sum(G2((s*(e[0]-.004),e[1]-.0125,e[2]+.012),(.0125,.0055,.02)) for s in (1,-1)); dark=np.clip(dark,0,1); blush=np.clip(ck*1.05+.45*nz+.35*ea+.18*ch,0,1)
        seb=np.clip(.32+.68*np.clip(nz+G2((0,1.612,.15),(.010,.024,.03)),0,1)+.52*G2((0,1.66,.13),(.03,.022,.04))+.35*ch-.02*ck+.22*ea-.2*neck,0,1); sun=np.clip(.35+.75*np.clip(sum(G2((s*.030,1.601,.12),(.024,.014,.03)) for s in (1,-1)),0,1)+.5*G2((0,1.612,.15),(.012,.02,.03))+.22*fh-.25*neck-.5*np.clip(eyem,0,1),0,1)
        # brows, stroke by stroke
        big=2; can=np.zeros((S*big,S*big),np.float32); import cv2
        t3=P.reshape(-1,3); idx=np.flatnonzero(((ax>.004)&(ax<.066)&(y>e[1]+.004)&(y<e[1]+.036)&(z>.085)&(m>0)).ravel()); from scipy.spatial import cKDTree; tr=cKDTree(t3[idx]); 
        def px(p): d,j=tr.query(p); j=idx[j]; return np.array([j%S,j//S],float)
        path=spline([(.0118,e[1]+.0136),(.020,e[1]+.0158),(.033,e[1]+.0190),(.0445,e[1]+.0180),(.0550,e[1]+.0126)],60)
        for s in (1,-1):
            for k in range(760):
                t=rng.random()**.92; c=path[int(t*59)]; hw=.0027*(1-.74*t**1.5)*(.62+.38*min(1,t/.14)); o=rng.uniform(-1,1)*hw*(1 if rng.random()<.9 else 1.35); tan=path[min(59,int(t*59)+1)]-path[max(0,int(t*59)-1)]; tan/=np.linalg.norm(tan)+1e-9; nr=np.array([-tan[1],tan[0]])
                lift=np.interp(t,[0,.15,.5,1],[1.25,.75,.35,.02])-(o/hw)*.55; dr=tan*np.cos(lift)+nr*np.sin(lift); ln=np.interp(t,[0,.2,.7,1],[.0052,.0072,.0070,.0048])*rng.uniform(.7,1.1); a=c+nr*o-dr*ln*.35; pts=[]
                for q in np.linspace(0,1,6): r=a+dr*ln*q+tan*.0012*q*q; pts.append(px([s*r[0],r[1],on(s*r[0],r[1])[2]]) if q in (0,1) else None)
                p0,p1=pts[0],pts[-1]
                if np.linalg.norm(p1-p0)>90: continue
                bow=np.array([-(p1-p0)[1],(p1-p0)[0]])*.10*rng.uniform(-1,1); qq=[(p0*(1-u)**2+2*u*(1-u)*((p0+p1)/2+bow)+p1*u*u) for u in np.linspace(0,1,8)]; q_=np.round(np.array(qq)*big*16+8).astype(np.int32); lay_=np.zeros_like(can); cv2.polylines(can,[q_[:6].reshape(-1,1,2)],False,float(rng.uniform(.7,1)),1,cv2.LINE_AA,4); cv2.polylines(can,[q_[5:].reshape(-1,1,2)],False,.55,1,cv2.LINE_AA,4)
        brow=cv2.resize(np.clip(can,0,1),(S,S),interpolation=cv2.INTER_AREA); soft=nd.gaussian_filter(brow,5); brow=np.clip(brow+.55*np.clip(soft*1.2,0,.5),0,1)
        # scalp under the hair
        hairline=ss(1.690,1.700,y-.10*np.clip(ax-.035,0,1)*0+np.clip(.03-z,0,.2)*.62+.20*np.clip(ax-.045,0,.1)); back=ss(.02,-.01,z)*ss(1.555,1.575,y); scalp=np.clip(scalp_,0,1)
        thick=lipm*0
    if L!=0:
        back_=N[...,2]<0; out=np.sign(x)*N[...,0]
        for s,Sd in ((1,'left'),(-1,'right')):
            side=(x*s>0)
            if L==2:
                Hn=J[ix(Sd+'_hand')];El=J[ix(Sd+'_elbow')];Ar=J[ix(Sd+'_arm')]; mc=[J[ix(f'{Sd}_hand_{f}_1')] for f in ('index','middle','ring','pinky')]; ax1=mc[1]-Hn; ax1/=np.linalg.norm(ax1); acr=mc[0]-mc[3]; up_=np.cross(ax1,acr)*s; up_/=np.linalg.norm(up_)
                pr=[k for k in np.flatnonzero((np.linalg.norm(ip-mc[1],axis=1)<.03))]; # which way is the back of the hand: away from where the fingers curl
                tip=J[ix(f'{Sd}_hand_middle_4')]-J[ix(f'{Sd}_hand_middle_2')]; curl=np.dot(tip/np.linalg.norm(tip),up_); up_=-up_ if curl>0 else up_
                hd_=(hand>.5)&side; dor=(N*up_).sum(2); pal=hd_*ss(.15,-.35,dor); thick=np.maximum(thick,pal); mel=mel*(1-.72*pal); blood=blood*(1+.55*pal); sun+=hd_*ss(-.1,.5,dor)*.62
                tr2=ip[(ip[:,0]*s>0)]; from scipy.spatial import cKDTree
                Nn2=iN[(ip[:,0]*s>0)]; dk=(Nn2@up_)>.3; trd=cKDTree(tr2[dk]); trp=cKDTree(tr2[(Nn2@up_)<-.3]); snapd=lambda p:tr2[dk][trd.query(p,k=3)[1]].mean(0); snapp=lambda p:tr2[(Nn2@up_)<-.3][trp.query(p,k=3)[1]].mean(0)
                fP=P.reshape(-1,3); fN=N.reshape(-1,3); fh=hd_.ravel()
                for f in ('thumb','index','middle','ring','pinky'):
                    j=[J[ix(f'{Sd}_hand_{f}_{k}')] for k in (1,2,3,4)]; jj=np.array(j); sel=np.flatnonzero(fh&((fP>jj.min(0)-.035)&(fP<jj.max(0)+.035)).all(1)); Q=fP[sel]; NQ=fN[sel]; dd=NQ@up_; W_=np.zeros(len(sel)); B_=np.zeros(len(sel)); M_=np.ones(len(sel)); O_=np.zeros(len(sel))
                    # only this finger: nearest of the five bone lines
                    def seg(j_): 
                        o=np.full(len(Q),9.)
                        for a_,b__ in zip(j_[:-1],j_[1:]): d_=b__-a_; t_=np.clip((Q-a_)@d_/(d_@d_),0,1.3); o=np.minimum(o,np.linalg.norm(Q-a_-t_[:,None]*d_,axis=1))
                        return o
                    mine=seg(j); 
                    for f2 in ('thumb','index','middle','ring','pinky'):
                        if f2!=f: mine=np.where(seg([J[ix(f'{Sd}_hand_{f2}_{k}')] for k in (1,2,3,4)])<mine,9.,mine)
                    own_=mine<.02
                    for k in (1,2):
                        a=j[k];d=j[k]-j[k-1]; d2=j[k+1]-j[k]; d=d/np.linalg.norm(d)+d2/np.linalg.norm(d2); d/=np.linalg.norm(d); q=Q-a; near=own_&(np.linalg.norm(q,axis=1)<.016); t=q@d
                        W_+=np.where(near,ss(.1,.6,dd)*np.exp(-.5*(t/.0042)**2)*(-.00016+.00016*np.cos(2*np.pi*t/.0021+1.2*np.sin(q@np.cross(d,up_)*420))),0)+np.where(near,ss(-.1,-.5,dd)*-.00038*np.exp(-.5*(t/.0008)**2),0)
                        kn_=np.linalg.norm(q-up_*.006,axis=1); B_+=.55*np.exp(-.5*(kn_/.0085)**2)*ss(0,.5,dd); M_*=1+.30*np.exp(-.5*(kn_/.008)**2)*ss(0,.5,dd)
                    d=j[3]-j[2]; d/=np.linalg.norm(d); ac=np.cross(d,up_); ac/=np.linalg.norm(ac); u2=np.cross(ac,d); u2*=np.sign(u2@up_); rel=ip-j[2]; al=rel@d; per=np.linalg.norm(rel-al[:,None]*d,axis=1); end=al[(per<.0085)&(al>0)&(al<.05)].max(); q=Q-j[2]; t=q@d; w=q@ac; hh=q@u2; nn_=NQ@u2; width=.0058 if f=='thumb' else .0043 if f=='pinky' else .0050; base=end-(.0138 if f=='thumb' else .0102 if f=='pinky' else .0120); tt=(t-base)/(end-.0004-base)
                    rr=(np.abs(w)/width)**3.0+np.abs(np.clip(2*tt-1,-3,3))**3.0; on_=(hh>-.002)&(nn_>.12)&own_&(t>0); O_=np.where(on_,ss(1.12,.92,rr),0); W_+=np.where(on_,-.00030*np.exp(-.5*((rr-1.12)/.16)**2),0)+np.where(on_,.00012*ss(1.05,.8,rr),0); B_+=.35*np.exp(-.5*(np.linalg.norm(Q-j[3],axis=1)/.009)**2); print(f,'nail texels',int((O_>.5).sum()))
                    wr.ravel()[sel]+=W_.astype(np.float32); blood.ravel()[sel]+=B_.astype(np.float32); mel.ravel()[sel]*=M_.astype(np.float32); nail.ravel()[sel]=np.maximum(nail.ravel()[sel],O_)
                for a,c in ((0,1),(1,2),(2,3)):   # veins on the back of the hand
                    w0=(mc[a]+mc[c])/2-ax1*.010; mid=Hn+ax1*.035+(mc[a]-mc[3])*.18+(mc[a]+mc[c]-mc[1]-mc[2])*.18; pts=spline([snapd(w0+up_*.01),snapd((w0+mid)/2+up_*.01+np.cross(ax1,up_)*.003*rng.normal()),snapd(mid+up_*.012),snapd(Hn+up_*.012+(mc[a]-mc[2])*.12)],16); line(pts,1.,.0012,out=vein,taper=(1,0))
                for a in range(4): pts=np.array([snapd(Hn+up_*.02+(mc[a]-Hn)*u_) for u_ in np.linspace(.25,.95,8)]); line(pts,.00045,.0017,taper=(1,1))   # tendons
                pw=[snapp(mc[0]*.75+Hn*.25-up_*.01),snapp((mc[1]+Hn)/2-up_*.01),snapp(mc[2]*.35+Hn*.65-up_*.01)]; line(spline(pw,14),-.0005,.0011); line(spline([snapp(mc[0]*.82+Hn*.18-up_*.01+acr*.10),snapp(mc[1]*.72+Hn*.28-up_*.01),snapp(mc[3]*.72+Hn*.28-up_*.01)],14),-.0004,.0010); line(spline([snapp(mc[0]*.9+Hn*.1-up_*.01+acr*.12),snapp(mc[0]*.55+Hn*.45+acr*.02-up_*.01),snapp(mc[0]*.2+Hn*.8-up_*.01)],14),-.0005,.0011)
                # forearm: inner side paler, veins showing there
                fo=El-Hn; Lf=np.linalg.norm(fo); fo/=Lf; t=(P-Hn)@fo; vol=(N*(-up_)).sum(2); arm_=(t>.0)&side&(hand<.5); inner=arm_*ss(-.2,.6,vol)*ss(Lf+.12,Lf,t); mel*=1-.30*inner; blood*=1-.28*inner; sun+=arm_*(.45*ss(.3,-.5,vol)+.05)*ss(Lf+.30,Lf,t)
                trv=cKDTree(tr2[(Nn2@(-up_))>.35]); sv=lambda p:tr2[(Nn2@(-up_))>.35][trv.query(p,k=3)[1]].mean(0); sidev=np.cross(fo,up_)
                for off,am in ((.010,.9),(-.006,.75),(.022,.5)): pts=spline([sv(Hn+fo*(.012+.24*u_*.92)+sidev*(off*(.6+u_)+.0035*np.sin(5*u_+off*300))-up_*.03) for u_ in np.linspace(0,1,7)],26); line(pts,am,.0015,out=vein)
                for k,yk in enumerate((.004,.010)): line(spline([sv(Hn+fo*yk+sidev*q_-up_*.02) for q_ in (-.02,-.007,.007,.02)],12),-.0003,.0008)
                t=np.linalg.norm(P-(El+np.array([0,0,-.036])),axis=2); wr+=np.where(side,-.00020*np.exp(-.5*(t/.016)**2)*(1+np.cos(2*np.pi*y/.0032+2*np.sin(x*260))),0); mel*=1+np.where(side,.35*np.exp(-.5*(t/.018)**2),0); blood*=1+np.where(side,.45*np.exp(-.5*(t/.018)**2),0)
            else:
                K=J[ix(Sd+'_knee')]; Fo=J[ix(Sd+'_foot')]; t=np.linalg.norm((P-(K+np.array([0,.005,.05])))*[1,1,.7],axis=2); wr+=np.where(side,-.00016*np.exp(-.5*(t/.020)**2)*(1+np.cos(2*np.pi*y/.0040+1.5*np.sin(x*200))),0); mel*=1+np.where(side,.25*np.exp(-.5*(t/.022)**2),0); blood*=1+np.where(side,.35*np.exp(-.5*(t/.024)**2),0)
                sole=side*(y<.06)*ss(-.3,-.75,N[...,1]); thick=np.maximum(thick,sole); mel*=1-.7*sole; blood*=1+.4*sole; blood*=1+np.where(side&(y<.12),.25,0)
                trf=ip[(ip[:,0]*s>0)&(iN[:,1]>.2)&(ip[:,1]<.12)]; Tb=J[ix(Sd+'_toe_base')]
                from scipy.spatial import cKDTree
                if len(trf)>10:
                    tq=cKDTree(trf)
                    for o_ in (-.012,.004,.018): line(spline([trf[tq.query(Fo*(1-u_)+Tb*u_+np.array([o_,.04,0]),k=3)[1]].mean(0) for u_ in (.2,.5,.8)],14),.8,.0016,out=vein)
        if L==1:
            blood*=.72; sun+=.10+.30*ss(1.30,1.40,y)*np.clip(N[...,1]+.6,0,1)+.12*(y<.5); mel*=1-.10*ss(.55,.8,y)*ss(1.40,1.2,y); blush=.35*ss(1.28,1.38,y)*ss(1.47,1.42,y)*(N[...,2]>0); seb+=.15*ss(1.25,1.38,y)
        else: mel*=1.0; blood*=.95; sun=np.clip(sun,0,1)
        lipm=np.zeros((S,S),np.float32)
    # finger strokes of cloth masks are left to the page. smooth maps go out at half size
    dn=lambda a:np.asarray(a,np.float32).reshape(S//2,2,S//2,2).mean((1,3)); sm=lambda a,r:nd.gaussian_filter(np.asarray(a,np.float32),r)
    vein=np.clip(sm(vein,1.2),0,1); sculptm=sc
    np.savez(f'out/map-{L}.npz',m=m,sc=dn(sculptm),wr=wr.astype(np.float32),nail=dn(nail),lip=dn(lipm),seb=dn(sm(seb,3)),sun=dn(sm(np.clip(sun,0,1),4)),mel=dn(sm(mel,3)),blood=dn(sm(blood,3)),dark=dn(sm(dark,2)),blush=dn(sm(blush,3)),vein=dn(vein),thick=dn(sm(thick,2)),brow=brow.astype(np.float32),scalp=dn(sm(scalp,2)),a0=dn(a0),a1=dn(a1),th=dn(th),cur=dn(cur),P=P[::2,::2].astype(np.float32),N=N[::2,::2].astype(np.float32),lap=np.clip(ear,0,1)[::2,::2])
    print(L,'filled %.2f'%m.mean(),'wrinkle mm',np.percentile(wr*1e3,[.1,50,99.9]).round(3),'mel',mel.min().round(2),mel.max().round(2),'blood',blood.min().round(2),blood.max().round(2))
main(int(sys.argv[1]))
