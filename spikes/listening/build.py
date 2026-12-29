# THROWAWAY. Packs the script and the patches into one Max for Live audio device, and makes the click sound.
# Container layout: the same as the earlier spike (git show bae2c55:spikes/lom/build.py), with more files in it.
import json, math, struct, wave, random, pathlib
here = pathlib.Path(__file__).parent
NAME, JS, BINS, LOW = 'Panner listener 2.amxd', 'listening-test.js', 'panner-bins.maxpat', 'panner-low.maxpat'
INPUTS = 32
be = lambda n: struct.pack('>I', n)
field = lambda tag, v: tag + be(8 + len(v)) + v
def cstr(n): b = n.encode() + b'\0'; return b + b'\0' * (-len(b) % 4)

class Patch:
    def __init__(self, space='box', **more): self.boxes, self.lines, self.space, self.more = [], [], space, more
    def box(self, cls, ins, outs, x, y, w=120., types=None, pres=None, h=22., **k):
        name = f'obj-{len(self.boxes) + 1}'
        b = dict(id=name, maxclass=cls, numinlets=ins, numoutlets=outs, patching_rect=[float(x), float(y), float(w), float(h)], **k)
        if outs: b['outlettype'] = types or [''] * outs
        if pres: b.update(presentation=1, presentation_rect=pres)
        self.boxes.append({'box': b}); return name
    def new(self, text, ins, outs, x, y, w=120., types=None, **k): return self.box('newobj', ins, outs, x, y, w, types, text=text, **k)
    def wire(self, a, ao, b, bi): self.lines.append({'patchline': dict(source=[a, ao], destination=[b, bi])})
    def json(self):
        return dict(fileversion=1, appversion=dict(major=8, minor=5, revision=8, architecture='x64', modernui=1), classnamespace=self.space,
            rect=[60., 100., 900., 600.], bglocked=0, openinpresentation=int('devicewidth' in self.more), default_fontsize=12., default_fontface=0,
            default_fontname='Arial', gridonopen=1, gridsize=[15., 15.], boxes=self.boxes, lines=self.lines, **self.more)

def gen(code, inlets, outlets=1):
    p = Patch('dsp.gen')
    ins = [p.new(f'in {i + 1}', 0, 1, 20 + i * 50, 20, 40) for i in range(inlets)]
    c = p.box('codebox', inlets, outlets, 20, 60, 700, h=400., code=code.replace('\n', '\r\n'), fontface=0, fontname='Menlo', fontsize=12.)
    for i, n in enumerate(ins): p.wire(n, 0, c, i)
    for i in range(outlets): p.wire(c, i, p.new(f'out {i + 1}', 1, 0, 20 + i * 50, 480, 40), 0)
    return p.json()

def bins(): # inside pfft~. #1 energy table, #2 row table, #3 which input, #4 where its rows start in the row table,
    p = Patch()  # #5 what is too quiet to count, #6 averages, #7 how fast they follow, #8 the switch for averaging
    left, right = (p.new(f'fftin~ {n}', 1, 3, 20 + 200 * n, 20, types=['signal'] * 3) for n in (1, 2))
    g = p.new('gen~', 5, 1, 20, 160, 300, ['signal'], patcher=gen((here / 'bins.genexpr').read_text(), 5))
    load = p.new('loadbang', 1, 1, 500, 20, types=['bang'])
    names = p.box('message', 2, 1, 500, 60, 500, text='tEnergy #1, tRows #2, pSource #3, pOffset #4, pFloor #5, tBlend #6, pEase #7')
    hear, smooth = p.new('r #8', 0, 1, 500, 90), p.new('prepend pSmooth', 1, 1, 500, 120)
    for a, ao, b, bi in ((left, 0, g, 0), (left, 1, g, 1), (right, 0, g, 2), (right, 1, g, 3), (left, 2, g, 4), (load, 0, names, 0), (names, 0, g, 0), (hear, 0, smooth, 0), (smooth, 0, g, 0)): p.wire(a, ao, b, bi)
    return p.json()

# A step is skipped under -100 dB full scale. A full tone reads as its level times half of half the window (Hann).
floor = lambda window: f'{(10 ** (-100 / 20) * window / 4) ** 2:.9f}'
ease = lambda hop, rate: f'{1 - math.exp(-hop / rate / 0.25):.4f}'

def low(): # inside poly~ down 8. #4 is when this one's window starts, so that they do not all fall together
    p = Patch()
    a, b = (p.new(f'in~ {n}', 0, 1, 20 + 100 * n, 20, 40, ['signal']) for n in (1, 2))
    f = p.new(f'pfft~ {BINS} 2048 4 #4 0 args #1 #2 #3 2048 {floor(2048)} #5 {ease(512, 6000)} #6', 2, 1, 20, 80, 600, ['signal'])
    p.wire(a, 0, f, 0); p.wire(b, 0, f, 1)
    return p.json()

