// How far a mistake can reach.
import ts from 'typescript'

/** @import { SourceFile, Statement } from 'typescript' */

/** An assignment can give a function from before new properties, or change what a variable from before holds. @param {ts.Node} node @returns {boolean} */
const assigns = (node) => (ts.isBinaryExpression(node) && node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment && node.operatorToken.kind <= ts.SyntaxKind.LastAssignment)
  || ts.isDeleteExpression(node) || (ts.forEachChild(node, assigns) ?? false)

/** The names that a statement adds to its file, or nothing if it does something that this does not follow. @param {Statement} statement @returns {readonly string[] | undefined} */
function namesOf(statement) {
  if (assigns(statement)) return undefined
  if (ts.isExpressionStatement(statement) || ts.isEmptyStatement(statement)) return []
  if (ts.isVariableStatement(statement)) {
    const names = statement.declarationList.declarations.map(({ name }) => name)
    return names.every(ts.isIdentifier) ? names.map(({ text }) => text) : undefined
  }
  if (ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement) || ts.isInterfaceDeclaration(statement) || ts.isTypeAliasDeclaration(statement)) {
    return statement.name ? [statement.name.text] : undefined
  }
  if (!ts.isImportDeclaration(statement)) return undefined
  const { name, namedBindings } = statement.importClause ?? {}
  if (namedBindings && ts.isNamespaceImport(namedBindings)) return undefined
  return [...(name ? [name.text] : []), ...(namedBindings?.elements.map((element) => element.name.text) ?? [])]
}

/** Says something to every file, not only to those that import it. @param {SourceFile} source */
export const speaksToAll = (source) => !ts.isExternalModule(source) || source.referencedFiles.length + source.typeReferenceDirectives.length + source.libReferenceDirectives.length > 0
  || source.statements.some((statement) => ts.isModuleDeclaration(statement) || ts.isNamespaceExportDeclaration(statement))

/**
 * Who can see the difference between two versions of a file.
 * 'nobody': the new one is the old one with statements after it that only add new names, and the old part never uses
 * those names. So everything that others could import is as it was, down to the text.
 * @param {string} path
 * @param {string} before
 * @param {string} now
 * @returns {'nobody' | 'users' | 'everyone'}
 */
export function standsApart(path, before, now) {
  const [old, source] = [before, now].map((text) => ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true))
  if (!old || !source) throw new Error('There have to be two versions')
  if (speaksToAll(source) || (before !== '' && speaksToAll(old))) return 'everyone'
  if (!now.startsWith(before) || source.statements[old.statements.length - 1]?.getText() !== old.statements.at(-1)?.getText()) return 'users'
  const used = new Set(before.match(/[\p{ID_Start}$_][\p{ID_Continue}$]*/gu))
  return source.statements.slice(old.statements.length).every((statement) => namesOf(statement)?.every((name) => !used.has(name))) ? 'nobody' : 'users'
}

/** Working this out cannot do anything, not even fail. @param {ts.Expression} value @param {ReadonlySet<string>} there what the file has already made @returns {boolean} */
function isStill(value, there) {
  if (ts.isParenthesizedExpression(value) || ts.isAsExpression(value) || ts.isSatisfiesExpression(value) || ts.isVoidExpression(value)) return isStill(value.expression, there)
  return (ts.isIdentifier(value) && there.has(value.text)) || ts.isArrowFunction(value) || ts.isFunctionExpression(value) || ts.isStringLiteralLike(value) || ts.isNumericLiteral(value)
    || [ts.SyntaxKind.TrueKeyword, ts.SyntaxKind.FalseKeyword, ts.SyntaxKind.NullKeyword].includes(value.kind)
}

/**
 * Whether a file does the same as before when it runs: all that was added is types, and values that nobody uses.
 * 'unless listed' means that it does, but that it also exports more, which only shows to someone who asks for everything.
 * @param {string} path
 * @param {string} before
 * @param {string} now
 * @returns {boolean | 'unless listed'}
 */
export function doesTheSame(path, before, now) {
  if (standsApart(path, before, now) !== 'nobody') return false
  const [old = [], all = []] = [before, now].map((text) => ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true).statements)
  const there = new Set(old.flatMap((statement) => (ts.isImportDeclaration(statement) ? [] : namesOf(statement) ?? [])))
  const added = all.slice(old.length)
  const still = added.every((statement) => ts.isInterfaceDeclaration(statement) || ts.isTypeAliasDeclaration(statement) || ts.isFunctionDeclaration(statement)
    || (ts.isExpressionStatement(statement) && isStill(statement.expression, there))
    || (ts.isVariableStatement(statement) && statement.declarationList.declarations.every(({ initializer }) => initializer && isStill(initializer, there))))
  return still && added.some((statement) => ts.canHaveModifiers(statement) && ts.getModifiers(statement)?.some(({ kind }) => kind === ts.SyntaxKind.ExportKeyword)) ? 'unless listed' : still
}

/** The files that a file needs when it runs, as it names them, and whether it asks for everything in them. Types are gone by then. @param {string} path @param {string} text */
export function neededBy(path, text) {
  /** @type {{ name: string, whole: boolean }[]} */
  const needed = []
  /** @param {ts.Node} node */
  const visit = (node) => {
    const call = ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword
    const from = ts.isImportDeclaration(node) && !node.importClause?.isTypeOnly ? node.moduleSpecifier
      : ts.isExportDeclaration(node) && !node.isTypeOnly ? node.moduleSpecifier
        : call ? node.arguments[0] : undefined
    const whole = call || (ts.isImportDeclaration(node) && node.importClause?.namedBindings !== undefined && ts.isNamespaceImport(node.importClause.namedBindings))
      || (ts.isExportDeclaration(node) && (!node.exportClause || ts.isNamespaceExport(node.exportClause)))
    // A name that is only known when it runs could be any file.
    if (from) needed.push({ name: ts.isStringLiteralLike(from) ? from.text : '?', whole })
    ts.forEachChild(node, visit)
  }
  visit(ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true))
  return needed
}
