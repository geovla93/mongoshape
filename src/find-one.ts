import { ClientSession, Long, ObjectId, type Collection as DriverCollection } from "mongodb"
import { matchesField, type FieldShape, type DocumentOf, type FieldValueOf, type InsertDocument } from "./field-model.js"

type Filter<S extends FieldShape> = { readonly [K in keyof S]?: FieldValueOf<S[K]> }
type FindOptions = { readonly session?: ClientSession }
type KeysOfUnion<T> = T extends unknown ? keyof T : never
type Exact<T, Allowed> = T & Record<Exclude<KeysOfUnion<T>, keyof Allowed>, never>
type ExactOptions<Args extends [] | [FindOptions]> = Args extends []
  ? []
  : Args extends [infer Option]
    ? [Option & FindOptions & Record<Exclude<KeysOfUnion<Option>, keyof FindOptions>, never>]
    : never
export type Bound<S extends FieldShape> = {
  insertOne<const I extends InsertDocument<S>, const Args extends [] | [FindOptions] = []>(
    input: Exact<I, InsertDocument<S>>,
    ...options: Args & NoInfer<ExactOptions<Args>>
  ): Promise<ObjectId>
  findOne<const F extends Filter<S>, const Args extends [] | [FindOptions] = []>(
    filter: Exact<F, Filter<S>>,
    ...options: Args & NoInfer<ExactOptions<Args>>
  ): Promise<DocumentOf<S> | null>
}


export class MongoShapeValidationError extends Error {
  declare readonly storedPath?: string

