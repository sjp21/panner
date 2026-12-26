// Finds the breaks that the types refuse. Asking TypeScript about each one by itself takes minutes, so they are asked
// about all at once: every broken statement goes into its own { } at the end of the file, where it hides the good one.
// TypeScript reports some errors only the first time it meets a type, so one break can hide the error of another. That
// is why the refused ones are taken out and the rest are asked about again, until a round has no errors at all.
import { dirname, join, relative, resolve } from 'node:path'
import ts from 'typescript'

/** @import { CompilerOptions, Node, Program, SourceFile, Statement, TypeChecker } from 'typescript' */
/** @typedef {import('./load.mjs').Change & { id: string, file: string }} Break */

export const core = resolve('src/core')
/** @returns {CompilerOptions} */
function settings() {
  const file = join(core, 'tsconfig.json')
  const { options, errors } = ts.parseJsonConfigFileContent(ts.readConfigFile(file, (name) => ts.sys.readFile(name)).config, ts.sys, core, {}, file)
  if (errors.length > 0) throw new Error(ts.formatDiagnostics(errors, { getCanonicalFileName: (name) => name, getCurrentDirectory: () => core, getNewLine: () => '\n' }))
  // A break often leaves something unused. That is untidy, but the code still runs, so a test has to notice it.
  return { ...options, noUnusedLocals: false, noUnusedParameters: false }
}

/** @param {Program} program @param {string} file */
const errorsIn = (program, file) => {
  const source = program.getSourceFile(file)
  return [...program.getSyntacticDiagnostics(source), ...program.getSemanticDiagnostics(source)]
}

/** The type of everything that a statement adds to its file, written out. @param {TypeChecker} types @param {Statement | undefined} statement */
function shapeOf(types, statement) {
  if (!statement) throw new Error('There is no statement here')
  /** @param {Node} node */
  const shape = (node) => types.typeToString(types.getTypeAtLocation(node), undefined, ts.TypeFormatFlags.NoTruncation | ts.TypeFormatFlags.InTypeAlias)
  if (ts.isVariableStatement(statement)) return statement.declarationList.declarations.map(shape).join('\n')
  return [statement, ...(ts.isClassDeclaration(statement) ? statement.members : [])].map(shape).join('\n')
}

/** @type {Map<string, SourceFile | undefined>} */
const libraries = new Map()
/** @param {ReadonlyMap<string, string>} texts */
function compile(texts) {
  const options = settings()
  const real = ts.createCompilerHost(options)
  return ts.createProgram([...texts.keys()], options, {
    ...real,
    getSourceFile: (name, version) => {
      const text = texts.get(name)
      if (text !== undefined) return ts.createSourceFile(name, text, version)
      if (!libraries.has(name)) libraries.set(name, real.getSourceFile(name, version))
      return libraries.get(name)
    },
    // A copy is used where there is one, and the good file where there is not.
    resolveModuleNameLiterals: (names, by) => names.map(({ text }) => {
      const near = `${join(dirname(by), text)}.ts`
      return { resolvedModule: { resolvedFileName: texts.has(near) ? near : `${join(core, text)}.ts`, extension: ts.Extension.Ts, isExternalLibraryImport: false } }
    }),
  })
}

/** Asks again and again, leaving out the refused ones, until none is refused. @template T @param {readonly Break[]} breaks @param {(left: readonly Break[]) => { refused: ReadonlySet<string>, also: T }} round */
function untilClean(breaks, round) {
  /** @type {Set<string>} */
  const all = new Set()
  for (;;) {
    const { refused, also } = round(breaks.filter(({ id }) => !all.has(id)))
    if (refused.size === 0) return { refused: [...all], also }
    for (const id of refused) all.add(id)
  }
}

