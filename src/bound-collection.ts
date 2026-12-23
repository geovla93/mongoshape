import {
  Binary,
  ClientSession,
  Decimal128,
  Long,
  ObjectId,
  UUID,
  type Collection as DriverCollection,
  type FindCursor,
} from "mongodb"
import {
  matchesField,
  type DocumentOf,
  type FieldShape,
  type FieldValueOf,
  type InsertDocument,
} from "./field-model.js"

type ScalarValue<F> = FieldValueOf<F> | (F extends { readonly isNullable: true } ? null : never)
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
type AtLeastOne<T, Keys extends keyof T = keyof T> = Keys extends keyof T
  ? Required<Pick<T, Keys>> & Partial<Omit<T, Keys>>
  : never
type ScalarFilterValue<F> = ScalarValue<F> | (ScalarOperators<F> & AtLeastOne<ScalarOperators<F>>)
type NullableOperators<F> = F extends { readonly isNullable: true }
  ? {
      readonly $isNull?: true
      readonly $eq?: null
      readonly $ne?: null
    }
  : unknown
type ObjectFilterValue<F> =
  | ({
      readonly $exists?: boolean
      readonly $hasValue?: true
    } & NullableOperators<F> &
      AtLeastOne<
        {
          readonly $exists?: boolean
          readonly $hasValue?: true
        } & NullableOperators<F>
      >)
  | (F extends { readonly isNullable: true } ? null : never)
type ElementValue<E> = E extends { readonly kind: "object" | "array" }
  ? never
  : FieldValueOf<E> | (E extends { readonly isNullable: true } ? null : never)
type ArrayFilterValue<F> = {
  readonly $exists?: boolean
  readonly $contains?: F extends { readonly element?: infer E } ? ElementValue<E> : never
} & (F extends { readonly isNullable: true } ? { readonly $isNull?: true } : unknown) &
  AtLeastOne<
    {
      readonly $exists?: boolean
      readonly $contains?: F extends { readonly element?: infer E } ? ElementValue<E> : never
    } & (F extends { readonly isNullable: true } ? { readonly $isNull?: true } : unknown)
  >
type FieldFilterValue<F> = F extends { readonly kind: "object" }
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
type Filter<S extends FieldShape> = FieldPathFilters<S> & {
  readonly $and?: readonly [Filter<S>, ...Filter<S>[]]
  readonly $or?: readonly [Filter<S>, ...Filter<S>[]]
}
type OperationOptions = { readonly session?: ClientSession }
type KeysOfUnion<T> = T extends unknown ? keyof T : never
type Exact<T, Allowed> = T &
  Record<Exclude<KeysOfUnion<T>, keyof Allowed>, never> &
  (NonNullable<T> extends Record<string, unknown>
    ? {
        [K in keyof T & keyof Allowed]?: NonNullable<T[K]> extends readonly (infer Item)[]
          ? NonNullable<Allowed[K]> extends readonly (infer AllowedItem)[]
            ? | (
                  | Exact<Exclude<Item, null | undefined>, Exclude<AllowedItem, null | undefined>>
                  | Extract<Item, null | undefined>
                )[]
              | Extract<T[K], null | undefined>
            : T[K]
          : NonNullable<T[K]> extends Record<string, unknown>
            ? NonNullable<Allowed[K]> extends Record<string, unknown>
              ? Exact<NonNullable<T[K]>, NonNullable<Allowed[K]>> | Extract<T[K], null | undefined>
              : T[K]
            : T[K]
      }
    : unknown)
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
            Record<Exclude<KeysOfUnion<T>, keyof Extract<Allowed, Record<string, unknown>>>, never>
      : T
type ValuesAtKey<T, K extends PropertyKey> = T extends unknown
  ? K extends keyof T
    ? T[K]
    : never
  : never