def watch(): # looks at the plain sound. out n: 1 while input n made any sound in the last second and the analysis is on
    head = 'Buffer tLate;\nData quiet(%d);\nData hush(%d);\nbeat = in%d;\nwanted = in%d;\n' % (INPUTS, INPUTS, 2 * INPUTS + 1, 2 * INPUTS + 2)
    each = ''.join(f'''loud = abs(in{2 * i + 1}) + abs(in{2 * i + 2});
if (loud > 0.003) {{
	if (peek(quiet, {i}) > samplerate * 0.25) {{
		poke(tLate, beat, {i}, 0);
		poke(tLate, peek(tLate, {i}, 1) + 1, {i}, 1);
	}}
	poke(quiet, 0, {i});
}} else {{
	poke(quiet, peek(quiet, {i}) + 1, {i});
}}
if (loud > 0.00001) {{
	poke(hush, 0, {i});
}} else {{
	poke(hush, peek(hush, {i}) + 1, {i});
}}
out{i + 1} = (wanted > 0) && (peek(hush, {i}) < samplerate);
''' for i in range(INPUTS))
    return head + each

def main():
    params, p = {}, Patch(devicewidth=430.)
    def button(label, x, w):
        n = p.box('live.text', 1, 2, x, 60, w, pres=[x, 8., w, 24.], mode=0, parameter_enable=1, text=label, varname=label,
            saved_attribute_attributes={'valueof': dict(parameter_longname=label, parameter_shortname=label, parameter_type=2,
            parameter_mmax=1, parameter_enum=['val1', 'val2'], parameter_invisible=2)})
        params[n] = [label, label, 0]; return n
    ready = p.new('live.thisdevice', 1, 3, 10, 10, types=['bang', 'int', 'int'])
    js = p.new(f'js {JS} ---energy ---rows ---late ---blend', 1, 6, 10, 200, 300, saved_object_attributes=dict(filename=JS, parameter_enable=0))
    p.wire(ready, 0, js, 0)
    for label, message, x in (('Set up', 'pressSetup', 10.), ('Measure', 'pressMeasure', 110.), ('Run test', 'pressTest', 210.)):
        b, m = button(label, x, 90.), p.box('message', 2, 1, x, 100, 90, text=message)
        p.wire(b, 0, m, 0); p.wire(m, 0, js, 0)
    b, dialog, path = button('Save report', 310., 90.), p.new('savedialog TEXT', 1, 3, 210, 100, types=['', '', 'bang']), p.new('prepend savereport', 1, 1, 210, 130)
    p.wire(b, 0, dialog, 0); p.wire(dialog, 0, path, 0); p.wire(path, 0, js, 0)
    for i, (y, h, size, words) in enumerate(((38., 44., 14., 'Loading. If this does not change, the script did not start.'), (86., 34., 11., ' '), (122., 40., 11., ' '))):
        c = p.box('comment', 1, 0, 10, 260 + 40 * i, 400, pres=[8., y, 414., h], text=words, fontsize=size, linecount=2)
        p.wire(js, i, c, 0)
    send, hear, wait = p.new('s panner-listener', 1, 0, 320, 240, 160), p.new('r panner-listener', 0, 1, 320, 130, 160), p.new('deferlow', 1, 1, 320, 160)
    p.wire(js, 3, send, 0); p.wire(hear, 0, wait, 0); p.wire(wait, 0, js, 0)
    dsp, sr, vs = p.new('dspstate~', 1, 4, 500, 10, types=['int', 'float', 'int', 'int']), p.new('prepend samplerate', 1, 1, 500, 50), p.new('prepend vectorsize', 1, 1, 640, 50)
    p.wire(ready, 0, dsp, 0); p.wire(dsp, 1, sr, 0); p.wire(dsp, 2, vs, 0); p.wire(sr, 0, js, 0); p.wire(vs, 0, js, 0)
    for name, size in (('energy', '100 32'), ('rows', '100 4'), ('late', '10 2'), ('blend', '100 3')): p.new(f'buffer~ ---{name} {size}', 1, 2, 500, 90 + 30 * len(name), 160, ['float', 'bang'])
    sound = p.new('plugin~ ' + ' '.join(str(i + 1) for i in range(2 * INPUTS)), 2 * INPUTS, 2 * INPUTS, 10, 400, 1200, ['signal'] * 2 * INPUTS)
    p.new('plugout~ 1 2', 2, 2, 10, 900, types=['signal'] * 2)  # nothing goes in, so the device is silent
    beat = p.new('plugphasor~', 1, 1, 1300, 400, types=['signal'])
    wanted, smooth = p.new('sig~ 0', 1, 1, 1400, 400, types=['signal']), p.new('s ---smooth', 1, 0, 1500, 400)
    awake = p.new('gen~', 2 * INPUTS + 2, INPUTS, 10, 450, 1500, ['signal'] * INPUTS, patcher=gen(watch(), 2 * INPUTS + 2, INPUTS))
    p.wire(p.new('loadmess tLate ---late', 1, 1, 1300, 330), 0, awake, 0)
    p.wire(beat, 0, awake, 2 * INPUTS); p.wire(wanted, 0, awake, 2 * INPUTS + 1); p.wire(js, 4, wanted, 0); p.wire(js, 5, smooth, 0)
    for i in range(INPUTS):
        x, y = 10 + (i % 4) * 620, 500 + (i // 4) * 130
        f = p.new(f'pfft~ {BINS} 4096 4 {i % 16 * 64} 0 args ---energy ---rows {i} 0 {floor(4096)} ---blend {ease(1024, 48000)} ---smooth', 2, 1, x, y + 75, 600, ['signal'])
        l = p.new(f'poly~ {LOW} 1 down 8 args ---energy ---rows {i} {i * 16} ---blend ---smooth', 2, 1, x, y + 100, 600, ['signal'])
        for side in (0, 1):  # waits 1024 samples, so that switching the analysis on does not cost the start of a sound
            d = p.new('delay~ 2048 1024', 2, 1, x + 130 * side, y, types=['signal'])
            p.wire(sound, 2 * i + side, awake, 2 * i + side); p.wire(sound, 2 * i + side, d, 0); p.wire(d, 0, f, side); p.wire(d, 0, l, side)
        turn = p.new('edge~', 1, 2, x + 280, y, 60, ['bang', 'bang']); p.wire(awake, i, turn, 0)
        for side, words in ((0, ('mute 0', 'mute 0 0')), (1, ('mute 1', 'mute 0 1'))):
            for k, (text, to) in enumerate(zip(words, (f, l))):
                m = p.box('message', 2, 1, x + 280 + 80 * (2 * side + k), y + 35, 70, text=text)
                p.wire(turn, side, m, 0); p.wire(m, 0, to, 0)
                if side: p.wire(ready, 0, m, 0)
    p.more.update(latency=0, parameters=params | {'parameterbanks': {}}, autosave=0,
        dependency_cache=[dict(name=JS, bootpath='.', type='TEXT', implicit=1)] + [dict(name=n, bootpath='.', type='JSON', implicit=1) for n in (BINS, LOW)],
        project=dict(version=1, amxdtype=1633771873, autoorganize=1, hideprojectwindow=1, showdependencies=1, autolocalize=0,
            contents=dict(patchers={n: dict(kind='patcher', local=1) for n in (BINS, LOW)}, code={JS: dict(kind='javascript', local=1)}),
            layout={}, searchpath={}, detailsvisible=0, readonly=0, devpathtype=0, devpath='.', sortmode=0, viewmode=0))
    return p.json()

def patch(p): return json.dumps({'patcher': p}, indent=1).encode() + b'\n\0'
files = [(b'JSON', NAME, patch(main()), 17), (b'JSON', BINS, patch(bins()), 0), (b'JSON', LOW, patch(low()), 0), (b'TEXT', JS, (here / JS).read_bytes(), 0)]
body, entries, at = b'', b'', 16
for kind, name, data, flag in files:
    e = field(b'type', kind) + field(b'fnam', cstr(name)) + field(b'sz32', be(len(data))) + field(b'of32', be(at)) + \
        field(b'vers', be(0)) + field(b'flag', be(flag)) + field(b'mdat', be(0xdfeaf784))
    entries += b'dire' + be(8 + len(e)) + e; body += data; at += len(data)
chunk = b'mx@c' + be(16) + be(0) + be(at) + body + b'dlst' + be(8 + len(entries)) + entries
(here / NAME).write_bytes(b'ampf' + struct.pack('<I', 4) + b'aaaa' + b'meta' + struct.pack('<II', 4, 7) + b'ptch' + struct.pack('<I', len(chunk)) + chunk)

random.seed(1)  # 50 ms of noise that starts at once and dies away
with wave.open(str(here / 'click.wav'), 'wb') as w:
    w.setparams((1, 2, 48000, 0, 'NONE', '')); w.writeframes(b''.join(struct.pack('<h', int((9000 + 5000 * random.random()) * random.choice((-1, 1)) * (1 - i / 2400))) for i in range(2400)))
