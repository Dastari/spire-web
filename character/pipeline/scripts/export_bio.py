"""spectra + photon table -> character/data/biology.json.gz (derived numbers only)"""
import sys,json,gzip; sys.path.insert(0,'scripts'); from bio import *
W=(XYZ*D65)/(D65@Y)*(WPS/WP)[:,None]; W=M@W
r=lambda a,n: np.round(np.asarray(a,float),n).tolist()
o=dict(L=r(L,0),hbo=r(HBO,4),hb=r(HB,4),car=r(CAR,5),base=r(BASE,5),eu=r(EU,3),ph=r(PH,3),te=TE,tau=r(TAU,6),mud=r(MUD,6),lam=r(LAM,0),W=r(W,7),A=r(T['dry_A'].ravel(),5),r=r(T['dry_r'].ravel()*10,4),wetA=None)
f1,f2=np.load('out/fit-nist.npz'),np.load('out/fit-issa.npz'); print(f1['P'][:2],f2['P'][:2],f2['info'][:3])
# reference set for the page's own colour check: measured colour (linear sRGB, D65) and fitted numbers
o['check']=dict(nist=dict(rgb=r(rgb(f1['S']),5),P=r(f1['P'],5)),issa=dict(rgb=r(rgb(f2['S'][::6]),5),P=r(f2['P'][::6],5)))
z=gzip.compress(json.dumps(o,separators=(',',':')).encode(),9); open(os.environ.get('DATA','../character/data/')+'biology.gz','wb').write(z); print(len(z)/1e3,'KB'); print('white',W.sum(1))
