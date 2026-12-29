import {
  matchesField,
  type FieldDefinition,
  type FieldShape,
  type FieldValueOf,
} from "../field-model.js"
import type { AtLeastOne, CompareDigits, KeysOfUnion, ValuesAtKey } from "./constraints.js"
import { cloneScalarValue, type ScalarValue } from "./document.js"
import { joinPath, fieldEntries, resolveFieldPath, type FieldPathOperation } from "./field-path.js"
import { actualKind, inputError, plainRecord, arrayItems, ownKeys } from "./validation.js"

type MembershipValue<F> = Exclude<ScalarValue<F>, null>
type ScalarOperatorBase<F> = {
  readonly $eq?: ScalarValue<F>
  readonly $ne?: ScalarValue<F>
  readonly $isNull?: F extends { readonly isNullable: true } ? true : never
  readonly $in?: readonly MembershipValue<F>[]
  readonly $nin?: readonly MembershipValue<F>[]
  readonly $exists?: boolean
  readonly $not?: AtLeastOne<Omit<ScalarOperatorBase<F>, "$not">>
} & (F extends { readonly kind: "number" | "date" | "decimal128" | "objectId" | "string" | "oneOf" }
  ? {
      readonly $lt?: MembershipValue<F>
      readonly $lte?: MembershipValue<F>
      readonly $gt?: MembershipValue<F>
      readonly $gte?: MembershipValue<F>
    }
  : unknown) &
  (F extends { readonly kind: "string" | "oneOf" }
    ? { readonly $regex?: string; readonly $options?: string }
    : unknown)
type RegexFilter<F> = F extends { readonly kind: "string" | "oneOf" }
  ? { readonly $regex: string; readonly $options?: string }
  : never
type ScalarOperators<F> = ScalarOperatorBase<F>
type ScalarFilterValue<F> =
  | ScalarValue<F>
  | (ScalarOperators<F> & (AtLeastOne<ScalarOperatorBase<F>> | RegexFilter<F>))
type NullableOperators<F> = F extends { readonly isNullable: true }
  ? {
      readonly $isNull?: true
      readonly $eq?: null
      readonly $ne?: null
    }
  : unknown
type ObjectConditionBase<F> = {
  readonly $exists?: boolean
  readonly $hasValue?: true
} & NullableOperators<F>
type ObjectFilterOperators<F> = ObjectConditionBase<F> & {
  readonly $not?: AtLeastOne<ObjectConditionBase<F>>
}
type ObjectFilterValue<F> =
  | (ObjectFilterOperators<F> & AtLeastOne<ObjectFilterOperators<F>>)
  | (F extends { readonly isNullable: true } ? null : never)
type ElementValue<E> = E extends { readonly kind: "object" | "array" }
  ? never
  : FieldValueOf<E> | (E extends { readonly isNullable: true } ? null : never)
type ElementOperators<F> = Pick<
  ScalarOperators<F>,
  Extract<
    keyof ScalarOperators<F>,
    "$eq" | "$ne" | "$lt" | "$lte" | "$gt" | "$gte" | "$in" | "$nin"
  >
>
type ElementScalarCondition<F> =
  | ScalarValue<F>
  | (ElementOperators<F> & AtLeastOne<ElementOperators<F>>)
type ElementOperatorCondition<F> = ElementOperators<F> & AtLeastOne<ElementOperators<F>>
type NestedElementScalarFieldPaths<
  S extends FieldShape,
  Prefix extends string,
> = UnionToIntersection<
  {
    [K in keyof S & string]: S[K] extends {
      readonly kind: "object"
      readonly children?: infer C
    }
      ? C extends FieldShape
        ? ElementScalarFieldPaths<C, `${Prefix}${K}.`>
        : never
      : never
  }[keyof S & string]
