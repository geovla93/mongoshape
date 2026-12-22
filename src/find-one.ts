import { ClientSession, ObjectId, type Collection as DriverCollection } from "mongodb"
import { matchesField, type FieldShape, type DocumentOf, type FieldValueOf } from "./field-model.js"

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
  insertOne(input: InsertInput<S>, options?: FindOptions): Promise<ObjectId>
  findOne<const F extends Filter<S>, const Args extends [] | [FindOptions] = []>(
    filter: Exact<F, Filter<S>>,
    ...options: Args & NoInfer<ExactOptions<Args>>
  ): Promise<DocumentOf<S> | null>
}

type RootName<S extends FieldShape> = { [K in keyof S]: S[K] extends import("./field-model.js").Field<"objectId"> ? K : never }[keyof S]
type InsertInput<S extends FieldShape> = { [K in Exclude<keyof S, RootName<S>>]: FieldValueOf<S[K]> } & { [K in RootName<S>]?: ObjectId }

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

export function createFindOne<S extends FieldShape>(
  fields: S,
  native: Pick<DriverCollection, "findOne" | "insertOne" | "writeConcern">,
): Bound<S> {
  return {
    async insertOne(input: InsertInput<S>, options?: FindOptions): Promise<ObjectId> {
      if (arguments.length > 2) inputError("arguments", "unsupportedArguments", "input and options", actualKind(arguments[2]), undefined, "insertOne")
      const concern = native.writeConcern
      const sessionForConcern = options?.session
      if (concern?.w === 0 && !sessionForConcern?.inTransaction()) inputError("writeConcern", "unacknowledgedWrite", "acknowledged write concern", "unacknowledged", undefined, "insertOne")
      if (!plainRecord(input)) inputError("input", "invalidInput", "plain object", actualKind(input), undefined, "insertOne")
      if (options !== undefined && !plainRecord(options)) inputError("options", "invalidOptions", "plain object", actualKind(options), undefined, "insertOne")
      if (options) for (const key of Object.keys(options)) if (key !== "session") inputError(key, "unsupportedOption", "session", actualKind((options as Record<string, unknown>)[key]), undefined, "insertOne")
      if (options && Object.hasOwn(options, "session") && !(options.session instanceof ClientSession)) inputError("session", "invalidOption", "ClientSession", actualKind(options.session), undefined, "insertOne")
      const entries: [string, unknown][] = []
      const idField = Object.entries(fields).find(([, f]) => f.storedName === "_id" || (f.storedName === undefined && f === fields._id))
      let id: ObjectId | undefined
      const supplied = input as Record<string, unknown>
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
      const result = options?.session
        ? await native.insertOne(document, { session: options.session })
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

      const raw = await native.findOne(
        Object.fromEntries(mappedEntries),
        options?.session ? { session: options.session } : {},
      )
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
