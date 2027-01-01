/** @typedef {[number, number, number, number]} Rect */
/** @typedef {{ boxes: { box: object }[], lines: { patchline: object }[] }} Drawing */

export const rows = 26
const [counts, whatFailed, lastChanges] = [0, 3, [9, 10, 11, 12]]
const rowsOnTheDevice = [counts, whatFailed, ...lastChanges]

export function drawing() {
  /** @type {Drawing} */
  const { boxes, lines } = { boxes: [], lines: [] }
  /** @type {Record<string, unknown>} */
  const parameters = {}
  return {
    boxes, lines, parameters,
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
    /** @param {string} label @param {number} left */
    button(label, left) {
      const id = this.box('live.text', 1, ['', ''], {
        presentation: 1, presentation_rect: [left, 8, 100, 24], mode: 0, parameter_enable: 1, text: label, varname: label,
        saved_attribute_attributes: { valueof: { parameter_longname: label, parameter_shortname: label, parameter_type: 2, parameter_mmax: 1, parameter_enum: ['val1', 'val2'], parameter_invisible: 2 } },
      })
      parameters[id] = [label, label, 0]
      return id
    },
    /** @param {string} js @param {number} left */
    setUpButton(js, left) {
      const setUp = this.box('message', 2, [''], { text: 'setup' })
      this.wire(this.button('Set up', left), 0, setUp)
      this.wire(setUp, 0, js)
    },
    /** @param {string} js @param {number} left */
    saveButton(js, left) {
      const dialog = this.object('savedialog TEXT', 1, ['', '', 'bang'])
      const save = this.object('prepend savereport', 1, [''])
      this.wire(this.button('Save report', left), 0, dialog)
      this.wire(dialog, 0, save)
      this.wire(save, 0, js)
    },
  }
}
/** @param {Rect} rect */
export const settings = (rect) => ({
  fileversion: 1, appversion: { major: 8, minor: 5, revision: 8, architecture: 'x64', modernui: 1 }, classnamespace: 'box', rect,
  bglocked: 0, openinpresentation: 1, default_fontsize: 12, default_fontface: 0, default_fontname: 'Arial', gridonopen: 1, gridsize: [15, 15],
})

/** @param {ReturnType<typeof drawing>} patch @param {string} title */
function floats(patch, title) {
  const float = patch.box('message', 2, [''], { text: `title ${title}, window flags float, window exec` })
  patch.wire(patch.object('loadbang', 1, ['bang']), 0, float)
  patch.wire(float, 0, patch.object('thispatcher', 1, ['', '']))
}

/** @param {number} width @param {number} height */
function pictureWindow(width, height) {
  const patch = drawing()
  const inlet = patch.box('inlet', 0, [''])
  const web = patch.box('jweb', 1, [''], { presentation: 1, presentation_rect: [0, 0, width, height], patching_rect: [20, 200, width, height], rendermode: 0 })
  patch.wire(inlet, 0, web)
  patch.wire(web, 0, patch.box('outlet', 1, []))
  floats(patch, 'Panner')
  return { ...settings([80, 100, width, height]), boxes: patch.boxes, lines: patch.lines }
}

/** @param {ReturnType<typeof drawing>} patch @param {string} js @param {number} left */
export function addPicture(patch, js, left) {
  const open = patch.box('message', 2, [''], { text: 'openpicture' })
  patch.wire(patch.button('Open picture', left), 0, open)
  patch.wire(open, 0, js)
  const picture = patch.object('p picture', 1, [''], { patcher: pictureWindow(1040, 640) })
  patch.wire(js, 2, picture)
  patch.wire(picture, 0, js)
  const control = patch.object('pcontrol', 1, [''])
  patch.wire(js, 3, control)
  patch.wire(control, 0, picture)
}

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
  floats(patch, 'Panner list')
  return { ...settings([100, 120, 880, 600]), boxes: patch.boxes, lines: patch.lines }
}

/** @param {ReturnType<typeof drawing>} patch @param {string} js */
export function addList(patch, js) {
  const list = patch.object('p list', 1, [], { patcher: windowOnTopOfLive() })
  patch.wire(js, 0, list)
  const open = patch.box('message', 2, [''], { text: 'open' })
  const control = patch.object('pcontrol', 1, [''])
  patch.wire(patch.button('Open list', 10), 0, open)
  patch.wire(open, 0, control)
  patch.wire(control, 0, list)

  patch.setUpButton(js, 120)
  patch.saveButton(js, 230)

  const lines = patch.object(`route ${rowsOnTheDevice.join(' ')}`, 1, [...rowsOnTheDevice, 'rest'].map(() => ''))
  patch.wire(js, 0, lines)
  rowsOnTheDevice.forEach((_, i) => {
    const set = patch.object('prepend set', 1, [''])
    patch.wire(lines, i, set)
    patch.wire(set, 0, patch.text(i === 0 ? 'Loading. If this does not change, the script did not start.' : ' ', [8, 38 + i * 21, 460, 20]))
  })

  patch.wire(js, 1, patch.object('s panner-copies', 1, []))
  patch.wire(patch.object('r panner-copies', 0, ['']), 0, js)
}

/** @param {ReturnType<typeof drawing>} patch @param {number} width @param {string} script @param {readonly string[]} patchers */
export function deviceAround(patch, width, script, patchers) {
  const cached = [{ name: script, type: 'TEXT' }, ...patchers.map((name) => ({ name, type: 'JSON' }))]
  return {
    patcher: {
      ...settings([60, 100, 720, 500]), devicewidth: width, latency: 0, autosave: 0, boxes: patch.boxes, lines: patch.lines,
      parameters: { ...patch.parameters, parameterbanks: {} }, dependency_cache: cached.map((file) => ({ ...file, bootpath: '.', implicit: 1 })),
      project: {
        version: 1, amxdtype: 1633771873, autoorganize: 1, hideprojectwindow: 1, showdependencies: 1, autolocalize: 0,
        contents: { patchers: Object.fromEntries(patchers.map((name) => [name, { kind: 'patcher', local: 1 }])), code: { [script]: { kind: 'javascript', local: 1 } } },
        layout: {}, searchpath: {}, detailsvisible: 0, readonly: 0, devpathtype: 0, devpath: '.', sortmode: 0, viewmode: 0,
      },
    },
  }
}
