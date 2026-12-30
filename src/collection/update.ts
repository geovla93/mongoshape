import type { Collection as DriverCollection } from "mongodb"
import {
  matchesField,
  type DocumentOf,
  type FieldShape,
  type FieldValueOf,
  type RootKey,
} from "../field-model.js"
import type { AtLeastOne } from "./constraints.js"
import { joinPath, type FieldAtPath } from "./field-path.js"
import { mapFilter, type Filter } from "./filter.js"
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

type UpdateSetPathName<
  S extends FieldShape,
  K extends keyof S & string,
  Prefix extends string,
  Root extends boolean,
> = Root extends true ? (K extends RootKey<S> ? never : `${Prefix}${K}`) : `${Prefix}${K}`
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
}[keyof S & string]
type UpdateValue<F> = F extends { readonly kind: "object"; readonly children?: infer C }
  ? C extends FieldShape
    ? DocumentOf<C> | (F extends { readonly isNullable: true } ? null : never)
    : FieldValueOf<F> | (F extends { readonly isNullable: true } ? null : never)
  : FieldValueOf<F> | (F extends { readonly isNullable: true } ? null : never)
type UpdateDescendantPaths<
  S extends FieldShape,
  Kind extends "unset" | "inc",
  Prefix extends string = "",
> = {
  [K in keyof S & string]:
    | (Kind extends "unset"
        ? S[K] extends { readonly isOptional: true }
          ? `${Prefix}${K}`
          : never
        : S[K] extends {
              readonly kind: "number" | "decimal128"
              readonly isOptional: false
              readonly isNullable: false
            }
          ? `${Prefix}${K}`
          : never)
    | (S[K] extends { readonly kind: "object"; readonly children?: infer C }
        ? C extends FieldShape
          ? UpdateDescendantPaths<C, Kind, `${Prefix}${K}.`>
          : never
        : never)
}[keyof S & string]
type NonEmpty<T> = AtLeastOne<T>
type UpdateNumericPath<S extends FieldShape> = {
  [P in UpdateSetPath<S>]: FieldAtPath<S, P> extends {
    readonly kind: "number" | "decimal128"
    readonly isOptional: false
    readonly isNullable: false
  }
    ? P
    : never
}[UpdateSetPath<S>]
type UpdateComparisonPath<S extends FieldShape> = {
  [P in UpdateSetPath<S>]: FieldAtPath<S, P> extends { readonly kind: "object" | "array" }
    ? never
    : P
}[UpdateSetPath<S>]
type UpdateCurrentDatePath<S extends FieldShape> = {
  [P in UpdateSetPath<S>]: FieldAtPath<S, P> extends { readonly kind: "date" } ? P : never
}[UpdateSetPath<S>]
type UpdateComparisonValue<F> =
  | FieldValueOf<F>
  | (F extends { readonly isNullable: true } ? null : never)
type UpdatePushPath<S extends FieldShape> = {
  [P in UpdateSetPath<S>]: FieldAtPath<S, P> extends {
    readonly kind: "array"
    readonly element?: infer E
    readonly isOptional: false
    readonly isNullable: false
  }
    ? E extends { readonly kind: "object" | "array" }
      ? never
      : P
    : never
}[UpdateSetPath<S>]
type UpdatePushValue<F> = F extends { readonly kind: "array"; readonly element?: infer E }
  ? E extends FieldShape[string]
    ? FieldValueOf<E> | (E extends { readonly isNullable: true } ? null : never)
    : never
  : never

export type UpdateContext<S extends FieldShape> = {
  readonly $set?: NonEmpty<{
    readonly [P in UpdateSetPath<S>]: UpdateValue<FieldAtPath<S, P>>
  }>
  readonly $unset?: NonEmpty<{ readonly [P in UpdateDescendantPaths<S, "unset">]: 1 }>
  readonly $inc?: NonEmpty<{
    readonly [P in UpdateDescendantPaths<S, "inc">]: FieldValueOf<FieldAtPath<S, P>>
  }>
  readonly $mul?: NonEmpty<{
    readonly [P in UpdateNumericPath<S>]: FieldValueOf<FieldAtPath<S, P>>
  }>
  readonly $min?: NonEmpty<{
    readonly [P in UpdateComparisonPath<S>]: UpdateComparisonValue<FieldAtPath<S, P>>
  }>
  readonly $max?: NonEmpty<{
    readonly [P in UpdateComparisonPath<S>]: UpdateComparisonValue<FieldAtPath<S, P>>
  }>
  readonly $currentDate?: NonEmpty<{
    readonly [P in UpdateCurrentDatePath<S>]: true | { readonly $type: "date" }
  }>
  readonly $push?: NonEmpty<{
    readonly [P in UpdatePushPath<S>]: UpdatePushValue<FieldAtPath<S, P>>
  }>
  readonly $addToSet?: NonEmpty<{
    readonly [P in UpdatePushPath<S>]: UpdatePushValue<FieldAtPath<S, P>>
  }>
}
export type UpdateArgument<S extends FieldShape> = NonEmpty<UpdateContext<S>>

