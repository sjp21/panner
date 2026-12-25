# Reads the user's two exports from Live and compares them with our pan and fader math. Needs ffmpeg.
# Every tone file has 200 Hz on the left and 1000 Hz on the right, 4 seconds per position.
import numpy as np,subprocess,pathlib
D=pathlib.Path(__file__).parent.parent/'live-tests';sr=48000;A=10**(-12/20);db=lambda v:20*np.log10(max(v,1e-7))
def read(n): return np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',str(D/n),'-f','f64le','-'],capture_output=True,check=True).stdout,'<f8').reshape(-1,2).T
lev=lambda c,hz:2*abs(np.mean(c*np.exp(-2j*np.pi*hz*np.arange(len(c))/sr)))
def at(x,i): q=x[:,(i*4+1)*sr:(i*4+3)*sr];return db(lev(q[0],200)/A),db(lev(q[1],1000)/A)
pan=lambda p:(db(2**.5*np.cos((p+50)/100*np.pi/2)),db(2**.5*np.sin((p+50)/100*np.pi/2)))
fmt=lambda v:' '.join('%8.3f'%k if k>-90 else '  silent' for k in v)
print('pan: shown, exact | measured left right | formula')
x=read('pan-result.flac')
for i,(s,p) in enumerate((('50L',-49.5),('31L',-30.5),('10L',-10.25),('C',0),('10R',10.25),('35R',35.25),('50R',50))): print(f'{s:>4} {p:7.2f} | {fmt(at(x,i))} | {fmt(pan(p))}')
print("fader: shown, Live's number | measured | 40*(number-0.85), only from 0.4 up")
x=read('fader-group-result.flac')
for i,(s,v) in enumerate(((6,1),(-6,.7),(-12,.55),(-24,.302414),(-40,.156977))): print(f'{s:4d} {v:.4f} | {fmt(at(x,i))} | '+('%8.3f'%(40*(v-.85)) if v>=.4 else 'curve bends'))
print('inside a group at 25R, -6 dB: track pan | measured | track pan, then group pan, then -6')
for i,p in ((5,0),(6,-31.25)): print(f'{p:7.2f} | {fmt(at(x,i))} | {fmt([a+b-6 for a,b in zip(pan(p),pan(25))])}')