type ExactFilter<T, Allowed> = T &
  Record<Exclude<KeysOfUnion<T>, keyof Allowed>, never> &
  ([T] extends [Record<string, unknown>]
    ? {
        [K in KeysOfUnion<T> & keyof Allowed]?: K extends "$and" | "$or"
          ? ExactFilterValue<ValuesAtKey<T, K>, Allowed[K], true>
          : ExactFilterValue<ValuesAtKey<T, K>, Allowed[K]>
      }
    : unknown)
type ExactOptions<Args extends [] | [OperationOptions]> = Args extends []
  ? []
  : Args extends [infer Option]
    ? [
        Option &
          OperationOptions &
          Record<Exclude<KeysOfUnion<Option>, keyof OperationOptions>, never>,
      ]
    : never
export interface FindQuery<S extends FieldShape> extends AsyncIterable<DocumentOf<S>> {
  toArray(): Promise<DocumentOf<S>[]>
}
export type Bound<S extends FieldShape> = {
  insertOne<const I extends InsertDocument<S>, const Args extends [] | [OperationOptions] = []>(
    input: Exact<I, InsertDocument<S>>,
    ...options: Args & NoInfer<ExactOptions<Args>>
  ): Promise<ObjectId>
  findOne<const F extends Filter<S>, const Args extends [] | [OperationOptions] = []>(
    filter: F & NoInfer<ExactFilter<F, Filter<S>>>,
    ...options: Args & NoInfer<ExactOptions<Args>>
  ): Promise<DocumentOf<S> | null>
  find(): FindQuery<S>
  find<const F extends Filter<S>, const Args extends [] | [OperationOptions] = []>(
    filter: F & NoInfer<ExactFilter<F, Filter<S>>>,
    ...options: Args & NoInfer<ExactOptions<Args>>
  ): FindQuery<S>
}
export class MongoShapeValidationError extends Error {
  declare readonly storedPath?: string
  declare readonly rowIndex?: number

  constructor(details: {
    operation: string
    phase: "input" | "default" | "result"
    path: string
    reason: string
    expected: string
    actual: string
    storedPath?: string
  }) {
    super(
      `${details.operation} ${details.phase} validation failed at ${details.path}: expected ${details.expected}, got ${details.actual}`,
    )
    this.operation = details.operation
    this.phase = details.phase
    this.path = details.path
    this.reason = details.reason
    this.expected = details.expected
    this.actual = details.actual
    this.name = "MongoShapeValidationError"
    if (details.storedPath !== undefined && details.storedPath !== details.path)
      this.storedPath = details.storedPath
  }
  readonly operation: string
  readonly phase: "input" | "default" | "result"
  readonly path: string
  readonly reason: string
  readonly expected: string
  readonly actual: string
}

const actualKind = (value: unknown): string => {
  if (value === null) return "null"
  if (Array.isArray(value)) return "array"
  if (value instanceof ObjectId) return "ObjectId"
  if (value instanceof Decimal128) return "Decimal128"
  if (value instanceof UUID) return "UUID"
  if (value instanceof Binary) return "Binary"
  if (value instanceof Long) return "Long"
  return typeof value
}
const joinPath = (prefix: string, key: string): string => (prefix ? `${prefix}.${key}` : key)
const typeMismatch = (
  operation: string,
  phase: "input" | "default" | "result",
  path: string,
  storedPath: string,
  expected: string,
  actual: string,
): MongoShapeValidationError =>
  new MongoShapeValidationError({
    operation,
    phase,
    path,
    reason: "typeMismatch",
    expected,
    actual,
    storedPath,
  })
const inputError = (
  path: string,
  reason: string,
  expected: string,
  actual: string,
  storedPath?: string,
  operation = "findOne",
): never => {
  throw new MongoShapeValidationError({
    operation,
    phase: "input",
    path,
    reason,
    expected,
    actual,
    ...(storedPath === undefined ? {} : { storedPath }),
  })
}
const plainRecord = (value: unknown): value is Record<string, unknown> => {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false
  const prototype = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}
