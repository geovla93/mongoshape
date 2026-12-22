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
      : value instanceof ObjectId
        ? "ObjectId"
        : typeof value
const inputError = (
  path: string,
  reason: string,
  expected: string,
  actual: string,
  storedPath?: string,
): never => {
  throw new MongoShapeValidationError({
    operation: "findOne",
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
  native: Pick<DriverCollection, "findOne">,
): Bound<S> {
  return {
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
        if (!matchesField(field.kind, candidate))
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
        if (!matchesField(field.kind, value))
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
