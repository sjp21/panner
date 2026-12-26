// Runs core and its tests straight from their text, with one piece of the text changed. Each file becomes a function
// that is given its imports and returns its exports, so a changed copy of core can start in a few milliseconds.
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { compileFunction } from 'node:vm'
import ts from 'typescript'

/** @import { Expression, Node, SourceFile, Statement, TransformerFactory } from 'typescript' */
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
/** The names of the branches: pieces of code that may not run, such as a function or one side of an `if`. @type {string[]} */
const branches = []
/** A 1 for each branch that ran. */
const ran = new Uint8Array(10_000)
export const forgetWhatRan = () => { ran.fill(0) }
export const whatRan = () => branches.filter((_, i) => ran[i] === 1)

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

/** @param {string} file */
export const read = (file) => ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.ES2022, true)

/** The parts of this piece of code that may not run when the rest of it does. @param {Node} node @returns {readonly (Node | undefined)[]} */
function branchesOf(node) {
  if (ts.isFunctionLike(node)) return 'body' in node ? [node.body] : []
  if (ts.isIfStatement(node)) return [node.thenStatement, node.elseStatement]
  if (ts.isConditionalExpression(node)) return [node.whenTrue, node.whenFalse]
  if (ts.isBinaryExpression(node) && [ts.SyntaxKind.AmpersandAmpersandToken, ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken].includes(node.operatorToken.kind)) return [node.right]
  return []
}
/** @param {SourceFile} source @param {Node} branch */
const nameOf = (source, branch) => `${source.fileName}:${branch.getStart(source)}-${branch.end}`

/** The innermost branch around a piece of code. Nothing if it always runs when the file is loaded. @param {SourceFile} source @param {Change} change */
export function branchAround(source, { start, end }) {
  /** @type {string | undefined} */
  let found
  /** @param {Node} node */
  const visit = (node) => {
    if (node.end < end || node.pos > start) return
    const branch = branchesOf(node).find((branch) => branch && branch.getStart(source) <= start && end <= branch.end)
    if (branch) found = nameOf(source, branch)
    ts.forEachChild(node, visit)
  }
  visit(source)
  return found
}

/** Counts the rounds of each loop. With `source`, it also tells which branches ran. @param {SourceFile} [source] @returns {TransformerFactory<SourceFile>} */
const addWatch = (source) => (context) => (statement) => {
  const make = context.factory
  /** @param {string} name @param {Expression[]} given */
  const call = (name, given) => make.createCallExpression(make.createIdentifier(name), undefined, given)
  /** @param {Node} branch @param {SourceFile} source */
  const telling = (branch, source) => {
    const number = branches.push(nameOf(source, branch)) - 1
    if (number >= ran.length) throw new Error('There are more branches than places to note them. Make `ran` longer')
    const place = make.createElementAccessExpression(make.createIdentifier('$ran'), number)
    const tell = make.createAssignment(place, make.createNumericLiteral(1))
    const inside = ts.visitNode(branch, visit)
    if (ts.isExpression(inside)) return make.createParenthesizedExpression(make.createComma(tell, inside))
    const tellFirst = make.createExpressionStatement(tell)
    if (ts.isBlock(inside)) return make.createBlock([tellFirst, ...inside.statements])
    if (ts.isStatement(inside)) return make.createBlock([tellFirst, inside])
    throw new Error(`${nameOf(source, branch)} is not a kind of branch that is known here`)
  }
  /** @param {Node} old @returns {Node} */
  const visit = (old) => {
    const found = source ? branchesOf(old) : []
    const node = ts.visitEachChild(old, (child) => (source && found.includes(child) ? telling(child, source) : visit(child)), context)
    if (!ts.isIterationStatement(node, false)) return node
    const rounds = make.createUniqueName('rounds')
    const count = make.createIfStatement(
      make.createGreaterThan(make.createPrefixIncrement(rounds), make.createPropertyAccessExpression(make.createIdentifier('$watch'), 'most')),
      make.createExpressionStatement(call('$tooMany', [rounds])),
    )
    const loop = ts.visitEachChild(node, (child) => (child === node.statement ? make.createBlock([count, node.statement]) : child), context)
    return make.createBlock([make.createVariableStatement(undefined, make.createVariableDeclarationList([make.createVariableDeclaration(rounds, undefined, undefined, make.createNumericLiteral(0))], ts.NodeFlags.Let)), loop])
  }
  return ts.visitEachChild(statement, visit, context)
}

