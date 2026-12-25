# How long should the analysis window be? Bass tones, a downbeat kick, and whether levels match where two windows meet.
from common import *
print('--- BASS: share of a tone in its own row (60 Hz, 42 Hz) / kick booked to the bar before / rows below 250 Hz')
def low(x): X=np.fft.rfft(x);m=len(x)//8;return np.fft.irfft(X[:m//2+1],m)/8  # same as listening at one eighth of the rate
t=np.arange(sr*4)/sr;bar=2.0;x=np.zeros(sr*6);u=np.arange(int(.4*sr))/sr;kick=np.sin(2*np.pi*(50*u+1.8*(1-np.exp(-u/.03))))*np.exp(-u/.12);x[2*sr:2*sr+len(kick)]=kick
for nm,N,fs,f in(('85 ms, full rate',4096,sr,lambda z:z),('171 ms, full rate',8192,sr,lambda z:z),('341 ms, full rate',16384,sr,lambda z:z),('341 ms, one eighth rate',2048,sr//8,low)):
    o=[]
    for hz in(60,42):
        i=int(np.log2(hz/20)*6);c=lo[i]*2**(1/12);S=rowsum(f(np.sin(2*np.pi*c*t)),N,N//4,fs)[0].sum(0);o.append(100*S[i]/S.sum())
    S,T=rowsum(f(x),N,N//4,fs);e=S.sum(1);print(f' {nm:24s} {o[0]:3.0f}% {o[1]:3.0f}%   {100*e[T<bar].sum()/e.sum():4.1f}%   total {10*np.log10(e.sum()/((kick**2).sum()/sr)):+.2f} dB')
z=r.normal(size=sr*40);A=rowsum(low(z),2048,512,sr//8);B=rowsum(z,4096,1024,sr);k=(lo>150)&(lo<400);print(' join, noise, dB difference by row',dict(zip(lo[k].round().astype(int).tolist(),np.round(10*np.log10((A[0].sum(0)/A[0].shape[0]/(512/6000))[k]/(B[0].sum(0)/B[0].shape[0]/(1024/48000))[k]),2).tolist())))
S,T=rowsum(x,16384,4096,sr);e=S.sum(1);h=16384/2/sr;print(' downbeat kick, counting only 341 ms windows that fit fully inside its bar: %+.1f dB'%(10*np.log10(e[(T-h>=bar)&(T+h<=2*bar)].sum()/e.sum())))
