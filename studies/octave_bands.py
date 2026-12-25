import numpy as np
r=np.random.default_rng(2);sr=48000;n=2**21;f=np.fft.rfftfreq(n,1/sr);a=np.zeros(len(f));a[1:]=1/np.sqrt(f[1:])
P=np.abs(np.fft.rfft(r.normal(size=n))*a)**2
print("centre  narrow-bin dB  1/6-octave-band dB")
ref=None
for c in(62.5,125,250,500,1000,2000,4000,8000,16000):
    k=(f>=c*2**(-1/12))&(f<c*2**(1/12));v=(10*np.log10(P[k].mean()),10*np.log10(P[k].sum()));ref=ref or v;print(f"{c:7.0f} {v[0]-ref[0]:10.1f} {v[1]-ref[1]:14.1f}")
