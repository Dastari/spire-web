import numpy as np
from scipy import ndimage as nd
z=np.load('out/browcrop.npz'); g=nd.gaussian_filter(z['g'],2); P=z['P']
pt=lambda x,y:(P[int(y),int(x)]*1e3).round(1)
for n,x,y in (('near inner corner',425,352),('near outer corner',140,268),('near iris',258,280),('near upper lid mid',290,240),('near lower lid mid',300,365),('far inner corner',664,415),('far outer corner',885,470),('far iris',740,410),('nose bridge',572,310),('nose tip hl',597,605)): print(n,pt(x,y))
def trace(cols,lo,hi,name):
    out=[]
    for x in cols:
        y0,y1=lo(x),hi(x); s=g[int(y0):int(y1),x]; k=int(np.argmin(s)); base=np.percentile(s,85); th=(base+s[k])/2; a=k
        while a>0 and s[a]<th: a-=1
        b=k
        while b<len(s)-1 and s[b]<th: b+=1
        u,c,l=[P[int(y0)+q,x]*1e3 for q in (a,(a+b)//2,b)]; out.append((x,c[0],c[1],c[2],u[1]-l[1],1-s[k]/base))
    print(name); [print('  px %4d  x %6.1f y %7.1f z %6.1f thick %4.1f dark %.2f'%q) for q in out]
trace(range(215,560,24),lambda x:40+max(0,(x-250))*.22,lambda x:130+max(0,(x-250))*.36,'near'); trace(range(715,935,20),lambda x:195+max(0,x-830)*.25,lambda x:310+max(0,x-850)*.2,'far')
