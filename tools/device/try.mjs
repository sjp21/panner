import assert from 'node:assert/strict'
import { runInNewContext } from 'node:vm'
import { loadTypeScript } from './load.mjs'
import { pretendMax } from './max.mjs'
import { rows } from './patch.mjs'

/**
 * The window of the picture: reads what the script wrote, and answers the way Max hands on what a page says.
 * @param {ReturnType<typeof pretendMax>} max @param {(words: string) => void} run
 */
function pretendWindow({ files, seen }, run) {
  /** @type {{ file: number, messages: Record<string, unknown>[] }[]} */
  const arrived = []
  let count = 0
  return {
    arrived,
    messages: () => arrived.flatMap(({ messages }) => messages),
    answer: () => {
      for (const [word, file, name] of seen.toWindow.splice(0)) {
        if (word !== 'st_file') continue
        runInNewContext(files[`/tmp/${name}`] ?? '', {
          arrived: (/** @type {number} */ file, /** @type {number} */ _at, /** @type {boolean} */ _isWhole, /** @type {Record<string, unknown>[]} */ messages) => { arrived.push({ file, messages }) },
          heardBefore: (/** @type {Record<string, unknown>[]} */ messages) => { arrived.push({ file: Number(file), messages }) },
        })
        assert.equal(arrived[arrived.length - 1]?.file, file, 'the window was told about a file before it was written')
        count += arrived[arrived.length - 1]?.messages.length ?? 0
        run(`list('got', ${file}, ${count}, 0)`)
      }
    },
  }
}

/** Max keeps every new text until Live quits. 75 MB a minute went that way in Live, on 2027-01-01. @param {string} code */
async function givesMaxNoNewTextWhilePlaying(code) {
  const { pretendLive } = /** @type {typeof import('../../tests/pretend-live')} */ (await loadTypeScript('tests/pretend-live.ts'))
  const { playInto } = /** @type {typeof import('../../tests/pretend-audio')} */ (await loadTypeScript('tests/pretend-audio.ts'))
  const live = pretendLive({})
  const track = live.addTrack({ name: 'Lead' })
  live.addClip(track, 0, 16)
  live.automate(track.fader, (beat) => 0.6 + 0.2 * Math.sin(beat))
  live.offers({ canUndo: false, canRedo: false })
  const max = pretendMax()
  const { run } = max.start(code, live, '1-listening')
  const window = pretendWindow(max, run)
  run('samplerate(48000)')
  run('bang()')
  live.wait(8000)
  run('setup()')
  live.wait(8000)
  run("list('hello', 1)")
  live.wait(1000)
  const before = new Set(max.texts.keys())
  const buffers = Object.fromEntries(Object.entries(max.buffers).map(([name, buffer]) => [name.replace('1-listening-', ''), buffer]))
  const input = live.listensTo().indexOf('Lead, Post FX')
  live.clickAt(0)
  live.play()
  let next = live.door.now()
  playInto([{ buffers, input, sound: (beat) => [0.3 * Math.sin(3000 * beat), 0.1 * Math.sin(3000 * beat)] }], [{ from: 0, to: 12 }], {}, () => {
    live.wait(Math.max(0, next - live.door.now()))
    next += 100
    window.answer()
  })
  assert.ok(window.messages().filter(({ kind, sound }) => kind === 'measured' && sound !== '').length >= 8, 'the window got the sound')
  const onTheScreen = 'outlet 0'
  assert.deepEqual([...max.texts].filter(([text, by]) => !before.has(text) && by !== onTheScreen && !/^(?:\/tmp\/)?panner-1-listening-s\w+-(?:(?:heard-)?\d|here)\.js$/.test(text)), [], 'Live would grow')
}

/** @param {string} code */
async function opensByItselfOnce(code) {
  const { pretendLive } = /** @type {typeof import('../../tests/pretend-live')} */ (await loadTypeScript('tests/pretend-live.ts'))
  for (const canUndo of [true, false]) {
    const live = pretendLive({})
    const max = pretendMax()
    const copies = [live, live.addCopy()].map((copy, i) => max.start(code, copy, `${i + 1}-listening`))
    live.offers({ canUndo, canRedo: false })
    for (const { run } of copies) run('bang()')
    live.wait(8000)
    assert.equal(max.seen.opened, canUndo ? 1 : 0, canUndo ? 'windows after a drop' : 'windows that came with a saved set')
    for (const { leave } of copies) leave()
  }
}

/** @param {string} code */
async function keepsAPressFromBeforeItStarted(code) {
  const { pretendLive } = /** @type {typeof import('../../tests/pretend-live')} */ (await loadTypeScript('tests/pretend-live.ts'))
  for (const presses of [0, 1]) {
    const live = pretendLive({})
    const max = pretendMax()
    const { run, leave } = max.start(code, live, '1-listening')
    for (let i = 0; i < presses; i++) run('openpicture()')
    run('bang()')
    live.wait(8000)
    assert.equal(max.seen.opened, presses, 'windows that were opened')
    leave()
  }
}

