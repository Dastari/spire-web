"""Reads the game's figure.gz."""
import gzip,json,struct,sys
import numpy as np
def load(path=__import__('os').environ.get('FIGURE','../site/data/figure.gz')):
    raw=gzip.decompress(open(path,'rb').read()); n=struct.unpack('<I',raw[:4])[0]
    plan=json.loads(raw[4:4+n]); at=4+n; N=plan['vertices']; m={}
    for k,t,w in [('position','<i2',4),('normal','i1',4),('bone','u1',4),('weight','u1',4),('detail','<u2',4)]:
        m[k]=np.frombuffer(raw,t,N*w,at).reshape(N,w); at+=m[k].nbytes
    words=sum(c['frames']*(len(c['turn'])*4+len(c['move'])*3) for c in plan['clips'])
    m['stream']=np.frombuffer(raw,'<i2',words,at); at+=words*2
    m['index']=np.frombuffer(raw,'<u2',plan['indices'],at).reshape(-1,3)
    return plan,m
if __name__=='__main__':
    plan,m=load(); part=m['position'][:,3]; tp=part[m['index'][:,0]]
    names='SKIN WOOL COTTON LEATHER GOLD STEEL HAIR STOLE FACE IRIS BLACK LIP LINEN LINING APRON SHOE'.split()
    for i,n in enumerate(names): print(n,(tp==i).sum())
    print('total',len(tp)); inv=np.array(plan['inverse']).reshape(-1,4,4)
    J=np.linalg.inv(inv)[:,3,:3]
    for i,n in enumerate(plan['joints']): print(i,n,plan['parents'][i],np.round(J[i],4))
    print([c['name'] for c in plan['clips']])
