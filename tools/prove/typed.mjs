// Answers `tsc -p …` and `eslint .` for a copy of the project with a mistake in it, as `npm run check` starts them. TypeScript
// and ESLint stay loaded, and files that the mistake cannot reach keep the answer they had without it.
import { ESLint } from 'eslint'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'
import { speaksToAll, standsApart } from './reach.mjs'

/** @import { CompilerHost, Diagnostic, ParsedCommandLine, Program, SourceFile } from 'typescript' */
/** What a command would have printed, and how it would have ended. @typedef {{ command: string, code: number, output: string }} Answer */
/** @typedef {{ folder: string, parse: () => ParsedCommandLine, host: CompilerHost, settings?: ParsedCommandLine, good?: Program }} Setup */

const [base = '', ...folders] = process.argv.slice(2)

/** The changed files of the mistake at hand, by path. Everything else is as it is in `base`. @type {ReadonlyMap<string, string>} */
let changed = new Map()
/** Where the mistake at hand is. */
let place = base
const system = {
  ...ts.sys,
  getCurrentDirectory: () => base,
  /** @param {string} path */
  fileExists: (path) => changed.has(path) || ts.sys.fileExists(path),
  /** A mistake can bring a new folder. @param {string} path */
  directoryExists: (path) => ts.sys.directoryExists(path) || [...changed.keys()].some((file) => file.startsWith(`${path}/`)),
  /** @param {string} path */
  readFile: (path) => changed.get(path) ?? ts.sys.readFile(path),
  /** @type {typeof ts.sys.readDirectory} */
  readDirectory: (folder, ...rest) => ts.sys.readDirectory(folder.replace(base, place), ...rest).map((path) => path.replace(place, base)),
  /** @param {Diagnostic} problem */
  onUnRecoverableConfigFileDiagnostic: (problem) => { throw new Error(ts.flattenDiagnosticMessageText(problem.messageText, '\n')) },
}

/** @param {string} folder @returns {Setup} */
function setUp(folder) {
  const parse = () => {
    const config = ts.getParsedCommandLineOfConfigFile(join(base, folder, 'tsconfig.json'), {}, system)
    if (!config) throw new Error(`${folder} has no tsconfig.json that can be read`)
    return config
  }
  const host = ts.createCompilerHost(parse().options, true)
  /** @type {Map<string, SourceFile>} */
  const kept = new Map()
  Object.assign(host, {
    getCurrentDirectory: system.getCurrentDirectory,
    fileExists: system.fileExists,
    directoryExists: system.directoryExists,
    readFile: system.readFile,
    /** @type {CompilerHost['getSourceFile']} */
    getSourceFile: (path, version) => {
      const good = changed.has(path) ? undefined : kept.get(path)
      const text = good ? undefined : system.readFile(path)
      if (good || text === undefined) return good
      const source = ts.createSourceFile(path, text, version, true)
      if (!changed.has(path)) kept.set(path, source)
      return source
    },
  })
  return { folder, parse, host }
}

/** The settings of a tsconfig.json, with the files it covers. Only a new file can change those. @param {Setup} setup */
const settingsOf = (setup) => (setup.settings && [...changed.keys()].every((path) => ts.sys.fileExists(path)) ? setup.settings : setup.parse())

/** @param {Setup} setup */
const programOf = (setup) => {
  const { host, good } = setup
  const { fileNames, options, errors } = settingsOf(setup)
  return ts.createProgram({ rootNames: fileNames, options, host, configFileParsingDiagnostics: errors, ...(good && { oldProgram: good }) })
}

/** Asks about the types in the same order as `tsc`, which stops after the first kind of problem. @param {Program} program @param {readonly SourceFile[]} files @param {() => readonly Diagnostic[]} inFiles */
function problemsIn(program, files, inFiles) {
  const early = [...program.getConfigFileParsingDiagnostics(), ...files.flatMap((file) => program.getSyntacticDiagnostics(file))]
  if (early.length > 0) return early
  const general = [...program.getOptionsDiagnostics(), ...program.getGlobalDiagnostics()]
  return general.length > 0 ? general : inFiles()
}

