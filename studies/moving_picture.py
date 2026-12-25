# How far do single hits rise above the loudest bar average, with and without smoothing?
from common import *
bar=2*sr;t=np.arange(int(.35*sr))/sr
kick=np.sin(2*np.pi*(50*t+1.8*(1-np.exp(-t/.03))))*np.exp(-t/.12); sn=bp(r.normal(size=len(t)),180,8000)*np.exp(-t/.06)
def song(hit,beats): 
    x=np.zeros(bar*6)
    for b in range(6):
        for q in beats: i=int(b*bar+q*sr/2); x[i:i+len(hit)]+=hit[:len(x)-i]
    return x
print('peak of the moving picture above the loudest bar average, dB')
for nm,x,N,sel in(('kick, 4 a bar',song(kick,(0,1,2,3)),16384,lo<250),('snare, 2 a bar',song(sn,(1,3)),4096,lo>=250)):
    S=rowsum(x,N,N//4,sr)[0]/(N//4/sr); dt=N//4/sr; k=int(round(2/dt)); mid=S[len(S)//3:len(S)//3+k]; top=mid.mean(0)[sel].max(); o=[]
    for tau in(0,.3,1,2):
        y=S.mean(0).copy();P=[]
        for s in S: a=1-np.exp(-dt/tau) if tau else 1; y=y+a*(s-y); P.append(y)
        o.append('%s %+.1f'%('none' if not tau else f'{tau}s',10*np.log10(np.array(P)[:,sel].max()/top)))
    print(' ',nm,'| smoothing:',', '.join(o))
