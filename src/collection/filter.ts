import { matchesField, type FieldShape, type FieldValueOf } from "../field-model.js"
import type { AtLeastOne, KeysOfUnion, ValuesAtKey } from "./constraints.js"
import { cloneScalarValue, type ScalarValue } from "./document.js"
import { joinPath, fieldEntries, resolveFieldPath, type FieldPathOperation } from "./field-path.js"
import { actualKind, inputError, plainRecord, arrayItems, ownKeys } from "./validation.js"

type MembershipValue<F> = Exclude<ScalarValue<F>, null>
type ScalarOperators<F> = {
  readonly $eq?: ScalarValue<F>
  readonly $ne?: ScalarValue<F>
  readonly $isNull?: F extends { readonly isNullable: true } ? true : never
  readonly $in?: readonly MembershipValue<F>[]
  readonly $nin?: readonly MembershipValue<F>[]
  readonly $exists?: boolean
} & (F extends { readonly kind: "number" | "date" | "decimal128" | "string" | "oneOf" }
  ? {
      readonly $lt?: MembershipValue<F>
      readonly $lte?: MembershipValue<F>
      readonly $gt?: MembershipValue<F>
      readonly $gte?: MembershipValue<F>
    }
  : unknown)
type ScalarFilterValue<F> = ScalarValue<F> | (ScalarOperators<F> & AtLeastOne<ScalarOperators<F>>)
type NullableOperators<F> = F extends { readonly isNullable: true }
  ? {
      readonly $isNull?: true
      readonly $eq?: null
      readonly $ne?: null
    }
  : unknown
type ObjectFilterOperators<F> = {
  readonly $exists?: boolean
  readonly $hasValue?: true
} & NullableOperators<F>
type ObjectFilterValue<F> =
  | (ObjectFilterOperators<F> & AtLeastOne<ObjectFilterOperators<F>>)
  | (F extends { readonly isNullable: true } ? null : never)
type ElementValue<E> = E extends { readonly kind: "object" | "array" }
  ? never
  : FieldValueOf<E> | (E extends { readonly isNullable: true } ? null : never)
type ElementOperators<F> = {
  readonly $eq?: ScalarValue<F>
  readonly $ne?: ScalarValue<F>
} & (F extends { readonly kind: "number" | "date" | "decimal128" | "string" | "oneOf" }
  ? {
      readonly $lt?: Exclude<ScalarValue<F>, null>
      readonly $lte?: Exclude<ScalarValue<F>, null>
      readonly $gt?: Exclude<ScalarValue<F>, null>
      readonly $gte?: Exclude<ScalarValue<F>, null>
    }
  : unknown)
type ElementScalarCondition<F> =
  | ScalarValue<F>
  | (ElementOperators<F> & AtLeastOne<ElementOperators<F>>)
type ElementCondition<S extends FieldShape> = {
  readonly [K in keyof S & string]?: S[K] extends { readonly kind: "object" | "array" }
    ? never
    : ElementScalarCondition<S[K]>
} & AtLeastOne<{
  readonly [K in keyof S & string]: S[K] extends { readonly kind: "object" | "array" }
    ? never
    : ElementScalarCondition<S[K]>
}>
type ElementConditionFor<F> = F extends { readonly element?: infer E }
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
          readonly $contains?: ElementValue<NonNullable<E>>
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
}
type Digit = "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9"
type DigitsAtMost = {
  "0": "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9"
  "1": "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9"
  "2": "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9"
  "3": "3" | "4" | "5" | "6" | "7" | "8" | "9"
  "4": "4" | "5" | "6" | "7" | "8" | "9"
  "5": "5" | "6" | "7" | "8" | "9"
  "6": "6" | "7" | "8" | "9"
  "7": "7" | "8" | "9"
  "8": "8" | "9"
  "9": "9"
}
type DecimalTextAtMost<
  A extends string,
  B extends string,
> = A extends `${infer HeadA extends Digit}${infer TailA}`
  ? B extends `${infer HeadB extends Digit}${infer TailB}`
    ? HeadA extends HeadB
      ? DecimalTextAtMost<TailA, TailB>
      : HeadB extends DigitsAtMost[HeadA]
        ? true
        : false
    : false
  : true
type TextLength<S extends string, Acc extends unknown[] = []> = S extends `${string}${infer Tail}`
  ? TextLength<Tail, [...Acc, unknown]>
  : Acc["length"]
