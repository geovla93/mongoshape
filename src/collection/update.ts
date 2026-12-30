import { Decimal128, ObjectId, UUID, type Collection as DriverCollection } from "mongodb"
import {
  matchesField,
  type DocumentOf,
  type FieldShape,
  type FieldValueOf,
  type RootKey,
} from "../field-model.js"
import type { AtLeastOne } from "./constraints.js"
import { joinPath, resolveFieldPath } from "./field-path.js"
import {
  mapElementCondition,
  mapFilter,
  type ElementCondition,
  type ElementConditionFor,
  type Filter,
  type ScalarElementCondition,
} from "./filter.js"
import { createUpdatePathResolver, hasFilterCondition } from "./update-guards.js"
import {
  MongoShapeValidationError,
  actualKind,
  inputError,
  plainRecord,
  arrayItems,
  ownDataSnapshot,
} from "./validation.js"
import { assertAcknowledgedConcern, assertAcknowledgedResult } from "./write-concern.js"
import { validateDriverOptions, type DriverOperationOptions } from "./driver-options.js"
import { prepareUpdateUpsert } from "./insert.js"

type UpdateSetPathName<
  S extends FieldShape,
  K extends keyof S & string,
  Prefix extends string,
  Root extends boolean,
> = Root extends true ? (K extends RootKey<S> ? never : `${Prefix}${K}`) : `${Prefix}${K}`
type PositionalSegment = "$" | "$[]" | `$[${string}]`
type ElementUpdatePaths<E, Prefix extends string> = E extends {
  readonly kind: "object"
  readonly children?: infer C
}
  ? C extends FieldShape
    ? | `${Prefix}$`
      | `${Prefix}$[]`
      | `${Prefix}$[${string}]`
      | UpdateSetPath<C, `${Prefix}$.`, false>
      | UpdateSetPath<C, `${Prefix}$[].`, false>
      | UpdateSetPath<C, `${Prefix}$[${string}].`, false>
    : never
  : `${Prefix}$` | `${Prefix}$[]` | `${Prefix}$[${string}]`
type UpdateSetPath<
  S extends FieldShape,
  Prefix extends string = "",
  Root extends boolean = true,
> = {
  [K in keyof S & string]:
    | UpdateSetPathName<S, K, Prefix, Root>
    | (S[K] extends { readonly kind: "object"; readonly children?: infer C }
        ? C extends FieldShape
          ? UpdateSetPath<C, `${Prefix}${K}.`, false>
          : never
        : never)
    | (S[K] extends { readonly kind: "array"; readonly element?: infer E }
        ? E extends FieldShape[string]
          ? ElementUpdatePaths<E, `${Prefix}${K}.`>
          : never
        : never)
}[keyof S & string]
type PositionalFieldAtPath<
  S extends FieldShape,
  Path extends string,
> = Path extends `${infer H}.${infer T}`
  ? H extends keyof S
    ? S[H] extends { readonly kind: "array"; readonly element?: infer E }
      ? T extends `$.${infer Rest}` | `$[].${infer Rest}` | `$[${string}].${infer Rest}`
        ? E extends { readonly kind: "object"; readonly children?: infer C }
          ? C extends FieldShape
            ? PositionalFieldAtPath<C, Rest>
            : never
          : never
        : T extends PositionalSegment
          ? E
          : never
      : S[H] extends { readonly kind: "object"; readonly children?: infer C }
        ? C extends FieldShape
          ? PositionalFieldAtPath<C, T>
          : never
        : never
    : never
  : Path extends keyof S
    ? S[Path]
    : never
type UpdateValue<F> = F extends { readonly kind: "object"; readonly children?: infer C }
  ? C extends FieldShape
    ? DocumentOf<C> | (F extends { readonly isNullable: true } ? null : never)
    : FieldValueOf<F> | (F extends { readonly isNullable: true } ? null : never)
  : FieldValueOf<F> | (F extends { readonly isNullable: true } ? null : never)
type PositionalDescendantPaths<E, Prefix extends string> = E extends {
  readonly kind: "object"
  readonly children?: infer C
}
  ? C extends FieldShape
    ? {
        [K in keyof C & string]:
          | (C[K] extends { readonly isOptional: true }
              ? `${Prefix}$.${K}` | `${Prefix}$[].${K}` | `${Prefix}$[${string}].${K}`
              : never)
          | (C[K] extends { readonly kind: "object"; readonly children?: infer Nested }
              ? Nested extends FieldShape
                ? | UpdateDescendantPaths<Nested, `${Prefix}$.${K}.`>
                  | UpdateDescendantPaths<Nested, `${Prefix}$[].${K}.`>
                  | UpdateDescendantPaths<Nested, `${Prefix}$[${string}].${K}.`>
                : never
              : never)
      }[keyof C & string]
    : never
  : never
type UpdateDescendantPaths<S extends FieldShape, Prefix extends string = ""> = {
  [K in keyof S & string]:
    | (S[K] extends { readonly isOptional: true } ? `${Prefix}${K}` : never)
    | (S[K] extends { readonly kind: "object"; readonly children?: infer C }
        ? C extends FieldShape
          ? UpdateDescendantPaths<C, `${Prefix}${K}.`>
          : never
        : never)
    | (S[K] extends { readonly kind: "array"; readonly element?: infer E }
        ? E extends FieldShape[string]
          ? PositionalDescendantPaths<E, `${Prefix}${K}.`>
          : never
        : never)
}[keyof S & string]
type NonEmpty<T> = AtLeastOne<T>
type UpdateNumericPath<S extends FieldShape> = {
  [P in UpdateSetPath<S>]: PositionalFieldAtPath<S, P> extends {
    readonly kind: "number" | "decimal128"
    readonly isOptional: false
    readonly isNullable: false
  }
    ? P
    : never
}[UpdateSetPath<S>]
type UpdateComparisonPath<S extends FieldShape> = {
  [P in UpdateSetPath<S>]: PositionalFieldAtPath<S, P> extends { readonly kind: "object" | "array" }
    ? never
    : P
}[UpdateSetPath<S>]
type UpdateCurrentDatePath<S extends FieldShape> = {
  [P in UpdateSetPath<S>]: PositionalFieldAtPath<S, P> extends { readonly kind: "date" } ? P : never
}[UpdateSetPath<S>]
type UpdateComparisonValue<F> =
  | FieldValueOf<F>
  | (F extends { readonly isNullable: true } ? null : never)
type UpdatePushPath<S extends FieldShape> = {
  [P in UpdateSetPath<S>]: PositionalFieldAtPath<S, P> extends {
    readonly kind: "array"
    readonly element?: infer E
    readonly isOptional: false
    readonly isNullable: false
  }
    ? E extends { readonly kind: "array" }
      ? never
      : P
    : never
}[UpdateSetPath<S>]
type UpdatePushValue<F> = F extends { readonly kind: "array"; readonly element?: infer E }
  ? UpdateArrayElement<E> | UpdateEachValue<E>
  : never
type UpdateEachValue<E> = E extends { readonly kind: "object"; readonly children?: infer C }
  ? NonNullable<C> extends FieldShape
    ? {
        readonly $each: readonly UpdateArrayElement<E>[]
      } & { readonly [K in keyof DocumentOf<NonNullable<C>>]?: never }
    : { readonly $each: readonly UpdateArrayElement<E>[] }
  : { readonly $each: readonly UpdateArrayElement<E>[] }
