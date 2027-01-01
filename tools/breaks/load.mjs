// Runs core and its tests straight from their text, with one piece of the text changed. Each file becomes a function
// that is given its imports and returns its exports, so a changed copy of core can start in a few milliseconds.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { compileFunction } from 'node:vm'
import ts from 'typescript'

/** @import { Node, SourceFile, Statement, TransformerFactory } from 'typescript' */
/** A piece of a file, and what to put there. @typedef {{ start: number, end: number, text: string }} Change */
/** @typedef {Readonly<Record<string, unknown>>} Exports */
/** @typedef {{ file: string, run: (take: (from: string) => Exports) => Exports }} Part */

/** Keeps an eye on the code while it runs. */
export const watch = {
  /** The rounds that one loop may make. */
  most: 0,
  /** While this is on, the loops set the limit instead of keeping to it. */
  measuring: true,
  endless: false,
}
class Endless extends Error {}
/** @param {number} rounds */
function tooMany(rounds) {
  if (watch.measuring) watch.most = rounds
  else {
    // Kept as well as thrown, because the code or the test around it may expect an error and carry on.
    watch.endless = true
    throw new Endless('This loop does not end')
  }
}

/** @param {string} file @param {string} [text] */
export const read = (file, text = readFileSync(file, 'utf8')) => ts.createSourceFile(file, text, ts.ScriptTarget.ES2022, true)

/** Counts the rounds of each loop. @type {TransformerFactory<SourceFile>} */
const countRounds = (context) => (source) => {
  const make = context.factory
  /** @param {Node} old @returns {Node} */
  const visit = (old) => {
    const node = ts.visitEachChild(old, visit, context)
    if (!ts.isIterationStatement(node, false)) return node
    const rounds = make.createUniqueName('rounds')
    const count = make.createIfStatement(
      make.createGreaterThan(make.createPrefixIncrement(rounds), make.createPropertyAccessExpression(make.createIdentifier('$watch'), 'most')),
      make.createExpressionStatement(make.createCallExpression(make.createIdentifier('$tooMany'), undefined, [rounds])),
    )
    const loop = ts.visitEachChild(node, (child) => (child === node.statement ? make.createBlock([count, node.statement]) : child), context)
    return make.createBlock([make.createVariableStatement(undefined, make.createVariableDeclarationList([make.createVariableDeclaration(rounds, undefined, undefined, make.createNumericLiteral(0))], ts.NodeFlags.Let)), loop])
  }
  return ts.visitEachChild(source, visit, context)
}

/** Takes the types out and puts the counting in. @param {string} text */
const plain = (text) => ts.transpileModule(text, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  transformers: { before: [countRounds] },
}).outputText

/** @param {Statement} statement */
const exportWord = (statement) => (ts.canHaveModifiers(statement) ? ts.getModifiers(statement)?.find(({ kind }) => kind === ts.SyntaxKind.ExportKeyword) : undefined)

/** @param {Statement} statement @returns {string[]} */
function namesOf(statement) {
  if (ts.isVariableStatement(statement)) return statement.declarationList.declarations.map(({ name }) => name.getText())
  if ((ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement)) && statement.name) return [statement.name.text]
  if (ts.isInterfaceDeclaration(statement) || ts.isTypeAliasDeclaration(statement)) return []
  throw new Error(`${statement.getSourceFile().fileName}: this kind of export is not known here yet: ${statement.getText()}`)
}

/** What a file hands on from others, as in `export { a, b as c } from './d'`, leaving out types. @param {SourceFile} source */
function handedOnBy(source) {
  return source.statements.filter(ts.isExportDeclaration).flatMap((statement) => {
    const { exportClause: clause, moduleSpecifier: from, isTypeOnly } = statement
    if (!from || !ts.isStringLiteral(from) || !clause || !ts.isNamedExports(clause)) throw new Error(`${source.fileName}: this kind of import or export is not known here yet: ${statement.getText()}`)
    return isTypeOnly ? [] : clause.elements.filter(({ isTypeOnly }) => !isTypeOnly).map(({ name, propertyName }) => ({ from: from.text, name: name.text, there: (propertyName ?? name).text }))
  })
}