  constructor(details: {
    operation: string
    phase: "input" | "result"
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
  readonly phase: "input" | "result"
  readonly path: string
  readonly reason: string
  readonly expected: string
  readonly actual: string
}

const actualKind = (value: unknown): string =>
  value === null
    ? "null"
    : Array.isArray(value)
      ? "array"
        : value instanceof Long
          ? "Long"
      : value instanceof ObjectId
        ? "ObjectId"
        : typeof value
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
const ownDataSnapshot = (value: Record<string, unknown>, operation: string, label: string): Record<string, unknown> => {
  const snapshot: Record<string, unknown> = Object.create(null) as Record<string, unknown>
  for (const key of ownKeys(value)) {
    if (typeof key !== "string") return inputError(label, "unsupportedKey", "string keys", "symbol", undefined, operation)
    const descriptor = Object.getOwnPropertyDescriptor(value, key)
    if (!descriptor || !("value" in descriptor)) return inputError(key, "invalidInput", "data property", "accessor", undefined, operation)
    snapshot[key] = descriptor.value
  }
  return snapshot
}

export function createFindOne<S extends FieldShape>(
  fields: S,
  native: Pick<DriverCollection, "findOne" | "insertOne" | "writeConcern">,
): Bound<S> {
  return {
    async insertOne(input: InsertDocument<S>, options?: FindOptions): Promise<ObjectId> {
      if (arguments.length > 2) inputError("arguments", "unsupportedArguments", "input and options", actualKind(arguments[2]), undefined, "insertOne")
      if (!plainRecord(input)) inputError("input", "invalidInput", "plain object", actualKind(input), undefined, "insertOne")
      if (options !== undefined && !plainRecord(options)) inputError("options", "invalidOptions", "plain object", actualKind(options), undefined, "insertOne")
      const optionValues = options ? ownDataSnapshot(options as Record<string, unknown>, "insertOne", "options") : undefined
      if (optionValues) for (const key of Object.keys(optionValues)) if (key !== "session") inputError(key, "unsupportedOption", "session", actualKind(optionValues[key]), undefined, "insertOne")
      if (optionValues && Object.hasOwn(optionValues, "session") && !(optionValues.session instanceof ClientSession)) inputError("session", "invalidOption", "ClientSession", actualKind(optionValues.session), undefined, "insertOne")
      const concern = native.writeConcern
      const session = optionValues?.session as ClientSession | undefined
      if (concern?.w === 0 && !session?.inTransaction()) inputError("writeConcern", "unacknowledgedWrite", "acknowledged write concern", "unacknowledged", undefined, "insertOne")
      const entries: [string, unknown][] = []
      const idField = Object.entries(fields).find(([, f]) => f.storedName === "_id" || (f.storedName === undefined && f === fields._id))
      let id: ObjectId | undefined
      const supplied = ownDataSnapshot(input as Record<string, unknown>, "insertOne", "input")
      for (const key of Object.keys(supplied)) {
        const field = Object.hasOwn(fields, key) ? fields[key] : undefined
        const candidate = supplied[key]
        if (!field) return inputError(key, "unknownField", "declared field", actualKind(candidate), undefined, "insertOne")
        if (!matchesField(field.kind, candidate, field.choices)) inputError(key, "typeMismatch", field.kind, actualKind(candidate), field.storedName && field.storedName !== key ? field.storedName : undefined, "insertOne")
      }
      for (const [key, field] of Object.entries(fields)) {
        const stored = field.storedName ?? key
        if (!Object.hasOwn(input, key)) {
          if (stored === "_id") continue
          inputError(key, "missingField", field.kind, "missing", stored === key ? undefined : stored, "insertOne")
        }
        const value = supplied[key]
        entries.push([stored, value])
        if (stored === "_id") id = value as ObjectId
      }
      id ??= new ObjectId()
      if (!entries.some(([key]) => key === "_id")) entries.push(["_id", id])
      const document = Object.fromEntries(entries)
      const result = session
        ? await native.insertOne(document, { session })
        : await native.insertOne(document)
      if (!result.acknowledged) {
        throw new MongoShapeValidationError({ operation: "insertOne", phase: "result", path: "result", reason: "unacknowledged", expected: "acknowledged write", actual: "unacknowledged" })
      }
      return id
    },
    async findOne(filter: Filter<S>, options?: FindOptions): Promise<DocumentOf<S> | null> {
      if (arguments.length > 2)
        inputError(
          "arguments",
          "unsupportedArguments",
          "filter and options",
          actualKind(arguments[2]),
        )
      if (!plainRecord(filter))
        inputError("filter", "invalidFilter", "plain object", actualKind(filter))
      if (options !== undefined && !plainRecord(options))
        inputError("options", "invalidOptions", "plain object", actualKind(options))
      if (options) {
        for (const key of Object.keys(options)) {
          if (key !== "session")
            inputError(
              key,
              "unsupportedOption",
              "session",
              actualKind((options as Record<string, unknown>)[key]),
            )
        }
        if (Object.hasOwn(options, "session") && !(options.session instanceof ClientSession)) {
          inputError("session", "invalidOption", "ClientSession", actualKind(options.session))
        }
      }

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
        ...(options?.session ? { session: options.session } : {}),
        useBigInt64: false,
        promoteLongs: true,
        promoteValues: true,
        promoteBuffers: false,
        raw: false,
      })
      if (raw === null) return null
      const outputEntries: [string, unknown][] = []
      for (const [key, field] of Object.entries(fields)) {
        const stored = field.storedName ?? key
        if (!Object.hasOwn(raw, stored)) {
          throw new MongoShapeValidationError({
            operation: "findOne",
            phase: "result",
            path: key,
            reason: "missingField",
            expected: field.kind,
            actual: "missing",
            ...(stored === key ? {} : { storedPath: stored }),
          })
        }
        const value: unknown = raw[stored]
        if (!matchesField(field.kind, value, field.choices))
          throw new MongoShapeValidationError({
            operation: "findOne",
            phase: "result",
            path: key,
            reason: "typeMismatch",
            expected: field.kind,
            actual: actualKind(value),
            ...(stored === key ? {} : { storedPath: stored }),
          })
        outputEntries.push([key, value])
      }
      return Object.fromEntries(outputEntries) as DocumentOf<S>
    },
  }
}
