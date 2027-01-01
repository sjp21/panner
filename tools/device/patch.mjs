/** @typedef {[number, number, number, number]} Rect */
/** @typedef {{ boxes: { box: object }[], lines: { patchline: object }[] }} Drawing */

export const rows = 26
const [counts, whatFailed, lastChanges] = [0, 3, [9, 10, 11, 12]]
const rowsOnTheDevice = [counts, whatFailed, ...lastChanges]

export function drawing() {
  /** @type {Drawing} */
  const { boxes, lines } = { boxes: [], lines: [] }
  return {
    boxes, lines,
    /** @param {string} maxclass @param {number} ins @param {string[]} outs @param {object} [more] */
    box(maxclass, ins, outs, more = {}) {
      const id = `obj-${boxes.length + 1}`
      const top = 20 + boxes.length * 26
      boxes.push({ box: { id, maxclass, numinlets: ins, numoutlets: outs.length, outlettype: outs, patching_rect: [20, top, 300, 22], ...more } })
      return id
    },
    /** @param {string} text @param {number} ins @param {string[]} outs @param {object} [more] */
    object(text, ins, outs, more = {}) { return this.box('newobj', ins, outs, { text, ...more }) },
    /** @param {string} from @param {number} outlet @param {string} to @param {number} [inlet] */
    wire(from, outlet, to, inlet = 0) { lines.push({ patchline: { source: [from, outlet], destination: [to, inlet] } }) },
    /** @param {string} text @param {Rect} at @param {number} [fontsize] */
    text(text, at, fontsize = 12) {
      return this.box('comment', 1, [], { text, fontsize, presentation: 1, presentation_rect: at })
    },
  }
}
/** @param {Rect} rect */
const settings = (rect) => ({
  fileversion: 1, appversion: { major: 8, minor: 5, revision: 8, architecture: 'x64', modernui: 1 }, classnamespace: 'box', rect,
  bglocked: 0, openinpresentation: 1, default_fontsize: 12, default_fontface: 0, default_fontname: 'Arial', gridonopen: 1, gridsize: [15, 15],
})

function windowOnTopOfLive() {
  const patch = drawing()
  const inlet = patch.box('inlet', 0, [''])
  const lines = patch.object(`route ${Array.from({ length: rows }, (_, i) => i).join(' ')}`, 1, Array.from({ length: rows + 1 }, () => ''))
  patch.wire(inlet, 0, lines)
  for (let i = 0; i < rows; i++) {
    const set = patch.object('prepend set', 1, [''])
    patch.wire(lines, i, set)
    patch.wire(set, 0, patch.text(i === 0 ? 'Loading.' : ' ', [10, 8 + i * 22, 860, 22], 13))
  }
  const float = patch.box('message', 2, [''], { text: 'title Panner list, window flags float, window exec' })
  patch.wire(patch.object('loadbang', 1, ['bang']), 0, float)
  patch.wire(float, 0, patch.object('thispatcher', 1, ['', '']))
  return { ...settings([100, 120, 880, 600]), boxes: patch.boxes, lines: patch.lines }
}

/** @param {ReturnType<typeof drawing>} patch */
export function passSoundThrough(patch) {
  const [sound, out] = [patch.object('plugin~', 2, ['signal', 'signal']), patch.object('plugout~', 2, ['signal', 'signal'])]
  patch.wire(sound, 0, out, 0)
  patch.wire(sound, 1, out, 1)
}

/** @param {ReturnType<typeof drawing>} patch @param {string} script @param {number} width @param {Record<string, unknown>} [parameters] */
export function asDevice(patch, script, width, parameters = {}) {
  return {
    patcher: {
      ...settings([60, 100, 720, 500]), devicewidth: width, latency: 0, autosave: 0, boxes: patch.boxes, lines: patch.lines,
      parameters: { ...parameters, parameterbanks: {} }, dependency_cache: [{ name: script, bootpath: '.', type: 'TEXT', implicit: 1 }],
      project: {
        version: 1, amxdtype: 1633771873, autoorganize: 1, hideprojectwindow: 1, showdependencies: 1, autolocalize: 0,
        contents: { patchers: {}, code: { [script]: { kind: 'javascript', local: 1 } } }, layout: {}, searchpath: {}, detailsvisible: 0,
        readonly: 0, devpathtype: 0, devpath: '.', sortmode: 0, viewmode: 0,
      },
    },
  }
}

/** @param {string} script */
export function patchFor(script) {
  const patch = drawing()
  /** @type {Record<string, unknown>} */
  const parameters = {}
  const button = (/** @type {string} */ label, /** @type {number} */ left) => {
    const id = patch.box('live.text', 1, ['', ''], {
      presentation: 1, presentation_rect: [left, 8, 100, 24], mode: 0, parameter_enable: 1, text: label, varname: label,
      saved_attribute_attributes: { valueof: { parameter_longname: label, parameter_shortname: label, parameter_type: 2, parameter_mmax: 1, parameter_enum: ['val1', 'val2'], parameter_invisible: 2 } },
    })
    parameters[id] = [label, label, 0]
    return id
  }
  const js = patch.object(`js ${script}`, 1, [''], { saved_object_attributes: { filename: script, parameter_enable: 0 } })
  patch.wire(patch.object('live.thisdevice', 1, ['bang', 'int', 'int']), 0, js)

  const list = patch.object('p list', 1, [], { patcher: windowOnTopOfLive() })
  patch.wire(js, 0, list)
  const open = patch.box('message', 2, [''], { text: 'open' })
  const control = patch.object('pcontrol', 1, [''])
  patch.wire(button('Open list', 10), 0, open)
  patch.wire(open, 0, control)
  patch.wire(control, 0, list)

  const dialog = patch.object('savedialog TEXT', 1, ['', '', 'bang'])
  const save = patch.object('prepend savereport', 1, [''])
  patch.wire(button('Save report', 120), 0, dialog)
  patch.wire(dialog, 0, save)
  patch.wire(save, 0, js)

  const lines = patch.object(`route ${rowsOnTheDevice.join(' ')}`, 1, [...rowsOnTheDevice, 'rest'].map(() => ''))
  patch.wire(js, 0, lines)
  rowsOnTheDevice.forEach((_, i) => {
    const set = patch.object('prepend set', 1, [''])
    patch.wire(lines, i, set)
    patch.wire(set, 0, patch.text(i === 0 ? 'Loading. If this does not change, the script did not start.' : ' ', [8, 38 + i * 21, 460, 20]))
  })

  passSoundThrough(patch)

  return asDevice(patch, script, 480, parameters)
}
