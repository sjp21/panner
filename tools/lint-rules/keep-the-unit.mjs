import { AST_NODE_TYPES, ESLintUtils } from '@typescript-eslint/utils'
import ts from 'typescript'
import { fieldIn } from './follow.mjs'
import { brandsOf, isPlainNumber, levelOf } from './units.mjs'

/** @import { TSESTree } from '@typescript-eslint/utils' */
/** @import { Type } from 'typescript' */

/** Refuses the ways to lose what a value is that TypeScript lets through. */
export const keepTheUnit = ESLintUtils.RuleCreator.withoutDocs({
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      list: 'This takes the list as plain numbers, so levels in it could be added, or another kind of number put in it. Give it the type that the list has, such as readonly SongDb[] or readonly Energy[].',
      number: 'This takes any number, so nothing knows any more that it was given a {{unit}}, and it could be added. Give it the type of that value, such as Gain or ShownLevel.',
      copy: 'A copy with other contents still counts as the real thing, such as a whole bar with a piece left out. Make it again in src/core/make.ts.',
    },
  },
  defaultOptions: [],
  create(context) {
    const services = ESLintUtils.getParserServices(context)
    const checker = services.program.getTypeChecker()
    /** What a list or a Map holds. @param {Type} type */
    const heldBy = (type) => {
      const held = checker.isArrayType(type) || /^(?:Readonly)?Map$/.test(type.getSymbol()?.name ?? '')
        ? checker.getTypeArguments(/** @type {import('typescript').TypeReference} */ (type)) : []
      return held.at(-1)
    }
    /** @param {TSESTree.Node} node */
    const isOwn = (node) => {
      const call = services.esTreeNodeToTSNodeMap.get(node)
      const made = ts.isCallLikeExpression(call) ? checker.getResolvedSignature(call)?.declaration : undefined
      return made !== undefined && !made.getSourceFile().isDeclarationFile
    }

    /** @param {Type} given @param {Type} taken @returns {'list' | 'number' | undefined} */
    const lost = (given, taken) => {
      const [holds, takes] = [heldBy(given), heldBy(taken)]
      if (holds && takes) {
        const canBeFilled = ['push', 'set'].some((name) => taken.getProperty(name) !== undefined)
        const isLost = isPlainNumber(checker, takes) ? brandsOf(holds).length > 0 && (canBeFilled || levelOf(checker, holds) !== undefined)
          : canBeFilled && isRefilled(holds, takes)
        return isLost ? 'list' : undefined
      }
      if (levelOf(checker, given) !== undefined && isPlainNumber(checker, taken)) return 'number'
      return isRefilled(given, taken) ? 'list' : undefined
    }
    /** Whether a field of it can be written as a plain number, but holds one kind of number. @param {Type} given @param {Type} taken */
    const isRefilled = (given, taken) => !given.isUnion() && !taken.isUnion() && brandsOf(given).length === 0 && (taken.flags & ts.TypeFlags.Object) !== 0 && taken.getProperties().some((field) => {
      const same = given.getProperty(field.name)
      const isFixed = (field.declarations ?? []).some((made) => (ts.getCombinedModifierFlags(made) & ts.ModifierFlags.Readonly) !== 0)
      return same !== undefined && !isFixed && brandsOf(checker.getTypeOfSymbol(same)).length > 0 && isPlainNumber(checker, checker.getTypeOfSymbol(field))
    })

    /** @param {ts.Node} node */
    const isForAnotherFile = ({ parent }) => {
      const field = ts.isPropertyAssignment(parent) && ts.isObjectLiteralExpression(parent.parent) ? fieldIn(checker.getContextualType(parent.parent), parent.name.getText())
        : ts.isBinaryExpression(parent) && ts.isPropertyAccessExpression(parent.left) ? checker.getSymbolAtLocation(parent.left.name)?.valueDeclaration : undefined
      return field !== undefined && field.getSourceFile() !== parent.getSourceFile()
    }
    /** @param {TSESTree.Node} node */
    const check = (node) => {
      // Written out here, so nothing else holds it. What goes in it can still lose its unit.
      if (node.type === AST_NODE_TYPES.ArrayExpression) { node.elements.forEach((one) => { if (one) check(one) }); return }
      if (node.type === AST_NODE_TYPES.ObjectExpression) { node.properties.forEach((one) => { if (one.type === AST_NODE_TYPES.Property) check(one.value) }); return }
      const expression = services.esTreeNodeToTSNodeMap.get(node)
      const taken = ts.isExpression(expression) ? checker.getContextualType(expression) : undefined
      const found = taken && lost(services.getTypeAtLocation(node), taken)
      const unit = levelOf(checker, services.getTypeAtLocation(node))
      // no-adding-levels follows a level by itself, except into a field that another file made.
      if (!found || (found === 'number' && unit !== 'gain' && !isForAnotherFile(expression))) return
      context.report({ node, messageId: found, data: { unit } })
    }

    return {
      'VariableDeclarator[id.typeAnnotation] > .init': check,
      'PropertyDefinition[typeAnnotation] > .value': check,
      'AssignmentExpression[operator="="] > .right': check,
      'ReturnStatement > .argument': check,
      'ArrowFunctionExpression[returnType] > .body[type!="BlockStatement"]': check,
      'CallExpression, NewExpression'(/** @type {TSESTree.CallExpression | TSESTree.NewExpression} */ node) {
        for (const argument of node.arguments) {
          const given = argument.type === AST_NODE_TYPES.SpreadElement ? argument.argument : argument
          if (isOwn(node) || (heldBy(services.getTypeAtLocation(given)) && argument.type !== AST_NODE_TYPES.SpreadElement)) checkArgument(node, argument)
        }
      },
      'ObjectExpression[properties.length>1] > SpreadElement'(/** @type {TSESTree.SpreadElement} */ node) {
        if (brandsOf(services.getTypeAtLocation(node.argument)).length > 0) context.report({ node, messageId: 'copy' })
      },
      'CallExpression[callee.object.name="Object"][callee.property.name="assign"][arguments.length>1] > .arguments'(/** @type {TSESTree.Expression} */ node) {
        if (brandsOf(services.getTypeAtLocation(node)).length > 0) context.report({ node, messageId: 'copy' })
      },
    }

    /** @param {TSESTree.CallExpression | TSESTree.NewExpression} call @param {TSESTree.CallExpressionArgument} argument */
    function checkArgument(call, argument) {
      if (argument.type !== AST_NODE_TYPES.SpreadElement) { check(argument); return }
      const parameter = checker.getResolvedSignature(/** @type {import('typescript').CallLikeExpression} */ (services.esTreeNodeToTSNodeMap.get(call)))?.parameters.at(-1)
      const found = parameter && lost(services.getTypeAtLocation(argument.argument), checker.getTypeOfSymbol(parameter))
      if (found) context.report({ node: argument, messageId: 'list' })
    }
  },
})