type ValidSizeLiteral<N extends number> = number extends N
  ? true
  : `${N}` extends `${bigint}`
    ? `${N}` extends `-${string}`
      ? false
      : TextLength<`${N}`> extends 10
        ? DecimalTextAtMost<`${N}`, "2147483647">
        : TextLength<`${N}`> extends 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9
          ? true
          : false
    : false
type ValidSizeValue<N> = N extends number ? (ValidSizeLiteral<N> extends true ? N : never) : N
type ExactFilterValue<T, Allowed, Logical extends boolean = false> = T extends null | undefined
  ? T
  : T extends readonly (infer Item)[]
    ? [NonNullable<Allowed>] extends [readonly (infer AllowedItem)[]]
      ? readonly (Logical extends true
          ? ExactFilter<Item, AllowedItem>
          : ExactFilterValue<Item, AllowedItem>)[]
      : T
    : T extends Record<string, unknown>
      ? [Extract<Allowed, Record<string, unknown>>] extends [never]
        ? T
        : T &
            Record<
              Exclude<KeysOfUnion<T>, keyof Extract<Allowed, Record<string, unknown>>>,
              never
            > & {
              [K in keyof T]: K extends "$size"
                ? ValidSizeValue<T[K]>
                : K extends "$elemMatch"
                  ? ExactFilterValue<
                      T[K],
                      ValuesAtKey<Extract<Allowed, Record<string, unknown>>, K>
                    >
                  : T[K]
            }
      : T

export type ExactFilter<T, Allowed> = T &
  Record<Exclude<KeysOfUnion<T>, keyof Allowed>, never> &
  ([T] extends [Record<string, unknown>]
    ? {
        [K in KeysOfUnion<T> & keyof Allowed]?: K extends "$and" | "$or"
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
): Record<string, unknown> {
  const mappedEntries: [string, unknown][] = []
  const expressions: Record<string, unknown>[] = []
  for (const [key, candidate] of fieldEntries(
    filter,
    operation,
    prefix,
    storedPrefix || undefined,
    fields,
  )) {
    const path = joinPath(prefix, key)
    const storedPath = joinPath(storedPrefix, key)
    if (key === "$and" || key === "$or") {
      if (elementScope)
        inputError(
          path,
          "unsupportedOperator",
          "direct scalar element conditions",
          actualKind(candidate),
          storedPath,
          operation,
        )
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
          )
        }),
      ])
      continue
    }
    const resolved = resolveFieldPath(fields, key, operation, path, actualKind(candidate))
    const { field } = resolved
    const stored = resolved.storedPath
    const fullStored = joinPath(storedPrefix, stored)
    if (elementScope && (key.includes(".") || field.kind === "object" || field.kind === "array"))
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
    let hasContains = false
    let hasElemMatch = false
    for (const [operator, value] of fieldEntries(candidate, operation, path, fullStored)) {
      if (elementScope && !["$eq", "$ne", "$lt", "$lte", "$gt", "$gte"].includes(operator))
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
        if (hasElemMatch)
          inputError(
            `${path}.$contains`,
            "unsupportedOperator",
            "one array element condition per array",
            actualKind(value),
            `${fullStored}.$contains`,
            operation,
          )
        if (
          field.kind !== "array" ||
          !field.element ||
          field.element.kind === "object" ||
          field.element.kind === "array"
        )
          return inputError(
            `${path}.$contains`,
            "unsupportedOperator",
            "scalar array element condition",
            actualKind(value),
            `${fullStored}.$contains`,
            operation,
          )
        const element = field.element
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
        hasContains = true
        hasSpecialCondition = true
        continue
      }
      if (operator === "$elemMatch") {
        const element = field.kind === "array" ? field.element : undefined
        if (!element || element.kind !== "object" || !element.children)
          inputError(
            `${path}.$elemMatch`,
            "unsupportedOperator",
            "embedded document array element",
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
        if (hasContains || hasElemMatch)
          inputError(
            `${path}.$elemMatch`,
            "unsupportedOperator",
            "one element condition per array",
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
        )
        operators.push(["$elemMatch", condition])
        hasElemMatch = true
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
        const element = field.kind === "array" ? field.element : undefined
        if (!element || element.kind === "object" || element.kind === "array")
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
          !["number", "decimal128", "date", "string", "oneOf"].includes(field.kind)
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
