"""Skin colour from biology: absorption spectra + the photon table."""
import numpy as np, re, html
import os; C=os.environ.get('WORK','.')+'/'
L=np.arange(400,701,10.)
def rows(f):
    t=html.unescape(re.sub('<[^>]+>',' ',open(C+'dl/omlc/'+f,errors='replace').read()))
    r=[l.split() for l in t.splitlines()]; o=[]
    for x in r:
        try: v=[float(a) for a in x]
        except ValueError: continue
        if len(v)>=2 and 200<v[0]<1100: o.append(v[:3] if len(v)>2 else v)
    return np.array([x for x in o if len(x)==len(o[-1])])
hb=rows('spectra_hemoglobin_summary.html'); HBO=np.interp(L,hb[:,0],hb[:,1])*2.303*150/64500; HB=np.interp(L,hb[:,0],hb[:,2])*2.303*150/64500
T=dict(np.load(C+'mc/table.npz')); TAU,MUD,LAM,TE=T['tau'],T['mud'],T['lam'],float(T['te'])
import os
BASE=float(os.environ.get('B0','.12'))+85.3*np.exp(-(L-154)/66.2)
EU=6.6e11*L**-3.33; PH=2.9e15*L**-4.75
lt=np.log(TAU+.005); lm=np.log(MUD+.1)
def look(tab,tau,mud):
    """tab [9,24,24] at each of the 31 wavelengths"""
    k=np.clip(np.interp(L,LAM,np.arange(len(LAM))),0,len(LAM)-1.001); k0=k.astype(int); kf=k-k0
    a=np.interp(np.log(tau+.005),lt,np.arange(len(lt))); b=np.interp(np.log(mud+.1),lm,np.arange(len(lm)))
    a=np.clip(a,0,len(lt)-1.001); b=np.clip(b,0,len(lm)-1.001); a0=a.astype(int); b0=b.astype(int); af=a-a0; bf=b-b0
    g=np.log(tab+1e-6); r=0
    for i,w in ((0,1-kf),(1,kf)):
        for j,u in ((0,1-af),(1,af)):
            for m,v in ((0,1-bf),(1,bf)): r=r+w*u*v*g[k0+i,a0+j,b0+m]
    return np.exp(r)-1e-6
def pack(mu,R): x=2*mu*R; return (1-np.exp(-x))/np.maximum(x,1e-9)
CAR=np.exp(-.5*((L-452)/22)**2)+.85*np.exp(-.5*((L-482)/16)**2)+.55*np.exp(-.5*((L-425)/20)**2)   # shape only, my own Gaussians after beta-carotene's published peaks at 425, 452 and 480 nm
CAR=CAR/CAR.max()
def spectrum(mel,blood,oxy=.7,eu=.8,car=0.,R=.0015,tab='dry_A',base=1.,extra=0):
    """mel: melanosome fraction, blood: blood volume fraction, eu: share of eumelanin"""
    tau=TE*(mel*(eu*EU+(1-eu)*PH)+base*BASE)
    o=HBO*oxy+HB*(1-oxy); mud=blood*o*pack(o,R)+BASE+car*CAR+extra
    return look(T[tab],tau,mud)
# colour matching: Wyman, Sloan, Shirley 2013, multi-lobe fit to CIE 1931
def g(x,a,m,s1,s2): return a*np.exp(-.5*((x-m)*np.where(x<m,s1,s2))**2)
X=g(L,.362,442,.0624,.0374)+g(L,1.056,599.8,.0264,.0323)+g(L,-.065,501.1,.049,.0382)
Y=g(L,.821,568.8,.0213,.0247)+g(L,.286,530.9,.0613,.0322)
Z=g(L,1.217,437,.0845,.0278)+g(L,.681,459,.0385,.0725)
D65=np.array([82.7549,91.486,93.4318,86.6823,104.865,117.008,117.812,114.861,115.923,108.811,109.354,107.802,104.79,107.689,104.405,104.046,100,96.3342,95.788,88.6856,90.0062,89.5991,87.6987,83.2886,83.6992,80.0268,80.2146,82.2778,78.2842,69.7213,71.6091])
M=np.array([[3.2404542,-1.5371385,-.4985314],[-.9692660,1.8760108,.0415560],[.0556434,-.2040259,1.0572252]])
XYZ=np.array([X,Y,Z])
def toxyz(R,ill=D65): return (R*ill)@XYZ.T/(ill@Y)
WP=toxyz(np.ones_like(L))
WPS=np.array([.95047,1,1.08883])
def rgb(R,ill=D65): 
    x=toxyz(R,ill)*WPS/toxyz(np.ones_like(L),ill); return x@M.T
def lab(xyz,wp=None):
    f=xyz/(WP if wp is None else wp); f=np.where(f>.008856,np.cbrt(np.maximum(f,1e-9)),7.787*f+16/116)
    return np.stack([116*f[...,1]-16,500*(f[...,0]-f[...,1]),200*(f[...,1]-f[...,2])],-1)
def de2000(a,b):
    L1,a1,b1=np.moveaxis(a,-1,0);L2,a2,b2=np.moveaxis(b,-1,0);c=(np.hypot(a1,b1)+np.hypot(a2,b2))/2;G=.5*(1-np.sqrt(c**7/(c**7+25**7)))
    a1=a1*(1+G);a2=a2*(1+G);c1=np.hypot(a1,b1);c2=np.hypot(a2,b2);h1=np.degrees(np.arctan2(b1,a1))%360;h2=np.degrees(np.arctan2(b2,a2))%360
    dh=(h2-h1+180)%360-180;dL=L2-L1;dC=c2-c1;dH=2*np.sqrt(c1*c2)*np.sin(np.radians(dh/2));Lm=(L1+L2)/2;Cm=(c1+c2)/2;hm=(h1+dh/2)%360
    t=1-.17*np.cos(np.radians(hm-30))+.24*np.cos(np.radians(2*hm))+.32*np.cos(np.radians(3*hm+6))-.2*np.cos(np.radians(4*hm-63))
    SL=1+.015*(Lm-50)**2/np.sqrt(20+(Lm-50)**2);SC=1+.045*Cm;SH=1+.015*Cm*t;RC=2*np.sqrt(Cm**7/(Cm**7+25**7));RT=-RC*np.sin(np.radians(60*np.exp(-((hm-275)/25)**2)))
    return np.sqrt((dL/SL)**2+(dC/SC)**2+(dH/SH)**2+RT*dC/SC*dH/SH)
def ita(l): return np.degrees(np.arctan2(l[...,0]-50,l[...,2]))
def hexs(r): 
    r=np.clip(r,0,1); s=np.where(r<=.0031308,12.92*r,1.055*r**(1/2.4)-.055); return '#%02x%02x%02x'%tuple(int(round(v*255)) for v in s)