>
type ElementScalarFieldPaths<S extends FieldShape, Prefix extends string = ""> = {
  readonly [
    K in keyof S & string as S[K] extends { readonly kind: "object" | "array" }
      ? never
      : `${Prefix}${K}`
  ]: ElementScalarCondition<S[K]>
} & NestedElementScalarFieldPaths<S, Prefix>
type ElementScalarFields<S extends FieldShape> = ElementScalarFieldPaths<S>
export type ElementCondition<S extends FieldShape> = AtLeastOne<
  ElementScalarFields<S> & {
    readonly $and?: readonly [ElementCondition<S>, ...ElementCondition<S>[]]
    readonly $or?: readonly [ElementCondition<S>, ...ElementCondition<S>[]]
    readonly $nor?: readonly [ElementCondition<S>, ...ElementCondition<S>[]]
  }
>
export type ElementConditionFor<F> = F extends { readonly element?: infer E }
  ? NonNullable<E> extends { readonly kind: "object"; readonly children?: infer S }
    ? NonNullable<S> extends FieldShape
      ? ElementCondition<NonNullable<S>>
      : never
    : never
  : never
type ArrayElementFilterOperators<F> = F extends { readonly element?: infer E }
  ? NonNullable<E> extends { readonly kind: "object" }
    ? { readonly $elemMatch?: ElementConditionFor<F> }
    : NonNullable<E> extends { readonly kind: "array" }
      ? unknown
      : {
          readonly $elemMatch?: ElementOperatorCondition<NonNullable<E>>
          readonly $contains?: ElementValue<NonNullable<E>>
          readonly $in?: readonly ElementValue<NonNullable<E>>[]
          readonly $nin?: readonly ElementValue<NonNullable<E>>[]
          readonly $all?: readonly [
            Exclude<ElementValue<NonNullable<E>>, null>,
            ...Exclude<ElementValue<NonNullable<E>>, null>[],
          ]
        }
  : unknown
type ArrayFilterOperators<F> = {
  readonly $exists?: boolean
  readonly $size?: number
} & (F extends { readonly isNullable: true } ? { readonly $isNull?: true } : unknown)
type CompleteArrayFilterOperators<F> = ArrayFilterOperators<F> & ArrayElementFilterOperators<F>
type ArrayFilterValue<F> = CompleteArrayFilterOperators<F> &
  AtLeastOne<CompleteArrayFilterOperators<F>>
export type FieldFilterValue<F> = F extends { readonly kind: "object" }
  ? ObjectFilterValue<F>
  : F extends { readonly kind: "array" }
    ? ArrayFilterValue<F>
    : ScalarFilterValue<F>
const scalarArrayElement = (field: FieldDefinition) =>
  field.kind === "array" &&
  field.element &&
  field.element.kind !== "object" &&
  field.element.kind !== "array"
    ? field.element
    : undefined
function mapScalarElementCondition(
  field: FieldDefinition,
  value: unknown,
  path: string,
  storedPath: string,
  operation: FieldPathOperation,
  cloneScalars: boolean,
): Record<string, unknown> {
  if (!plainRecord(value))
    inputError(
      path,
      "invalidFilter",
      "non-empty scalar element operator condition",
      actualKind(value),
      storedPath,
      operation,
    )
  const condition = value as Record<string, unknown>
  const keys = ownKeys(condition)
  if (keys.length === 0)
    inputError(
      path,
      "invalidFilter",
      "non-empty scalar element operator condition",
      "object",
      storedPath,
      operation,
    )
  const operators: [string, unknown][] = []
  for (const [operator, candidate] of fieldEntries(
    condition,
    operation,
    path,
    storedPath,
    undefined,
    "invalidFilter",
    keys,
  )) {
    if (!["$eq", "$ne", "$lt", "$lte", "$gt", "$gte", "$in", "$nin"].includes(operator))
      inputError(
        `${path}.${operator}`,
        "unsupportedOperator",
        "scalar element comparison or membership",
        actualKind(candidate),
        `${storedPath}.${operator}`,
        operation,
      )
    const ordered = ["$lt", "$lte", "$gt", "$gte"].includes(operator)
    if (
      ordered &&
      !["number", "decimal128", "date", "objectId", "string", "oneOf"].includes(field.kind)
    )
      inputError(
        `${path}.${operator}`,
        "unsupportedOperator",
        "ordered scalar element",
        actualKind(candidate),
        `${storedPath}.${operator}`,
        operation,
      )
    if (operator === "$in" || operator === "$nin") {
      if (!Array.isArray(candidate))
        inputError(
          `${path}.${operator}`,
          "typeMismatch",
          "array",
          actualKind(candidate),
          `${storedPath}.${operator}`,
          operation,
        )
      operators.push([
        operator,
        arrayItems(
          candidate as unknown[],
          operation,
          "input",
          `${path}.${operator}`,
          `${storedPath}.${operator}`,
        ).map((item, index) => {
          if (!matchesField(field.kind, item, field.choices))
            inputError(
              `${path}.${operator}.${index}`,
              "typeMismatch",
              field.kind,
              actualKind(item),
              `${storedPath}.${operator}.${index}`,
              operation,
            )
          return cloneScalars ? cloneScalarValue(field, item) : item
        }),
      ])
      continue
    }
    if (
      !(candidate === null && !ordered && field.isNullable) &&
      !matchesField(field.kind, candidate, field.choices)
    )
      inputError(
        `${path}.${operator}`,
        "typeMismatch",
        field.kind,
        actualKind(candidate),
        `${storedPath}.${operator}`,
        operation,
      )
    operators.push([operator, cloneScalars ? cloneScalarValue(field, candidate) : candidate])
  }
  return Object.fromEntries(operators)
}
type UnionToIntersection<U> = (U extends unknown ? (value: U) => void : never) extends (
  value: infer I,
) => void
  ? I
  : never