type UpdateArrayElement<E> = E extends { readonly kind: "object"; readonly children?: infer C }
  ? NonNullable<C> extends FieldShape
    ? | (DocumentOf<NonNullable<C>> & { readonly $each?: never })
      | (E extends { readonly isNullable: true } ? null : never)
    : never
  : E extends { readonly kind: "array" }
    ? never
    : FieldValueOf<E> | (E extends { readonly isNullable: true } ? null : never)
type UpdatePullPath<S extends FieldShape> = {
  [P in UpdateSetPath<S>]: PositionalFieldAtPath<S, P> extends { readonly kind: "array" }
    ? P
    : never
}[UpdateSetPath<S>]
type UpdatePullValue<F> = F extends { readonly element?: infer E }
  ? E extends { readonly kind: "object" }
    ? ElementConditionFor<F> | (E extends { readonly isNullable: true } ? null : never)
    : E extends FieldShape[string]
      ? | ScalarElementCondition<E>
        | FieldValueOf<E>
        | (E extends { readonly isNullable: true } ? null : never)
      : never
  : never
const UPDATE_OPERATORS = [
  "$set",
  "$setOnInsert",
  "$unset",
  "$inc",
  "$mul",
  "$min",
  "$max",
  "$currentDate",
  "$push",
  "$addToSet",
  "$pull",
] as const

export type UpdateContext<S extends FieldShape> = {
  readonly $set?: NonEmpty<{
    readonly [P in UpdateSetPath<S>]: UpdateValue<PositionalFieldAtPath<S, P>>
  }>
  readonly $setOnInsert?: NonEmpty<{
    readonly [P in UpdateSetPath<S> | Extract<RootKey<S>, string>]: UpdateValue<
      PositionalFieldAtPath<S, P>
    >
  }>
  readonly $unset?: NonEmpty<{ readonly [P in UpdateDescendantPaths<S>]: 1 }>
  readonly $inc?: NonEmpty<{
    readonly [P in UpdateNumericPath<S>]: FieldValueOf<PositionalFieldAtPath<S, P>>
  }>
  readonly $mul?: NonEmpty<{
    readonly [P in UpdateNumericPath<S>]: FieldValueOf<PositionalFieldAtPath<S, P>>
  }>
  readonly $min?: NonEmpty<{
    readonly [P in UpdateComparisonPath<S>]: UpdateComparisonValue<PositionalFieldAtPath<S, P>>
  }>
  readonly $max?: NonEmpty<{
    readonly [P in UpdateComparisonPath<S>]: UpdateComparisonValue<PositionalFieldAtPath<S, P>>
  }>
  readonly $currentDate?: NonEmpty<{
    readonly [P in UpdateCurrentDatePath<S>]: true | { readonly $type: "date" }
  }>
  readonly $push?: NonEmpty<{
    readonly [P in UpdatePushPath<S>]: UpdatePushValue<PositionalFieldAtPath<S, P>>
  }>
  readonly $addToSet?: NonEmpty<{
    readonly [P in UpdatePushPath<S>]: UpdatePushValue<PositionalFieldAtPath<S, P>>
  }>
  readonly $pull?: NonEmpty<{
    readonly [P in UpdatePullPath<S>]: UpdatePullValue<PositionalFieldAtPath<S, P>>
  }>
}
export type UpdateArgument<S extends FieldShape> = NonEmpty<UpdateContext<S>>
type PrefixElementCondition<C extends FieldShape, Id extends string> = {
  readonly [
    K in keyof ElementCondition<C> & string as K extends `$${string}` ? K : `${Id}.${K}`
  ]?: K extends `$and` | `$or` | `$nor`
    ? readonly PrefixElementCondition<C, Id>[]
    : ElementCondition<C>[K]
}
type PositionalParentFilterCondition<F> =
  | { readonly $hasValue: true }
  | (F extends { readonly isNullable: true } ? { readonly $ne: null } : { readonly $exists: true })
type PositionalParentFilters<C extends FieldShape, Id extends string> = {
  readonly [
    K in keyof C & string as C[K] extends { readonly kind: "object" } ? `${Id}.${K}` : never
  ]?: PositionalParentFilterCondition<C[K]>
}
type PositionalArrayFilterForElement<E, Id extends string> = E extends {
  readonly kind: "object"
  readonly children?: infer C
}
  ? C extends FieldShape
    ? PrefixElementCondition<C, Id> & PositionalParentFilters<C, Id>
    : never
  : E extends FieldShape[string]
    ? { readonly [K in Id]?: ScalarElementCondition<E> } & {
        readonly $and?: readonly PositionalArrayFilterForElement<E, Id>[]
        readonly $or?: readonly PositionalArrayFilterForElement<E, Id>[]
        readonly $nor?: readonly PositionalArrayFilterForElement<E, Id>[]
      }
    : never
type PositionalArrayFilterForPath<
  S extends FieldShape,
  P extends string,
  Prefix extends string = "",
> = P extends `${infer Head}.${infer Tail}`
  ? Head extends `$[${infer Id}]`
    ? Id extends ""
      ? PositionalArrayFilterForPath<S, Tail, `${Prefix}${Head}.`>
      : | PositionalArrayFilterForElement<PositionalFieldAtPath<S, `${Prefix}${Head}`>, Id>
        | PositionalArrayFilterForPath<S, Tail, `${Prefix}${Head}.`>
    : PositionalArrayFilterForPath<S, Tail, `${Prefix}${Head}.`>
  : P extends `$[${infer Id}]`
    ? Id extends ""
      ? never
      : PositionalArrayFilterForElement<PositionalFieldAtPath<S, `${Prefix}${P}`>, Id>
    : never
type PositionalPathsIn<U> = U extends object
  ? { [K in keyof U]: U[K] extends object ? keyof U[K] & string : never }[keyof U]
  : never
type PositionalArrayFilter<S extends FieldShape, U> =
  PositionalPathsIn<U> extends infer P
    ? P extends string
      ? PositionalArrayFilterForPath<S, P>
      : never
    : never
export type UpdateOptions<
  S extends FieldShape,
  U = UpdateContext<S>,
> = DriverOperationOptions<S> & {
  readonly upsert?: boolean
  readonly arrayFilters?: readonly PositionalArrayFilter<S, U>[]
}

export type UpdateResult<Id = unknown, Upsert extends boolean = false> = {
  matchedCount: number
  modifiedCount: number
} & (Upsert extends true ? { upsertedCount: number; upsertedId: Id | null } : {})

