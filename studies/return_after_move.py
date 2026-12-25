# How much does a shared reverb change when one of the tracks feeding it is panned or muted?
import numpy as np
rng=np.random.default_rng(3); sr=48000; n=sr*8; F=1024; W=np.hanning(F); P=33
def g(p): a=(p+50)/100*np.pi/2; return 2**.5*np.cos(a),2**.5*np.sin(a)
edges=[200*2**(i/6) for i in range(25)]  # 24 rows, 200 Hz-3.2 kHz
f=np.fft.rfftfreq(F,1/sr); row=np.digitize(f,edges)-1
def ir():
    L=int(sr*1.8); return rng.normal(size=L)*np.exp(-6.9*np.arange(L)/L)*(np.arange(L)/sr>.01)
def conv(x,h): m=len(x)+len(h); return np.fft.irfft(np.fft.rfft(x,m)*np.fft.rfft(h,m),m)[:len(x)]
def grid(s):
    k=n//F; A=[np.fft.rfft(x[:k*F].reshape(k,F)*W,axis=1) for x in s]; l,r=map(np.abs,A)
    st=np.minimum((np.arctan2(r,l)/(np.pi/2)*P).astype(int),P-1); e=l*l+r*r; ok=(row>=0)&(row<24)
    G=np.zeros((24,P)); np.add.at(G,(np.broadcast_to(row,e.shape)[:,ok],st[:,ok]),e[:,ok]); return G
def track(i):
    x=rng.normal(size=n); X=np.fft.rfft(x); q=np.fft.rfftfreq(n,1/sr); c=300*2**rng.uniform(0,3); X*=np.exp(-.5*(np.log2(np.maximum(q,1)/c)/.8)**2); x=np.fft.irfft(X,n)
    per=int(sr*rng.choice([.25,.5,1])); x*=(np.arange(n)%per<per*.4); return x/x.std()
h={'sums input to mono':None,'true stereo':None}
hl,hr=ir(),ir(); LL,RR,LR,RL=ir(),ir(),ir()*.4,ir()*.4
def verb(s,kind):
    if kind[0]=='s': m=(s[0]+s[1])/2; return np.stack([conv(m,hl),conv(m,hr)])
    return np.stack([conv(s[0],LL)+conv(s[1],RL),conv(s[1],RR)+conv(s[0],LR)])
def dB(a,b,floor):
    k=(a>floor)|(b>floor); return np.abs(10*np.log10((a[k]+1e-30)/(b[k]+1e-30)))
print("feeds  reverb               change                      typical dB  95% of spots under dB")
for N in(1,4,12,30):
    xs=[track(i) for i in range(N)]; ps=rng.uniform(-40,40,N); ps[0]=0
    bus=lambda ps,amp:np.stack([sum(a*g(p)[c]*x for x,p,a in zip(xs,ps,amp)) for c in(0,1)])
    one=np.ones(N); mv=ps.copy(); mv[0]=35; mut=one.copy(); mut[0]=1e-6
    for kind in h:
        A=grid(verb(bus(ps,one),kind)); fl=A.max()*10**(-3)
        for nm,(q,a) in {'one track C -> 35R':(mv,one),'one track muted':(ps,mut)}.items():
            if N==1 and 'muted' in nm: continue
            d=dB(A,grid(verb(bus(q,a),kind)),fl); print(f"{N:5d}  {kind:20s} {nm:25s} {np.median(d):8.1f} {np.percentile(d,95):14.1f}")