const ownKeys = (value: object): (string | symbol)[] => Reflect.ownKeys(value)
function arrayItems(
  value: unknown[],
  operation: string,
  phase: "input" | "default" | "result",
  path: string,
  storedPath: string,
): unknown[] {
  const keys = ownKeys(value)
  const hasExtraKey = keys.some(
    (key) =>
      typeof key !== "string" ||
      (key !== "length" && (!/^(0|[1-9]\d*)$/.test(key) || Number(key) >= value.length)),
  )
  if (hasExtraKey) {
    throw new MongoShapeValidationError({
      operation,
      phase,
      path,
      ...(storedPath === path ? {} : { storedPath }),
      reason: "invalidArray",
      expected: "dense array without extra properties",
      actual: "array",
    })
  }
  const items: unknown[] = []
  for (let index = 0; index < value.length; index++) {
    if (!Object.hasOwn(value, index)) {
      throw new MongoShapeValidationError({
        operation,
        phase,
        path: `${path}.${index}`,
        storedPath: `${storedPath}.${index}`,
        reason: "sparseArray",
        expected: "array element",
        actual: "missing",
      })
    }
    const descriptor = Object.getOwnPropertyDescriptor(value, String(index))
    if (!descriptor || !("value" in descriptor)) {
      throw new MongoShapeValidationError({
        operation,
        phase,
        path: `${path}.${index}`,
        storedPath: `${storedPath}.${index}`,
        reason: "invalidArrayElement",
        expected: "data property",
        actual: "accessor",
      })
    }
    items.push(descriptor.value)
  }
  return items
}
const ownDataSnapshot = (
  value: Record<string, unknown>,
  operation: string,
  label: string,
  phase: "input" | "default" = "input",
  storedPath?: string,
  fields?: FieldShape,
): Record<string, unknown> => {
  const snapshot: Record<string, unknown> = Object.create(null) as Record<string, unknown>
  for (const key of ownKeys(value)) {
    if (typeof key !== "string") {
      throw new MongoShapeValidationError({
        operation,
        phase,
        path: label,
        reason: "unsupportedKey",
        expected: "string keys",
        actual: "symbol",
        ...(storedPath ? { storedPath } : {}),
      })
    }
    const descriptor = Object.getOwnPropertyDescriptor(value, key)
    if (!descriptor || !("value" in descriptor)) {
      const path = label === "input" ? key : `${label}.${key}`
      const mapped = fields?.[key]?.storedName ?? key
      const fullStored = storedPath ? `${storedPath}.${mapped}` : mapped
      throw new MongoShapeValidationError({
        operation,
        phase,
        path,
        reason: "invalidInput",
        expected: "data property",
        actual: "accessor",
        ...(fullStored === path ? {} : { storedPath: fullStored }),
      })
    }
    snapshot[key] = descriptor.value
  }
  return snapshot
}
function validateOptions(
  options: OperationOptions | undefined,
  operation: string,
): ClientSession | undefined {
  if (options === undefined) return undefined
  if (!plainRecord(options)) {
    inputError(
      "options",
      "invalidOptions",
      "plain object",
      actualKind(options),
      undefined,
      operation,
    )
  }
  const values = ownDataSnapshot(options, operation, "options")
  for (const key of Object.keys(values)) {
    if (key !== "session") {
      inputError(key, "unsupportedOption", "session", actualKind(values[key]), undefined, operation)
    }
  }
  if (Object.hasOwn(values, "session") && !(values.session instanceof ClientSession)) {
    inputError(
      "session",
      "invalidOption",
      "ClientSession",
      actualKind(values.session),
      undefined,
      operation,
    )
  }
  return values.session as ClientSession | undefined
}
function validateStoredDocument<S extends FieldShape>(
  fields: S,
  raw: Record<string, unknown>,
  operation: string,
  phase: "input" | "result",
  prefix = "",
  storedPrefix = "",
): DocumentOf<S> {
  const outputEntries: [string, unknown][] = []
  for (const [key, field] of Object.entries(fields)) {
    const stored = field.storedName ?? key
    const path = joinPath(prefix, key)
    const fullStored = joinPath(storedPrefix, stored)
    if (!Object.hasOwn(raw, stored)) {
      if (field.isOptional) continue
      throw new MongoShapeValidationError({
        operation,
        phase,
        path,
        reason: "missingField",
        expected: field.kind,
        actual: "missing",
        ...(fullStored === path ? {} : { storedPath: fullStored }),
      })
    }
    const value: unknown = raw[stored]
    if (value === null && field.isNullable) {
      outputEntries.push([key, null])
      continue
    }
    const checked = validateFieldValue(field, value, path, fullStored, operation, phase)
    outputEntries.push([key, checked])
  }
  return Object.fromEntries(outputEntries) as DocumentOf<S>
}
function validateFieldValue(
  field: FieldShape[string],
  value: unknown,
  key: string,
  stored: string,
  operation: string,
  phase: "input" | "result",
): unknown {
  if (field.kind === "array" && field.element) {
    if (!Array.isArray(value))
      throw typeMismatch(operation, phase, key, stored, "array", actualKind(value))
    const element = field.element
    return arrayItems(value, operation, phase, key, stored).map((item, index) => {
      const itemPath = `${key}.${index}`
      const itemStored = `${stored}.${index}`
      if (item === null && element.isNullable) return null
      return validateFieldValue(element, item, itemPath, itemStored, operation, phase)
    })
  }
  if (field.kind === "object" && field.children) {
    if (!plainRecord(value))
      throw typeMismatch(operation, phase, key, stored, "object", actualKind(value))
    return validateStoredDocument(field.children, value, operation, phase, key, stored)
  }
  if (!matchesField(field.kind, value, field.choices)) {
    throw typeMismatch(operation, phase, key, stored, field.kind, actualKind(value))
  }
  return value
}