type NestedFieldPathFilters<S extends FieldShape, Prefix extends string = ""> = UnionToIntersection<
  {
    [K in keyof S & string]: S[K] extends {
      readonly kind: "object"
      readonly children?: infer C
    }
      ? C extends FieldShape
        ? FieldPathFilters<C, `${Prefix}${K}.`>
        : never
      : never
  }[keyof S & string]
>
type FieldPathFilters<S extends FieldShape, Prefix extends string = ""> = {
  readonly [K in keyof S & string as `${Prefix}${K}`]?: FieldFilterValue<S[K]>
} & NestedFieldPathFilters<S, Prefix>

export type Filter<S extends FieldShape> = FieldPathFilters<S> & {
  readonly $and?: readonly [Filter<S>, ...Filter<S>[]]
  readonly $or?: readonly [Filter<S>, ...Filter<S>[]]
  readonly $nor?: readonly [Filter<S>, ...Filter<S>[]]
}
type ValidSizeLiteral<N extends number> = number extends N
  ? true
  : `${N}` extends `${bigint}`
    ? `${N}` extends `-${string}`
      ? false
      : CompareDigits<`${N}`, "2147483647"> extends "greater"
        ? false
        : true
    : false
type ValidSizeValue<N> = N extends number ? (ValidSizeLiteral<N> extends true ? N : never) : N
type RequiredKey<T, K extends PropertyKey> = K extends keyof T
  ? {} extends Pick<T, Extract<K, keyof T>>
    ? false
    : true
  : false
type RegexOptionsIncluded<T> = "$options" extends keyof T ? RequiredKey<T, "$regex"> : true
type ExactArrayValue<T extends readonly unknown[], AllowedItem, Logical extends boolean> = T &
  Record<
    Exclude<KeysOfUnion<T>, keyof unknown[] | keyof (readonly unknown[]) | `${number}`>,
    never
  > & {
    [K in keyof T]: Logical extends true
      ? ExactFilter<T[K], AllowedItem>
      : ExactFilterValue<T[K], AllowedItem>
  }
type ExactFilterRecord<T extends Record<string, unknown>, Allowed> = [
  Extract<Allowed, Record<string, unknown>>,
] extends [never]
  ? T
  : T &
      Record<Exclude<KeysOfUnion<T>, keyof Extract<Allowed, Record<string, unknown>>>, never> & {
        [K in keyof T]: K extends "$size"
          ? ValidSizeValue<T[K]>
          : ExactFilterValue<T[K], ValuesAtKey<Extract<Allowed, Record<string, unknown>>, K>>
      }
