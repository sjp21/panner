# Can LUFS be worked out from the 60 rows? Six steady sounds, each measured from the audio itself by pyloudnorm, which follows
# ITU-R BS.1770. Writes tests/steady-sounds.ts, so that core is checked against audio.
# Run from the main folder: pip install pyloudnorm && python3 studies/loudness_from_rows.py
import sys
sys.path.insert(0,'studies')
from common import *
import pyloudnorm
seconds=12;n=sr*seconds;t=np.arange(n)/sr
def pink(a,b): X=np.fft.rfft(r.normal(size=n));f=np.fft.rfftfreq(n,1/sr);X=X/np.sqrt(np.maximum(f,1));X[(f<a)|(f>b)]=0;x=np.fft.irfft(X,n);return x/x.std()
tone=lambda hz:np.sin(2*np.pi*hz*t)
voice=pink(150,6000)*.05
sounds={
    'a 1 kHz tone':(.1*tone(997),)*2,
    'a 50 Hz bass on the left only':(.3*tone(50),0*t),
    'pink noise, different on each side':(.05*pink(20,20000),.05*pink(20,20000)),
    'a voice, louder on the right':(.5*voice,voice),
    'a hi-hat':(.02*bp(r.normal(size=n),6000,16000),)*2,
    'a bass with a guitar':(.2*tone(80)+.03*pink(400,3000),.2*tone(80)+.02*pink(400,3000)),
}
def rows(x):
    """Decision 23: a long window below 250 Hz, a short one above."""
    low,high=(rowsum(x,N,N//4,sr)[0] for N in(16384,4096));length=lambda S,N:len(S)*(N//4)/sr
    return np.where(lo<250,low.sum(0)*seconds/length(low,16384),high.sum(0)*seconds/length(high,4096))
with open('tests/steady-sounds.ts','w') as out:
    out.write('// Written by studies/loudness_from_rows.py. Do not edit by hand.\n')
    out.write('// rows: the energy in each of the 60 rows over all of the sound, left and right together. lufs: measured from the audio itself.\n')
    out.write(f'export const seconds = {seconds}\nexport const steady = [\n')
    for name,(L,R) in sounds.items():
        lufs=pyloudnorm.Meter(sr).integrated_loudness(np.stack([L,R],1))
        out.write(f"  {{ name: '{name}', lufs: {lufs:.3f}, rows: [{', '.join(f'{v:.6g}' for v in rows(L)+rows(R))}] }},\n")
    out.write(']\n')
# The same, worked out from the rows with the filters printed in BS.1770 at 48 kHz.
def k(f):
    z=np.exp(-2j*np.pi*f/48000);h=lambda b,a:abs(np.polyval(b[::-1],z)/np.polyval(a[::-1],z))**2
    return h([1.53512485958697,-2.69169618940638,1.19839281085285],[1,-1.69065929318241,.73248077421585])*h([1,-2,1],[1,-1.99004745483398,.99007225036621])
for name,(L,R) in sounds.items():
    want=pyloudnorm.Meter(sr).integrated_loudness(np.stack([L,R],1));got=-.691+db((rows(L)+rows(R))@k(lo*2**(1/12))/seconds)
    print(f'{name:36s} measured {want:7.2f}  from the rows {got:7.2f}  off by {got-want:+.2f} dB')
