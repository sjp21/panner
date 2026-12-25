# Can we learn what a group's effects do by listening to the group? First EQ and compression, then saturation.
from common import *
n=sr*6
print('--- GROUP EFFECTS: three tracks into a group with EQ and drive/compression; error against the truth, by row, dB')
def eq(x,fs=sr):
    X=np.fft.rfft(x);f=np.fft.rfftfreq(len(x),1/fs);H=10**((-8*np.exp(-(np.log2(np.maximum(f,1)/300)/.6)**2)+5*(1/(1+np.exp(-(np.log2(np.maximum(f,1)/6000))*4))))/20);H[f<90]*=.1;return np.fft.irfft(X*H,len(x))
tr=[bp(r.normal(size=n),60,600)*1.0,bp(r.normal(size=n),250,3000)*.7,bp(r.normal(size=n),1500,12000)*.5]
E=lambda x:rowsum(x,16384,8192,sr)[0].sum(0)
def comp(m,ref): 
    e=np.sqrt(np.convolve(ref**2,np.ones(2400)/2400,'same'));q=np.minimum(1,(.6/np.maximum(e,1e-6))**.5);return m*q
s=sum(tr);bus=comp(eq(s),eq(s));truth=[E(comp(eq(y),eq(s))) for y in tr];raw=[E(y) for y in tr];gain=E(bus)/np.maximum(sum(raw),1e-12)
for nm,est in(('ignoring the group',raw),('corrected by listening to the group',[q*gain for q in raw])):
    d=[];
    for q,w in zip(est,truth): k=w>w.max()*1e-3;d+=list(10*np.log10(q[k]/w[k]))
    d=np.abs(d);print(f' {nm:38s} typical {np.median(d):.1f}  worst 5% over {np.percentile(d,95):.1f}')
dup=tr[0];b3=2*dup;g3=E(b3)/(2*E(dup));print(' two identical layers inside a group: uncorrected error 3.0 dB, corrected %.2f dB'%(10*np.log10((2*E(dup)*g3).sum()/E(b3).sum())))

# --- saturation: the plain fix invents sound, the repaired one draws the leftover as the group's own
n=sr*6;t=np.arange(n)/sr
a=.5*np.sin(2*np.pi*55*t)+.3*np.sin(2*np.pi*110*t)+1e-5*r.normal(size=n); b=bp(r.normal(size=n),700,1500)*.02+1e-5*r.normal(size=n)
print('bass + quiet guitar into a saturated group. truth: total the group really puts out')
for drive in(1,2,4):
    out=np.tanh(drive*(a+b))/drive; A,B,G=E(a),E(b),E(out); S=A+B; ratio=G/S
    top=G.max(); vis=G>top*1e-3   # rows within 30 dB, the ones that would be drawn
    capg=np.minimum(ratio,10**(12/10)); real=S>S.max()*1e-4; g=np.where(real,capg,np.minimum(ratio,1)); left=np.maximum(G-g*S,0)
    print(f' drive {drive}: biggest ratio {db(ratio.max()):+.0f} dB | plain fix: bass shown in rows it was never in, loudest {db((A*ratio)[~real].max()/top) if (~real).any() else -99:.0f} dB below... top'
          f' | repaired: loudest invented in a track {db((A*g)[~real].max()/top):.0f} dB, drawn as the group\'s own {db(left.sum()/G.sum()):.0f} dB of total, tracks+own vs truth {db((g*S+left).sum()/G.sum()):+.2f} dB, largest rows {[(int(lo[i]),round(float(db(left[i]/top)))) for i in np.argsort(-left)[:3]]}')
