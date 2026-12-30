import type { ClientSession } from "mongodb"
import type { FieldShape } from "../field-model.js"
import type { AtLeastOne, CompareDigits, KeysOfUnion, ValuesAtKey } from "./constraints.js"
import { fieldEntries, resolveFieldPath, type ScalarFieldPath } from "./field-path.js"
import { mapFilter, type Filter } from "./filter.js"
import { mapProjection, type Projection, type ProjectionOptionConstraint } from "./projection.js"
import { validateDriverOptions, type Hint, type HintOptionConstraint } from "./driver-options.js"
import { actualKind, inputError, plainRecord, ownKeys } from "./validation.js"

type OperationOptions<S extends FieldShape, P extends Projection<S> = Projection<S>> = {
  readonly session?: ClientSession
  readonly projection?: P
}
type Sort<S extends FieldShape> = Partial<Record<ScalarFieldPath<S>, 1 | -1>>
type SortKeys<A> = A extends unknown
  ? A extends object
    ? {
        [K in keyof A]-?: Exclude<A[K], undefined> extends never ? never : K
      }[keyof A]
    : never
  : never
export type UnionToIntersection<U> = (U extends unknown ? (value: U) => void : never) extends (
  value: infer I,
) => void
  ? I
  : never
export type LastOfUnion<U> =
  UnionToIntersection<U extends unknown ? () => U : never> extends () => infer Last ? Last : never
type AtMostThirtyTwoSortKeys<Keys, Count extends unknown[] = []> = [Keys] extends [never]
  ? true
  : string extends Keys
    ? false
    : Count["length"] extends 32
      ? false
      : AtMostThirtyTwoSortKeys<Exclude<Keys, LastOfUnion<Keys>>, [...Count, unknown]>
export type SortWidthValid<A> = AtMostThirtyTwoSortKeys<SortKeys<A>>

type FindOneBase<S extends FieldShape, P extends Projection<S>> = {
  readonly session?: ClientSession
  readonly maxTimeMS?: number
  readonly hint?: Hint<S>
  readonly collation?: import("mongodb").CollationOptions
  readonly sort?: Sort<S>
} & (
  | { readonly projection?: never; readonly includeUndeclared?: boolean }
  | { readonly projection?: P; readonly includeUndeclared?: false }
)

export type FindOneOptions<
  S extends FieldShape,
  P extends Projection<S> = Projection<S>,
> = FindOneBase<S, P> &
  (
    | { readonly allowDiskUse?: never }
    | { readonly allowDiskUse: boolean; readonly sort: AtLeastOne<Sort<S>> }
  )

export type FindOptions<
  S extends FieldShape,
  P extends Projection<S> = Projection<S>,
> = FindOneOptions<S, P> & {
  readonly skip?: number
  readonly limit?: number
  readonly batchSize?: number
}
type SortOptionConstraint<Option, S extends FieldShape> = false extends (
  Option extends unknown ? SortValueValid<ValuesAtKey<Option, "sort">, S> : never
)
  ? never
  : unknown
type SortValueValid<SortArg, S extends FieldShape> = [Exclude<SortArg, undefined>] extends [never]
  ? true
  : false extends (
        Exclude<SortArg, undefined> extends infer Alternative
          ? Alternative extends object
            ? {} extends Alternative
              ? false
              : Exclude<keyof Alternative, ScalarFieldPath<S>> extends never
                ? Exclude<Alternative[keyof Alternative], 1 | -1 | undefined> extends never
                  ? SortWidthValid<Alternative>
                  : false
                : false
            : false
          : never
      )
    ? false
    : true
type PageSizeLiteralValid<Value, Minimum extends 0 | 1> = [Exclude<Value, undefined>] extends [
  never,
]
  ? true
  : number extends Exclude<Value, undefined>
    ? true
    : Exclude<Value, undefined> extends number
      ? Extract<
          `${Exclude<Value, undefined>}`,
          `${number}.${number}` | `-${string}` | `${string}e-${string}` | `${string}E-${string}`
        > extends never
        ? Minimum extends 1
          ? 0 extends Exclude<Value, undefined>
            ? false
            : true
          : true
        : false
      : false