export type UpdateResult = { matchedCount: number; modifiedCount: number }

function mapUpdate(
  fields: FieldShape,
  update: Record<string, unknown>,
  operation: "updateOne" | "updateMany",
  mappedFilter: Record<string, unknown>,
): Record<string, unknown> {
  const resolvePath = createUpdatePathResolver(fields, mappedFilter, operation)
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
    if (
      operator !== "$set" &&
      operator !== "$unset" &&
      operator !== "$inc" &&
      operator !== "$mul" &&
      operator !== "$min" &&
      operator !== "$max" &&
      operator !== "$currentDate" &&
      operator !== "$push" &&
      operator !== "$addToSet"
    )
      inputError(
        `update.${operator}`,
        "unsupportedOperator",
        "$set, $unset, $inc, $mul, $min, $max, $currentDate, $push or $addToSet",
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
      if (operator === "$inc") {
        if (
          (field.kind !== "number" && field.kind !== "decimal128") ||
          field.isNullable ||
          field.isOptional
        )
          inputError(
            path,
            "unsupportedIncrement",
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
      if (operator === "$mul") {
        if (
          (field.kind !== "number" && field.kind !== "decimal128") ||
          field.isNullable ||
          field.isOptional
        )
          inputError(
            path,
            "unsupportedMultiply",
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
        const validDateForm =
          value === true ||
          (plainRecord(value) &&
            Object.keys(ownDataSnapshot(value, operation, `update.${operator}.${path}`, "input"))
              .length === 1 &&
            (value as Record<string, unknown>).$type === "date")
        if (field.kind !== "date" || !validDateForm)
          inputError(
            path,
            "unsupportedCurrentDate",
            "date field and true or {$type: 'date'}",
            actualKind(value),
            fieldStoredPath,
            operation,
          )
        mappedValues[resolved.storedPath] = value
        continue
      }
      if (operator === "$push" || operator === "$addToSet") {
        if (
          field.kind !== "array" ||
          field.isNullable ||
          field.isOptional ||
          !field.element ||
          field.element.kind === "object" ||
          field.element.kind === "array"
        )
          inputError(
            path,
            "unsupportedPush",
            "required non-nullable array of scalars",
            actualKind(value),
            fieldStoredPath,
            operation,
          )
        mappedValues[resolved.storedPath] = prepareUpdateFieldValue(
          field.element!,
          value,
          path,
          resolved.storedPath,
          operation,
        )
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

function prepareUpdateFieldValue(
  field: FieldShape[string],
  value: unknown,
  path: string,
  storedPath: string,
  operation: "updateOne" | "updateMany",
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

function assertUpdateResult(
  result: { acknowledged: boolean; matchedCount: number; modifiedCount: number },
  operation: "updateOne" | "updateMany",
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
  return { matchedCount: result.matchedCount, modifiedCount: result.modifiedCount }
}

export async function executeUpdate(
  fields: FieldShape,
  native: Pick<DriverCollection, "updateOne" | "updateMany" | "writeConcern">,
  filter: Filter<FieldShape>,
  update: unknown,
  options: DriverOperationOptions<FieldShape> | undefined,
  operation: "updateOne" | "updateMany",
): Promise<UpdateResult> {
  if (!plainRecord(filter))
    inputError("filter", "invalidFilter", "plain object", actualKind(filter), undefined, operation)
  const driverOptions = validateDriverOptions(fields, options, operation, [
    "session",
    "maxTimeMS",
    "hint",
    "collation",
  ])
  const session = driverOptions.session as import("mongodb").ClientSession | undefined
  assertAcknowledgedConcern(native.writeConcern, session, operation)
  const mappedFilter = mapFilter(fields, filter, operation, false)
  const mappedUpdate = mapUpdate(fields, update as Record<string, unknown>, operation, mappedFilter)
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
  return assertUpdateResult(result, operation)
}