/** @param {string} folder @param {readonly Diagnostic[]} problems @returns {Answer} */
const answerOf = (folder, problems) => ({
  command: `tsc -p ${folder}`,
  code: problems.some(({ category }) => category === ts.DiagnosticCategory.Error) ? 2 : 0,
  output: ts.formatDiagnostics(ts.sortAndDeduplicateDiagnostics(problems), { getCanonicalFileName: (path) => path, getCurrentDirectory: () => base, getNewLine: () => '\n' }),
})

/** The names of the files that each file of the project asks for. @param {readonly SourceFile[]} files @param {Program} program */
function usersIn(files, program) {
  /** @type {Map<string, Set<string>>} */
  const users = new Map()
  for (const file of files) {
    // The comments of a .mjs file can ask for types too.
    const names = [...ts.preProcessFile(file.text, true, true).importedFiles.map(({ fileName }) => fileName), ...[...file.text.matchAll(/\b(?:from|import)\s*\(?\s*(['"])(.+?)\1/g)].map((match) => match[2] ?? '')]
    for (const fileName of names) {
      const used = ts.resolveModuleName(fileName, file.fileName, program.getCompilerOptions(), system).resolvedModule?.resolvedFileName
      if (used) users.set(used, (users.get(used) ?? new Set()).add(file.fileName))
    }
  }
  return users
}

const setups = folders.map(setUp)
/** @param {string} path */
const isOurs = (path) => path.startsWith(`${base}/`) && !path.includes('/node_modules/')
/** @type {Map<string, Set<string>>} */
const users = new Map()

/** The programs that ESLint takes its types from. It keeps this list, so changing what is in it is enough. @type {Program[]} */
const programs = []
const settingsFile = 'eslint.config.mjs'
const eslint = new ESLint({
  cwd: base,
  overrideConfigFile: settingsFile,
  overrideConfig: { languageOptions: { parserOptions: { projectService: false, programs } } },
})
const formatter = await eslint.loadFormatter('stylish')
/** The setup of the nearest tsconfig.json, which is the one ESLint would find. @param {string} path */
const setupFor = (path) => {
  const owner = setups.filter(({ folder }) => folder !== '.' && path.startsWith(`${join(base, folder)}/`))[0] ?? setups.find(({ folder }) => folder === '.')
  if (!owner) throw new Error(`Nothing looks after ${path}`)
  return owner
}

/** @param {readonly string[]} paths @param {ReadonlyMap<Setup, Program>} now @returns {Promise<Answer>} */
async function lint(paths, now) {
  /** @type {ESLint.LintResult[]} */
  const results = []
  for (const path of [...paths].sort()) {
    if (await eslint.isPathIgnored(path) || !await eslint.calculateConfigForFile(path)) continue
    const setup = setupFor(path)
    const program = now.get(setup) ?? setup.good
    if (!program?.getSourceFile(path)) {
      // No tsconfig.json covers it. ESLint says so by itself, in its own words.
      results.push(...await new ESLint({ cwd: place, overrideConfigFile: settingsFile }).lintFiles([path.replace(base, place)]))
      continue
    }
    programs.splice(0, programs.length, program)
    results.push(...await eslint.lintText(system.readFile(path) ?? '', { filePath: path }))
  }
  const count = (/** @type {'errorCount' | 'warningCount'} */ kind) => results.reduce((sum, result) => sum + result[kind], 0)
  const tooMany = count('errorCount') === 0 && count('warningCount') > 0
  return {
    command: `eslint . --config ${settingsFile} --max-warnings 0`,
    code: count('errorCount') + count('warningCount') > 0 ? 1 : 0,
    output: await formatter.format(results) + (tooMany ? '\nESLint found too many warnings (maximum: 0).\n' : ''),
  }
}

/** Loads the untouched files. The real tools have passed them, so their answer is known. */
function start() {
  for (const setup of setups) {
    setup.settings = setup.parse()
    const program = programOf(setup)
    setup.good = program
    for (const [used, by] of usersIn(program.getSourceFiles().filter(({ fileName }) => isOurs(fileName)), program)) users.set(used, new Set([...users.get(used) ?? [], ...by]))
  }
}

/** @param {string} copy @param {readonly string[]} names the changed files, by their path in the project */
async function withMistake(copy, names) {
  place = copy
  // The others never look at anything else than code.
  changed = new Map(names.filter((name) => /\.\w*ts$/.test(name)).map((name) => [join(base, name), readFileSync(join(copy, name), 'utf8')]))
  /** @type {Map<Setup, Program>} */
  const now = new Map()
  for (const setup of setups) if ([...changed.keys()].some((path) => setup.good?.getSourceFile(path) ?? settingsOf(setup).fileNames.includes(path))) now.set(setup, programOf(setup))

  // Who could notice: the changed files, and everyone who uses them, unless nothing that others can see has changed.
  const reached = new Set(changed.keys())
  // Anything new can speak to every file. It can also take the place of what a file used before.
  let everyone = false
  for (const [{ good }, program] of now) {
    const old = new Set(good?.getSourceFiles().map(({ fileName }) => fileName))
    const fresh = program.getSourceFiles().filter(({ fileName }) => !old.has(fileName))
    if (fresh.some(speaksToAll)) everyone = true
    if (fresh.length > 0) for (const [used, by] of usersIn(program.getSourceFiles().filter(({ fileName }) => isOurs(fileName)), program)) if (!old.has(used)) for (const user of by) reached.add(user)
  }
  for (const path of reached) {
    const text = changed.get(path)
    const reach = text === undefined ? 'users' : standsApart(path, existsSync(path) ? readFileSync(path, 'utf8') : '', text)
    if (reach === 'everyone') everyone = true
    // A file that takes everything at once sees new names too.
    for (const user of users.get(path) ?? []) if (reach === 'users' || /\*\s*as\b|export\s*(?:type\s*)?\*|\bimport\s*\(/.test(system.readFile(user) ?? '')) reached.add(user)
  }

  /** @type {Answer[]} */
  const answers = []
  for (const setup of setups) {
    const program = now.get(setup)
    // A setup that has none of the changed files stays as it was.
    if (!program) {
      answers.push(answerOf(setup.folder, []))
      continue
    }
    const all = program.getSourceFiles()
    const old = new Set(setup.good?.getSourceFiles())
    const doubtful = everyone ? all : all.filter((file) => reached.has(file.fileName) || !old.has(file))
    const problems = problemsIn(program, doubtful, () => {
      if (doubtful.every((file) => program.getSemanticDiagnostics(file).length === 0)) return []
      // How TypeScript words a problem can depend on what it looked at before. So start again, in its usual order.
      const inOrder = programOf(setup)
      const last = Math.max(...doubtful.map((file) => all.indexOf(file)))
      return inOrder.getSourceFiles().slice(0, last + 1).flatMap((file) => inOrder.getSemanticDiagnostics(file))
    })
    answers.push(answerOf(setup.folder, problems))
  }
  // A changed file that no tsconfig.json covers is in none of the programs, and ESLint still looks at it.
  const files = [...reached, ...(everyone ? [...now.values()].flatMap((program) => program.getSourceFiles().map(({ fileName }) => fileName)).filter(isOurs) : [])]
  answers.push(await lint([...new Set(files)], now))
  changed = new Map()
  place = base
  // The real ones name the files where the copy is.
  return answers.map((answer) => ({ ...answer, output: answer.output.replaceAll(base, copy) }))
}

start()
process.on('message', (/** @type {{ copy: string, names: readonly string[] }} */ { copy, names }) => {
  void withMistake(copy, names).then(
    (done) => { process.send?.({ done }) },
    (/** @type {unknown} */ error) => { process.send?.({ failed: error instanceof Error ? error.stack : String(error) }) },
  )
})
