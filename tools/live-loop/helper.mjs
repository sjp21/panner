import { pack } from '../device/pack.mjs'
import { asDevice, drawing, passSoundThrough } from '../device/patch.mjs'

const scriptName = 'live-loop-helper.js'

/**
 * live.thisdevice also fires when the set is saved, so only the first time counts.
 * @param {string} run @param {string} reportPath
 */
export const helperScript = (run, reportPath) => `var hasReported = false
function bang() {
  if (hasReported) return
  hasReported = true
  var tracks = new LiveAPI(null, 'live_set').getcount('tracks')
  var file = new File(${JSON.stringify(reportPath)}, 'write', 'TEXT')
  file.writestring('run ' + ${JSON.stringify(run)} + ': ' + tracks + ' tracks.')
  file.close()
}
`

/** @param {string} run @param {string} reportPath */
export function helper(run, reportPath) {
  const patch = drawing()
  const js = patch.object(`js ${scriptName}`, 1, [''], { saved_object_attributes: { filename: scriptName, parameter_enable: 0 } })
  patch.wire(patch.object('live.thisdevice', 1, ['bang', 'int', 'int']), 0, js)
  patch.text('Test helper. Not part of Panner.', [8, 8, 220, 20])
  passSoundThrough(patch)
  return pack([
    { name: 'Live loop helper.amxd', kind: 'JSON', data: `${JSON.stringify(asDevice(patch, scriptName, 240))}\n\0` },
    { name: scriptName, kind: 'TEXT', data: helperScript(run, reportPath) },
  ])
}
