/** @typedef {[number, number, number, number]} Rect */
/** @typedef {{ boxes: { box: object }[], lines: { patchline: object }[] }} Drawing */

export const rows = 26
const [whatIsHeard, moreForWhatIsHeard] = [3, 26]
/** Everything on the device's face that a click opens the picture from. What is heard takes up to four lines on it, and three in the list. */
const [faceTop, heardHigh, lineHigh] = [40, 58, 19]
/** For the builders, small and out of the way. @type {Rect} */
const small = [8, 145, 70, 16]
const dark = [0.012, 0.012, 0.043, 1]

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
    /** @param {string} text @param {Rect} at @param {number} [fontsize] @param {object} [more] */
    text(text, at, fontsize = 12, more = {}) {
      return this.box('comment', 1, [], { text, fontsize, presentation: 1, presentation_rect: at, ...more })
    },
    /** @param {string} label @param {number} left @param {Rect} [at] */
    button(label, left, [, top, width, height] = [left, 8, 100, 24]) {
      const id = this.box('live.text', 1, ['', ''], {
        presentation: 1, presentation_rect: [left, top, width, height], mode: 0, parameter_enable: 1, text: label, varname: label,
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
      this.wire(this.button('Save report', left, small), 0, dialog)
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
  const window = patch.object('thispatcher', 1, ['', ''])
  patch.wire(float, 0, window)
  return window
}

/** @param {number} width @param {number} height */
function pictureWindow(width, height) {
  const patch = drawing()
  const inlet = patch.box('inlet', 0, [''])
  const web = patch.box('jweb', 1, [''], { presentation: 1, presentation_rect: [0, 0, width, height], patching_rect: [20, 200, width, height], rendermode: 0 })
  patch.wire(web, 0, patch.box('outlet', 1, []))
  const window = floats(patch, 'Panner')
  // The page covers other things only if it is drawn off the screen first, as rendermode 0 does: https://docs.cycling74.com/legacy/max8/refpages/jweb
  patch.box('panel', 1, [''], { varname: 'cover', presentation: 1, presentation_rect: [0, 0, width, height], bgfillcolor: dark, border: 0, ignoreclick: 1 })
  patch.text('Waiting for Live.', [143, 581, 400, 22], 14, { varname: 'coverwords', textcolor: [0.96, 0.95, 0.86, 1] })
  const forWindow = patch.object('route covered front', 1, ['', '', ''])
  const covered = patch.object('sel 1 0', 1, ['bang', 'bang', ''])
  patch.wire(inlet, 0, forWindow)
  patch.wire(forWindow, 0, covered)
  patch.wire(forWindow, 2, web)
  const [cover, uncover, front] = ['script show cover, script show coverwords, script bringtofront cover, script bringtofront coverwords', 'script hide cover, script hide coverwords', 'front'].map((text) => patch.box('message', 2, [''], { text }))
  for (const [from, outlet, message] of /** @type {const} */ ([[patch.object('loadbang', 1, ['bang']), 0, cover], [covered, 0, cover], [covered, 1, uncover], [forWindow, 1, front]])) {
    if (!message) continue
    patch.wire(from, outlet, message)
    patch.wire(message, 0, window)
  }
  return { ...settings([80, 100, width, height]), boxes: patch.boxes, lines: patch.lines }
}

/** @param {ReturnType<typeof drawing>} patch @param {string} js @param {number} left */
export function addPicture(patch, js, left) {
  const open = patch.box('message', 2, [''], { text: 'openpicture' })
  patch.wire(patch.button('Open picture', left), 0, open)
  patch.wire(open, 0, js)
  // Its left outlet says that the mouse was let go: https://docs.cycling74.com/legacy/max8/refpages/ubutton
  const face = patch.box('ubutton', 1, ['bang', 'bang', '', 'int'], { presentation: 1, presentation_rect: [8, faceTop, 460, heardHigh + lineHigh], hilite: 0 })
  patch.wire(face, 0, open)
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
    patch.wire(set, 0, patch.text(i === 0 ? 'Loading.' : ' ', [10, 8 + i * 22 + (i > whatIsHeard ? moreForWhatIsHeard : 0), 860, 22 + (i === whatIsHeard ? moreForWhatIsHeard : 0)], 13))
  }
  floats(patch, 'Panner list')
  return { ...settings([100, 120, 880, 620]), boxes: patch.boxes, lines: patch.lines }
}

/** @param {ReturnType<typeof drawing>} patch @param {string} js */
export function addList(patch, js) {
  const list = patch.object('p list', 1, [], { patcher: windowOnTopOfLive() })
  patch.wire(js, 0, list)
  const open = patch.box('message', 2, [''], { text: 'open' })
  const control = patch.object('pcontrol', 1, [''])
  patch.wire(patch.button('Open list', 8, small), 0, open)
  patch.wire(open, 0, control)
  patch.wire(control, 0, list)

  patch.saveButton(js, 84)
  // Goes once connecting happens by itself. The button for the picture goes with it: addPicture.
  patch.setUpButton(js, 8)

  const heard = patch.object(`route ${whatIsHeard}`, 1, ['', ''])
  const set = patch.object('prepend set', 1, [''])
  patch.wire(js, 0, heard)
  patch.wire(heard, 0, set)
  const letsClickThrough = { ignoreclick: 1 }
  patch.wire(set, 0, patch.text('Loading. If this does not change, the script did not start.', [8, faceTop, 460, heardHigh], 12, letsClickThrough))
  patch.text('Click here to open the picture.', [8, faceTop + heardHigh, 460, lineHigh], 12, letsClickThrough)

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