function preflightValue(
  field: FieldShape[string],
  value: unknown,
  path: string,
  stored: string,
  operation: string,
  phase: "input" | "default",
): unknown {
  if (value === null && field.isNullable) return null
  if (field.kind === "object" && field.children) {
    if (!plainRecord(value))
      throw typeMismatch(operation, phase, path, stored, "object", actualKind(value))
    return preflightDocument(field.children, value, operation, phase, path, stored)
  }
  if (field.kind === "array" && field.element) {
    if (!Array.isArray(value))
      throw typeMismatch(operation, phase, path, stored, "array", actualKind(value))
    const element = field.element
    return arrayItems(value, operation, phase, path, stored).map((item, index) =>
      preflightValue(element, item, `${path}.${index}`, `${stored}.${index}`, operation, phase),
    )
  }
  if (!matchesField(field.kind, value, field.choices))
    throw typeMismatch(operation, phase, path, stored, field.kind, actualKind(value))
  return phase === "default" ? cloneScalarValue(field, value) : value
}

function preflightDocument(
  fields: FieldShape,
  input: Record<string, unknown>,
  operation: string,
  phase: "input" | "default",
  pathPrefix = "",
  storedPrefix = "",
): Record<string, unknown> {
  const fullPath = pathPrefix || "input"
  const fullStoredPrefix = storedPrefix || undefined
  const snapshot = ownDataSnapshot(input, operation, fullPath, phase, fullStoredPrefix, fields)
  for (const key of Object.keys(snapshot)) {
    if (!Object.hasOwn(fields, key)) {
      const path = joinPath(pathPrefix, key)
      throw new MongoShapeValidationError({
        operation,
        phase,
        path,
        reason: "unknownField",
        expected: "declared field",
        actual: actualKind(snapshot[key]),
      })
    }
  }
  const copy: Record<string, unknown> = Object.create(null) as Record<string, unknown>
  for (const [key, field] of Object.entries(fields)) {
    const path = joinPath(pathPrefix, key)
    const stored = field.storedName ?? key
    const storedPath = joinPath(storedPrefix, stored)
    if (!Object.hasOwn(snapshot, key)) {
      if (
        field.hasDefault ||
        field.isOptional ||
        field.isNullable ||
        (!pathPrefix && (field.storedName ?? key) === "_id")
      )
        continue
      throw new MongoShapeValidationError({
        operation,
        phase,
        path,
        reason: "missingField",
        expected: field.kind,
        actual: "missing",
        ...(storedPath === path ? {} : { storedPath }),
      })
    }
    const value = snapshot[key]
    copy[key] = preflightValue(field, value, path, storedPath, operation, phase)
  }
  return copy
}