type MaxTimeLiteralValid<Value> = [Exclude<Value, undefined>] extends [never]
  ? true
  : number extends Exclude<Value, undefined>
    ? true
    : Exclude<Value, undefined> extends number
      ? `${Exclude<Value, undefined>}` extends `${bigint}`
        ? `${Exclude<Value, undefined>}` extends `-${string}`
          ? false
          : CompareDigits<`${Exclude<Value, undefined>}`, "2147483647"> extends "greater"
            ? false
            : true
        : false
      : false
type PageSizeOptionConstraint<Option> = false extends (
  Option extends unknown
    ? MaxTimeLiteralValid<ValuesAtKey<Option, "maxTimeMS">> extends true
      ? PageSizeLiteralValid<ValuesAtKey<Option, "skip">, 0> extends true
        ? PageSizeLiteralValid<ValuesAtKey<Option, "limit">, 1> extends true
          ? PageSizeLiteralValid<ValuesAtKey<Option, "batchSize">, 0>
          : false
        : false
      : false
    : never
)
  ? never
  : unknown

export type ExactOptions<
  Args,
  Allowed = OperationOptions<FieldShape>,
  S extends FieldShape = FieldShape,
> = Args extends []
  ? []
  : Args extends [infer Option]
    ? [
        Option &
          Allowed &
          Record<Exclude<KeysOfUnion<Option>, keyof Allowed>, never> &
          ProjectionOptionConstraint<Option, S> &
          HintOptionConstraint<Option, S> &
          SortOptionConstraint<Option, S> &
          PageSizeOptionConstraint<Option>,
      ]
    : never

export function validateReadOptions(
  options: FindOptions<FieldShape> | undefined,
  fields: FieldShape,
  operation: "find" | "findOne",
  inheritedIncludeUndeclared = false,
): {
  driverOptions: {
    session?: ClientSession
    projection?: Record<string, 0 | 1>
    sort?: Map<string, 1 | -1>
    skip?: number
    limit?: number
    maxTimeMS?: number
    hint?: string | Record<string, import("mongodb").IndexDirection>
    collation?: import("mongodb").CollationOptions
    batchSize?: number
    allowDiskUse?: boolean
  }
  selectedFields: FieldShape
  includeUndeclared: boolean
} {
  const driver = validateDriverOptions(fields, options, operation, [
    "session",
    "projection",
    "includeUndeclared",
    "sort",
    "maxTimeMS",
    "hint",
    "collation",
    "allowDiskUse",
    ...(operation === "find" ? ["batchSize", "skip", "limit"] : []),
  ])
  const values = options === undefined ? undefined : driver
  if (values === undefined)
    return {
      driverOptions: {},
      selectedFields: fields,
      includeUndeclared: inheritedIncludeUndeclared,
    }
  const session = driver.session as ClientSession | undefined
  const includeUndeclared = Object.hasOwn(values, "includeUndeclared")
    ? values.includeUndeclared
    : Object.hasOwn(values, "projection")
      ? false
      : inheritedIncludeUndeclared
  if (typeof includeUndeclared !== "boolean")
    return inputError(
      "includeUndeclared",
      "invalidOption",
      "boolean",
      actualKind(includeUndeclared),
      undefined,
      operation,
    )
  if (includeUndeclared && Object.hasOwn(values, "projection"))
    inputError(
      "includeUndeclared",
      "invalidOption",
      "false or omitted with a projection",
      "true",
      undefined,
      operation,
    )
  const projection = Object.hasOwn(values, "projection")
    ? mapProjection(fields, values.projection, operation)
    : undefined
  const sort = Object.hasOwn(values, "sort") ? mapSort(fields, values.sort, operation) : undefined
  if (Object.hasOwn(values, "allowDiskUse") && sort === undefined)
    inputError(
      "allowDiskUse",
      "invalidOption",
      "sort when allowDiskUse is supplied",
      "missing sort",
      undefined,
      operation,
    )
  const skip = Object.hasOwn(values, "skip")
    ? validatePageSize(values.skip, "skip", operation, 0)
    : undefined
  const limit = Object.hasOwn(values, "limit")
    ? validatePageSize(values.limit, "limit", operation, 1)
    : undefined
  return {
    driverOptions: {
      ...(session ? { session } : {}),
      ...(projection ? { projection: projection.stored } : {}),
      ...(sort ? { sort } : {}),
      ...(skip === undefined ? {} : { skip }),
      ...(limit === undefined ? {} : { limit }),
      ...(driver.maxTimeMS === undefined ? {} : { maxTimeMS: driver.maxTimeMS as number }),
      ...(driver.hint === undefined
        ? {}
        : { hint: driver.hint as string | Record<string, import("mongodb").IndexDirection> }),
      ...(driver.collation === undefined
        ? {}
        : { collation: driver.collation as import("mongodb").CollationOptions }),
      ...(driver.batchSize === undefined ? {} : { batchSize: driver.batchSize as number }),
      ...(driver.allowDiskUse === undefined
        ? {}
        : { allowDiskUse: driver.allowDiskUse as boolean }),
    },
    selectedFields: projection?.selectedFields ?? fields,
    includeUndeclared,
  }
}