function mapUpdate(
  fields: FieldShape,
  update: Record<string, unknown>,
  operation: "updateOne" | "updateMany",
  mappedFilter: Record<string, unknown>,
  positionalArrays: Map<string, { arrayPath: string; field: FieldShape[string][] }>,
  firstPositionPathMap: Map<string, string>,
  arrayFilterBindings: ReadonlySet<string>,
  arrayFilterGuards: ReadonlyMap<string, ReadonlySet<string>>,
): Record<string, Record<string, unknown>> {
  const resolvePath = createUpdatePathResolver(
    fields,
    mappedFilter,
    operation,
    arrayFilterBindings,
    arrayFilterGuards,
  )
  if (!plainRecord(update))
    inputError(
      "update",
      "invalidUpdate",
      "operator document",
      actualKind(update),
      undefined,
      operation,
    )
  const entries = ownDataSnapshot(update, operation, "update", "input")
  if (Object.keys(entries).length === 0)
    inputError(
      "update",
      "emptyUpdate",
      "non-empty update operators",
      "empty object",
      undefined,
      operation,
    )
  const mapped: Record<string, Record<string, unknown>> = Object.create(null) as Record<
    string,
    Record<string, unknown>
  >
  for (const [operator, values] of Object.entries(entries)) {
    if (!UPDATE_OPERATORS.includes(operator as (typeof UPDATE_OPERATORS)[number]))
      inputError(
        `update.${operator}`,
        "unsupportedOperator",
        UPDATE_OPERATORS.join(", "),
        "string",
        undefined,
        operation,
      )
    if (!plainRecord(values))
      inputError(
        `update.${operator}`,
        "invalidUpdate",
        "plain object",
        actualKind(values),
        undefined,
        operation,
      )
    const snapshot = ownDataSnapshot(
      values as Record<string, unknown>,
      operation,
      `update.${operator}`,
      "input",
    )
    if (Object.keys(snapshot).length === 0)
      inputError(
        `update.${operator}`,
        "emptyUpdate",
        "non-empty field changes",
        "empty object",
        undefined,
        operation,
      )
    const mappedValues: Record<string, unknown> = Object.create(null) as Record<string, unknown>
    for (const [path, value] of Object.entries(snapshot)) {
      const resolved = resolvePath(operator, path)
      for (const parent of resolved.parents) {
        if (parent.field.kind !== "array") continue
        const marker = path.slice(parent.path.length + 1).split(".")[0]!
        if (marker === "$") firstPositionPathMap.set(parent.storedPath, parent.path)
        const identifier = marker.match(/^\$\[([a-z][A-Za-z0-9]*)\]$/)?.[1]
        if (identifier) {
          const bindings = positionalArrays.get(identifier) ?? { arrayPath: parent.path, field: [] }
          bindings.field.push(parent.field)
          positionalArrays.set(identifier, bindings)
        }
      }
      const field = resolved.field
      const fieldStoredPath = resolved.storedPath === path ? undefined : resolved.storedPath
      if (operator === "$unset") {
        if (!field.isOptional || value !== 1)
          inputError(
            path,
            "unsupportedUnset",
            "optional field and value 1",
            actualKind(value),
            fieldStoredPath,
            operation,
          )
        mappedValues[resolved.storedPath] = ""
        continue
      }
      if (operator === "$inc" || operator === "$mul") {
        const reason = operator === "$inc" ? "unsupportedIncrement" : "unsupportedMultiply"
        if (
          (field.kind !== "number" && field.kind !== "decimal128") ||
          field.isNullable ||
          field.isOptional
        )
          inputError(
            path,
            reason,
            "required non-nullable number or Decimal128 field",
            actualKind(value),
            fieldStoredPath,
            operation,
          )
        if (!matchesField(field.kind, value))
          inputError(
            path,
            "typeMismatch",
            field.kind,
            actualKind(value),
            fieldStoredPath,
            operation,
          )
        mappedValues[resolved.storedPath] = value
        continue
      }
      if (operator === "$min" || operator === "$max") {
        if (field.kind === "object" || field.kind === "array")
          inputError(
            path,
            "unsupportedComparison",
            "scalar field",
            field.kind,
            fieldStoredPath,
            operation,
          )
        mappedValues[resolved.storedPath] = prepareUpdateFieldValue(
          field,
          value,
          path,
          resolved.storedPath,
          operation,
        )
        continue
      }
      if (operator === "$currentDate") {
        let currentDateValue: unknown = value
        let validDateForm = value === true
        if (plainRecord(value)) {
          const currentDateSnapshot = ownDataSnapshot(
            value,
            operation,
            `update.${operator}.${path}`,
            "input",
          )
          validDateForm =
            Object.keys(currentDateSnapshot).length === 1 && currentDateSnapshot.$type === "date"
          currentDateValue = currentDateSnapshot
        }
        if (field.kind !== "date" || !validDateForm)
          inputError(
            path,
            "unsupportedCurrentDate",
            "date field and true or {$type: 'date'}",
            actualKind(value),
            fieldStoredPath,
            operation,
          )
        mappedValues[resolved.storedPath] = currentDateValue
        continue
      }
      if (operator === "$push" || operator === "$addToSet") {
        if (
          field.kind !== "array" ||
          field.isNullable ||
          field.isOptional ||
          !field.element ||
          field.element.kind === "array"
        )
          inputError(
            path,
            "unsupportedPush",
            "required non-nullable array of scalar or embedded document values",
            actualKind(value),
            fieldStoredPath,
            operation,
          )
        let items: readonly unknown[] | undefined
        if (plainRecord(value) && Object.hasOwn(value, "$each")) {
          const each = ownDataSnapshot(value, operation, `update.${operator}.${path}`, "input")
          if (
            Object.keys(each).length !== 1 ||
            !Object.hasOwn(each, "$each") ||
            !Array.isArray(each.$each)
          )
            inputError(
              path,
              "invalidArrayUpdate",
              "single {$each: array} modifier",
              actualKind(value),
              resolved.storedPath,
              operation,
            )
          items = arrayItems(
            each.$each as readonly unknown[],
            operation,
            "input",
            path,
            resolved.storedPath,
          )
        }
        const mappedItems = (items ?? [value]).map((item, index) =>
          prepareUpdateFieldValue(
            field.element!,
            item,
            items ? `${path}.${index}` : path,
            items ? `${resolved.storedPath}.${index}` : resolved.storedPath,
            operation,
          ),
        )
        mappedValues[resolved.storedPath] = items ? { $each: mappedItems } : mappedItems[0]
        continue
      }
      if (operator === "$pull") {
        const element = field.kind === "array" ? field.element : undefined
        if (!element || element.kind === "array")
          return inputError(
            path,
            "unsupportedPull",
            "array field with scalar or embedded document elements",
            actualKind(value),
            fieldStoredPath,
            operation,
          )
        if (value === null && element.isNullable) {
          mappedValues[resolved.storedPath] = null
        } else if (element.kind === "object" || plainRecord(value)) {
          mappedValues[resolved.storedPath] = mapElementCondition(
            field,
            value,
            path,
            resolved.storedPath,
            operation,
            false,
          )
        } else {
          mappedValues[resolved.storedPath] = prepareUpdateFieldValue(
            element,
            value,
            path,
            resolved.storedPath,
            operation,
          )
        }
        continue
      }
      mappedValues[resolved.storedPath] = prepareUpdateFieldValue(
        field,
        value,
        path,
        resolved.storedPath,
        operation,
      )
    }
    mapped[operator] = mappedValues
  }
  return mapped
}

