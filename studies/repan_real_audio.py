# Writes tests/repan-audio.ts: sounds as saved, and where they really are after re-panning the audio itself.
# The test for rule 7 compares core with this, so the expected answers come from audio and not from core.
import numpy as np,pathlib
from common import bp,g,lo,sr
r=np.random.default_rng(1);n=sr*8;F=4096;ROWS=(22,26,30,34,38,42);PANS=(-35,-12.5,20,42)
def verb(x):
    L=int(sr*1.6);env=np.exp(-6.9*np.arange(L)/L);out=[]
    for _ in range(2):
        h=r.normal(size=L)*env;h/=np.sqrt((h**2).sum());m=len(x)+L;out.append(np.fft.irfft(np.fft.rfft(x,m)*np.fft.rfft(h,m),m)[:n])
    return np.stack(out)
dry=bp(r.normal(size=n),200,4000)*(np.arange(n)%(sr//2)<sr//10);wet=verb(dry)
SOUNDS=[('a guitar with reverb',np.stack([dry,dry])/2**.5+.6*wet,ROWS),('reverb alone',wet,ROWS[::2])]
W=np.hanning(F);f=np.fft.rfftfreq(F,1/sr)
def cells(s,row):
    """Position (0 is 50L, 100 is 50R), energy, and how far left and right agree (1 fully, 0 opposite), for each moment and frequency in one row."""
    k=(f>=lo[row])&(f<lo[row]*2**(1/6));L,R=[np.fft.rfft(c[:n//F*F].reshape(-1,F)*W,axis=1)[:,k].ravel() for c in s];a,b=abs(L),abs(R)
    return np.arctan2(b,a)/(np.pi/2)*100,a**2+b**2,(1+np.real(L*np.conj(R))/(a*b+1e-20))/2
def placed(p,e,k):
    """Decision 24: what agrees goes by balance. The rest is spread evenly around its balance, as far each way as there is room."""
    at=np.round(p).astype(int);wide=np.bincount(at,weights=e*(1-k),minlength=101)
    away=np.zeros(101)
    for i in range(101): m=min(i,100-i);away[i-m:i+m+1]+=wide[i]/(2*m+1)
    return np.concatenate([p,np.arange(101)]),np.concatenate([e*k,away])
def passed(p,e): return [e[np.round(p)<=at].sum()/e.sum() for at in range(5,100,10)]
num=lambda v:', '.join('%.6g'%k for k in v);total=max(cells(SOUNDS[0][1],q)[1].sum() for q in ROWS);out=[]
steps=lambda p,e:np.bincount(np.round(p/100*32).astype(int),weights=e/total,minlength=33)
for name,x,rows in SOUNDS:
    for q in rows:
        p,e,k=cells(x,q);moved=[]
        for a in PANS:
            L,R=g(a);p2,e2=placed(*cells(np.stack([x[0]*L,x[1]*R]),q))
            moved.append('      { pan: %g, energy: %.6g, passed: [%s] },'%(a,e2.sum()/total,num(passed(p2,e2))))
        out.append("  {\n    name: '%s',\n    row: %d,\n    kept: [%s],\n    moved: [\n%s\n    ],\n  },"%(name,q,num(steps(*placed(p,e,k))),'\n'.join(moved)))
(pathlib.Path(__file__).parent.parent/'tests/repan-audio.ts').write_text('''// Written by studies/repan_real_audio.py. Do not edit by hand.
// kept: the sound at pan C, over the 33 positions, spread as in decision 24. moved: the same audio really panned, then measured.
// passed: how much of its energy lies up to place 5, 15 and so on to 95, as a share. 0 is 50L and 100 is 50R.
export const repanned = [
'''+'\n'.join(out)+'\n]\n')