function cloneScalarValue(field: FieldShape[string], value: unknown): unknown {
  if (value === null || typeof value !== "object") return value
  if (field.kind === "date" && value instanceof Date) return new Date(value.getTime())
  if (field.kind === "objectId" && value instanceof ObjectId)
    return new ObjectId(Buffer.from(value.id))
  if (field.kind === "decimal128" && value instanceof Decimal128)
    return new Decimal128(Buffer.from(value.bytes))
  if (field.kind === "binary" && value instanceof Binary)
    return new Binary(Buffer.from(value.buffer.subarray(0, value.position)), value.sub_type)
  if (field.kind === "uuid" && value instanceof UUID) return new UUID(Buffer.from(value.id))
  return value
}

function prepareDocument(
  fields: FieldShape,
  input: Record<string, unknown>,
  operation: string,
  pathPrefix = "",
  storedPrefix = "",
): Record<string, unknown> {
  const output: Record<string, unknown> = Object.create(null) as Record<string, unknown>
  for (const [key, field] of Object.entries(fields)) {
    const path = joinPath(pathPrefix, key)
    const stored = field.storedName ?? key
    const storedPath = joinPath(storedPrefix, stored)
    if (!Object.hasOwn(input, key)) {
      if (field.hasDefault) {
        let raw = field.defaultValue
        if (typeof raw === "function") {
          if (raw.constructor?.name === "AsyncFunction") {
            throw new MongoShapeValidationError({
              operation,
              phase: "default",
              path,
              reason: "invalidDefault",
              expected: "synchronous default",
              actual: "async factory",
              ...(storedPath === path ? {} : { storedPath }),
            })
          }
          if (raw.length !== 0) {
            throw new MongoShapeValidationError({
              operation,
              phase: "default",
              path,
              reason: "invalidDefault",
              expected: "zero-argument synchronous factory",
              actual: "factory with required arguments",
              ...(storedPath === path ? {} : { storedPath }),
            })
          }
          raw = (raw as () => unknown)()
          if (raw instanceof Promise) {
            void raw.catch(() => {})
            throw new MongoShapeValidationError({
              operation,
              phase: "default",
              path,
              reason: "invalidDefault",
              expected: "synchronous default",
              actual: "promise",
              ...(storedPath === path ? {} : { storedPath }),
            })
          }
        }
        const checked = preflightDocument(
          { [key]: field } as FieldShape,
          { [key]: raw },
          operation,
          "default",
          pathPrefix,
          storedPrefix,
        )
        const preparedValue = checked[key]
        output[stored] = prepareFieldValue(field, preparedValue, operation, path, storedPath)
      } else if ((!pathPrefix && stored === "_id") || field.isOptional) continue
      else if (field.isNullable) output[stored] = null
      continue
    }
    const value = input[key]
    output[stored] = prepareFieldValue(field, value, operation, path, storedPath)
  }
  return output
}

function prepareFieldValue(
  field: FieldShape[string],
  value: unknown,
  operation: string,
  path: string,
  stored: string,
): unknown {
  if (value === null) return null
  if (field.kind === "object" && field.children && plainRecord(value))
    return prepareDocument(field.children, value, operation, path, stored)
  if (field.kind === "array" && field.element && Array.isArray(value)) {
    const element = field.element
    return value.map((item, index) =>
      prepareFieldValue(element, item, operation, `${path}.${index}`, `${stored}.${index}`),
    )
  }
  return value
}

const bsonReadOptions = {
  useBigInt64: false,
  promoteLongs: true,
  promoteValues: true,
  promoteBuffers: false,
  raw: false,
} as const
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