export function prepareUpdateFieldValue(
  field: FieldShape[string],
  value: unknown,
  path: string,
  storedPath: string,
  operation: "updateOne" | "updateMany" | "replaceOne",
): unknown {
  const errorStoredPath = storedPath === path ? undefined : storedPath
  if (value === null && field.isNullable) return null
  if (field.kind === "object" && field.children) {
    if (!plainRecord(value))
      inputError(path, "typeMismatch", "object", actualKind(value), errorStoredPath, operation)
    const snapshot = ownDataSnapshot(
      value as Record<string, unknown>,
      operation,
      path,
      "input",
      storedPath,
      field.children,
    )
    for (const key of Object.keys(snapshot))
      if (!Object.hasOwn(field.children, key))
        inputError(
          `${path}.${key}`,
          "unknownField",
          "declared field",
          actualKind(snapshot[key]),
          undefined,
          operation,
        )
    const mapped: Record<string, unknown> = Object.create(null) as Record<string, unknown>
    for (const [key, child] of Object.entries(field.children)) {
      const childPath = joinPath(path, key)
      const childStored = joinPath(storedPath, child.storedName ?? key)
      if (!Object.hasOwn(snapshot, key)) {
        if (child.isOptional) continue
        throw new MongoShapeValidationError({
          operation,
          phase: "input",
          path: childPath,
          reason: "missingField",
          expected: child.kind,
          actual: "missing",
          ...(childStored === childPath ? {} : { storedPath: childStored }),
        })
      }
      mapped[child.storedName ?? key] = prepareUpdateFieldValue(
        child,
        snapshot[key],
        childPath,
        childStored,
        operation,
      )
    }
    return mapped
  }
  if (field.kind === "array" && field.element) {
    if (!Array.isArray(value))
      inputError(path, "typeMismatch", "array", actualKind(value), errorStoredPath, operation)
    return arrayItems(value as readonly unknown[], operation, "input", path, storedPath).map(
      (item, index) =>
        prepareUpdateFieldValue(
          field.element!,
          item,
          `${path}.${index}`,
          `${storedPath}.${index}`,
          operation,
        ),
    )
  }
  if (!matchesField(field.kind, value, field.choices))
    inputError(path, "typeMismatch", field.kind, actualKind(value), errorStoredPath, operation)
  return value
}

export function prepareReplacement(fields: FieldShape, input: Record<string, unknown>) {
  const operation = "replaceOne"
  const root = Object.entries(fields).find(
    ([key, field]) => (field.storedName ?? key) === "_id",
  )?.[0]
  const replacementFields = Object.fromEntries(
    Object.entries(fields).filter(([key]) => key !== root),
  ) as FieldShape
  const snapshot = ownDataSnapshot(
    input,
    operation,
    "replacement",
    "input",
    undefined,
    replacementFields,
  )
  for (const key of Object.keys(snapshot))
    if (!Object.hasOwn(replacementFields, key))
      throw new MongoShapeValidationError({
        operation,
        phase: "input",
        path: key,
        reason: "unknownField",
        expected: "declared field",
        actual: actualKind(snapshot[key]),
      })
  const output: Record<string, unknown> = Object.create(null) as Record<string, unknown>
  for (const [key, field] of Object.entries(replacementFields)) {
    if (!Object.hasOwn(snapshot, key)) {
      if (field.isOptional) continue
      throw new MongoShapeValidationError({
        operation,
        phase: "input",
        path: key,
        reason: "missingField",
        expected: field.kind,
        actual: "missing",
        ...(field.storedName && field.storedName !== key ? { storedPath: field.storedName } : {}),
      })
    }
    output[field.storedName ?? key] = prepareUpdateFieldValue(
      field,
      snapshot[key],
      key,
      field.storedName ?? key,
      operation,
    )
  }
  return output
}

export function assertUpdateResult(
  result: {
    acknowledged: boolean
    matchedCount: number
    modifiedCount: number
    upsertedCount?: number
    upsertedId?: unknown
  },
  operation: "updateOne" | "updateMany" | "replaceOne",
  upsert: boolean,
): UpdateResult {
  assertAcknowledgedResult(result, operation)
  if (typeof result.matchedCount !== "number" || typeof result.modifiedCount !== "number")
    throw new MongoShapeValidationError({
      operation,
      phase: "result",
      path: "result",
      reason: "invalidUpdateResult",
      expected: "numeric matchedCount and modifiedCount",
      actual: "invalid counts",
    })
  if (
    upsert &&
    ((result.upsertedCount !== 0 && result.upsertedCount !== 1) ||
      (result.upsertedCount === 1 &&
        (result.upsertedId === undefined || result.upsertedId === null)) ||
      (result.upsertedCount === 0 && result.upsertedId != null))
  )
    throw new MongoShapeValidationError({
      operation,
      phase: "result",
      path: "result",
      reason: "invalidUpdateResult",
      expected: "upsertedCount 0 or 1 with a matching upsertedId",
      actual: "invalid upsert result",
    })
  return { matchedCount: result.matchedCount, modifiedCount: result.modifiedCount }
}

export function assertTypedUpdateResult<S extends FieldShape>(
  fields: S,
  result: {
    acknowledged: boolean
    matchedCount: number
    modifiedCount: number
    upsertedCount?: number
    upsertedId?: unknown
  },
  operation: "updateOne" | "updateMany" | "replaceOne",
  upsert: boolean,
):
  | UpdateResult<import("../field-model.js").RootIdValue<S>, true>
  | UpdateResult<import("../field-model.js").RootIdValue<S>> {
  const checked = assertUpdateResult(result, operation, upsert)
  const idField = Object.entries(fields).find(
    ([key, field]) => (field.storedName ?? key) === "_id",
  )?.[1]
  if (
    upsert &&
    result.upsertedCount === 1 &&
    (!idField || !matchesField(idField.kind, result.upsertedId, idField.choices))
  )
    throw new MongoShapeValidationError({
      operation,
      phase: "result",
      path: "upsertedId",
      reason: "typeMismatch",
      expected: idField?.kind ?? "declared root ID",
      actual: actualKind(result.upsertedId),
    })
  return (
    upsert
      ? {
          ...checked,
          upsertedCount: result.upsertedCount!,
          upsertedId: (result.upsertedId ?? null) as
            | import("../field-model.js").RootIdValue<S>
            | null,
        }
      : checked
  ) as
    | UpdateResult<import("../field-model.js").RootIdValue<S>, true>
    | UpdateResult<import("../field-model.js").RootIdValue<S>>
}

function snapshotUpdateInput(value: unknown, operation: string, path: string): unknown {
  if (Array.isArray(value))
    return arrayItems(value, operation, "input", path, path).map((item, index) =>
      snapshotUpdateInput(item, operation, `${path}.${index}`),
    )
  if (!plainRecord(value)) return value
  const entries = ownDataSnapshot(value, operation, path, "input")
  const snapshot: Record<string, unknown> = Object.create(null) as Record<string, unknown>
  for (const [key, nested] of Object.entries(entries))
    snapshot[key] = snapshotUpdateInput(nested, operation, `${path}.${key}`)
  return snapshot
}

function applicationPath(fields: FieldShape, storedPath: string): string {
  let shape = fields
  const result: string[] = []
  for (const part of storedPath.split(".")) {
    const entry = Object.entries(shape).find(([key, field]) => (field.storedName ?? key) === part)
    if (!entry) return storedPath
    const [key, field] = entry
    result.push(key)
    if (field.kind === "object" && field.children) shape = field.children
    else if (field.kind === "array" && field.element?.kind === "object" && field.element.children)
      shape = field.element.children
    else shape = {}
  }
  return result.join(".")
}

function writePath(target: Record<string, unknown>, path: string, value: unknown): void {
  const parts = path.split(".")
  let current = target
  for (const part of parts.slice(0, -1)) {
    const child = current[part]
    if (!plainRecord(child)) current[part] = Object.create(null) as Record<string, unknown>
    current = current[part] as Record<string, unknown>
  }
  current[parts.at(-1)!] = value
}

function removePath(target: Record<string, unknown>, path: string): void {
  const parts = path.split(".")
  let current = target
  for (const part of parts.slice(0, -1)) {
    const child = current[part]
    if (!plainRecord(child)) return
    current = child
  }
  delete current[parts.at(-1)!]
}

