import ts from 'typescript'
import { isPlainNumber, unitOf } from './units.mjs'

/** @import { FunctionLikeDeclaration, Node, ParameterDeclaration, Program, SourceFile, TypeChecker } from 'typescript' */

/** @typedef {ReadonlyMap<Node, readonly Known[]>} Given What each parameter was given, in the calls that are being followed. */
/** @typedef {{ readonly node: Node, readonly given: Given, readonly mark?: string }} Known A mark that is put on a value stays on all that it comes from. */
/** @typedef {{ readonly call: ts.CallExpression, readonly given: Given }} Call */
/** @typedef {string | Call} Part One thing to take out of a value: ".name", "#1" for the second in a list, "*" for any of them, "@" for a value in a Map, "()" for what it gives back. */
/** @typedef {Known & { readonly path: readonly Part[] }} Step */
/** @typedef {Known & { readonly path?: readonly Part[] }} Back */
/** @typedef {{ readonly kept: Map<Node, Node[]>, readonly fields: Map<Node, Node[]>, readonly put: Map<Node, Node[]>, readonly filled: Map<Node, ts.CallExpression[]>, readonly calls: Map<Node, ts.CallExpression[]>, readonly passed: Map<Node, Node[]> }} Uses */
/** @typedef {{ walk: (start: readonly Back[], at: (value: Known) => readonly Back[] | undefined) => void, handedTo: (made: Node) => readonly Back[], into: (call: Known, visit: (part: Known) => void) => void }} Follow */

const takesOne = new Set(['at', 'find', 'findLast', 'pop', 'shift'])
const keepsItems = new Set(['filter', 'slice', 'sort', 'toSorted', 'reverse', 'toReversed', 'flat', 'values', 'entries', 'splice', 'subarray', 'copyWithin'])
const addsItems = new Set(['concat', 'with', 'fill', 'toSpliced'])
const putsItems = new Set(['push', 'unshift', 'fill', 'set', 'add', 'splice'])
const calledWithItems = new Set(['map', 'flatMap', 'forEach', 'filter', 'some', 'every', 'find', 'findIndex', 'findLast', 'findLastIndex', 'sort', 'toSorted'])
const reducing = new Set(['reduce', 'reduceRight'])
const reshaping = new Set(['round', 'floor', 'ceil', 'trunc', 'abs', 'max', 'min', 'fround'])
const eitherSide = new Set([ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.AmpersandAmpersandToken])

const deepestCall = 3
const longestPath = 4

