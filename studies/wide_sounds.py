# Do wide and flipped sounds still pile up in the center? Level ratio alone, against also checking left/right agreement.
# k is how well left and right agree in one moment and frequency: 1 in phase, 0 opposite.
# The agreeing part goes by balance. The rest is spread evenly around its balance, as far each way as there is room.
# An earlier rule spread what both sides share across the whole width and sent the excess to the louder side's edge. That
# drew a bright line at 50L and 50R for any reverb, even at C, so it was dropped. The last lines compare the two.
from common import *
print('--- WIDE SOUNDS: 10/50/90% position, level ratio only  ->  with left/right agreement')
P=33;pos=np.linspace(-50,50,P)
def spread(L,R,agree,N=4096,edges=False):
    l,q=st(L,N),st(R,N);a,b=abs(l)**2,abs(q)**2;e=a+b;h=np.zeros(P);k=np.ones_like(e)
    if agree: k=(1+np.real(l*np.conj(q))/(np.sqrt(a*b)+1e-20))/2
    th=np.arctan2(np.sqrt(b),np.sqrt(a))/(np.pi/2);np.add.at(h,np.round(th*(P-1)).astype(int),e*k)
    if agree:
        w=1-k
        if edges: h+=(2*np.minimum(a,b)*w).sum()/P;d=a-b;h[0]+=(np.maximum(d,0)*w).sum();h[-1]+=(np.maximum(-d,0)*w).sum();return h
        W=np.zeros(P);np.add.at(W,np.round(th*(P-1)).astype(int),e*w)
        for i in range(P): m=min(i,P-1-i);h[i-m:i+m+1]+=W[i]/(2*m+1)
    return h
pc=lambda h:[round(float(np.interp(q,np.cumsum(h)/h.sum(),pos))) for q in(.1,.5,.9)]
n=sr*6;a=bp(r.normal(size=n),200,8000);b=bp(r.normal(size=n),200,8000)
def rev(x): 
    m=int(sr*1.5);o=[]
    for _ in(0,1): h=r.normal(size=m)*np.exp(-6.9*np.arange(m)/m);h/=np.sqrt((h**2).sum());o.append(np.fft.irfft(np.fft.rfft(x,n+m)*np.fft.rfft(h,n+m),n+m)[:n])
    return o
V=rev(a);G=g(35);cases={'mono, centre':(a,a),'mono, 35R':(G[0]*a,G[1]*a),'one side flipped':(a,-a),'right side 5 ms late':(a,np.roll(a,240)),'right side 15 ms late':(a,np.roll(a,720)),'two unrelated sides':(a,b),'reverb only':(V[0],V[1]),'35R plus some reverb':(G[0]*a+.3*V[0],G[1]*a+.3*V[1])}
def repan(h,p):
    gl,gr=g(p);t=(pos+50)/100*np.pi/2;return 10*np.log10((h*((gl*np.cos(t))**2+(gr*np.sin(t))**2)).sum())
def moved(h,p):
    t=(pos+50)/100*np.pi/2;l,q=h*(g(p)[0]*np.cos(t))**2,h*(g(p)[1]*np.sin(t))**2;return np.arctan2(np.sqrt(q),np.sqrt(l))/(np.pi/2)*100-50,l+q
def where(x,e): c=np.cumsum(e)-e/2;return f'{[round(float(v)) for v in np.interp([.1,.5,.9],c/e.sum(),x)]} {100*e[-1]/e.sum():.0f}%'
for nme,(L,R) in cases.items():
    h0,h1=spread(L,R,0),spread(L,R,1);gl,gr=g(30);tr=10*np.log10(sum((abs(st(z,4096))**2).sum() for z in(gl*L,gr*R)))
    print(f' {nme:24s} {str(pc(h0)):18s} -> {str(pc(h1)):18s} within 3 steps of centre {100*h0[13:20].sum()/h0.sum():3.0f}% -> {100*h1[13:20].sum()/h1.sum():3.0f}% | re-panned to 30R, energy error {repan(h1,30)-tr:+.2f} dB')
    by_math,measured=moved(h1,30),(pos,spread(gl*L,gr*R,1));print(f'{"":26s}10/50/90% position at 30R, and share at 50R: by math {where(*by_math)}, measured after the pan {where(*measured)}')
print('--- REVERB ALONE: brightest edge against the brightest spot between, in dB')
for name,edges in(('sent to the edges (dropped)',True),('spread around its balance',False)):
    for p in(0,30): gl,gr=g(p);h=spread(gl*V[0],gr*V[1],1,edges=edges);print(f' {name:28s} pan {p:2d}  {10*np.log10(max(h[0],h[-1])/h[1:-1].max()):+.1f}')