function readPath(target: Record<string, unknown>, path: string): unknown {
  let current: unknown = target
  for (const part of path.split(".")) current = plainRecord(current) ? current[part] : undefined
  return current
}

function sameRootId(left: unknown, right: unknown): boolean {
  if (left === right) return true
  if (left instanceof ObjectId && right instanceof ObjectId) return left.equals(right)
  if (left instanceof UUID && right instanceof UUID) return left.equals(right)
  return false
}

function fieldAtApplicationPath(fields: FieldShape, path: string): FieldShape[string] | undefined {
  let shape = fields
  let field: FieldShape[string] | undefined
  for (const part of path.split(".")) {
    field = shape[part]
    if (!field) return undefined
    if (field.kind === "object" && field.children) shape = field.children
    else if (field.kind === "array" && field.element?.kind === "object" && field.element.children)
      shape = field.element.children
    else shape = {}
  }
  return field
}

function storedValueToApplication(field: FieldShape[string] | undefined, value: unknown): unknown {
  if (value === null || !field) return value
  if (field.kind === "object" && field.children && plainRecord(value)) {
    const application: Record<string, unknown> = Object.create(null) as Record<string, unknown>
    for (const [key, child] of Object.entries(field.children)) {
      const stored = child.storedName ?? key
      if (Object.hasOwn(value, stored))
        application[key] = storedValueToApplication(child, value[stored])
    }
    return application
  }
  if (field.kind === "array" && field.element && Array.isArray(value))
    return value.map((item) => storedValueToApplication(field.element, item))
  return value
}

function collectInsertEqualities(
  fields: FieldShape,
  filter: Record<string, unknown>,
  candidate: Record<string, unknown>,
  operation: "updateOne" | "updateMany",
  equalities: Map<string, string> = new Map(),
): void {
  for (const [path, condition] of Object.entries(filter)) {
    if (path === "$and" && Array.isArray(condition)) {
      for (const branch of condition)
        if (plainRecord(branch))
          collectInsertEqualities(fields, branch, candidate, operation, equalities)
      continue
    }
    if (path.startsWith("$")) continue
    let value = condition
    if (plainRecord(condition)) {
      const entries = ownDataSnapshot(condition, operation, `filter.${path}`, "input")
      if (Object.hasOwn(entries, "$eq")) value = entries.$eq
      else if (Object.keys(entries).some((key) => key.startsWith("$"))) continue
    }
    const applicationFieldPath = applicationPath(fields, path)
    for (const existing of equalities.keys()) {
      if (
        existing === applicationFieldPath ||
        existing.startsWith(`${applicationFieldPath}.`) ||
        applicationFieldPath.startsWith(`${existing}.`)
      )
        inputError(
          `filter.${path}`,
          "ambiguousUpsertEquality",
          "one unconditional equality per field path",
          `multiple equalities for ${applicationFieldPath}`,
          undefined,
          operation,
        )
    }
    equalities.set(applicationFieldPath, path)
    writePath(
      candidate,
      applicationFieldPath,
      storedValueToApplication(fieldAtApplicationPath(fields, applicationFieldPath), value),
    )
  }
}

function assertSafeUpsertFilter(
  fields: FieldShape,
  filter: Record<string, unknown>,
  operation: "updateOne" | "updateMany",
): void {
  const visit = (value: unknown, path: string, fieldPath = ""): void => {
    if (Array.isArray(value)) {
      value.forEach((item, index) => visit(item, `${path}.${index}`))
      return
    }
    if (!plainRecord(value)) return
    for (const [key, nested] of Object.entries(value)) {
      if ((key === "$and" || key === "$or" || key === "$nor") && Array.isArray(nested)) {
        nested.forEach((branch, index) => visit(branch, `${path}.${key}.${index}`))
        continue
      }
      if (key === "$all" || key === "$in") {
        const applicationFieldPath = applicationPath(fields, fieldPath)
        const field = fieldAtApplicationPath(fields, applicationFieldPath)
        const candidates = Array.isArray(nested) ? nested : []
        const uniqueCandidates = new Set(candidates.map((candidate) => JSON.stringify(candidate)))
        if (
          field?.kind === "array" &&
          (key === "$all" || (candidates.length > 0 && uniqueCandidates.size === 1))
        )
          inputError(
            `${path}.${key}`,
            "ambiguousUpsertPredicate",
            "direct equality, $eq or unconditional $and for array fields",
            key,
            undefined,
            operation,
          )
      } else if (key === "$elemMatch") {
        continue
      } else if (key.startsWith("$")) {
        visit(nested, `${path}.${key}`, fieldPath)
      } else {
        const nestedFieldPath = fieldPath ? `${fieldPath}.${key}` : key
        visit(nested, `${path}.${key}`, nestedFieldPath)
      }
    }
  }
  visit(filter, "filter")
}

function addDefaultsForUpsert(
  fields: FieldShape,
  candidate: Record<string, unknown>,
  mappedUpdate: Record<string, unknown>,
  operation: "updateOne" | "updateMany",
  equalities: ReadonlyMap<string, string>,
): void {
  const touched = new Set<string>()
  for (const rawValues of Object.values(mappedUpdate)) {
    if (!plainRecord(rawValues)) continue
    for (const path of Object.keys(rawValues)) {
      const applicationFieldPath = applicationPath(fields, path)
      touched.add(applicationFieldPath)
    }
  }
  const prepared = prepareUpdateUpsert(fields, candidate, operation, touched)
  const addMissing = (
    shape: FieldShape,
    source: Record<string, unknown>,
    appPrefix = "",
    storedPrefix = "",
  ) => {
    for (const [key, field] of Object.entries(shape)) {
      const stored = field.storedName ?? key
      const appPath = appPrefix ? `${appPrefix}.${key}` : key
      const storedPath = storedPrefix ? `${storedPrefix}.${stored}` : stored
      const value = source[stored]
      const isTouched = [...touched].some(
        (path) =>
          path === appPath || path.startsWith(`${appPath}.`) || appPath.startsWith(`${path}.`),
      )
      const equalitySupplied = [...equalities.keys()].some(
        (path) =>
          path === appPath || path.startsWith(`${appPath}.`) || appPath.startsWith(`${path}.`),
      )
      if (field.kind === "object" && field.hasDefault && value === null) {
        if (!isTouched && !equalitySupplied) getOrCreateSetOnInsert(mappedUpdate)[storedPath] = null
        continue
      }
      if (field.kind === "object" && field.hasDefault && field.children) {
        if (plainRecord(value) && !isTouched && !equalitySupplied)
          getOrCreateSetOnInsert(mappedUpdate)[storedPath] = value
        else if (plainRecord(value)) addMissing(field.children, value, appPath, storedPath)
        continue
      }
      if (field.kind === "object" && field.children && plainRecord(value)) {
        addMissing(field.children, value, appPath, storedPath)
        continue
      }
      if (
        (!field.hasDefault && !(field.isNullable && !field.isOptional && value === null)) ||
        isTouched ||
        equalitySupplied
      )
        continue
      getOrCreateSetOnInsert(mappedUpdate)[storedPath] = value
    }
  }
  addMissing(fields, prepared)
  const rootId = Object.entries(fields).find(([key, field]) => (field.storedName ?? key) === "_id")
  if (rootId && !Object.hasOwn(candidate, rootId[0])) {
    getOrCreateSetOnInsert(mappedUpdate)._id = prepared._id
  }
}