/** @param {ts.Type} type */
const isMapType = (type) => /Map$/.test(type.getSymbol()?.name ?? '')
/** @param {ts.CallExpression} call */
const methodOf = ({ expression }) => (ts.isPropertyAccessExpression(expression) ? { of: expression.expression, name: expression.name.text } : undefined)
/** @template T @param {Map<Node, T[]>} into @param {Node | undefined} key @param {readonly T[]} values */
const note = (into, key, values) => { if (key) into.set(key, [...into.get(key) ?? [], ...values]) }
/** @param {Part | undefined} part */
const isItem = (part) => typeof part === 'string' && /^[*#]/.test(part)

/** Where a name or a field was made, if that is in our own code. @param {TypeChecker} checker @param {Node} node */
function declarationOf(checker, node) {
  const named = ts.isShorthandPropertyAssignment(node) ? checker.getShorthandAssignmentValueSymbol(node) : checker.getSymbolAtLocation(ts.isPropertyAccessExpression(node) ? node.name : node)
  const made = named && (named.flags & ts.SymbolFlags.Alias) !== 0 ? checker.getAliasedSymbol(named) : named
  return ours(made?.valueDeclaration)
}
/** @template {Node} T @param {T | undefined} node @returns {T | undefined} */
const ours = (node) => (node?.getSourceFile().isDeclarationFile === false ? node : undefined)
/** A field of a type, also of one of the kinds that a value can be. @param {ts.Type | undefined} type @param {string} name */
export const fieldIn = (type, name) => ours((type?.getProperty(name) ?? (type?.isUnion() ? type.types : []).map((one) => one.getProperty(name)).find((one) => one !== undefined))?.valueDeclaration)
/** The name of a list, also of one that is inside another. @param {TypeChecker} checker @param {Node} node @returns {Node | undefined} */
const listOf = (checker, node) => {
  const method = ts.isCallExpression(node) ? methodOf(node) : undefined
  return ts.isElementAccessExpression(node) ? listOf(checker, node.expression) : method && (takesOne.has(method.name) || method.name === 'get') ? listOf(checker, method.of) : declarationOf(checker, node)
}

/** What was written into every name, field and list, and where every function is called. @param {Program} program @returns {Uses} */
function usesIn(program) {
  const checker = program.getTypeChecker()
  /** @type {Uses} */
  const uses = { kept: new Map(), fields: new Map(), put: new Map(), filled: new Map(), calls: new Map(), passed: new Map() }
  /** @param {Node} node */
  const visit = (node) => {
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
      if (ts.isElementAccessExpression(node.left)) note(uses.put, listOf(checker, node.left), [node.right])
      else note(uses.kept, declarationOf(checker, node.left), [node.right])
    }
    if (ts.isObjectLiteralExpression(node)) {
      const wanted = checker.getContextualType(node)
      for (const field of node.properties) {
        const known = field.name && fieldIn(wanted, field.name.getText())
        if (known !== field && (ts.isPropertyAssignment(field) || ts.isShorthandPropertyAssignment(field))) note(uses.fields, known, [field])
      }
    }
    if (ts.isCallExpression(node)) {
      const method = methodOf(node)
      if (method && putsItems.has(method.name)) note(uses.filled, listOf(checker, method.of), [node])
      note(uses.calls, declarationOf(checker, node.expression), [node])
      for (const argument of node.arguments) if (ts.isIdentifier(argument)) note(uses.passed, declarationOf(checker, argument), [argument])
    }
    ts.forEachChild(node, visit)
  }
  for (const file of program.getSourceFiles()) if (!file.isDeclarationFile) visit(file)
  return uses
}

/** What a function gives back. @param {FunctionLikeDeclaration} made @returns {readonly Node[]} */
function resultsOf({ body }) {
  if (!body || !ts.isBlock(body)) return body ? [body] : []
  /** @type {Node[]} */
  const found = []
  /** @param {Node} part */
  const visit = (part) => {
    if (ts.isReturnStatement(part) && part.expression) found.push(part.expression)
    if (!ts.isFunctionLike(part)) ts.forEachChild(part, visit)
  }
  visit(body)
  return found
}

/** Its own file, and every file that it uses. What another file does with it is not its business. @param {Program} program @param {SourceFile} file */
function filesOf(program, file) {
  const checker = program.getTypeChecker()
  const files = new Set([file])
  for (const one of files) {
    for (const statement of one.statements) {
      const from = (ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement)) && statement.moduleSpecifier ? checker.getSymbolAtLocation(statement.moduleSpecifier)?.valueDeclaration : undefined
      if (from && ts.isSourceFile(from) && !from.isDeclarationFile) files.add(from)
    }
  }
  return files
}

/** @type {WeakMap<Program, { readonly uses: Uses, readonly followers: Map<SourceFile, Follow> }>} */
const programs = new WeakMap()
/** @type {Given} */
const nothingGiven = new Map()
/** Where following starts. @param {Node} node @returns {Known} */
export const from = (node) => ({ node, given: nothingGiven })

/**
 * Follows a value back to everything it can come from: through names, fields, lists, loops and functions, also in the
 * files that this one uses.
 * - walk: "at" gets each value on the way, and says where to go on. With undefined, it goes on by itself.
 * - handedTo: what a function gets as its first argument, when it is handed to something that calls it.
 * - into: everything that a call to a function in another file works out with what it is given here.
 * @param {Program} program @param {SourceFile} file @returns {Follow}
 */