function* filterEntries(
  value: Record<string, unknown>,
  operation: "find" | "findOne",
  path: string,
  storedPath?: string,
  fields?: FieldShape,
): IterableIterator<[string, unknown]> {
  for (const key of ownKeys(value)) {
    if (typeof key !== "string") {
      inputError(path || "filter", "unsupportedKey", "string keys", "symbol", storedPath, operation)
      continue
    }
    const descriptor = Object.getOwnPropertyDescriptor(value, key)
    if (!descriptor || !("value" in descriptor)) {
      const field = fields && Object.hasOwn(fields, key) ? fields[key] : undefined
      const mapped = field ? (field.storedName ?? key) : key
      const appPath = path ? joinPath(path, key) : key
      const fullStored = storedPath ? joinPath(storedPath, mapped) : mapped
      inputError(
        appPath,
        "invalidFilter",
        "data property",
        "accessor",
        fields && !field ? undefined : fullStored === appPath ? undefined : fullStored,
        operation,
      )
      continue
    }
    yield [key, descriptor.value]
  }
}

function resolveFilterPath(
  fields: FieldShape,
  schemaPath: string,
  operation: "find" | "findOne",
  errorPath: string,
  actual: string,
): { field: FieldShape[string]; storedPath: string } {
  const parts = schemaPath.split(".")
  let current = fields
  let storedPath = ""
  for (let index = 0; index < parts.length; index++) {
    const part = parts[index]!
    const field = Object.hasOwn(current, part) ? current[part] : undefined
    if (!field)
      return inputError(
        errorPath,
        "unknownField",
        "declared field path",
        actual,
        undefined,
        operation,
      )
    storedPath = joinPath(storedPath, field.storedName ?? part)
    if (index < parts.length - 1) {
      if (field.kind === "array")
        inputError(
          errorPath,
          "unsupportedFilter",
          "path that does not cross an array",
          "array path",
          storedPath,
          operation,
        )
      if (field.kind !== "object" || !field.children)
        return inputError(
          errorPath,
          "unknownField",
          "declared field path",
          actual,
          undefined,
          operation,
        )
      current = field.children
    }
  }
  return { field: current[parts.at(-1)!]!, storedPath }
}

