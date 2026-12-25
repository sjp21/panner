"""Shared helpers for the listening studies: test signals, rows, pan."""
import numpy as np
sr=48000;r=np.random.default_rng(7);lo=20*2**(np.arange(60)/6)
def bp(x,a,b): X=np.fft.rfft(x);f=np.fft.rfftfreq(len(x),1/sr);X[(f<a)|(f>b)]=0;return np.fft.irfft(X,len(x))
def st(x,N): k=(len(x)-N)//(N//4)+1;W=np.hanning(N);return np.fft.rfft(np.stack([x[i*(N//4):i*(N//4)+N] for i in range(k)])*W,axis=1)
g=lambda p:(2**.5*np.cos((p+50)/100*np.pi/2),2**.5*np.sin((p+50)/100*np.pi/2))  # Live's pan curve, measured
db=lambda v:10*np.log10(np.maximum(v,1e-30))
def rowsum(x,N,H,fs):
    """Energy per row and moment. Each analysis step is split between the rows it overlaps."""
    W=np.hanning(N);f=np.fft.rfftfreq(N,1/fs);S=[];T=[];df=fs/N
    ov=np.clip(np.minimum(lo[:,None]*2**(1/6),f+df/2)-np.maximum(lo[:,None],f-df/2),0,None)/df
    for i in range(0,len(x)-N+1,H): p=abs(np.fft.rfft(x[i:i+N]*W))**2;p[1:-1]*=2;S.append(ov@(p/(N*(W**2).sum()))*H/fs);T.append((i+N/2)/fs)
    return np.array(S),np.array(T)