function getOrCreateSetOnInsert(mappedUpdate: Record<string, unknown>): Record<string, unknown> {
  const current = mappedUpdate.$setOnInsert
  if (plainRecord(current)) return current
  const created: Record<string, unknown> = Object.create(null) as Record<string, unknown>
  mappedUpdate.$setOnInsert = created
  return created
}

export async function executeUpdate<S extends FieldShape>(
  fields: S,
  native: Pick<DriverCollection, "updateOne" | "updateMany" | "writeConcern">,
  filter: Filter<FieldShape>,
  update: unknown,
  options: UpdateOptions<FieldShape> | undefined,
  operation: "updateOne" | "updateMany",
): Promise<
  | UpdateResult<import("../field-model.js").RootIdValue<S>, true>
  | UpdateResult<import("../field-model.js").RootIdValue<S>>
> {
  if (!plainRecord(filter))
    inputError("filter", "invalidFilter", "plain object", actualKind(filter), undefined, operation)
  const driverOptions = validateDriverOptions(fields, options, operation, [
    "session",
    "maxTimeMS",
    "hint",
    "collation",
    "arrayFilters",
    "upsert",
  ])
  if (Object.hasOwn(driverOptions, "upsert") && typeof driverOptions.upsert !== "boolean")
    inputError(
      "upsert",
      "invalidOption",
      "boolean",
      actualKind(driverOptions.upsert),
      undefined,
      operation,
    )
  const session = driverOptions.session as import("mongodb").ClientSession | undefined
  assertAcknowledgedConcern(native.writeConcern, session, operation)
  const filterSnapshot = snapshotUpdateInput(filter, operation, "filter") as Record<string, unknown>
  const mappedFilter = mapFilter(fields, filterSnapshot, operation, false)
  const positionalArrays = new Map<string, { arrayPath: string; field: FieldShape[string][] }>()
  const firstPositionPathMap = new Map<string, string>()
  const rawArrayFilters = driverOptions.arrayFilters
  const rawArrayFilterItems = Array.isArray(rawArrayFilters)
    ? arrayItems(rawArrayFilters, operation, "input", "arrayFilters", "arrayFilters")
    : []
  const arrayFilterEntries = rawArrayFilterItems.map((entry, index) =>
    plainRecord(entry)
      ? (snapshotUpdateInput(entry, operation, `arrayFilters.${index}`) as Record<string, unknown>)
      : entry,
  )
  const arrayFilterBindings = new Set(
    arrayFilterEntries.flatMap((entry) =>
      plainRecord(entry) ? collectSafeArrayFilterBindings(entry, operation) : [],
    ),
  )
  const arrayFilterGuards = new Map<string, Set<string>>()
  arrayFilterEntries.forEach((entry, index) => {
    if (!plainRecord(entry)) return
    collectNamedArrayFilterGuards(entry, arrayFilterGuards, operation, `arrayFilters.${index}`)
  })
  const mappedUpdate = mapUpdate(
    fields,
    update as Record<string, unknown>,
    operation,
    mappedFilter,
    positionalArrays,
    firstPositionPathMap,
    arrayFilterBindings,
    arrayFilterGuards,
  )
  if (driverOptions.upsert === true) {
    const positional = Object.values(mappedUpdate).some((values) =>
      Object.keys(values).some((path) => path.includes(".$")),
    )
    if (positional)
      inputError(
        "update",
        "positionalUpsert",
        "non-positional update paths",
        "positional update path",
        undefined,
        operation,
      )
    const candidate: Record<string, unknown> = Object.create(null) as Record<string, unknown>
    const equalities = new Map<string, string>()
    assertSafeUpsertFilter(fields, mappedFilter, operation)
    collectInsertEqualities(fields, mappedFilter, candidate, operation, equalities)
    for (const [operator, values] of Object.entries(mappedUpdate)) {
      for (const [storedPath, value] of Object.entries(values)) {
        const path = applicationPath(fields, storedPath)
        const rootIdKey = Object.entries(fields).find(
          ([key, field]) => (field.storedName ?? key) === "_id",
        )?.[0]
        if (
          operator === "$setOnInsert" &&
          path === rootIdKey &&
          readPath(candidate, path) !== undefined &&
          !sameRootId(readPath(candidate, path), value)
        )
          inputError(
            path,
            "incompatibleUpsertId",
            "same ID as the filter equality",
            "different ID",
            storedPath,
            operation,
          )
        if (operator === "$unset") {
          removePath(candidate, path)
          continue
        }
        if (operator === "$pull") continue
        if (operator === "$inc" || operator === "$mul") {
          const current = readPath(candidate, path)
          if (typeof current === "number" && typeof value === "number")
            writePath(candidate, path, operator === "$inc" ? current + value : current * value)
          else if (operator === "$inc") writePath(candidate, path, value)
          else if (current === undefined)
            writePath(candidate, path, value instanceof Decimal128 ? Decimal128.fromString("0") : 0)
          continue
        }
        if (operator === "$currentDate") {
          writePath(candidate, path, new Date())
          continue
        }
        if (operator === "$push" || operator === "$addToSet") {
          const field = fieldAtApplicationPath(fields, path)
          const element = field?.kind === "array" ? field.element : undefined
          const rawEach = plainRecord(value) && Array.isArray(value.$each) ? value.$each : [value]
          const each = rawEach.map((item) => storedValueToApplication(element, item))
          const current = readPath(candidate, path)
          writePath(candidate, path, [...(Array.isArray(current) ? current : []), ...each])
          continue
        }
        if (operator === "$min" || operator === "$max") {
          if (readPath(candidate, path) === undefined) writePath(candidate, path, value)
          continue
        }
        writePath(
          candidate,
          path,
          storedValueToApplication(fieldAtApplicationPath(fields, path), value),
        )
      }
    }
    addDefaultsForUpsert(fields, candidate, mappedUpdate, operation, equalities)
  }
  if (Object.hasOwn(mappedUpdate, "$setOnInsert") && driverOptions.upsert !== true)
    inputError(
      "update.$setOnInsert",
      "upsertRequired",
      "upsert: true",
      "upsert disabled",
      undefined,
      operation,
    )
  const positionalIds = [
    ...new Set(
      Object.keys(mappedUpdate).flatMap((operator) =>
        Object.keys(mappedUpdate[operator]!).flatMap((path) =>
          [...path.matchAll(/\.\$\[([a-z][A-Za-z0-9]*)\]/g)].map((match) => match[1]!),
        ),
      ),
    ),
  ]
  const positionalPaths = Object.keys(mappedUpdate).flatMap((operator) =>
    Object.keys(mappedUpdate[operator]!),
  )
  const firstPositionPaths = positionalPaths
    .map((path) => path.match(/^(.*)\.\$(?:\.|$)/)?.[1])
    .filter((path): path is string => path !== undefined)
  const firstPositionArrays = [
    ...new Set(firstPositionPaths.map((path) => firstPositionPathMap.get(path) ?? path)),
  ]
  if (
    firstPositionArrays.length > 1 ||
    positionalPaths.some((path) => (path.match(/\.\$(?:\.|$)/g)?.length ?? 0) > 1)
  )
    inputError(
      "update",
      "ambiguousPositionalBinding",
      "one positional array binding",
      "multiple positional bindings",
      undefined,
      operation,
    )
  if (firstPositionArrays.length > 0) {
    const arrayConditions = collectArrayConditionPaths(fields, filterSnapshot, operation)
    const otherArrayConditions = arrayConditions.filter((path) => path !== firstPositionArrays[0])
    const targetArrayConditions = arrayConditions.filter((path) => path === firstPositionArrays[0])
    if (otherArrayConditions.length > 0 || targetArrayConditions.length > 1)
      inputError(
        "filter",
        "ambiguousPositionalBinding",
        `one unambiguous condition on ${firstPositionArrays[0]}`,
        [...otherArrayConditions, ...targetArrayConditions.slice(1)].join(", "),
        undefined,
        operation,
      )
    const arrayPath = firstPositionArrays[0]!
    const storedArrayPath = firstPositionPaths[0]!
    if (!filterHasElemMatch(mappedFilter, storedArrayPath, operation))
      inputError(
        "filter",
        "missingPositionalBinding",
        `matching $elemMatch condition on ${arrayPath}`,
        "missing binding",
        undefined,
        operation,
      )
  }
  if (positionalIds.length > 0) {
    for (const identifier of positionalIds) {
      const identifierArrays = new Set(
        positionalPaths
          .filter((path) => path.includes(`.$[${identifier}]`))
          .map((path) => path.split(`.$[${identifier}]`)[0]!),
      )
      if (identifierArrays.size > 1)
        inputError(
          "update",
          "incompatibleArrayFilterBinding",
          `one array path for identifier ${identifier}`,
          [...identifierArrays].join(", "),
          undefined,
          operation,
        )
    }
    const rawFilters = driverOptions.arrayFilters
    if (!Array.isArray(rawFilters))
      inputError(
        "arrayFilters",
        "missingArrayFilter",
        "one filter per positional identifier",
        "missing",
        undefined,
        operation,
      )
    const used = new Set<string>()
    const filterItems = arrayFilterEntries
    const mappedFilters = filterItems.map((entry: unknown, index: number) => {
      if (!plainRecord(entry))
        inputError(
          `arrayFilters.${index}`,
          "invalidFilter",
          "plain object",
          actualKind(entry),
          undefined,
          operation,
        )
      const entries = entry as Record<string, unknown>
      const ids = [...new Set(collectArrayFilterIdentifiers(entries))]
      if (ids.length !== 1 || !positionalIds.includes(ids[0]!))
        inputError(
          `arrayFilters.${index}`,
          "invalidArrayFilterIdentifier",
          positionalIds.join(", "),
          ids.join(", "),
          undefined,
          operation,
        )
      const identifier = ids[0]!
      if (used.has(identifier))
        inputError(
          `arrayFilters.${index}`,
          "duplicateArrayFilter",
          "one filter per identifier",
          identifier,
          undefined,
          operation,
        )
      used.add(identifier)
      const binding = positionalArrays.get(identifier)
      const arrayPath = binding?.arrayPath
      const resolved = binding?.field[0]
      if (!arrayPath || !resolved || resolved.kind !== "array" || !resolved.element)
        inputError(
          arrayPath ?? "arrayFilters",
          "unsupportedArrayFilter",
          "array field",
          resolved?.kind ?? "missing array binding",
          undefined,
          operation,
        )
      const resolvedField = resolved!
      const resolvedArrayPath = arrayPath!
      const element = resolvedField.element!
      if (element.kind !== "object" || !element.children) {
        return mapScalarArrayFilter(
          resolvedField,
          entries,
          identifier,
          operation,
          `arrayFilters.${index}`,
          resolvedArrayPath,
        )
      }
      const stripped = stripArrayFilterIdentifier(
        entries,
        identifier,
        operation,
        `arrayFilters.${index}`,
      )
      return prefixMappedArrayFilter(
        mapFilter(element.children, stripped, operation, false),
        identifier,
      )
    })
    if (
      used.size !== positionalIds.length ||
      positionalIds.some((identifier) => !used.has(identifier))
    )
      inputError(
        "arrayFilters",
        "missingArrayFilter",
        positionalIds.join(", "),
        [...used].join(", "),
        undefined,
        operation,
      )
    driverOptions.arrayFilters = mappedFilters
  } else if (driverOptions.arrayFilters !== undefined) {
    inputError(
      "arrayFilters",
      "unusedArrayFilter",
      "no arrayFilters without $[identifier]",
      "arrayFilters supplied",
      undefined,
      operation,
    )
  }
  if (operation === "updateOne" && !hasFilterCondition(mappedFilter, operation))
    inputError("filter", "emptyFilter", "non-empty filter", "empty object", undefined, operation)
  const result =
    Object.keys(driverOptions).length === 0
      ? operation === "updateOne"
        ? await native.updateOne(mappedFilter, mappedUpdate)
        : await native.updateMany(mappedFilter, mappedUpdate)
      : operation === "updateOne"
        ? await native.updateOne(mappedFilter, mappedUpdate, driverOptions)
        : await native.updateMany(mappedFilter, mappedUpdate, driverOptions)
  return assertTypedUpdateResult(fields, result, operation, driverOptions.upsert === true)
}

