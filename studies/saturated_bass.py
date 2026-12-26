# A bass and a quiet guitar through a saturated group. Writes tests/saturated-audio.ts, so that core is checked against audio.
# Run from the main folder: python3 studies/saturated_bass.py
import sys
sys.path.insert(0,'studies')
from common import *
n=sr*6;t=np.arange(n)/sr
bass=.5*np.sin(2*np.pi*55*t)+.3*np.sin(2*np.pi*110*t)+1e-5*r.normal(size=n); guitar=bp(r.normal(size=n),700,1500)*.02+1e-5*r.normal(size=n)
group=np.tanh(2*(bass+guitar))/2
E=lambda x:rowsum(x,16384,8192,sr)[0].sum(0)
names={'bass':bass,'guitar':guitar,'group':group}
with open('tests/saturated-audio.ts','w') as out:
    out.write('// Written by studies/saturated_bass.py. Do not edit by hand.\n// The energy in each of the 60 rows: a bass and a quiet guitar on their own, and both together through a saturated group.\nexport const saturated = {\n')
    for name,x in names.items(): out.write(f"  {name}: [{', '.join(f'{v:.6g}' for v in E(x))}],\n")
    out.write('}\n')
B,G,O=(E(x) for x in (bass,guitar,group));S=B+G
for i in np.argsort(-O)[:12]: print(f'row {i:2d} {lo[i]:6.0f} Hz  bass {db(B[i]/S.max()):6.1f}  guitar {db(G[i]/S.max()):6.1f}  group {db(O[i]/S.max()):6.1f} dB')