export function follow(program, file) {
  /** @type {{ readonly uses: Uses, readonly followers: Map<SourceFile, Follow> }} */
  const { uses: all, followers } = programs.get(program) ?? { uses: usesIn(program), followers: new Map() }
  programs.set(program, { uses: all, followers })
  const known = followers.get(file)
  if (known) return known
  const checker = program.getTypeChecker()
  const files = filesOf(program, file)
  /** @template {Node} T @param {Map<Node, T[]>} from */
  const inFiles = (from) => ({ get: (/** @type {Node} */ node) => from.get(node)?.filter((one) => files.has(one.getSourceFile())) })
  const uses = { kept: inFiles(all.kept), fields: inFiles(all.fields), put: inFiles(all.put), filled: inFiles(all.filled), calls: inFiles(all.calls), passed: inFiles(all.passed) }

  /** @type {WeakMap<Given, Map<Node, Given>>} */
  const handedBy = new WeakMap()
  /** @type {WeakMap<Given, { readonly id: number, readonly depth: number }>} */
  const about = new WeakMap([[nothingGiven, { id: 0, depth: 0 }]])
  let count = 0
  /** What the parameters get in one call. The same call gives the same answer. @param {Call} call @param {readonly ParameterDeclaration[]} parameters @returns {Given} */
  const handOver = ({ call, given }, parameters) => {
    const depth = (about.get(given)?.depth ?? 0) + 1
    if (depth > deepestCall) return given
    /** @type {Map<Node, Given>} */
    const before = handedBy.get(given) ?? new Map()
    handedBy.set(given, before)
    const handed = before.get(call) ?? new Map([...given, ...parameters.map((one) => /** @type {const} */ ([one, argumentsFor(call, one).map((node) => ({ node, given }))]))])
    before.set(call, handed)
    if (!about.has(handed)) about.set(handed, { id: ++count, depth })
    return handed
  }
  /** @param {ts.CallExpression} call @param {ParameterDeclaration} parameter */
  const argumentsFor = (call, parameter) => {
    const at = parameter.parent.parameters.indexOf(parameter)
    const given = call.arguments.slice(at, parameter.dotDotDotToken ? undefined : at + 1)
    return given.length === 0 && parameter.initializer ? [parameter.initializer] : given
  }
  /** @param {Node} node */
  const isMap = (node) => isMapType(checker.getTypeAtLocation(node))
  /** @param {ts.CallExpression} call */
  const madeHere = (call) => ours(checker.getResolvedSignature(call)?.declaration)

  /** What a parameter gets from the call that its function was handed to. @param {Node} handed @param {number} at @param {Omit<Step, 'node'>} rest @returns {readonly Step[]} */
  const fromCall = (handed, at, { given, path }) => {
    const call = handed.parent
    if (!ts.isCallExpression(call) || call.expression === handed) return []
    const made = madeHere(call)
    if (made) {
      const parameter = made.parameters[call.arguments.findIndex((one) => one === handed)]
      if (!parameter || !ts.isParameter(parameter)) return []
      const inside = handOver({ call, given }, made.parameters.filter((one) => ts.isParameter(one)).filter((one) => one !== parameter))
      return (uses.calls.get(parameter) ?? []).flatMap((each) => (each.arguments[at] ? [{ node: each.arguments[at], given: inside, path }] : []))
    }
    const method = methodOf(call)
    const [, second] = call.arguments
    if (!method) return []
    const item = { node: method.of, given, path: [isMap(method.of) ? '@' : '*', ...path] }
    if (reducing.has(method.name)) return at === 1 || (at === 0 && !second) ? [item] : at === 0 && second ? [{ node: second, given, path }, { node: handed, given, path: ['()', ...path] }] : []
    if (method.name === 'from' && call.arguments[0]) return at === 0 ? [{ ...item, node: call.arguments[0] }] : []
    return calledWithItems.has(method.name) && (at === 0 || (at === 1 && /ort/.test(method.name))) ? [item] : []
  }
  /** @param {ParameterDeclaration} parameter @param {Omit<Step, 'node'>} rest @returns {readonly Step[]} */
  const handedTo = (parameter, rest) => {
    const known = rest.given.get(parameter)
    if (known) return known.map((one) => ({ ...one, path: rest.path }))
    const made = parameter.parent
    const at = made.parameters.indexOf(parameter)
    const named = ts.isVariableDeclaration(made.parent) || ts.isPropertyAssignment(made.parent) ? made.parent : made
    const field = ts.isPropertyAssignment(named) && ts.isObjectLiteralExpression(named.parent) ? fieldIn(checker.getContextualType(named.parent), named.name.getText()) : undefined
    return [
      ...[made, ...uses.passed.get(named) ?? []].flatMap((one) => fromCall(one, at, rest)),
      ...[named, field].flatMap((one) => (one ? uses.calls.get(one) ?? [] : [])).flatMap((call) => argumentsFor(call, parameter)).map((node) => ({ ...rest, node })),
      ...(parameter.initializer ? [{ ...rest, node: parameter.initializer }] : []),
    ]
  }

  /** One step back. @param {Step} step @returns {readonly Step[]} */
  const back = (step) => {
    const { node, given, path } = step
    const [head, ...rest] = path
    const items = ['*', ...rest]
    /** @param {readonly (Node | undefined)[]} nodes @param {readonly Part[]} [next] @returns {readonly Step[]} */
    const to = (nodes, next = path) => nodes.flatMap((one) => (one ? [{ node: one, given, path: next }] : []))
    /** What stands in a list. @param {readonly Node[]} nodes */
    const each = (nodes) => nodes.flatMap((one) => (ts.isSpreadElement(one) ? to([one.expression], items) : to([one], rest)))
    /** What was put in a list or a Map later. @returns {readonly Step[]} */
    const put = (list = node) => (isItem(head) ? to(uses.put.get(list) ?? [], rest) : []).concat((uses.filled.get(list) ?? []).flatMap((call) => {
      const [first, second] = call.arguments
      if (methodOf(call)?.name !== 'set') return isItem(head) ? [...each(call.arguments)] : []
      if (head === '@') return to([second], rest)
      return isItem(head) ? rest[0] === '#1' || rest[0] === '*' ? to([second], rest.slice(1)) : to([first], items) : []
    }))

    if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isNonNullExpression(node)) return to([node.expression])
    if (ts.isConditionalExpression(node)) return to([node.whenTrue, node.whenFalse])
    if (ts.isBinaryExpression(node)) {
      const { kind } = node.operatorToken
      return eitherSide.has(kind) ? to([node.left, node.right]) : kind === ts.SyntaxKind.EqualsToken || kind === ts.SyntaxKind.CommaToken ? to([node.right]) : []
    }
    if (ts.isIdentifier(node) || ts.isShorthandPropertyAssignment(node)) return to([declarationOf(checker, node)])
    if (ts.isPropertyAssignment(node)) return to([node.initializer, ...uses.kept.get(node) ?? []])
    if (ts.isPropertyAccessExpression(node)) {
      const declared = declarationOf(checker, node)
      return [...to([node.expression], [`.${node.name.text}`, ...path]), ...to(declared ? uses.kept.get(declared) ?? [] : []), ...(declared ? put(declared) : [])]
    }
    if (ts.isElementAccessExpression(node)) return to([node.expression], ['*', ...path])
    if (ts.isObjectLiteralExpression(node)) {
      return node.properties.flatMap((part) => (ts.isSpreadAssignment(part) ? to([part.expression]) : head === '*' || head === `.${part.name?.getText()}` ? to([part], rest) : []))
    }
    if (ts.isArrayLiteralExpression(node)) {
      const at = typeof head === 'string' && head.startsWith('#') && !node.elements.some(ts.isSpreadElement) ? Number(head.slice(1)) : undefined
      return at === undefined ? isItem(head) ? each(node.elements) : [] : to([node.elements[at]], rest)
    }
    if (ts.isNewExpression(node)) return head === '@' ? to(node.arguments ?? [], ['*', '#1', ...rest]) : isItem(head) ? to(node.arguments ?? [], items) : []
    if (ts.isFunctionLike(node) && 'body' in node) {
      if (head === '()') return to(resultsOf(node), rest)
      return typeof head === 'object' ? resultsOf(node).map((one) => ({ node: one, given: handOver(head, [...node.parameters]), path: rest })) : []
    }
    if (ts.isVariableDeclaration(node)) {
      const loop = node.parent.parent
      return [...to([node.initializer, ...uses.kept.get(node) ?? []]), ...(ts.isForOfStatement(loop) ? to([loop.expression], ['*', ...path]) : []), ...put()]
    }
    if (ts.isParameter(node)) {
      if (!node.dotDotDotToken) return [...handedTo(node, step), ...to(uses.kept.get(node) ?? []), ...put()]
      return isItem(head) ? handedTo(node, { given, path: rest }).map((one) => (ts.isSpreadElement(one.node) ? { ...one, node: one.node.expression, path: items } : one)) : []
    }
    if (ts.isPropertySignature(node) || ts.isPropertyDeclaration(node)) return [...to([...uses.kept.get(node) ?? [], ...uses.fields.get(node) ?? [], ts.isPropertyDeclaration(node) ? node.initializer : undefined]), ...put()]
    if (ts.isBindingElement(node)) {
      const { parent: pattern } = node
      const own = to([node.initializer, ...uses.kept.get(node) ?? []])
      if (node.dotDotDotToken) return [...to([pattern.parent]), ...own]
      if (ts.isArrayBindingPattern(pattern)) return [...to([pattern.parent], [`#${pattern.elements.indexOf(node)}`, ...path]), ...own]
      const name = (node.propertyName ?? node.name).getText()
      const declared = fieldIn(checker.getTypeAtLocation(pattern), name)
      return [...to([pattern.parent], [`.${name}`, ...path]), ...to(declared ? uses.kept.get(declared) ?? [] : []), ...own]
    }
    if (!ts.isCallExpression(node)) return []
    if (madeHere(node)) return to([node.expression], [{ call: node, given }, ...path])
    const method = methodOf(node)
    const [first, second] = node.arguments
    if (!method) return []
    if (method.name === 'get') return to([method.of], ['@', ...path])
    if (takesOne.has(method.name)) return to([method.of], ['*', ...path])
    if (reducing.has(method.name)) return [...to([first], ['()', ...path]), ...to([second])]
    if (!isItem(head)) return []
    if (method.name === 'map') return to([first], ['()', ...rest])
    if (method.name === 'flatMap') return [...to([first], ['()', ...items]), ...to([first], ['()', ...rest])]
    if (method.name === 'from') return second ? to([second], ['()', ...rest]) : to([first], items)
    const isTable = method.of.getText() === 'Object'
    const list = isTable ? first : method.of
    if (isTable || keepsItems.has(method.name)) {
      if (method.name === 'values' && isMap(method.of)) return to([list], ['@', ...rest])
      if (method.name !== 'entries' || isMap(method.of)) return to([list], items)
      return rest[0] === '#0' ? [] : to([list], ['*', ...rest.slice(1)])
    }
    return addsItems.has(method.name) ? [...to([method.of], items), ...each(node.arguments), ...to(node.arguments, items)] : []
  }

  /** Where nothing says which object it is, every one with that field counts. @param {Step} step @returns {readonly Step[]} */
  const fieldOf = ({ node, given, path: [head, ...path] }) => {
    const declared = typeof head === 'string' && head.startsWith('.') ? fieldIn(checker.getTypeAtLocation(node), head.slice(1)) : undefined
    return declared ? [{ node: declared, given, path }] : []
  }

  /** @param {Step} step */
  const nameOf = ({ given, path, mark }) => [mark, about.get(given)?.id, ...path.map((part) => (typeof part === 'string' ? part : `${part.call.getSourceFile().fileName}:${part.call.pos}@${about.get(part.given)?.id}`))].join(' ')

  /** @type {Follow['walk']} */
  const walk = (start, at) => {
    /** @type {Map<Node, Set<string>>} */
    const seen = new Map()
    /** @type {Step[]} */
    const waiting = start.map((one) => ({ path: [], ...one }))
    for (let step = waiting.pop(); step; step = waiting.pop()) {
      const names = seen.get(step.node) ?? new Set()
      const name = nameOf(step)
      if (names.has(name) || step.path.length > longestPath) continue
      seen.set(step.node, names.add(name))
      const next = step.path.length === 0 ? at({ node: step.node, given: step.given, mark: step.mark }) : undefined
      const steps = next?.map((one) => ({ path: [], ...one })) ?? back(step)
      waiting.push(...(steps.length > 0 ? steps : fieldOf(step)).map((one) => ({ mark: step.mark, ...one })))
    }
  }
  /** Whether it could bring in a number that is not known to be of one kind. @param {ts.Type} type @param {number} [inside] @returns {boolean} */
  const brings = (type, inside = 0) => {
    const unit = unitOf(checker, type)
    if (unit !== undefined) return unit === 'shown level' || unit === 'pan setting'
    if (isPlainNumber(checker, type) || type.getCallSignatures().length > 0) return true
    const held = checker.isArrayLikeType(type) || isMapType(type) ? checker.getTypeArguments(/** @type {ts.TypeReference} */ (type)) : []
    return inside < 2 && held.some((one) => brings(one, inside + 1))
  }
  /** @type {Follow['into']} */
  const into = ({ node: call, given }, visit) => {
    const made = ts.isCallExpression(call) ? madeHere(call) : undefined
    if (!ts.isCallExpression(call) || !made || !('body' in made) || !made.body || (about.get(given)?.depth ?? 0) >= deepestCall) return
    if ((given === nothingGiven && made.getSourceFile() === file) || !call.arguments.some((one) => brings(checker.getTypeAtLocation(one)))) return
    const inside = handOver({ call, given }, made.parameters.filter((one) => ts.isParameter(one)))
    /** @param {Node} node */
    const look = (node) => {
      visit({ node, given: inside })
      into({ node, given: inside }, visit)
      ts.forEachChild(node, look)
    }
    look(made.body)
  }

  /** @type {Follow} */
  const follower = { walk, handedTo: (made) => fromCall(made, 0, { given: nothingGiven, path: [] }), into }
  followers.set(file, follower)
  return follower
}

/** What a number was before it was rounded, limited or read back from its text. @param {Known} value @returns {readonly Back[]} */
export function before({ node, given }) {
  if (!ts.isCallExpression(node)) return []
  const { expression } = node
  const isMath = ts.isPropertyAccessExpression(expression) && expression.expression.getText() === 'Math' && reshaping.has(expression.name.text)
  const isRead = /^(?:Number|parseFloat|parseInt|Number\.parseFloat|Number\.parseInt)$/.test(expression.getText())
  if (isMath || isRead) return node.arguments.map((one) => (ts.isSpreadElement(one) ? { node: one.expression, given, path: ['*'] } : { node: one, given }))
  return ts.isPropertyAccessExpression(expression) && /^to(?:Fixed|Precision)$/.test(expression.name.text) ? [{ node: expression.expression, given }] : []
}