type ExactFilterValue<T, Allowed, Logical extends boolean = false> = T extends null | undefined
  ? T
  : T extends readonly unknown[]
    ? [NonNullable<Allowed>] extends [readonly (infer AllowedItem)[]]
      ? ExactArrayValue<T, AllowedItem, Logical>
      : T
    : RegexOptionsIncluded<T> extends true
      ? T extends Record<string, unknown>
        ? ExactFilterRecord<T, Allowed>
        : T
      : never

export type ExactFilter<T, Allowed> = T &
  Record<Exclude<KeysOfUnion<T>, keyof Allowed>, never> &
  ([T] extends [Record<string, unknown>]
    ? {
        [K in KeysOfUnion<T> & keyof Allowed]?: K extends "$and" | "$or" | "$nor"
          ? ExactFilterValue<ValuesAtKey<T, K>, Allowed[K], true>
          : ExactFilterValue<ValuesAtKey<T, K>, Allowed[K]>
      }
    : unknown)

const scalarFilterOperators = {
  $eq: "value",
  $ne: "value",
  $in: "list",
  $nin: "list",
  $lt: "ordered",
  $lte: "ordered",
  $gt: "ordered",
  $gte: "ordered",
} as const

export function mapFilter(
  fields: FieldShape,
  filter: Record<string, unknown>,
  operation: FieldPathOperation,
  cloneScalars: boolean,
  prefix = "",
  storedPrefix = "",
  elementScope = false,
  capturedKeys?: readonly (string | symbol)[],
  errorSuffix = "",
): Record<string, unknown> {
  const mappedEntries: [string, unknown][] = []
  const expressions: Record<string, unknown>[] = []
  for (const [key, candidate] of fieldEntries(
    filter,
    operation,
    prefix,
    storedPrefix || undefined,
    fields,
    "invalidFilter",
    capturedKeys,
  )) {
    const path = `${joinPath(prefix, key)}${errorSuffix}`
    const storedPath = joinPath(storedPrefix, key)
    if (key === "$and" || key === "$or" || key === "$nor") {
      if (!Array.isArray(candidate) || candidate.length === 0)
        inputError(
          path,
          "invalidFilter",
          "non-empty array of filters",
          actualKind(candidate),
          undefined,
          operation,
        )
      const branches = arrayItems(candidate as unknown[], operation, "input", path, storedPath)
      mappedEntries.push([
        key,
        branches.map((branch, index) => {
          if (!plainRecord(branch))
            inputError(
              `${path}.${index}`,
              "invalidFilter",
              "plain object",
              actualKind(branch),
              undefined,
              operation,
            )
          return mapFilter(
            fields,
            branch as Record<string, unknown>,
            operation,
            cloneScalars,
            `${path}.${index}`,
            `${storedPath}.${index}`,
            elementScope,
          )
        }),
      ])
      continue
    }
    const resolved = resolveFieldPath(fields, key, operation, path, actualKind(candidate))
    const { field } = resolved
    const stored = resolved.storedPath
    const fullStored = `${joinPath(storedPrefix, stored)}${errorSuffix}`
    if (elementScope && (field.kind === "object" || field.kind === "array"))
      inputError(
        path,
        "unsupportedFilter",
        "direct scalar element field",
        actualKind(candidate),
        fullStored,
        operation,
      )
    const validate = (value: unknown, operator: string, allowNull = false): unknown => {
      if (
        !(allowNull && value === null && field.isNullable) &&
        !matchesField(field.kind, value, field.choices)
      )
        inputError(
          `${path}${operator}`,
          "typeMismatch",
          field.kind,
          actualKind(value),
          `${fullStored}${operator}`,
          operation,
        )
      return cloneScalars ? cloneScalarValue(field, value) : value
    }
    if (!plainRecord(candidate)) {
      if (field.kind === "object" || field.kind === "array") {
        if (candidate === null && field.kind === "object" && field.isNullable) {
          mappedEntries.push([stored, null])
          continue
        }
        inputError(
          path,
          "unsupportedFilter",
          field.kind === "object" ? "null or field condition" : "array field condition",
          actualKind(candidate),
          fullStored,
          operation,
        )
      }
      mappedEntries.push([stored, validate(candidate, "", true)])
      continue
    }
    const operators: [string, unknown][] = []
    let hasSpecialCondition = false
    let hasArrayElementCondition = false
    const candidateKeys = ownKeys(candidate)
    for (const operator of ["$regex", "$options"] as const) {
      const descriptor = Object.getOwnPropertyDescriptor(candidate, operator)
      if (descriptor && !descriptor.enumerable)
        inputError(
          `${path}.${operator}`,
          "invalidFilter",
          "enumerable data property",
          actualKind(descriptor.value),
          `${fullStored}.${operator}`,
          operation,
        )
    }
    if (candidateKeys.includes("$options") && !candidateKeys.includes("$regex"))
      inputError(
        `${path}.$options`,
        "unsupportedOperator",
        "$options alongside $regex",
        "string",
        `${fullStored}.$options`,
        operation,
      )
    for (const [operator, value] of fieldEntries(
      candidate,
      operation,
      path,
      fullStored,
      undefined,
      "invalidFilter",
      candidateKeys,
    )) {
      if (
        elementScope &&
        !["$eq", "$ne", "$lt", "$lte", "$gt", "$gte", "$in", "$nin"].includes(operator)
      )
        inputError(
          `${path}.${operator}`,
          "unsupportedOperator",
          "element equality or ordered comparison",
          actualKind(value),
          `${fullStored}.${operator}`,
          operation,
        )
      if (operator === "$hasValue") {
        if (field.kind !== "object" || value !== true)
          inputError(
            `${path}.$hasValue`,
            "unsupportedOperator",
            "literal true on an embedded document",
            actualKind(value),
            `${fullStored}.$hasValue`,
            operation,
          )
        expressions.push({ [stored]: { $exists: true, $ne: null } })
        hasSpecialCondition = true
        continue
      }
      if (operator === "$isNull") {
        if (!field.isNullable || value !== true)
          inputError(
            `${path}.$isNull`,
            "unsupportedOperator",
            "literal true on a nullable field",
            actualKind(value),
            `${fullStored}.$isNull`,
            operation,
          )
        expressions.push({ $expr: { $eq: [{ $type: `$${stored}` }, "null"] } })
        hasSpecialCondition = true
        continue
      }
      if (operator === "$contains") {
        if (hasArrayElementCondition)
          inputError(
            `${path}.$contains`,
            "unsupportedOperator",
            "one array element condition per array",
            actualKind(value),
            `${fullStored}.$contains`,
            operation,
          )
        const element = scalarArrayElement(field)
        if (!element)
          return inputError(
            `${path}.$contains`,
            "unsupportedOperator",
            "scalar array element condition",
            actualKind(value),
            `${fullStored}.$contains`,
            operation,
          )
        const validated =
          value === null && element.isNullable
            ? null
            : matchesField(element.kind, value, element.choices)
              ? cloneScalars
                ? cloneScalarValue(element, value)
                : value
              : inputError(
                  `${path}.$contains`,
                  "typeMismatch",
                  element.kind,
                  actualKind(value),
                  `${fullStored}.$contains`,
                  operation,
                )
        operators.push(["$elemMatch", { $eq: validated }])
        hasArrayElementCondition = true
        hasSpecialCondition = true
        continue
      }
      if (operator === "$elemMatch") {
        const element = field.kind === "array" ? field.element : undefined
        if (!element)
          inputError(
            `${path}.$elemMatch`,
            "unsupportedOperator",
            "array element condition",
            actualKind(value),
            `${fullStored}.$elemMatch`,
            operation,
          )
        if (hasArrayElementCondition)
          inputError(
            `${path}.$elemMatch`,
            "unsupportedOperator",
            "one element condition per array",
            actualKind(value),
            `${fullStored}.$elemMatch`,
            operation,
          )
        if (element!.kind !== "object") {
          const scalarElement = scalarArrayElement(field)
          if (!scalarElement)
            inputError(
              `${path}.$elemMatch`,
              "unsupportedOperator",
              "scalar or embedded document array element",
              actualKind(value),
              `${fullStored}.$elemMatch`,
              operation,
            )
          operators.push([
            "$elemMatch",
            mapScalarElementCondition(
              scalarElement!,
              value,
              `${path}.$elemMatch`,
              `${fullStored}.$elemMatch`,
              operation,
              cloneScalars,
            ),
          ])
          hasArrayElementCondition = true
          hasSpecialCondition = true
          continue
        }
        if (!element!.children)
          inputError(
            `${path}.$elemMatch`,
            "unsupportedOperator",
            "embedded document array element with declared fields",
            actualKind(value),
            `${fullStored}.$elemMatch`,
            operation,
          )
        if (!plainRecord(value))
          inputError(
            `${path}.$elemMatch`,
            "invalidFilter",
            "non-empty object of direct scalar conditions",
            actualKind(value),
            `${fullStored}.$elemMatch`,
            operation,
          )
        const entries = ownKeys(value as object)
        if (entries.length === 0)
          inputError(
            `${path}.$elemMatch`,
            "invalidFilter",
            "non-empty object of direct scalar conditions",
            "object",
            `${fullStored}.$elemMatch`,
            operation,
          )
        const condition = mapFilter(
          element!.children!,
          value as Record<string, unknown>,
          operation,
          cloneScalars,
          `${path}.$elemMatch`,
          `${fullStored}.$elemMatch`,
          true,
          entries,
        )
        operators.push(["$elemMatch", condition])
        hasArrayElementCondition = true
        hasSpecialCondition = true
        continue
      }
      if (operator === "$size") {
        if (
          field.kind !== "array" ||
          typeof value !== "number" ||
          !Number.isInteger(value) ||
          value < 0 ||
          value > 2_147_483_647
        )
          inputError(
            `${path}.$size`,
            "typeMismatch",
            "integer from 0 through 2147483647 on an array",
            actualKind(value),
            `${fullStored}.$size`,
            operation,
          )
        operators.push([operator, value])
        continue
      }
      if (operator === "$all") {
        const element = scalarArrayElement(field)
        if (!element)
          inputError(
            `${path}.$all`,
            "unsupportedOperator",
            "non-empty list of scalar array element values",
            actualKind(value),
            `${fullStored}.$all`,
            operation,
          )
        if (!Array.isArray(value) || value.length === 0)
          inputError(
            `${path}.$all`,
            "invalidFilter",
            "non-empty array of non-null scalar values",
            actualKind(value),
            `${fullStored}.$all`,
            operation,
          )
        const scalarElement = element!
        const items = arrayItems(
          value as unknown[],
          operation,
          "input",
          `${path}.$all`,
          `${fullStored}.$all`,
        )
        operators.push([
          "$all",
          items.map((item, index) => {
            if (item === null || !matchesField(scalarElement.kind, item, scalarElement.choices))
              inputError(
                `${path}.$all.${index}`,
                "typeMismatch",
                scalarElement.kind,
                actualKind(item),
                `${fullStored}.$all.${index}`,
                operation,
              )
            return cloneScalars ? cloneScalarValue(scalarElement, item) : item
          }),
        ])
        operators.push(["$type", "array"])
        continue
      }
      if ((operator === "$in" || operator === "$nin") && field.kind === "array") {
        const element = scalarArrayElement(field)
        if (!element)
          inputError(
            `${path}.${operator}`,
            "unsupportedOperator",
            "list of scalar array element values",
            actualKind(value),
            `${fullStored}.${operator}`,
            operation,
          )
        if (!Array.isArray(value))
          inputError(
            `${path}.${operator}`,
            "typeMismatch",
            "array",
            actualKind(value),
            `${fullStored}.${operator}`,
            operation,
          )
        const scalarElement = element!
        operators.push([
          operator,
          arrayItems(
            value as unknown[],
            operation,
            "input",
            `${path}.${operator}`,
            `${fullStored}.${operator}`,
          ).map((item, index) => {
            if (item === null && scalarElement.isNullable) return null
            if (!matchesField(scalarElement.kind, item, scalarElement.choices))
              inputError(
                `${path}.${operator}.${index}`,
                "typeMismatch",
                scalarElement.kind,
                actualKind(item),
                `${fullStored}.${operator}.${index}`,
                operation,
              )
            return cloneScalars ? cloneScalarValue(scalarElement, item) : item
          }),
        ])
        continue
      }
      if (operator === "$exists") {
        if (typeof value !== "boolean")
          inputError(
            `${path}.$exists`,
            "typeMismatch",
            "boolean",
            actualKind(value),
            `${fullStored}.$exists`,
            operation,
          )
        operators.push([operator, value])
        continue
      }
      if (operator === "$not") {
        if (field.kind === "array" || !plainRecord(value))
          inputError(
            `${path}.$not`,
            "unsupportedOperator",
            "non-empty scalar operator condition",
            actualKind(value),
            `${fullStored}.$not`,
            operation,
          )
        const nested = mapFilter(
          fields,
          { [key]: value },
          operation,
          cloneScalars,
          prefix,
          storedPrefix,
          elementScope,
          undefined,
          ".$not",
        )
        if (field.kind !== "object" && Object.hasOwn(nested, stored))
          operators.push(["$not", nested[stored]])
        else {
          expressions.push({ $nor: [nested] })
          hasSpecialCondition = true
        }
        continue
      }
      if (operator === "$regex" || operator === "$options") {
        if (
          (field.kind !== "string" && field.kind !== "oneOf") ||
          (operator === "$regex" && typeof value !== "string") ||
          (operator === "$options" && (typeof value !== "string" || !/^[imsux]*$/.test(value)))
        )
          inputError(
            `${path}.${operator}`,
            "unsupportedOperator",
            operator === "$regex"
              ? "string pattern on a string field"
              : "valid regex flags on a string field",
            actualKind(value),
            `${fullStored}.${operator}`,
            operation,
          )
        operators.push([operator, value])
        continue
      }
      if (field.kind === "object" || field.kind === "array") {
        if (
          (operator === "$eq" || operator === "$ne") &&
          value === null &&
          field.isNullable &&
          field.kind !== "array"
        ) {
          operators.push([operator, null])
          continue
        }
        inputError(
          path,
          field.kind === "object" ? "unsupportedFilter" : "unsupportedOperator",
          field.kind === "object"
            ? "null or field presence condition"
            : "presence or null condition",
          actualKind(value),
          fullStored,
          operation,
        )
      }
      const operatorKind = Object.hasOwn(scalarFilterOperators, operator)
        ? scalarFilterOperators[operator as keyof typeof scalarFilterOperators]
        : undefined
      if (operatorKind !== undefined) {
        if (
          operatorKind === "ordered" &&
          !["number", "decimal128", "date", "objectId", "string", "oneOf"].includes(field.kind)
        )
          inputError(
            `${path}.${operator}`,
            "unsupportedOperator",
            "ordered scalar field",
            actualKind(value),
            `${fullStored}.${operator}`,
            operation,
          )
        if (operatorKind === "list") {
          if (!Array.isArray(value))
            inputError(
              `${path}.${operator}`,
              "typeMismatch",
              "array",
              actualKind(value),
              `${fullStored}.${operator}`,
              operation,
            )
          operators.push([
            operator,
            arrayItems(
              value as unknown[],
              operation,
              "input",
              `${path}.${operator}`,
              `${fullStored}.${operator}`,
            ).map((item, index) => validate(item, `.${operator}.${index}`)),
          ])
        } else
          operators.push([
            operator,
            validate(value, `.${operator}`, operator === "$eq" || operator === "$ne"),
          ])
        continue
      }
      inputError(
        `${path}.${operator}`,
        "unsupportedOperator",
        "supported scalar operator",
        actualKind(value),
        `${fullStored}.${operator}`,
        operation,
      )
    }
    if (operators.length === 0 && !hasSpecialCondition)
      inputError(
        path,
        "invalidFilter",
        "non-empty scalar condition",
        "object",
        fullStored,
        operation,
      )
    if (operators.length > 0) mappedEntries.push([stored, Object.fromEntries(operators)])
  }
  const mapped = Object.fromEntries(mappedEntries)
  return expressions.length > 0 ? { $and: [mapped, ...expressions] } : mapped
}
