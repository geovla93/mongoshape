import type { Collection as DriverCollection } from "mongodb"
import {
  matchesField,
  type DocumentOf,
  type FieldShape,
  type FieldValueOf,
  type RootKey,
} from "../field-model.js"
import type { AtLeastOne } from "./constraints.js"
import { joinPath } from "./field-path.js"
import {
  mapElementCondition,
  mapFilter,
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
type PositionalArrayFilterForElement<E> = E extends {
  readonly kind: "object"
  readonly children?: infer C
}
  ? C extends FieldShape
    ? {
        readonly [
          P in keyof Filter<C> & string as P extends `$${string}` ? never : `${string}.${P}`
        ]?: Filter<C>[P]
      }
    : never
  : E extends FieldShape[string]
    ? { readonly [identifier: string]: ScalarElementCondition<E> }
    : never
type PositionalArrayFilter<S extends FieldShape> = {
  [K in keyof S & string]: S[K] extends { readonly kind: "array"; readonly element?: infer E }
    ? PositionalArrayFilterForElement<E>
    : S[K] extends { readonly kind: "object"; readonly children?: infer C }
      ? C extends FieldShape
        ? PositionalArrayFilter<C>
        : never
      : never
}[keyof S & string]
export type UpdateOptions<S extends FieldShape> = DriverOperationOptions<S> & {
  readonly arrayFilters?: readonly PositionalArrayFilter<S>[]
}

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
  options: UpdateOptions<FieldShape> | undefined,
  operation: "updateOne" | "updateMany",
): Promise<UpdateResult> {
  if (!plainRecord(filter))
    inputError("filter", "invalidFilter", "plain object", actualKind(filter), undefined, operation)
  const driverOptions = validateDriverOptions(fields, options, operation, [
    "session",
    "maxTimeMS",
    "hint",
    "collation",
    "arrayFilters",
  ])
  const session = driverOptions.session as import("mongodb").ClientSession | undefined
  assertAcknowledgedConcern(native.writeConcern, session, operation)
  const mappedFilter = mapFilter(fields, filter, operation, false)
  const mappedUpdate = mapUpdate(fields, update as Record<string, unknown>, operation, mappedFilter)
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
  const firstPositionArrays = [...new Set(firstPositionPaths)]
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
    const otherArrayConditions = collectArrayConditionPaths(fields, mappedFilter, operation).filter(
      (path) => path !== firstPositionArrays[0],
    )
    if (otherArrayConditions.length > 0)
      inputError(
        "filter",
        "ambiguousPositionalBinding",
        `only the ${firstPositionArrays[0]} array may bind $`,
        otherArrayConditions.join(", "),
        undefined,
        operation,
      )
    const arrayPath = firstPositionArrays[0]!
    if (!filterHasElemMatch(mappedFilter, arrayPath))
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
    const mappedFilters = (rawFilters as unknown[]).map((entry: unknown, index: number) => {
      if (!plainRecord(entry))
        inputError(
          `arrayFilters.${index}`,
          "invalidFilter",
          "plain object",
          actualKind(entry),
          undefined,
          operation,
        )
      const entries = ownDataSnapshot(
        entry as Record<string, unknown>,
        operation,
        `arrayFilters.${index}`,
        "input",
      )
      const ids = [...new Set(Object.keys(entries).map((key) => key.split(".")[0]!))]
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
      const arrayPath = positionalPaths
        .find((path) => path.includes(`.$[${identifier}]`))!
        .split(`.$[${identifier}]`)[0]!
      const resolved = resolvePositionalArray(fields, arrayPath, operation)
      if (resolved.kind !== "array" || !resolved.element)
        inputError(
          arrayPath,
          "unsupportedArrayFilter",
          "array field",
          resolved.kind,
          undefined,
          operation,
        )
      const element = resolved.element!
      if (element.kind !== "object" || !element.children) {
        if (Object.keys(entries).length !== 1 || !Object.hasOwn(entries, identifier))
          inputError(
            `arrayFilters.${index}`,
            "unsupportedArrayFilter",
            "one scalar element condition",
            "nested scalar field path",
            undefined,
            operation,
          )
        return {
          [identifier]: mapElementCondition(
            resolved,
            entries[identifier],
            `arrayFilters.${index}.${identifier}`,
            `${arrayPath}.${identifier}`,
            operation,
            false,
          ),
        }
      }
      const stripped: Record<string, unknown> = Object.create(null) as Record<string, unknown>
      for (const [key, value] of Object.entries(entries))
        stripped[key.slice(identifier.length + 1)] = value
      return Object.fromEntries(
        Object.entries(mapFilter(element.children, stripped, operation, false)).map(
          ([key, value]) => [`${identifier}.${key}`, value],
        ),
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
  return assertUpdateResult(result, operation)
}

function collectArrayConditionPaths(
  fields: FieldShape,
  filter: Record<string, unknown>,
  operation: "updateOne" | "updateMany",
): string[] {
  const paths: string[] = []
  for (const [path, condition] of Object.entries(filter)) {
    if (path === "$and" && Array.isArray(condition)) {
      for (const branch of condition)
        if (plainRecord(branch))
          paths.push(...collectArrayConditionPaths(fields, branch, operation))
      continue
    }
    if (path.startsWith("$")) continue
    try {
      if (resolvePositionalArray(fields, path, operation).kind === "array") paths.push(path)
    } catch (error) {
      if (!(error instanceof MongoShapeValidationError)) throw error
    }
  }
  return paths
}

function filterHasElemMatch(filter: Record<string, unknown>, arrayPath: string): boolean {
  for (const [path, condition] of Object.entries(filter)) {
    if (path === arrayPath && plainRecord(condition) && Object.hasOwn(condition, "$elemMatch"))
      return true
    if (path === "$and" && Array.isArray(condition))
      if (condition.some((branch) => plainRecord(branch) && filterHasElemMatch(branch, arrayPath)))
        return true
  }
  return false
}

function resolvePositionalArray(
  fields: FieldShape,
  path: string,
  operation: "updateOne" | "updateMany",
): FieldShape[string] {
  let current = fields
  let result: FieldShape[string] | undefined
  const parts = path.split(".")
  for (let index = 0; index < parts.length; index++) {
    const part = parts[index]!
    if (part === "$" || part === "$[]" || /^\$\[[a-z][A-Za-z0-9]*\]$/.test(part)) {
      const element = result?.element
      if (!element)
        inputError(
          path,
          "unsupportedArrayFilter",
          "array element path",
          "non-array path",
          undefined,
          operation,
        )
      current = element!.kind === "object" && element!.children ? element!.children : current
      result = element
      continue
    }
    result = current[part] ?? Object.values(current).find((field) => field.storedName === part)
    if (!result)
      inputError(path, "unknownField", "declared array path", "unknown field", undefined, operation)
    if (result!.kind === "object" && result!.children) current = result!.children
  }
  return result!
}
