# Can 1/6-octave rows be measured at the low end? For a steady tone in the middle of a row,
# how much of its energy lands in that row, and how far does the rest spill?
import numpy as np
sr=48000; edges=20*2**(np.arange(61)/6); mid=np.sqrt(edges[:-1]*edges[1:]); rng=np.random.default_rng(1)
def rows_fft(x,N):
    w=np.hanning(N); P=np.mean([np.abs(np.fft.rfft(x[i:i+N]*w))**2 for i in range(0,len(x)-N+1,N//2)],axis=0)
    # share each bin across the rows its width covers, so narrow rows are never simply empty
    c=np.r_[0,np.cumsum(P)]; f=(np.arange(len(P)+1)-.5)*sr/N
    return np.diff(np.interp(edges,f,c))
def report(name,meas):
    out=[]
    for r in (2,6,9,12,15,18,24):
        t=np.arange(sr*4)/sr; h=np.mean([meas(np.sin(2*np.pi*mid[r]*t+p)) for p in rng.uniform(0,6.28,3)],axis=0); h/=h.sum()
        out.append(f"{mid[r]:4.0f}Hz {100*h[r]:3.0f}%/{int((h>h.max()*10**-1.5).sum()):2d}")
    print(f"{name:<24}"+"  ".join(out))
if __name__=="__main__":
    print("share of energy in the right row / rows lit within 15 dB of the loudest")
    for N in (4096,8192,16384,32768): report(f"{N} samples, {1000*N/sr:.0f} ms",lambda x,N=N:rows_fft(x,N))
