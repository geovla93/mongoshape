import {
  Binary,
  ClientSession,
  Decimal128,
  Long,
  ObjectId,
  UUID,
  type Collection as DriverCollection,
} from "mongodb"
import {
  matchesField,
  type DocumentOf,
  type FieldShape,
  type FieldValueOf,
  type InsertDocument,
} from "./field-model.js"

type Filter<S extends FieldShape> = {
  readonly [K in keyof S as S[K] extends { readonly kind: "object" } ? never : K]?: FieldValueOf<S[K]>
}
type OperationOptions = { readonly session?: ClientSession }
type KeysOfUnion<T> = T extends unknown ? keyof T : never
type Exact<T, Allowed> = T &
  Record<Exclude<KeysOfUnion<T>, keyof Allowed>, never> &
  (NonNullable<T> extends Record<string, unknown>
    ? { [K in keyof T & keyof Allowed]?: NonNullable<T[K]> extends Record<string, unknown>
        ? NonNullable<Allowed[K]> extends Record<string, unknown>
          ? Exact<NonNullable<T[K]>, NonNullable<Allowed[K]>> | Extract<T[K], null | undefined>
          : T[K]
        : T[K] }
    : unknown)
type ExactOptions<Args extends [] | [OperationOptions]> = Args extends []
  ? []
  : Args extends [infer Option]
    ? [Option & OperationOptions & Record<Exclude<KeysOfUnion<Option>, keyof OperationOptions>, never>]
    : never
