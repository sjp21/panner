import { AST_NODE_TYPES, ESLintUtils } from '@typescript-eslint/utils'
import ts from 'typescript'
import { follow, from } from './follow.mjs'

/** @import { TSESTree } from '@typescript-eslint/utils' */
/** @import { Type } from 'typescript' */

const unheard = new Set(['nothing heard yet', 'not heard'])
/** The empty answers are different, but "|| 'Open'" and "== null" take them for the same. */
const empty = /(^|: )(?:undefined|null|false|"")$/
/** Answers that show nothing by themselves, such as flat ground or no energy. The words and the colors still tell the two apart. */
const showNothing = /(?:^|: )(?:0|\[\])$/

/** @param {Type} type */
const partsOf = (type) => (type.isUnion() ? type.types : [type])
/** @param {Type} type */
const isUnheard = (type) => type.isStringLiteral() && unheard.has(type.value)

/** Makes `view` give "nothing heard yet" an answer of its own. */
export const notHeardApart = ESLintUtils.RuleCreator.withoutDocs({
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      door: 'Read a spot with answerFor(spot, { heard, silent, "nothing heard yet" }) from core/spot. Then all three get an answer, and a section nobody has played cannot look like free space.',
      name: 'Where nobody has played anything, this is the text "{{name}}". Ask for that by name first, so that it cannot pass for silence.',
      spread: 'Write the three answers out here, so that this can see that "{{name}}" has one of its own.',
      own: '"{{name}}" shares its answer with something else here. Give it an answer of its own, or a section nobody has played can look like free space. Only an answer that shows nothing can be shared, such as 0 or an empty list.',
    },
  },
  defaultOptions: [],
  create(context) {
    const services = ESLintUtils.getParserServices(context)
    const checker = services.program.getTypeChecker()
    const { sourceCode } = context
    const { walk } = follow(services.program, services.esTreeNodeToTSNodeMap.get(sourceCode.ast))

    /** @param {Type} type */
    const saysUnheard = (type) => partsOf(type).flatMap((part) => part.getProperty('state') ?? []).flatMap((state) => partsOf(checker.getTypeOfSymbol(state))).some(isUnheard)
    /** Whether it is a spot that nobody may have heard yet. @param {TSESTree.Node} node */
    const isSpot = (node) => saysUnheard(services.getTypeAtLocation(node))
    /** @param {TSESTree.Node} node */
    const door = (node) => { context.report({ node, messageId: 'door' }) }
    /** @param {TSESTree.Node} node @param {string} name */
    const own = (node, name) => { context.report({ node, messageId: 'own', data: { name } }) }

    /**
     * A comparison with "not heard" or "nothing heard yet", and what is compared.
     * @param {TSESTree.Node} node
     */
    const asked = (node) => {
      if (node.type !== AST_NODE_TYPES.BinaryExpression || !/^[!=]==?$/.test(node.operator)) return undefined
      const [named, subject] = isUnheard(services.getTypeAtLocation(node.left)) ? [node.left, node.right] : [node.right, node.left]
      const type = services.getTypeAtLocation(named)
      return type.isStringLiteral() && unheard.has(type.value) ? { name: type.value, about: sourceCode.getText(subject), isIt: node.operator.startsWith('=') } : undefined
    }
    /** @param {TSESTree.Expression} node @param {string} operator @returns {TSESTree.Expression[]} */
    const joined = (node, operator) =>
      (node.type === AST_NODE_TYPES.LogicalExpression && node.operator === operator ? [...joined(node.left, operator), ...joined(node.right, operator)] : [node])
    /** Whether a comparison asks if the same thing is silent, or has a level. @param {TSESTree.Expression} node @param {string} about */
    const asksMore = (node, about) => {
      if (node.type !== AST_NODE_TYPES.BinaryExpression || !/^(?:[!=]==?|in)$/.test(node.operator)) return false
      const sides = [node.left, node.right]
      const isState = node.operator === 'in' || sides.some((side) => {
        const type = services.getTypeAtLocation(side)
        return type.isStringLiteral() && (type.value === 'silent' || type.value === 'heard')
      })
      return isState && sides.some((side) => { const text = sourceCode.getText(side); return text === about || text.startsWith(`${about}.`) })
    }
    /** Whether nothing is shown there: no words, no color, only leaving it out. @param {TSESTree.Node | null | undefined} node @returns {boolean} */
    const showsNothing = (node) => {
      if (!node || (node.type === AST_NODE_TYPES.BlockStatement && node.body.length === 0)) return true
      if (node.type === AST_NODE_TYPES.BlockStatement && node.body.length === 1) return showsNothing(node.body[0])
      if (node.type === AST_NODE_TYPES.ReturnStatement) return !node.argument || showsNothing(node.argument)
      if (node.type === AST_NODE_TYPES.BreakStatement || node.type === AST_NODE_TYPES.ContinueStatement) return true
      const made = services.esTreeNodeToTSNodeMap.get(node)
      const type = ts.isExpression(made) ? services.getTypeAtLocation(node) : undefined
      return type !== undefined && ((type.flags & (ts.TypeFlags.Undefined | ts.TypeFlags.Null)) !== 0 || (type.isStringLiteral() && type.value === 'none'))
    }
    /** Everything that a statement or an expression can come to, one text for each. @param {TSESTree.Node | null | undefined} node @returns {string[]} */
    const answersIn = (node) => {
      if (!node) return []
      if (node.type === AST_NODE_TYPES.BlockStatement && node.body.length === 1) return answersIn(node.body[0])
      if (node.type === AST_NODE_TYPES.ConditionalExpression || node.type === AST_NODE_TYPES.IfStatement) return [...answersIn(node.consequent), ...answersIn(node.alternate)]
      if (node.type === AST_NODE_TYPES.ReturnStatement && node.argument) return answersIn(node.argument)
      if (node.type === AST_NODE_TYPES.ExpressionStatement) return answersIn(node.expression)
      if (node.type === AST_NODE_TYPES.ArrowFunctionExpression && node.params.length === 0) return answersIn(node.body)
      const type = services.getTypeAtLocation(node)
      return [type.isStringLiteral() || type.isNumberLiteral() ? JSON.stringify(type.value) : sourceCode.getText(node)]
    }
    /** The object that a value is, or that a small function gives. @param {TSESTree.Node} node @returns {TSESTree.ObjectExpression | undefined} */
    const objectIn = (node) => (node.type === AST_NODE_TYPES.ObjectExpression ? node : node.type === AST_NODE_TYPES.ArrowFunctionExpression ? objectIn(node.body) : undefined)
    /** What each field of it is, such as its color. @param {TSESTree.Node} node */
    const fieldsIn = (node) => (objectIn(node)?.properties ?? []).flatMap((field) => (field.type === AST_NODE_TYPES.Property ? answersIn(field.value).map((value) => `${sourceCode.getText(field.key)}: ${value}`) : []))
    /** The statement that runs if this one did not leave. @param {TSESTree.IfStatement} node */
    const after = ({ parent, range }) =>
      ('body' in parent && Array.isArray(parent.body) ? parent.body.find((other) => other.range[0] >= range[1]) : undefined)

    /** Whether it is something to read, and not a color or a name in the code. @param {TSESTree.Node | null | undefined} node @returns {boolean} */
    const isWords = (node) => {
      if (node?.type === AST_NODE_TYPES.BlockStatement && node.body.length === 1) return isWords(node.body[0])
      if (node?.type === AST_NODE_TYPES.ReturnStatement) return isWords(node.argument)
      const text = node?.type === AST_NODE_TYPES.TemplateLiteral ? node.quasis.map(({ value }) => value.raw).join('') : node?.type === AST_NODE_TYPES.Literal ? String(node.value) : ''
      return /^[A-Z]|\s/.test(text) && !/^\w+\(/.test(text)
    }
    /** Whether it says yes or no about a track, and no for one that nobody heard as well. @param {TSESTree.Node} test */
    const losesNotHeard = (test) => {
      let isLost = false
      walk([from(services.esTreeNodeToTSNodeMap.get(test))], ({ node }) => {
        const made = services.tsNodeToESTreeNodeMap.get(node)
        const parts = made?.type === AST_NODE_TYPES.LogicalExpression ? joined(made, made.operator) : []
        isLost ||= parts.some((part) => {
          const question = asked(part)
          return question?.name === 'not heard' && parts.some((other) => other !== part && sourceCode.getText(other).includes(`${question.about}.`))
        })
        return undefined
      })
      return isLost
    }
    /** What happens for "not heard" and for silence alike, if this decides between two things to do. Otherwise it is the answer itself. @param {TSESTree.LogicalExpression} node */
    const sharedBy = (node) => {
      const { parent } = node
      if ((parent.type !== AST_NODE_TYPES.IfStatement && parent.type !== AST_NODE_TYPES.ConditionalExpression) || parent.test !== node) return node
      if (node.operator === '||') return parent.consequent
      if (parent.alternate || parent.type !== AST_NODE_TYPES.IfStatement) return parent.alternate
      const { consequent } = parent
      const last = consequent.type === AST_NODE_TYPES.BlockStatement ? consequent.body.at(-1) : consequent
      return last && /^(?:Return|Continue|Break|Throw)Statement$/.test(last.type) ? after(parent) : undefined
    }

    return {
      'MemberExpression[property.name=/^(?:state|level)$/]'(/** @type {TSESTree.MemberExpression} */ node) {
        if (isSpot(node.object)) door(node)
      },
      'MemberExpression[computed=true]'(/** @type {TSESTree.MemberExpression} */ node) {
        if (isSpot(node.object)) door(node)
      },
      ObjectPattern(node) {
        if (isSpot(node)) door(node)
      },
      'BinaryExpression[operator="in"]'(/** @type {TSESTree.BinaryExpression} */ node) {
        if (isSpot(node.right)) door(node)
      },
      // Handed to something that no longer knows that nobody may have heard it.
      'CallExpression > .arguments'(/** @type {TSESTree.CallExpressionArgument} */ node) {
        const given = services.esTreeNodeToTSNodeMap.get(node)
        const taken = ts.isExpression(given) ? checker.getContextualType(given) : undefined
        if (isSpot(node) && !(taken && saysUnheard(taken))) door(node)
      },
      ':matches(UnaryExpression[operator="typeof"] > .argument, MemberExpression > .object)'(/** @type {TSESTree.Expression} */ node) {
        const text = partsOf(services.getTypeAtLocation(node)).find(isUnheard)
        if (text?.isStringLiteral()) context.report({ node, messageId: 'name', data: { name: text.value } })
      },
      ObjectExpression(node) {
        const { parent } = node
        // One sound by itself is never "nothing heard yet".
        if (parent.type === AST_NODE_TYPES.CallExpression && sourceCode.getText(parent.callee) === 'answerFor' && parent.arguments[0] && !isSpot(parent.arguments[0])) return
        const named = node.properties.flatMap((property) => (property.type === AST_NODE_TYPES.Property ? [{ property, key: 'value' in property.key ? String(property.key.value) : sourceCode.getText(property.key) }] : []))
        for (const { property, key } of named) {
          if (!unheard.has(key)) continue
          if (node.properties.some(({ type }) => type === AST_NODE_TYPES.SpreadElement)) context.report({ node: property, messageId: 'spread', data: { name: key } })
          /** @param {TSESTree.Node} value */
          const allIn = (value) => [...answersIn(value), ...fieldsIn(value)].map((answer) => answer.replace(empty, '$1(empty)'))
          const answers = allIn(property.value)
          const others = named.filter((other) => other.property !== property).flatMap(({ property: { value } }) => allIn(value))
          if (answers.some((answer) => !showNothing.test(answer) && others.includes(answer))) own(property, key)
        }
      },
      'SwitchCase[test]'(/** @type {TSESTree.SwitchCase & { parent: TSESTree.SwitchStatement }} */ node) {
        const type = node.test && services.getTypeAtLocation(node.test)
        if (!type?.isStringLiteral() || !isUnheard(type)) return
        /** @param {TSESTree.SwitchCase} one */
        const does = ({ consequent }) => consequent.filter((part) => !showsNothing(part)).flatMap(answersIn)
        const [mine, others] = [does(node), node.parent.cases.filter((other) => other !== node && other.consequent.length > 0).map(does)]
        const isAlike = mine.length > 0 ? mine.some((answer) => others.flat().includes(answer)) : type.value === 'nothing heard yet' && others.some((other) => other.length === 0)
        // With nothing of its own it falls through to the next one.
        if (node.consequent.length === 0 || isAlike) own(node, type.value)
      },
      LogicalExpression(node) {
        if (node.parent.type === AST_NODE_TYPES.LogicalExpression && node.parent.operator === node.operator) return
        const parts = joined(node, node.operator)
        for (const part of parts) {
          const question = asked(part)
          if (!question || question.isIt !== (node.operator === '||') || !parts.some((other) => asksMore(other, question.about))) continue
          if (question.name === 'nothing heard yet' || !showsNothing(sharedBy(node))) own(node, question.name)
        }
      },
      'ConditionalExpression, IfStatement'(/** @type {TSESTree.ConditionalExpression | TSESTree.IfStatement} */ node) {
        const question = asked(node.test)
        const otherwise = node.alternate ?? (node.type === AST_NODE_TYPES.IfStatement ? after(node) : undefined)
        if (!question && isWords(node.consequent) && isWords(otherwise) && losesNotHeard(node.test)) own(node, 'not heard')
        if (!question) return
        const [unheardAnswers, others] = question.isIt ? [node.consequent, otherwise] : [otherwise, node.consequent]
        const known = answersIn(others)
        if (question.name === 'not heard' && unheardAnswers && showsNothing(unheardAnswers)) return
        if (answersIn(unheardAnswers).some((answer) => known.includes(answer))) own(node, question.name)
      },
    }
  },
})
