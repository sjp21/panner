# Does re-panning the saved spread by math match re-panning the audio itself?
import numpy as np
src=open(__import__('pathlib').Path(__file__).with_name('reverb_spread.py')).read(); exec(src[:src.index('no=lambda')])
no=lambda:rng.normal(size=n);env=(np.arange(n)%(sr//2)<sr//10).astype(float);gt=bp(no(),200,4000)*env
F=1024
def cells(s):
    k=len(s[0])//F; w=np.hanning(F); L,R=[np.abs(np.fft.rfft(x[:k*F].reshape(k,F)*w,axis=1)) for x in s]
    return np.arctan2(R,L).ravel(),(L**2+R**2).ravel()
def hist(t,e,B): return np.histogram(t,bins=B,range=(0,np.pi/2),weights=e)[0]
s0=pan(gt,0)+.6*verb(gt)
for p in(-35,12,35):
    a=(p+50)/100*np.pi/2; gl,gr=np.cos(a)*2**.5,np.sin(a)*2**.5
    t,e=cells(np.array([s0[0]*gl,s0[1]*gr])); true_e=e.sum(); q=lambda h,B:np.interp([.1,.5,.9],np.cumsum(h)/h.sum(),(np.arange(B)+1)/B*100-50)
    for B in(33,101):
        h=hist(*cells(s0),B); c=(np.arange(B)+.5)/B*np.pi/2
        t2=np.arctan2(gr*np.sin(c),gl*np.cos(c)); e2=h*((gl*np.cos(c))**2+(gr*np.sin(c))**2)
        print(f"pan {p:>3}, {B:>3} steps: energy error {10*np.log10(e2.sum()/true_e):+.3f} dB; 10/50/90% points math",np.round(q(hist(t2,e2,B),B),1),"audio",np.round(q(hist(t,e,B),B),1))
# The 33 evenly spaced positions chosen later, exact 50L, C and 50R included. Each spread point is taken in the middle of its step.
P=33;c=np.arange(P)/(P-1)*np.pi/2;t,e=cells(s0);h=np.bincount(np.round(t/(np.pi/2)*(P-1)).astype(int),weights=e,minlength=P)
def points(t,e): o=np.argsort(t);k=np.cumsum(e[o])-e[o]/2;return np.interp([.1,.5,.9],k/e.sum(),t[o]/(np.pi/2)*100-50)
for p in(-35,12,35):
    a=(p+50)/100*np.pi/2; gl,gr=np.cos(a)*2**.5,np.sin(a)*2**.5; t,e=cells(np.array([s0[0]*gl,s0[1]*gr]))
    t2=np.arctan2(gr*np.sin(c),gl*np.cos(c)); e2=h*((gl*np.cos(c))**2+(gr*np.sin(c))**2); m,u=points(t2,e2),points(t,e)
    print(f"pan {p:>3}, 33 even positions: energy error {10*np.log10(e2.sum()/e.sum()):+.3f} dB; largest position error {abs(m-u).max():.2f}")
