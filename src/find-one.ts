import { ClientSession, ObjectId, type Collection as DriverCollection } from "mongodb"

type Shape = Readonly<Record<string, {
  readonly kind: "objectId" | "string" | "number"
  readonly storedName: string | undefined
}>>
type Value<F> = F extends { readonly kind: infer K }
  ? K extends "objectId" ? ObjectId : K extends "string" ? string : K extends "number" ? number : never
  : never
type Infer<S extends Shape> = { -readonly [K in keyof S]: Value<S[K]> }
type Filter<S extends Shape> = { readonly [K in keyof S]?: Value<S[K]> }
type FindOptions = { readonly session?: ClientSession }
type Exact<T, Allowed> = T & Record<Exclude<keyof T, keyof Allowed>, never>
export type Bound<S extends Shape> = {
  findOne<const F extends Filter<S>, const O extends FindOptions = FindOptions>(
    filter: Exact<F, Filter<S>>,
    options?: Exact<O, FindOptions>,
  ): Promise<Infer<S> | null>
}

export class MongoShapeValidationError extends Error {
  declare readonly storedPath?: string

  constructor(
    readonly operation: string,
    readonly phase: "input" | "result",
    readonly path: string,
    readonly reason: string,
    readonly expected: string,
    readonly actual: string,
    storedPath?: string,
  ) {
    super(`${operation} ${phase} validation failed at ${path}: expected ${expected}, got ${actual}`)
    this.name = "MongoShapeValidationError"
    if (storedPath !== undefined) this.storedPath = storedPath
  }
}

const actualKind = (value: unknown): string => value === null
  ? "null"
  : Array.isArray(value) ? "array" : value instanceof ObjectId ? "ObjectId" : typeof value
const inputError = (path: string, reason: string, expected: string, actual: string, storedPath?: string): never => {
  throw new MongoShapeValidationError("findOne", "input", path, reason, expected, actual, storedPath)
}
const plainRecord = (value: unknown): value is Record<string, unknown> => {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false
  const prototype = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

export function createFindOne<S extends Shape>(fields: S, native: Pick<DriverCollection, "findOne">): Bound<S> {
  return {
    async findOne(filter: Filter<S>, options?: FindOptions): Promise<Infer<S> | null> {
      if (!plainRecord(filter)) inputError("filter", "invalidFilter", "plain object", actualKind(filter))
      if (options !== undefined && !plainRecord(options)) inputError("options", "invalidOptions", "plain object", actualKind(options))
      if (options) {
        for (const key of Object.keys(options)) {
          if (key !== "session") inputError(key, "unsupportedOption", "session", "present")
        }
        if ("session" in options && !(options.session instanceof ClientSession)) {
          inputError("session", "invalidOption", "ClientSession", actualKind(options.session))
        }
      }

      const mapped: Record<string, unknown> = {}
      for (const [key, value] of Object.entries(filter)) {
        const field = fields[key]
        const candidate: unknown = value
        if (field === undefined) return inputError(key, "unknownField", "declared field", actualKind(candidate))
        const valid = field.kind === "objectId" ? candidate instanceof ObjectId : typeof candidate === field.kind
        if (!valid) inputError(key, "typeMismatch", field.kind, actualKind(candidate), field.storedName !== undefined && field.storedName !== key ? field.storedName : undefined)
        mapped[field.storedName ?? key] = candidate
      }

      const raw = await native.findOne(mapped, options?.session ? { session: options.session } : {})
      if (raw === null) return null
      const output: Record<string, unknown> = {}
      for (const [key, field] of Object.entries(fields)) {
        const stored = field.storedName ?? key
        if (!Object.hasOwn(raw, stored)) {
          throw new MongoShapeValidationError("findOne", "result", key, "missingField", field.kind, "missing", stored === key ? undefined : stored)
        }
        const value: unknown = raw[stored]
        const valid = field.kind === "objectId" ? value instanceof ObjectId : typeof value === field.kind
        if (!valid) throw new MongoShapeValidationError("findOne", "result", key, "typeMismatch", field.kind, actualKind(value), stored === key ? undefined : stored)
        output[key] = value
      }
      return output as Infer<S>
    },
  }
}