function collectArrayConditionPaths(
  fields: FieldShape,
  filter: Record<string, unknown>,
  operation: "updateOne" | "updateMany",
): string[] {
  const paths: string[] = []
  for (const [path, condition] of Object.entries(filter)) {
    if (["$and", "$or", "$nor"].includes(path) && Array.isArray(condition)) {
      for (const branch of arrayItems(
        condition,
        operation,
        "input",
        `filter.${path}`,
        `filter.${path}`,
      ))
        if (plainRecord(branch))
          paths.push(...collectArrayConditionPaths(fields, branch, operation))
      continue
    }
    if (path.startsWith("$")) continue
    try {
      if (
        resolveFieldPath(fields, path, operation, `filter.${path}`, "string").field.kind === "array"
      )
        paths.push(path)
    } catch (error) {
      if (!(error instanceof MongoShapeValidationError)) throw error
    }
  }
  return paths
}

function filterHasElemMatch(
  filter: Record<string, unknown>,
  arrayPath: string,
  operation: "updateOne" | "updateMany",
): boolean {
  for (const [path, condition] of Object.entries(filter)) {
    if (path === arrayPath && plainRecord(condition)) {
      if (Object.hasOwn(condition, "$elemMatch")) return true
      const membership = condition.$in
      if (
        Array.isArray(membership) &&
        membership.length > 0 &&
        membership.every((value) => value !== null && value !== undefined)
      )
        return true
    }
    if (path === "$and" && Array.isArray(condition))
      if (
        arrayItems(condition, operation, "input", `filter.${path}`, `filter.${path}`).some(
          (branch) => plainRecord(branch) && filterHasElemMatch(branch, arrayPath, operation),
        )
      )
        return true
  }
  return false
}

function collectArrayFilterIdentifiers(
  entries: Record<string, unknown>,
  operation: "updateOne" | "updateMany" = "updateOne",
): string[] {
  const identifiers: string[] = []
  const visit = (filter: Record<string, unknown>) => {
    for (const [key, condition] of Object.entries(filter)) {
      if (["$and", "$or", "$nor"].includes(key)) {
        if (!Array.isArray(condition)) continue
        for (const branch of arrayItems(
          condition,
          operation,
          "input",
          `arrayFilters.${key}`,
          `arrayFilters.${key}`,
        ))
          if (plainRecord(branch)) visit(branch)
        continue
      }
      if (key.startsWith("$")) continue
      identifiers.push(key.split(".")[0]!)
    }
  }
  visit(entries)
  return identifiers
}