/** What a file takes from others, leaving out types. @param {SourceFile} source */
function importsOf(source) {
  const strange = source.statements.find((statement) => ts.isExportAssignment(statement) || ts.isImportEqualsDeclaration(statement))
  if (strange) throw new Error(`${source.fileName}: this kind of import or export is not known here yet: ${strange.getText()}`)
  return source.statements.filter(ts.isImportDeclaration).flatMap(({ importClause: clause, moduleSpecifier }) => {
    if (!ts.isStringLiteral(moduleSpecifier) || !clause) throw new Error(`${source.fileName}: this kind of import is not known here yet`)
    if (clause.isTypeOnly) return []
    const { name, namedBindings } = clause
    const all = namedBindings && ts.isNamespaceImport(namedBindings) ? [namedBindings.name.text] : []
    const some = namedBindings && ts.isNamedImports(namedBindings) ? namedBindings.elements.filter(({ isTypeOnly }) => !isTypeOnly) : []
    const picked = [...(name ? [`default: ${name.text}`] : []), ...some.map(({ name, propertyName }) => (propertyName ? `${propertyName.text}: ${name.text}` : name.text))]
    return [...all, ...(picked.length > 0 ? [`{ ${picked.join(', ')} }`] : [])].map((names) => ({ from: moduleSpecifier.text, names }))
  })
}

/** Turns a file into a function. @param {SourceFile} source */
export function prepare(source) {
  const handedOn = handedOnBy(source)
  const imports = [...importsOf(source), ...handedOn.map(({ from, name, there }) => ({ from, names: `{ ${there}: ${name} }` }))]
  const statements = source.statements.filter((statement) => !ts.isImportDeclaration(statement) && !ts.isExportDeclaration(statement))
  const names = [...statements.filter(exportWord).flatMap(namesOf), ...handedOn.map(({ name }) => name)].join(', ')
  /** The text of a statement without the word export. @param {Statement} statement @param {Change} [change] */
  const textOf = (statement, change) => {
    const start = exportWord(statement)?.end ?? statement.getStart(source)
    if (!change) return source.text.slice(start, statement.end)
    return source.text.slice(start, change.start) + change.text + source.text.slice(change.end, statement.end)
  }
  /** @param {string} text @returns {Part['run']} */
  const build = (text) => {
    const run = compileFunction([
      `'use strict'`, ...imports.map(({ from, names }) => `const ${names} = $take(${JSON.stringify(from)})`), text, `return { ${names} }`,
    ].join('\n'), ['$take', '$watch', '$tooMany'], { filename: source.fileName })
    return (take) => {
      /** @type {unknown} */
      const exports = Reflect.apply(run, undefined, [take, watch, tooMany])
      if (typeof exports !== 'object' || exports === null) throw new Error(`${source.fileName} gave nothing back`)
      return Object.fromEntries(Object.entries(exports))
    }
  }
  /** @type {Map<Statement, string>} */
  const kept = new Map()
  /** @param {Statement} statement */
  const good = (statement) => {
    const text = kept.get(statement) ?? plain(textOf(statement))
    kept.set(statement, text)
    return text
  }
  return {
    from: imports.map(({ from }) => from),
    whole: () => build(statements.map(good).join('\n')),
    /** Only the changed statement has to be worked out again. @param {Change} change */
    changed: (change) => build(statements.map((statement) => (
      statement.getStart(source) <= change.start && change.end <= statement.end ? plain(textOf(statement, change)) : good(statement)
    )).join('\n')),
  }
}

/** @type {Map<string, string>} */
const fileOf = new Map()
/** The file that a path without an ending stands for: itself, or the front door of a folder. @param {string} path */
function fileFor(path) {
  const file = fileOf.get(path) ?? (existsSync(`${path}/index.ts`) ? `${path}/index.ts` : `${path}.ts`)
  fileOf.set(path, file)
  return file
}

/** The path of an imported file, or the name of a package as it is. @param {string} from @param {string} by */
export function pathOf(from, by) {
  if (!from.startsWith('.')) return from
  const path = resolve(dirname(by), from)
  return path.endsWith('.mjs') ? path : fileFor(path)
}

/** Loads a file with everything it imports, all of it fresh. @param {string} file @param {(file: string) => Part['run']} partOf @param {ReadonlyMap<string, Exports>} packages */
export function load(file, partOf, packages) {
  /** @type {Map<string, Exports>} */
  const loaded = new Map(packages)
  /** @param {string} path @returns {Exports} */
  const get = (path) => {
    const before = loaded.get(path)
    if (before) return before
    if (!/\.(?:ts|mjs)$/.test(path)) throw new Error(`${path} is not known here yet`)
    const exports = partOf(path)((from) => get(pathOf(from, path)))
    loaded.set(path, exports)
    return exports
  }
  return get(file)
}
