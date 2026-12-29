// Gets the browsers that the tests run in. Live 11 shows the page in a browser from 2021, between Chrome 90 and 96
// (DESIGN.md, "Where each part runs"), so the tests use both ends. They come from Chrome's own archive, once.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

/** @typedef {{ folder: string, build: number, sha256: string }} Archive */

const linux = 'chrome-linux/chrome'
const mac = 'chrome-mac/Chromium.app/Contents/MacOS/Chromium'
const intel90 = { folder: 'Mac', build: 857950, sha256: '3a0bbc5be859c1bc957c7c15a8433457ccdd11aeb620fb66a1bf9f5dce036f8b' }
/** @type {Record<string, { program: string, archives: Record<number, Archive> }>} */
const computers = {
  'linux x64': { program: linux, archives: {
    90: { folder: 'Linux_x64', build: 857949, sha256: '3f190ac8f610ac676ba23976e616641bc5283b0956b049a2a2a4c522f7647614' },
    96: { folder: 'Linux_x64', build: 929511, sha256: '80c69d2b2d9ef07819c59d6fdbf34f01c04538e76ec3ef1d407a65117c007496' },
  } },
  'darwin x64': { program: mac, archives: {
    90: intel90,
    96: { folder: 'Mac', build: 929513, sha256: 'd69ad2a6b4b53418407b94c89b264448fc4500192a1ba9c335934f54fe49b981' },
  } },
  // The archive has no Chrome 90 for Apple's own chips. The one for Intel runs there with Rosetta.
  'darwin arm64': { program: mac, archives: {
    90: intel90,
    96: { folder: 'Mac_Arm', build: 929513, sha256: 'ae6ee631851ac811f1164059f4877741ae25b08914d0c2822c8af6c693e886b1' },
  } },
}
const versions = [90, 96]
export const oldest = Math.min(...versions)

const kept = join(homedir(), '.cache', 'panner-browsers')

function forThisComputer() {
  const name = `${process.platform} ${process.arch}`
  const computer = computers[name]
  if (!computer) throw new Error(`There is no Chrome from 2021 for this computer (${name}). GitHub runs the browser tests on Linux.`)
  return versions.map((version) => {
    const archive = computer.archives[version]
    if (!archive) throw new Error(`No Chrome ${version} is listed for ${name}`)
    const folder = join(kept, `${archive.folder}-${archive.build}`)
    return { version, archive, folder, program: join(folder, computer.program) }
  })
}

/** Each browser, by its version, and where it is. */
export const browsers = () => forThisComputer().map(({ version, program }) => ({ version, program }))

/** Gets the ones that are not here yet. It says nothing, so that the check says the same on every computer. */
export async function getBrowsers() {
  await Promise.all(forThisComputer().filter(({ program }) => !existsSync(program)).map(async ({ version, archive, folder }) => {
    const inside = `${archive.folder}/${archive.build}/${archive.folder.startsWith('Mac') ? 'chrome-mac' : 'chrome-linux'}.zip`
    const answer = await fetch(`https://www.googleapis.com/download/storage/v1/b/chromium-browser-snapshots/o/${encodeURIComponent(inside)}?alt=media`)
    if (!answer.ok) throw new Error(`Chrome ${version} could not be downloaded: ${answer.status}`)
    const zip = Buffer.from(await answer.arrayBuffer())
    if (createHash('sha256').update(zip).digest('hex') !== archive.sha256) throw new Error(`The download of Chrome ${version} is not the file it should be`)
    mkdirSync(kept, { recursive: true })
    // Unpacked beside its place and then moved, so that a browser that is there is whole.
    const half = mkdtempSync(join(kept, 'half-'))
    writeFileSync(join(half, 'chrome.zip'), zip)
    execFileSync('unzip', ['-q', 'chrome.zip', '-d', 'unpacked'], { cwd: half })
    if (!existsSync(folder)) renameSync(join(half, 'unpacked'), folder)
    rmSync(half, { recursive: true, force: true })
  }))
}

if (process.argv[1] === import.meta.filename) await getBrowsers()