/** One round about the broken statements only. @param {ReadonlyMap<string, SourceFile>} sources @param {readonly Break[]} breaks */
function statementsRound(sources, breaks) {
  /** @type {Set<string>} */
  const refused = new Set()

  const tried = [...sources].map(([file, source]) => {
    let text = source.text
    const blocks = breaks.filter((one) => one.file === file).map((one) => {
      const statement = source.statements.findIndex((statement) => statement.getStart(source) <= one.start && one.end <= statement.end)
      const good = source.statements[statement]
      if (!good) throw new Error(`${file}: this break is not inside one statement`)
      const exported = ts.canHaveModifiers(good) ? ts.getModifiers(good)?.find(({ kind }) => kind === ts.SyntaxKind.ExportKeyword) : undefined
      const start = text.length
      text += `\n{${source.text.slice(exported?.end ?? good.getStart(source), one.start)}${one.text}${source.text.slice(one.end, good.end)}\n}`
      return { one, statement, start, end: text.length }
    })
    return { file, text, blocks, statements: source.statements.length }
  })
  const program = compile(new Map(tried.map(({ file, text }) => [file, text])))
  const types = program.getTypeChecker()
  const unsure = tried.flatMap(({ file, blocks, statements }) => {
    for (const { start, messageText } of errorsIn(program, file)) {
      const block = blocks.find((block) => start !== undefined && block.start < start && start <= block.end)
      if (!block) throw new Error(`${file} does not pass by itself: ${ts.flattenDiagnosticMessageText(messageText, '\n')}`)
      refused.add(block.one.id)
    }
    const all = program.getSourceFile(file)?.statements
    return blocks.filter(({ one, statement }, i) => {
      if (refused.has(one.id)) return false
      const block = all?.[statements + i]
      return shapeOf(types, all?.[statement]) !== shapeOf(types, block && ts.isBlock(block) ? block.statements[0] : undefined)
    }).map(({ one }) => one)
  })
  return { refused, also: unsure }
}

/** One round about whole files. @param {ReadonlyMap<string, SourceFile>} sources @param {readonly Break[]} breaks */
function filesRound(sources, breaks) {
  const copies = breaks.map((one) => {
    const users = new Set([one.file])
    for (const used of users) {
      for (const [file, { text }] of sources) if (text.includes(`from './${relative(core, used).replace(/\.ts$/, '')}'`)) users.add(file)
    }
    return { one, files: [...users].map((file) => ({ name: join(core, `break ${one.id}`, relative(core, file)), file })) }
  })
  const program = compile(new Map([
    ...[...sources].map(([file, { text }]) => /** @type {const} */ ([file, text])),
    ...copies.flatMap(({ one, files }) => files.map(({ name, file }) => {
      const text = sources.get(file)?.text ?? ''
      return /** @type {const} */ ([name, file === one.file ? text.slice(0, one.start) + one.text + text.slice(one.end) : text])
    })),
  ]))
  const refused = new Set(copies.filter(({ files }) => files.some(({ name }) => errorsIn(program, name).length > 0)).map(({ one }) => one.id))
  return { refused, also: undefined }
}

/**
 * Asks about the broken statements only. Other code may use what a statement makes, so when the type of that changed,
 * the break comes back as unsure.
 * @param {ReadonlyMap<string, SourceFile>} sources every file of core
 * @param {readonly Break[]} breaks
 * @returns {{ refused: readonly string[], unsure: readonly Break[] }}
 */
export function refusedInside(sources, breaks) {
  const { refused, also } = untilClean(breaks, (left) => statementsRound(sources, left))
  return { refused, unsure: also }
}

/**
 * Asks about whole files. Each break gets a folder of its own, with a broken copy of its file and a good copy of every
 * file that uses it.
 * @param {ReadonlyMap<string, SourceFile>} sources every file of core
 * @param {readonly Break[]} breaks
 * @returns {readonly string[]} the ids of the refused ones
 */
export const refusedByUsers = (sources, breaks) => untilClean(breaks, (left) => filesRound(sources, left)).refused
