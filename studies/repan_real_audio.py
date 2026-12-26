# Writes tests/repan-audio.ts: a reverby guitar as saved, and where its sound really is after re-panning the audio itself.
# The test for rule 7 compares core with this, so the expected answers come from audio and not from core.
import numpy as np,pathlib
from common import bp,g,lo,sr
r=np.random.default_rng(1);n=sr*8;F=4096;ROWS=(22,26,30,34,38,42);PANS=(-35,-12.5,20,42)
def verb(x):
    L=int(sr*1.6);env=np.exp(-6.9*np.arange(L)/L);out=[]
    for _ in range(2):
        h=r.normal(size=L)*env;h/=np.sqrt((h**2).sum());m=len(x)+L;out.append(np.fft.irfft(np.fft.rfft(x,m)*np.fft.rfft(h,m),m)[:n])
    return np.stack(out)
dry=bp(r.normal(size=n),200,4000)*(np.arange(n)%(sr//2)<sr//10);x=np.stack([dry,dry])/2**.5+.6*verb(dry)
W=np.hanning(F);f=np.fft.rfftfreq(F,1/sr)
def cells(s,row):
    """Position (0 is 50L, 100 is 50R) and energy of each moment and frequency in one row."""
    k=(f>=lo[row])&(f<lo[row]*2**(1/6));L,R=[abs(np.fft.rfft(c[:n//F*F].reshape(-1,F)*W,axis=1))[:,k].ravel() for c in s]
    return np.arctan2(R,L)/(np.pi/2)*100,L**2+R**2
def points(p,e): o=np.argsort(p);c=np.cumsum(e[o])-e[o]/2;return np.interp([.1,.5,.9],c/e.sum(),p[o])
num=lambda v:', '.join('%.6g'%k for k in v);total=max(cells(x,q)[1].sum() for q in ROWS);out=[]
for q in ROWS:
    p,e=cells(x,q);kept=np.bincount(np.round(p/100*32).astype(int),weights=e/total,minlength=33);moved=[]
    for a in PANS:
        L,R=g(a);p2,e2=cells(np.stack([x[0]*L,x[1]*R]),q);moved.append('      { pan: %g, energy: %.6g, points: [%s] },'%(a,e2.sum()/total,num(points(p2,e2))))
    out.append('  {\n    row: %d,\n    kept: [%s],\n    moved: [\n%s\n    ],\n  },'%(q,num(kept),'\n'.join(moved)))
(pathlib.Path(__file__).parent.parent/'tests/repan-audio.ts').write_text('''// Written by studies/repan_real_audio.py. Do not edit by hand.
// kept: the sound at pan C, over the 33 positions. moved: the same audio really panned, then measured.
// points: where 10%, 50% and 90% of its energy has passed, from 0 at 50L to 100 at 50R.
export const repanned = [
'''+'\n'.join(out)+'\n]\n')