/** @param {string} code @param {string} page */
export async function tryOut(code, page) {
  const { pretendLive } = /** @type {typeof import('../../tests/pretend-live')} */ (await loadTypeScript('tests/pretend-live.ts'))
  const live = pretendLive({ first: 'later', tool: 'in racks', questionTakes: 1 })
  const [vocal, kick] = [live.addTrack({ name: 'Lead vox' }), live.addTrack({ name: 'Kick 808' })]
  live.makeGroup('Drum bus', [kick])
  live.addReturn('Big hall')
  for (let i = 0; i < 90; i++) live.addClip(live.addTrack({ name: `Layer ${i}` }), i, i + 4)
  const clip = live.addClip(vocal, 112, 144)
  live.select(vocal)
  live.offers({ canUndo: false, canRedo: false })
  live.wait(1000)

  const max = pretendMax()
  const { seen, nonsense } = max
  const [leftover, ofAnotherProgram] = ['/tmp/panner-9-listening-heard-0.js', '/tmp/song.js']
  max.files[leftover] = max.files[ofAnotherProgram] = 'heardBefore([])'
  const saved = () => max.files['Macintosh HD:/report.txt'] ?? ''
  const { screen, run, leave } = max.start(code, live, '1-listening')
  run('samplerate(48000)')
  run('bang()')
  live.wait(2250)
  assert.match(screen[0] ?? '', /Looking at your set/)
  live.wait(20_000)
  assert.equal(max.files[leftover], '', 'what an older copy left')
  assert.notEqual(max.files[ofAnotherProgram], '')
  const shows = (/** @type {RegExp} */ what) => { assert.match(screen.join('\n'), what) }
  shows(/^92 tracks, 1 group, 1 return\. Stopped\./)
  shows(/Song ends at bar 37/)
  shows(/Selected: Lead vox\nPan C {3}Fader 0\.0 dB {3}On {3}Not soloed\nSends to: none {3}In group: none/)

  /** @type {[() => void, RegExp][]} */
  const actionsAndTheNewestLineAfterwards = [
    [() => { live.turn(vocal.pan, 0.7) }, /s {3}Lead vox: pan 35R$/],
    [() => { live.turn(vocal.fader, 0.7) }, /Lead vox: fader -6\.0 dB$/],
    [() => { live.turn(vocal.fader, 0.3024) }, /Lead vox: fader -24\.0 dB$/],
    [() => { live.turn(vocal.switch, 0) }, /Lead vox: off$/],
    [() => { live.turn(vocal.switch, 1) }, /Lead vox: on$/],
    [() => { live.setSolo(vocal, true) }, /Lead vox: soloed$/],
    [() => { live.setSolo(vocal, false) }, /Lead vox: no longer soloed$/],
    [() => { live.trim(clip, { end: 140 }) }, /Lead vox: edited, bar 36$/],
    [() => { live.addDevice(vocal) }, /Lead vox: edited, all bars$/],
    [() => { live.remove(kick) }, /Kick 808: is gone$/],
  ]
  for (const [act, expected] of actionsAndTheNewestLineAfterwards) {
    act()
    live.wait(1500)
    assert.match(screen[9] ?? '', expected)
  }
  assert.equal(screen.length, rows)

  shows(/^Hears 0 of 92 tracks, groups and returns\. Add 2 more copies of Panner next to this one, then press Set up\.$/m)
  run('setup()')
  live.wait(20_000)
  shows(/^Hears 30 of 92 tracks, groups and returns\. Add 2 more copies/m)
  const second = max.start(code, live.addCopy(), '2-listening')
  second.run('samplerate(48000); bang()')
  live.wait(10_000)
  second.run('setup()')
  live.wait(20_000)
  shows(/^Hears 61 of 92 tracks, groups and returns\. Add 1 more copy/m)
  assert.match(second.screen[0] ?? '', /Another copy is in charge/)
  assert.equal(live.listensTo().filter((what) => what.endsWith(', Post FX')).length, 62)
  second.leave()
  live.wait(1000)
  assert.doesNotMatch(screen.join('\n'), /Something failed/, 'a copy was deleted')

  const window = pretendWindow(max, run)
  live.takeIn(vocal, live.master)
  live.monitor(vocal, 'Off')
  live.select(vocal)
  live.wait(1500)
  run('openpicture()')
  assert.equal(seen.opened, 1)
  live.wait(5000)
  const [html = ''] = Object.keys(max.files).filter((name) => /^\/tmp\/panner-1-listening-s\w+\.html$/.test(name))
  const loaded = [['covered', 1], ['nonstandardoutletcalls', 0], ['nonstandardoutletcalls', 1], ['url', `file://${html}`]]
  assert.deepEqual(seen.toWindow.splice(0), [['front'], ...loaded, ...loaded], 'asks again when the page does not say hello')
  assert.equal(max.files[html]?.trimEnd(), page.trimEnd())
  live.turn(vocal.pan, 0.7)
  live.wait(1500)
  // What jweb says by itself comes without "list": the script must take both.
  run("messagename = 'title'; anything('hello 1')")
  assert.deepEqual(seen.toWindow.splice(0), loaded.slice(1, 3), 'lets a page speak whose title came through')
  run("messagename = 'hello'; anything(1)")
  live.wait(200)
  assert.deepEqual(seen.toWindow.slice(0, 2), [['covered', 0], ['begin', 0, 'words', 0]])
  for (let i = 0; i < 20; i++) {
    window.answer()
    live.wait(200)
  }
  const sent = window.messages()
  assert.deepEqual(sent.slice(0, 4).map(({ kind }) => kind), ['clock', 'song', 'loop brace', 'sources'])
  assert.match(JSON.stringify(sent[3]), /Lead vox/, 'the window shows the real names')
  assert.ok(sent.some(({ kind, of, mixer }) => kind === 'mixer moved' && of === vocal.id && JSON.stringify(mixer).includes('"pan":35')), 'what changed before the window was there')
  const takesInTheMaster = () => JSON.stringify(window.messages().filter(({ kind }) => kind === 'sources').slice(-1)).includes('"listensTo":"everything"')
  assert.ok(!takesInTheMaster(), 'its monitor is off, which the script only knows if it found out that Live tells')
  live.monitor(vocal, 'In')
  live.wait(1000)
  window.answer()
  assert.ok(takesInTheMaster(), 'its monitor is on')
  run("list('still', 0, -1200, 0); list('numbers', 'two%20words'); list('trouble', 'broken')")

  run('savereport("Macintosh HD:/report.txt")')
  const report = saved()
  assert.match(report, /^PICTURE window there, (\d+) messages sent, \1 taken by core, 0 refused/m)
  assert.match(report, /^PICTURE two words$/m)
  assert.match(report, /^PICTURE TROUBLE broken$/m)
  assert.match(report, /^STILL 0 -1200 0$/m)
  assert.match(report, /track 1: pan 35R/)
  assert.match(report, /^PLAYTHROUGH\s+\n\d+ measured, 0 messages left out *\n\{"kind"/m, 'each message begins its own line')
  assert.deepEqual(report.match(/.{0,20}(?:vox|kick|\b808\b|drum|hall|layer).{0,20}/gi), null, 'the report leaves the computer of the user')
  assert.doesNotMatch(report, /problem/i)
  assert.match(report, /Made [1-9] readers/, 'thousands of readers slow Max down')

  nonsense.words = 'very quiet'
  live.turn(vocal.fader, 0.2)
  live.wait(1500)
  assert.match(screen[3] ?? '', /Something failed.*very quiet/)
  live.turn(vocal.pan, 0.5)
  live.wait(1500)
  assert.match(screen[9] ?? '', /Lead vox: pan 25R$/, 'one failure stops nothing else')

  nonsense.report = Object.defineProperty(['value', 0], 1, { get() { throw new Error('a strange report') } })
  live.turn(vocal.pan, 0.2)
  nonsense.report = undefined
  run('savereport("Macintosh HD:/report.txt")')
  assert.match(saved(), /PROBLEM Error: a strange report/, 'Max stops the script without a word')

  window.answer()
  live.wait(200)
  window.answer()
  const before = window.messages().length
  max.disk.isFull = true
  live.turn(vocal.pan, 0.9)
  live.wait(1000)
  max.disk.isFull = false
  for (let i = 0; i < 5; i++) {
    live.wait(200)
    window.answer()
  }
  run('savereport("Macintosh HD:/report.txt")')
  assert.match(saved(), /PROBLEM Error: \/tmp\/panner-1-listening-s\w+-\d\.js holds 0 of/, 'a disk that is full')
  assert.match(JSON.stringify(window.messages().slice(before)), /"pan":45/, 'what could not be written is written again')

  assert.equal(seen.tasks, 2, 'Max never clears a Task away')
  assert.deepEqual(live.problems, [])
  assert.ok(live.busiest() <= 20, `one piece of work asked Live ${live.busiest()} things`)
  leave()
  const timesBefore = seen.wokeTasks
  assert.deepEqual(Object.keys(max.files).filter((name) => name.startsWith('/tmp/panner-1-') && max.files[name] !== ''), [], 'files of a device that is gone')
  live.wait(2000)
  assert.equal(seen.wokeTasks, timesBefore, 'nothing runs in a device that is gone')
  assert.deepEqual(live.watching(), [])

  let hasFailed = false
  const failsAtFirst = max.start(code, live, '3-listening', (given) => ({ ...given, outlet: (/** @type {Parameters<typeof given.outlet>} */ ...words) => {
    if (hasFailed) return given.outlet(...words)
    hasFailed = true
    throw new Error('no screen yet')
  } }))
  failsAtFirst.run('bang()')
  live.wait(1000)
  assert.match(failsAtFirst.screen[3] ?? '', /Something failed.*no screen yet/)
  failsAtFirst.leave()
  await keepsAPressFromBeforeItStarted(code)
  await opensByItselfOnce(code)
  await givesMaxNoNewTextWhilePlaying(code)
}
