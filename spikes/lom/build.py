# THROWAWAY. Packs lom-spike.js into one Max for Live audio device.
# Container layout copied from Cycling '74's Audio Routes devices, which this method rebuilds byte for byte.
import json, struct, sys, pathlib
here = pathlib.Path(__file__).parent
NAME, JS = 'lom-spike.amxd', 'lom-spike.js'
be = lambda n: struct.pack('>I', n)
field = lambda tag, v: tag + be(8 + len(v)) + v
def cstr(n): b = n.encode() + b'\0'; return b + b'\0' * (-len(b) % 4)

def box(i, cls, rect, ins, outs, types=None, pres=None, **k):
    b = dict(id=f'obj-{i}', maxclass=cls, numinlets=ins, numoutlets=outs, patching_rect=rect, **k)
    if types is not None: b['outlettype'] = types
    if pres: b.update(presentation=1, presentation_rect=pres)
    return {'box': b}
def button(i, x, label, w):
    return box(i, 'live.text', [x, 120., w, 20.], 1, 2, ['', ''], [x, 128., w, 22.], mode=0, parameter_enable=1, text=label,
        varname=label, saved_attribute_attributes={'valueof': dict(parameter_longname=label, parameter_shortname=label,
        parameter_type=2, parameter_mmax=1, parameter_enum=['val1', 'val2'], parameter_invisible=2)})
def wire(a, ao, b, bi): return {'patchline': dict(source=[f'obj-{a}', ao], destination=[f'obj-{b}', bi])}

boxes = [
    box(1, 'newobj', [10., 10., 90., 22.], 1, 3, ['bang', 'int', 'int'], text='live.thisdevice'),
    box(2, 'newobj', [10., 200., 120., 22.], 1, 2, ['', ''], text=f'js {JS}', saved_object_attributes=dict(filename=JS, parameter_enable=0)),
    button(3, 10., 'Next step', 90.), button(4, 110., 'Save log', 90.),
    box(5, 'message', [10., 160., 60., 22.], 2, 1, [''], text='nextstep'),
    box(6, 'newobj', [110., 150., 100., 22.], 1, 3, ['', '', 'bang'], text='savedialog TEXT'),
    box(7, 'newobj', [110., 175., 100., 22.], 1, 1, [''], text='prepend savelog'),
    box(8, 'comment', [10., 240., 400., 60.], 1, 0, pres=[8., 26., 404., 60.], text='Loading. If this does not change, the script did not start.', fontsize=15., linecount=2),
    box(9, 'comment', [10., 310., 400., 20.], 1, 0, pres=[8., 96., 404., 20.], text='0 lines.', fontsize=10.),
    box(10, 'newobj', [450., 10., 60., 22.], 2, 2, ['signal', 'signal'], text='plugin~'),
    box(11, 'newobj', [450., 60., 60., 22.], 2, 2, ['signal', 'signal'], text='plugout~'),
]
lines = [wire(1, 0, 2, 0), wire(3, 0, 5, 0), wire(5, 0, 2, 0), wire(4, 0, 6, 0), wire(6, 0, 7, 0), wire(7, 0, 2, 0),
         wire(2, 0, 8, 0), wire(2, 1, 9, 0), wire(10, 0, 11, 0), wire(10, 1, 11, 1)]
patch = {'patcher': dict(fileversion=1, appversion=dict(major=8, minor=5, revision=3, architecture='x64', modernui=1),
    classnamespace='box', rect=[60., 100., 720., 420.], openinpresentation=1, default_fontsize=12., default_fontface=0,
    default_fontname='Arial', gridonopen=1, gridsize=[15., 15.], devicewidth=420., latency=0, boxes=boxes, lines=lines,
    parameters={f'obj-{i}': [n, n, 0] for i, n in ((3, 'Next step'), (4, 'Save log'))} | {'parameterbanks': {}},
    dependency_cache=[dict(name=JS, bootpath='.', type='TEXT', implicit=1)], autosave=0,
    project=dict(version=1, amxdtype=1633771873, autoorganize=1, hideprojectwindow=1, showdependencies=1, autolocalize=0,
        contents=dict(patchers={}, code={JS: dict(kind='javascript', local=1)}), layout={}, searchpath={}, detailsvisible=0,
        readonly=0, devpathtype=0, devpath='.', sortmode=0, viewmode=0))}

files = [(b'JSON', NAME, json.dumps(patch, indent=1).encode() + b'\n\0', 17), (b'TEXT', JS, (here / JS).read_bytes(), 0)]
body, entries, at = b'', b'', 16
for kind, name, data, flag in files:
    e = field(b'type', kind) + field(b'fnam', cstr(name)) + field(b'sz32', be(len(data))) + field(b'of32', be(at)) + \
        field(b'vers', be(0)) + field(b'flag', be(flag)) + field(b'mdat', be(0xdfeaf784))
    entries += b'dire' + be(8 + len(e)) + e; body += data; at += len(data)
chunk = b'mx@c' + be(16) + be(0) + be(at) + body + b'dlst' + be(8 + len(entries)) + entries
head = b'ampf' + struct.pack('<I', 4) + b'aaaa' + b'meta' + struct.pack('<II', 4, 7) + b'ptch' + struct.pack('<I', len(chunk))
(here / NAME).write_bytes(head + chunk)
