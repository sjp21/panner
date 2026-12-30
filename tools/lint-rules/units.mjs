import ts from 'typescript'

/** @import { Type, TypeChecker } from 'typescript' */

const levels = new Set(['gain', 'shown level', 'song dB', 'LUFS'])

/** The unique symbols that mark a type. TypeScript names a property under one "__@name@number". @param {Type} type */
export const brandsOf = (type) => (type.isUnion() ? type.types : [type]).flatMap((part) => part.getProperties().filter(({ name }) => /^__@(?:unit|whole|wholeGroup|solo)@/.test(name)))

/**
 * The unit of a type from src/core/types.ts, such as "energy" or "place".
 * @param {TypeChecker} checker @param {Type} type @returns {string | undefined}
 */
export function unitOf(checker, type) {
  const base = checker.getBaseConstraintOfType(type) ?? type
  if (base.isUnion()) return base.types.map((part) => unitOf(checker, part)).find((name) => name !== undefined)
  const tag = base.getProperties().find(({ name }) => name.startsWith('__@unit@'))
  const value = tag && checker.getNonNullableType(checker.getTypeOfSymbol(tag))
  return value?.isStringLiteral() ? value.value : undefined
}

/** The unit, if it must not be added. @param {TypeChecker} checker @param {Type} type */
export function levelOf(checker, type) {
  const unit = unitOf(checker, type)
  return unit !== undefined && levels.has(unit) ? unit : undefined
}

/** Whether it says no more than "any number". @param {TypeChecker} checker @param {Type} type */
export const isPlainNumber = (checker, type) =>
  (type.isUnion() ? type.types : [type]).some((part) => (part.flags & ts.TypeFlags.Number) !== 0) && unitOf(checker, type) === undefined
