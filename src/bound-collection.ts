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
): DocumentOf<S> {
  const outputEntries: [string, unknown][] = []
  for (const [key, field] of Object.entries(fields)) {
    const stored = field.storedName ?? key
    if (!Object.hasOwn(raw, stored)) {
      if (field.isOptional) continue
      if (phase === "input" && field.hasDefault) {
        const def = typeof field.defaultValue === "function" ? (field.defaultValue as () => unknown)() : field.defaultValue
        const value = validateFieldValue(field, def, key, stored, operation, "default")
        outputEntries.push([stored, value])
        continue
      }
      if (phase === "input" && field.isNullable) {
        outputEntries.push([stored, null])
        continue
      }
      throw new MongoShapeValidationError({
        operation,
        phase,
        path: key,
        reason: "missingField",
        expected: field.kind,
        actual: "missing",
        ...(stored === key ? {} : { storedPath: stored }),
      })
    }
    const value: unknown = raw[stored]
    if (value === null && field.isNullable) {
      outputEntries.push([phase === "result" ? key : stored, null])
      continue
    }
    const checked = validateFieldValue(field, value, key, stored, operation, phase)
    outputEntries.push([phase === "result" ? key : stored, checked])
  }
  return Object.fromEntries(outputEntries) as DocumentOf<S>
}
function validateFieldValue(field: FieldShape[string], value: unknown, key: string, stored: string, operation: string, phase: "input" | "result" | "default"): unknown {
    if (field.kind === "object" && field.children && plainRecord(value)) {
      const nested = validateStoredDocument(field.children, value, operation, phase === "default" ? "input" : phase)
      return nested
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
      const entries: [string, unknown][] = []
      let id: ObjectId | undefined
      let hasRootId = false
      const supplied = ownDataSnapshot(input as Record<string, unknown>, "insertOne", "input")
      for (const key of Object.keys(supplied)) {
        const field = Object.hasOwn(fields, key) ? fields[key] : undefined
        const candidate = supplied[key]
        if (!field) return inputError(key, "unknownField", "declared field", actualKind(candidate), undefined, "insertOne")
        if (!matchesField(field.kind, candidate, field.choices)) {
          inputError(
            key,
            "typeMismatch",
            field.kind,
            actualKind(candidate),
            field.storedName && field.storedName !== key ? field.storedName : undefined,
            "insertOne",
          )
        }
      }
      for (const [key, field] of Object.entries(fields)) {
        const stored = field.storedName ?? key
        if (!Object.hasOwn(supplied, key)) {
          if (stored === "_id") continue
          if (field.hasDefault) {
            const rawDefault = typeof field.defaultValue === "function" ? (field.defaultValue as () => unknown)() : field.defaultValue
            const value = validateFieldValue(field, rawDefault, key, stored, "insertOne", "default")
            entries.push([stored, value])
            continue
          }
          if (field.isOptional) continue
          if (field.isNullable) {
            entries.push([stored, null])
            continue
          }
          inputError(key, "missingField", field.kind, "missing", stored === key ? undefined : stored, "insertOne")
        }
        const value = supplied[key]
        entries.push([stored, validateFieldValue(field, value, key, stored, "insertOne", "input")])
        if (stored === "_id") {
          id = value as ObjectId
          hasRootId = true
        }
      }
      id ??= new ObjectId()
      if (!hasRootId) entries.push(["_id", id])
      const document = Object.fromEntries(entries)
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
      return id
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