export type Bound<S extends FieldShape> = {
  insertOne<const I extends InsertDocument<S>, const Args extends [] | [OperationOptions] = []>(
    input: Exact<I, InsertDocument<S>>,
    ...options: Args & NoInfer<ExactOptions<Args>>
  ): Promise<ObjectId>
  findOne<const F extends Filter<S>, const Args extends [] | [OperationOptions] = []>(
    filter: Exact<F, Filter<S>>,
    ...options: Args & NoInfer<ExactOptions<Args>>
  ): Promise<DocumentOf<S> | null>
}
export class MongoShapeValidationError extends Error {
  declare readonly storedPath?: string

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
    if (details.storedPath !== undefined) this.storedPath = details.storedPath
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
const ownDataSnapshot = (
  value: Record<string, unknown>,
  operation: string,
  label: string,
): Record<string, unknown> => {
  const snapshot: Record<string, unknown> = Object.create(null) as Record<string, unknown>
  for (const key of ownKeys(value)) {
    if (typeof key !== "string") {
      return inputError(label, "unsupportedKey", "string keys", "symbol", undefined, operation)
    }
    const descriptor = Object.getOwnPropertyDescriptor(value, key)
    if (!descriptor || !("value" in descriptor)) {
      return inputError(key, "invalidInput", "data property", "accessor", undefined, operation)
    }
    snapshot[key] = descriptor.value
  }
  return snapshot
}
function validateOptions(options: OperationOptions | undefined, operation: string): ClientSession | undefined {
  if (options === undefined) return undefined
  if (!plainRecord(options)) {
    inputError("options", "invalidOptions", "plain object", actualKind(options), undefined, operation)
  }
  const values = ownDataSnapshot(options, operation, "options")
  for (const key of Object.keys(values)) {
    if (key !== "session") {
      inputError(key, "unsupportedOption", "session", actualKind(values[key]), undefined, operation)
    }
  }
  if (Object.hasOwn(values, "session") && !(values.session instanceof ClientSession)) {
    inputError("session", "invalidOption", "ClientSession", actualKind(values.session), undefined, operation)
  }
  return values.session as ClientSession | undefined
}
function validateStoredDocument<S extends FieldShape>(
  fields: S,
  raw: Record<string, unknown>,
  operation: string,
  phase: "input" | "default" | "result",
  prefix = "",
  storedPrefix = "",
): DocumentOf<S> {
  const outputEntries: [string, unknown][] = []
  if (phase !== "result") {
    for (const key of Object.keys(raw)) {
      if (!Object.hasOwn(fields, key)) {
        const path = prefix ? `${prefix}.${key}` : key
        inputError(path, "unknownField", "declared field", actualKind(raw[key]), undefined, operation)
      }
    }
  }
  for (const [key, field] of Object.entries(fields)) {
    const stored = field.storedName ?? key
    const path = prefix ? `${prefix}.${key}` : key
    const fullStored = storedPrefix ? `${storedPrefix}.${stored}` : stored
    const sourceKey = phase === "result" ? stored : key
    if (!Object.hasOwn(raw, sourceKey)) {
      if (phase !== "result" && field.hasDefault) {
        const def = typeof field.defaultValue === "function" ? (field.defaultValue as () => unknown)() : field.defaultValue
        const value = validateFieldValue(field, def, path, fullStored, operation, "default")
        outputEntries.push([stored, value])
        continue
      }
      if (phase !== "result" && field.isNullable) {
        outputEntries.push([stored, null])
        continue
      }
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
    const value: unknown = raw[sourceKey]
    if (value === null && field.isNullable) {
      outputEntries.push([phase === "result" ? key : stored, null])
      continue
    }
    const checked = validateFieldValue(field, value, path, fullStored, operation, phase)
    outputEntries.push([phase === "result" ? key : stored, checked])
  }
  return Object.fromEntries(outputEntries) as DocumentOf<S>
}
function validateFieldValue(field: FieldShape[string], value: unknown, key: string, stored: string, operation: string, phase: "input" | "result" | "default"): unknown {
  if (value === null && field.isNullable) return null
  if (field.kind === "object" && field.children) {
    if (!plainRecord(value)) throw new MongoShapeValidationError({ operation, phase, path: key, reason: "typeMismatch", expected: "object", actual: actualKind(value), ...(stored === key ? {} : { storedPath: stored }) })
    return validateStoredDocument(field.children, value, operation, phase, key, stored)
  }
  if (!matchesField(field.kind, value, field.choices)) {
    throw new MongoShapeValidationError({
      operation,
      phase,
      path: key,
      reason: "typeMismatch",
      expected: field.kind,
      actual: actualKind(value),
      ...(stored === key ? {} : { storedPath: stored }),
    })
  }
  return value
}

function preflightDocument(
  fields: FieldShape,
  input: Record<string, unknown>,
  operation: string,
  phase: "input" | "default",
  pathPrefix = "",
  storedPrefix = "",
): Record<string, unknown> {
  let snapshot: Record<string, unknown>
  try {
    snapshot = ownDataSnapshot(input, operation, pathPrefix || "input")
  } catch (error) {
    if (phase !== "default" || !(error instanceof MongoShapeValidationError)) throw error
    throw new MongoShapeValidationError({
      operation,
      phase: "default",
      path: pathPrefix ? `${pathPrefix}.${error.path}` : error.path,
      reason: error.reason,
      expected: error.expected,
      actual: error.actual,
      ...(error.storedPath === undefined ? {} : { storedPath: error.storedPath }),
    })
  }
  for (const key of Object.keys(snapshot)) {
    if (!Object.hasOwn(fields, key)) {
      const path = pathPrefix ? `${pathPrefix}.${key}` : key
      throw new MongoShapeValidationError({ operation, phase, path, reason: "unknownField", expected: "declared field", actual: actualKind(snapshot[key]) })
    }
  }
  const copy: Record<string, unknown> = Object.create(null) as Record<string, unknown>
  for (const [key, field] of Object.entries(fields)) {
    const path = pathPrefix ? `${pathPrefix}.${key}` : key
    const stored = field.storedName ?? key
    const storedPath = storedPrefix ? `${storedPrefix}.${stored}` : stored
    if (!Object.hasOwn(snapshot, key)) {
      if (field.hasDefault || field.isOptional || field.isNullable || (!pathPrefix && (field.storedName ?? key) === "_id")) continue
      throw new MongoShapeValidationError({ operation, phase, path, reason: "missingField", expected: field.kind, actual: "missing", ...(storedPath === path ? {} : { storedPath }) })
    }
    const value = snapshot[key]
    if (value === null && field.isNullable) {
      copy[key] = null
      continue
    }
    if (field.kind === "object" && field.children) {
      if (!plainRecord(value)) throw new MongoShapeValidationError({ operation, phase, path, reason: "typeMismatch", expected: "object", actual: actualKind(value), ...(field.storedName === undefined ? {} : { storedPath: field.storedName }) })
      copy[key] = preflightDocument(field.children, value, operation, phase, path, storedPath)
      continue
    }
    if (!matchesField(field.kind, value, field.choices)) {
      throw new MongoShapeValidationError({ operation, phase, path, reason: "typeMismatch", expected: field.kind, actual: actualKind(value), ...(storedPath === path ? {} : { storedPath }) })
    }
    copy[key] = value
  }
  return copy
}

function cloneDefault(field: FieldShape[string], value: unknown): unknown {
  if (value === null || typeof value !== "object") return value
  if (field.kind === "date" && value instanceof Date) return new Date(value.getTime())
  if (field.kind === "objectId" && value instanceof ObjectId) return new ObjectId(value)
  if (field.kind === "decimal128" && value instanceof Decimal128) return Decimal128.fromString(value.toString())
  if (field.kind === "binary" && value instanceof Binary) return new Binary(Buffer.from(value.buffer), value.sub_type)
  if (field.kind === "uuid" && value instanceof UUID) return new UUID(value)
  if (field.kind === "object" && field.children && plainRecord(value)) {
    const copy: Record<string, unknown> = Object.create(null) as Record<string, unknown>
    for (const [key, childValue] of Object.entries(value)) {
      const child = field.children[key]
      copy[key] = child ? cloneDefault(child, childValue) : childValue
    }
    return copy
  }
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
    const path = pathPrefix ? `${pathPrefix}.${key}` : key
    const stored = field.storedName ?? key
    const storedPath = storedPrefix ? `${storedPrefix}.${stored}` : stored
    if (!Object.hasOwn(input, key)) {
      if (field.hasDefault) {
        let raw = field.defaultValue
        if (typeof raw === "function") {
          if (raw.length !== 0) {
            throw new MongoShapeValidationError({ operation, phase: "default", path, reason: "invalidDefault", expected: "zero-argument synchronous factory", actual: "factory with required arguments" })
          }
          raw = (raw as () => unknown)()
          if (raw !== null && typeof raw === "object" && typeof (raw as { then?: unknown }).then === "function") {
            throw new MongoShapeValidationError({ operation, phase: "default", path, reason: "invalidDefault", expected: "synchronous default", actual: "promise" })
          }
        }
        const value = cloneDefault(field, raw)
        const checked = preflightDocument({ [key]: field } as FieldShape, { [key]: value }, operation, "default", pathPrefix, storedPrefix)
        const preparedValue = checked[key]
        output[stored] = field.kind === "object" && field.children && plainRecord(preparedValue)
          ? prepareDocument(field.children, preparedValue, operation, path, storedPath)
          : preparedValue
      } else if ((!pathPrefix && stored === "_id") || field.isOptional) continue
      else if (field.isNullable) output[stored] = null
      continue
    }
    const value = input[key]
    if (value === null) output[stored] = null
    else if (field.kind === "object" && field.children && plainRecord(value)) output[stored] = prepareDocument(field.children, value, operation, path, storedPath)
    else output[stored] = value
  }
  return output
}

export function createBoundCollection<S extends FieldShape>(
  fields: S,
  native: Pick<DriverCollection, "findOne" | "insertOne" | "writeConcern">,
): Bound<S> {
  return {
    async insertOne(input: InsertDocument<S>, options?: OperationOptions): Promise<ObjectId> {
      if (arguments.length > 2) {
        inputError("arguments", "unsupportedArguments", "input and options", actualKind(arguments[2]), undefined, "insertOne")
      }
      if (!plainRecord(input)) inputError("input", "invalidInput", "plain object", actualKind(input), undefined, "insertOne")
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
      const supplied = preflightDocument(fields, input as Record<string, unknown>, "insertOne", "input")
      const prepared = prepareDocument(fields, supplied, "insertOne")
      const idField = Object.entries(fields).find(([key, field]) => (field.storedName ?? key) === "_id")
      if (!idField) throw new TypeError("Collection definition has no root ID")
      const rootKey = idField[0]
      const rootId = Object.hasOwn(supplied, rootKey) ? supplied[rootKey] as ObjectId : new ObjectId()
      prepared._id = rootId
      const document = prepared
      validateStoredDocument(fields, document, "insertOne", "result")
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

      const mappedEntries: [string, unknown][] = []
      for (const [key, value] of Object.entries(filter)) {
        const field = Object.hasOwn(fields, key) ? fields[key] : undefined
        const candidate: unknown = value
        if (field === undefined)
          return inputError(key, "unknownField", "declared field", actualKind(candidate))
        if (field.kind === "object") inputError(key, "unsupportedFilter", "scalar field", actualKind(candidate), field.storedName ?? key, "findOne")
        if (!matchesField(field.kind, candidate, field.choices))
          inputError(
            key,
            "typeMismatch",
            field.kind,
            actualKind(candidate),
            field.storedName !== undefined && field.storedName !== key
              ? field.storedName
              : undefined,
          )
        mappedEntries.push([field.storedName ?? key, candidate])
      }

      const raw = await native.findOne(Object.fromEntries(mappedEntries), {
        ...(session ? { session } : {}),
        useBigInt64: false,
        promoteLongs: true,
        promoteValues: true,
        promoteBuffers: false,
        raw: false,
      })
      if (raw === null) return null
      return validateStoredDocument(fields, raw, "findOne", "result")
    },
  }
}