function conditionSelectsNonNullValue(condition: unknown, allowExists = true): boolean {
  if (condition === null || condition === undefined) return false
  if (!plainRecord(condition)) return true
  if (condition.$hasValue === true || (allowExists && condition.$exists === true)) return true
  if (
    ["$eq", "$gt", "$gte", "$lt", "$lte"].some(
      (operator) => Object.hasOwn(condition, operator) && condition[operator] !== null,
    )
  )
    return true
  if (Array.isArray(condition.$in))
    return condition.$in.length > 0 && condition.$in.every((value) => value !== null)
  if (Array.isArray(condition.$all)) return condition.$all.length > 0
  if (Array.isArray(condition.$and))
    return condition.$and.some(
      (branch) =>
        plainRecord(branch) &&
        Object.values(branch).some((nested) => conditionSelectsNonNullValue(nested)),
    )
  if (Array.isArray(condition.$or))
    return (
      condition.$or.length > 0 &&
      condition.$or.every(
        (branch) =>
          plainRecord(branch) &&
          Object.values(branch).some((nested) => conditionSelectsNonNullValue(nested)),
      )
    )
  return false
}

function collectSafeArrayFilterBindings(
  entries: Record<string, unknown>,
  operation: "updateOne" | "updateMany",
): string[] {
  const safe = new Set<string>()
  for (const [key, condition] of Object.entries(entries)) {
    if (key === "$and" && Array.isArray(condition)) {
      for (const branch of arrayItems(
        condition,
        operation,
        "input",
        "arrayFilters.$and",
        "arrayFilters.$and",
      ))
        if (plainRecord(branch))
          for (const identifier of collectSafeArrayFilterBindings(branch, operation))
            safe.add(identifier)
      continue
    }
    if (key === "$or" && Array.isArray(condition) && condition.length > 0) {
      const branches = arrayItems(
        condition,
        operation,
        "input",
        "arrayFilters.$or",
        "arrayFilters.$or",
      )
      const branchBindings = branches.map((branch) =>
        plainRecord(branch)
          ? new Set(collectSafeArrayFilterBindings(branch, operation))
          : new Set<string>(),
      )
      for (const identifier of branchBindings[0] ?? [])
        if (branchBindings.every((branch) => branch.has(identifier))) safe.add(identifier)
      continue
    }
    if (key.startsWith("$") || !conditionSelectsNonNullValue(condition, key.includes("."))) continue
    safe.add(key.split(".")[0]!)
  }
  return [...safe]
}

function collectNamedArrayFilterGuards(
  entries: Record<string, unknown>,
  guards: Map<string, Set<string>>,
  operation: "updateOne" | "updateMany",
  path: string,
): void {
  for (const [key, condition] of Object.entries(entries)) {
    if (key === "$and") {
      if (!Array.isArray(condition)) continue
      for (const [index, branch] of arrayItems(
        condition,
        operation,
        "input",
        `${path}.${key}`,
        `${path}.${key}`,
      ).entries())
        if (plainRecord(branch))
          collectNamedArrayFilterGuards(
            ownDataSnapshot(branch, operation, `${path}.${key}.${index}`, "input"),
            guards,
            operation,
            `${path}.${key}.${index}`,
          )
      continue
    }
    if (key === "$or" || key === "$nor") continue
    const dot = key.indexOf(".")
    if (dot <= 0 || !plainRecord(condition)) continue
    const identifier = key.slice(0, dot)
    const fieldPath = key.slice(dot + 1)
    const conditionEntries = ownDataSnapshot(condition, operation, `${path}.${key}`, "input")
    if (conditionEntries.$hasValue !== true && conditionEntries.$ne !== null) continue
    const identifierGuards = guards.get(identifier) ?? new Set<string>()
    identifierGuards.add(fieldPath)
    guards.set(identifier, identifierGuards)
  }
}

function stripArrayFilterIdentifier(
  entries: Record<string, unknown>,
  identifier: string,
  operation: "updateOne" | "updateMany",
  path: string,
): Record<string, unknown> {
  const stripped: Record<string, unknown> = Object.create(null) as Record<string, unknown>
  for (const [key, value] of Object.entries(entries)) {
    if (["$and", "$or", "$nor"].includes(key)) {
      if (!Array.isArray(value))
        inputError(
          `${path}.${key}`,
          "invalidFilter",
          "array of filter branches",
          actualKind(value),
          undefined,
          operation,
        )
      stripped[key] = arrayItems(
        value as readonly unknown[],
        operation,
        "input",
        `${path}.${key}`,
        `${path}.${key}`,
      ).map((branch, index) => {
        if (!plainRecord(branch))
          inputError(
            `${path}.${key}.${index}`,
            "invalidFilter",
            "plain object",
            actualKind(branch),
            undefined,
            operation,
          )
        return stripArrayFilterIdentifier(
          branch as Record<string, unknown>,
          identifier,
          operation,
          `${path}.${key}.${index}`,
        )
      })
      continue
    }
    const prefix = `${identifier}.`
    if (!key.startsWith(prefix))
      inputError(
        `${path}.${key}`,
        "invalidArrayFilterIdentifier",
        `${prefix}<field>`,
        key,
        undefined,
        operation,
      )
    stripped[key.slice(prefix.length)] = value
  }
  return stripped
}

function prefixMappedArrayFilter(
  filter: Record<string, unknown>,
  identifier: string,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(filter).map(([key, value]) => [
      key.startsWith("$") ? key : `${identifier}.${key}`,
      key.startsWith("$") && Array.isArray(value)
        ? value.map((branch) =>
            plainRecord(branch) ? prefixMappedArrayFilter(branch, identifier) : branch,
          )
        : value,
    ]),
  )
}

function mapScalarArrayFilter(
  field: FieldShape[string],
  entries: Record<string, unknown>,
  identifier: string,
  operation: "updateOne" | "updateMany",
  path: string,
  arrayPath: string,
): Record<string, unknown> {
  const mapped: Record<string, unknown> = Object.create(null) as Record<string, unknown>
  for (const [key, value] of Object.entries(entries)) {
    if (["$and", "$or", "$nor"].includes(key)) {
      if (!Array.isArray(value))
        inputError(
          `${path}.${key}`,
          "invalidFilter",
          "array of filter branches",
          actualKind(value),
          undefined,
          operation,
        )
      mapped[key] = arrayItems(
        value as readonly unknown[],
        operation,
        "input",
        `${path}.${key}`,
        `${path}.${key}`,
      ).map((branch, index) => {
        if (!plainRecord(branch))
          inputError(
            `${path}.${key}.${index}`,
            "invalidFilter",
            "plain object",
            actualKind(branch),
            undefined,
            operation,
          )
        return mapScalarArrayFilter(
          field,
          branch as Record<string, unknown>,
          identifier,
          operation,
          `${path}.${key}.${index}`,
          arrayPath,
        )
      })
      continue
    }
    if (key !== identifier)
      inputError(
        `${path}.${key}`,
        "invalidArrayFilterIdentifier",
        identifier,
        key,
        undefined,
        operation,
      )
    mapped[identifier] = mapElementCondition(
      field,
      value,
      `${path}.${identifier}`,
      `${arrayPath}.${identifier}`,
      operation,
      false,
    )
  }
  if (Object.keys(mapped).length === 0)
    inputError(
      path,
      "invalidFilter",
      "non-empty scalar element condition",
      "empty object",
      undefined,
      operation,
    )
  return mapped
}