function validatePageSize(
  value: unknown,
  path: "skip" | "limit",
  operation: "find" | "findOne",
  minimum: number,
): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < minimum) {
    return inputError(
      path,
      "invalidPageSize",
      minimum === 0 ? "nonnegative integer" : "positive integer",
      actualKind(value),
      undefined,
      operation,
    )
  }
  return value
}

export function mapSort(
  fields: FieldShape,
  value: unknown,
  operation: "find" | "findOne" | "aggregate",
): Map<string, 1 | -1> {
  if (!plainRecord(value))
    return inputError(
      "sort",
      "invalidSort",
      "plain object",
      actualKind(value),
      undefined,
      operation,
    )
  const keys = ownKeys(value)
  const sortWidth = keys.length
  const mapped = new Map<string, 1 | -1>()
  if (sortWidth === 0)
    inputError(
      "sort",
      "emptySort",
      "one or more scalar field paths",
      "object",
      undefined,
      operation,
    )
  if (sortWidth > 32)
    inputError(
      "sort",
      "invalidSortWidth",
      "1 to 32 sort paths",
      `${sortWidth} paths`,
      undefined,
      operation,
    )
  for (const [path, direction] of fieldEntries(
    value,
    operation,
    "sort",
    undefined,
    fields,
    "invalidSort",
    keys,
  )) {
    const resolved = resolveFieldPath(
      fields,
      path,
      operation,
      `sort.${path}`,
      "string",
      "unsupportedSort",
    )
    if (resolved.field.kind === "object" || resolved.field.kind === "array")
      inputError(
        `sort.${path}`,
        "unsupportedSort",
        "scalar field path",
        resolved.field.kind,
        resolved.storedPath === path ? undefined : resolved.storedPath,
        operation,
      )
    if (direction !== 1 && direction !== -1)
      inputError(
        `sort.${path}`,
        "invalidSortDirection",
        "1 or -1",
        actualKind(direction),
        resolved.storedPath === path ? undefined : resolved.storedPath,
        operation,
      )
    mapped.set(resolved.storedPath, direction as 1 | -1)
  }
  return mapped
}

export function prepareFilteredRead(
  fields: FieldShape,
  filter: Filter<FieldShape>,
  options: import("./driver-options.js").DriverOperationOptions<FieldShape> | undefined,
  operation: "countDocuments" | "distinct",
): {
  mappedFilter: Record<string, unknown>
  driverOptions: Record<string, unknown>
} {
  if (!plainRecord(filter))
    inputError("filter", "invalidFilter", "plain object", actualKind(filter), undefined, operation)
  const driverOptions = validateDriverOptions(fields, options, operation, [
    "session",
    "maxTimeMS",
    "hint",
    "collation",
    ...(operation === "countDocuments" ? ["allowDiskUse"] : []),
  ])
  const mappedFilter = mapFilter(fields, filter, operation, false)
  return { mappedFilter, driverOptions }
}