function mapFilter(
  fields: FieldShape,
  filter: Record<string, unknown>,
  operation: "find" | "findOne",
  cloneScalars: boolean,
  prefix = "",
  storedPrefix = "",
): Record<string, unknown> {
  const mappedEntries: [string, unknown][] = []
  const expressions: Record<string, unknown>[] = []
  for (const [key, candidate] of filterEntries(
    filter,
    operation,
    prefix,
    storedPrefix || undefined,
    fields,
  )) {
    const path = joinPath(prefix, key)
    const storedPath = joinPath(storedPrefix, key)
    if (key === "$and" || key === "$or") {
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
    const resolved = resolveFilterPath(fields, key, operation, path, actualKind(candidate))
    const { field } = resolved
    const stored = resolved.storedPath
    const fullStored = joinPath(storedPrefix, stored)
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
    for (const [operator, value] of filterEntries(candidate, operation, path, fullStored)) {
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
        operators.push(["$exists", true], ["$ne", null])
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
        hasSpecialCondition = true
        continue
      }
      if (field.kind === "object" || field.kind === "array") {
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

export function createBoundCollection<S extends FieldShape>(
  fields: S,
  native: Pick<DriverCollection, "find" | "findOne" | "insertOne" | "writeConcern">,
): Bound<S> {
  return {
    async insertOne(input: InsertDocument<S>, options?: OperationOptions): Promise<ObjectId> {
      if (arguments.length > 2) {
        inputError(
          "arguments",
          "unsupportedArguments",
          "input and options",
          actualKind(arguments[2]),
          undefined,
          "insertOne",
        )
      }
      if (!plainRecord(input))
        inputError(
          "input",
          "invalidInput",
          "plain object",
          actualKind(input),
          undefined,
          "insertOne",
        )
      const concern = native.writeConcern
      const session = validateOptions(options, "insertOne")
      if (concern?.w === 0 && !session?.inTransaction()) {
        inputError(
          "writeConcern",
          "unacknowledgedWrite",
          "acknowledged write concern",
          "unacknowledged",
          undefined,
          "insertOne",
        )
      }
      const supplied = preflightDocument(
        fields,
        input as Record<string, unknown>,
        "insertOne",
        "input",
      )
      const prepared = prepareDocument(fields, supplied, "insertOne")
      const idField = Object.entries(fields).find(
        ([key, field]) => (field.storedName ?? key) === "_id",
      )
      if (!idField) throw new TypeError("Collection definition has no root ID")
      const rootKey = idField[0]
      const rootId = Object.hasOwn(supplied, rootKey)
        ? (supplied[rootKey] as ObjectId)
        : new ObjectId()
      prepared._id = rootId
      const document = prepared
      validateStoredDocument(fields, document, "insertOne", "input")
      const result = session
        ? await native.insertOne(document, { session })
        : await native.insertOne(document)
      if (!result.acknowledged) {
        throw new MongoShapeValidationError({
          operation: "insertOne",
          phase: "result",
          path: "result",
          reason: "unacknowledged",
          expected: "acknowledged write",
          actual: "unacknowledged",
        })
      }
      return rootId
    },
    async findOne(filter: Filter<S>, options?: OperationOptions): Promise<DocumentOf<S> | null> {
      if (arguments.length > 2)
        inputError(
          "arguments",
          "unsupportedArguments",
          "filter and options",
          actualKind(arguments[2]),
        )
      if (!plainRecord(filter))
        inputError("filter", "invalidFilter", "plain object", actualKind(filter))
      const session = validateOptions(options, "findOne")
      const mappedFilter = mapFilter(fields, filter, "findOne", false)
      const raw = await native.findOne(mappedFilter, {
        ...(session ? { session } : {}),
        ...bsonReadOptions,
      })
      if (raw === null) return null
      return validateStoredDocument(fields, raw, "findOne", "result")
    },
    find(filter?: Filter<S>, options?: OperationOptions): FindQuery<S> {
      if (arguments.length > 2) {
        inputError(
          "arguments",
          "unsupportedArguments",
          "filter and options",
          actualKind(arguments[2]),
          undefined,
          "find",
        )
      }
      const providedFilter: unknown = arguments.length === 0 ? {} : filter
      if (!plainRecord(providedFilter))
        return inputError(
          "filter",
          "invalidFilter",
          "plain object",
          actualKind(providedFilter),
          undefined,
          "find",
        )
      const session = validateOptions(options, "find")
      const mappedFilter = mapFilter(fields, providedFilter, "find", true)
      const makeCursor = (): FindCursor =>
        native.find(mappedFilter, { ...(session ? { session } : {}), ...bsonReadOptions })

      const validatedRows = async function* (): AsyncIterableIterator<DocumentOf<S>> {
        const cursor = makeCursor()
        let rowIndex = 0
        let failed = false
        try {
          while (true) {
            const raw = await cursor.next()
            if (raw === null) return
            let row: DocumentOf<S>
            try {
              row = validateStoredDocument(fields, raw, "find", "result")
            } catch (error) {
              if (error instanceof MongoShapeValidationError && error.phase === "result") {
                Object.assign(error, { rowIndex })
              }
              throw error
            }
            rowIndex++
            yield row
          }
        } catch (error) {
          failed = true
          throw error
        } finally {
          try {
            await cursor.close()
          } catch (closeError) {
            // oxlint-disable-next-line no-unsafe-finally -- Surface close errors only when there is no earlier error.
            if (!failed) throw closeError
          }
        }
      }

      return {
        async toArray(): Promise<DocumentOf<S>[]> {
          const rows: DocumentOf<S>[] = []
          for await (const row of validatedRows()) rows.push(row)
          return rows
        },
        [Symbol.asyncIterator]: validatedRows,
      }
    },
  }
}