/** Takes the types out and puts the watch in. With `tell`, it also tells which branches ran. @param {string} file @param {string} text @param {boolean} [tell] */
const plain = (file, text, tell) => ts.transpileModule(text, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  transformers: { before: [addWatch(tell ? ts.createSourceFile(file, text, ts.ScriptTarget.ES2022, true) : undefined)] },
}).outputText

/** @param {Statement} statement */
const exportWord = (statement) => (ts.canHaveModifiers(statement) ? ts.getModifiers(statement)?.find(({ kind }) => kind === ts.SyntaxKind.ExportKeyword) : undefined)

/** @param {Statement} statement @returns {string[]} */
function namesOf(statement) {
  if (ts.isVariableStatement(statement)) return statement.declarationList.declarations.map(({ name }) => name.getText())
  if ((ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement)) && statement.name) return [statement.name.text]
  return []
}

/** What a file takes from others, leaving out types. @param {SourceFile} source */
function importsOf(source) {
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
  const imports = importsOf(source)
  const statements = source.statements.filter((statement) => !ts.isImportDeclaration(statement))
  const names = statements.filter(exportWord).flatMap(namesOf).join(', ')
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
    ].join('\n'), ['$take', '$watch', '$tooMany', '$ran'], { filename: source.fileName })
    return (take) => {
      /** @type {unknown} */
      const exports = Reflect.apply(run, undefined, [take, watch, tooMany, ran])
      if (typeof exports !== 'object' || exports === null) throw new Error(`${source.fileName} gave nothing back`)
      return Object.fromEntries(Object.entries(exports))
    }
  }
  /** The whole text, with spaces for the imports and the word export, so that everything else keeps its place. */
  const blanked = () => {
    let text = source.text
    for (const piece of source.statements.map((statement) => (ts.isImportDeclaration(statement) ? statement : exportWord(statement)))) {
      if (piece) text = text.slice(0, piece.getStart(source)) + ' '.repeat(piece.end - piece.getStart(source)) + text.slice(piece.end)
    }
    return text
  }
  /** @type {Map<Statement, string>} */
  const kept = new Map()
  return {
    from: imports.map(({ from }) => from),
    /** @param {boolean} [tell] */
    whole: (tell) => build(plain(source.fileName, blanked(), tell)),
    /** Only the changed statement has to be worked out again. @param {Change} change */
    changed: (change) => build(statements.map((statement) => {
      if (statement.getStart(source) <= change.start && change.end <= statement.end) return plain(source.fileName, textOf(statement, change))
      const text = kept.get(statement) ?? plain(source.fileName, textOf(statement))
      kept.set(statement, text)
      return text
    }).join('\n')),
  }
}

/** The path of an imported file, or the name of a package as it is. @param {string} from @param {string} by */
export const pathOf = (from, by) => (from.startsWith('.') ? resolve(dirname(by), from.endsWith('.mjs') ? from : `${from}.ts`) : from)

/** Loads a file with everything it imports, all of it fresh. @param {string} file @param {(file: string) => Part['run']} partOf @param {ReadonlyMap<string, Exports>} packages */
export function load(file, partOf, packages) {
  /** @type {Map<string, Exports>} */
  const loaded = new Map(packages)
  /** @param {string} path @returns {Exports} */
  const get = (path) => {
    const before = loaded.get(path)
    if (before) return before
    if (!path.endsWith('.ts')) throw new Error(`${path} is not known here yet`)
    const exports = partOf(path)((from) => get(pathOf(from, path)))
    loaded.set(path, exports)
    return exports
  }
  return get(file)
}
