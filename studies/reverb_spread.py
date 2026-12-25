# Synthetic check: can L/R levels per time-frequency cell recover pan position and reverb spread?
import numpy as np
rng=np.random.default_rng(1);sr=48000;n=sr*8;N=4096;H=1024
def bp(x,lo,hi):
    X=np.fft.rfft(x);f=np.fft.rfftfreq(len(x),1/sr);X[(f<lo)|(f>hi)]=0;return np.fft.irfft(X,len(x))
def pan(x,p): # x stereo(2,n) or mono; equal-power, p -50..50
    a=(p+50)/100*np.pi/2; return np.stack([np.cos(a)*x,np.sin(a)*x])
def verb(x,t=1.6):
    L=int(sr*t);env=np.exp(-6.9*np.arange(L)/L);out=[]
    for _ in range(2):
        h=rng.normal(size=L)*env;h/=np.sqrt((h**2).sum());m=len(x)+L;out.append(np.fft.irfft(np.fft.rfft(x,m)*np.fft.rfft(h,m),m)[:len(x)])
    return np.stack(out)
def hist(s,lo,hi):
    w=np.hanning(N);fr=[(np.fft.rfft(s[0,i:i+N]*w),np.fft.rfft(s[1,i:i+N]*w)) for i in range(0,n-N,H)]
    L=np.abs([a for a,_ in fr]);R=np.abs([b for _,b in fr]);f=np.fft.rfftfreq(N,1/sr);k=(f>=lo)&(f<=hi);L,R=L[:,k],R[:,k]
    p=np.arctan2(R,L)/(np.pi/2)*100-50;e=L**2+R**2;h,_=np.histogram(p,bins=np.arange(-52.5,55,5),weights=e);h/=h.sum()
    c=(p*e).sum()/e.sum();q=np.argsort(p.ravel());cs=np.cumsum(e.ravel()[q])/e.sum();return c,p.ravel()[q][np.searchsorted(cs,.1)],p.ravel()[q][np.searchsorted(cs,.9)]
def show(name,s,lo,hi): c,a,b=hist(s,lo,hi);print(f"{name:58s} centre {c:6.1f}   80% of energy {a:6.1f} to {b:6.1f}")
no=lambda:rng.normal(size=n)
env=(np.arange(n)%(sr//2)<sr//10).astype(float)
bass=bp(no(),50,150);gt=bp(no(),200,4000)*env
show("bass at 31L, dry",pan(bass,-31),40,200)
show("guitar at 35R, dry",pan(gt,35),200,4000)
for wet in(.1,.3,.6): show(f"guitar 35R + wide centred reverb, wet {wet}",pan(gt,35)*1+wet*verb(gt),200,4000)
a,b=bp(no(),200,4000),bp(no(),200,4000)
show("MASTER ONLY: doubles at 35L and 35R summed",pan(a,-35)+pan(b,35),200,4000)
