import { ObjectId, type ClientSession, type Collection as DriverCollection } from "mongodb"
import { MongoShapeValidationError } from "./index.js"

type Shape = Readonly<Record<string, { readonly kind: "objectId" | "string" | "number"; readonly storedName: string | undefined; readonly optional: boolean; readonly nullable: boolean }>>
type Value<F> = F extends { readonly kind: infer K } ? K extends "objectId" ? ObjectId : K extends "string" ? string : K extends "number" ? number : never : never
type Infer<S extends Shape> = { -readonly [K in keyof S]: Value<S[K]> }
type Filter<S extends Shape> = { readonly [K in keyof S]?: Value<S[K]> }
type FindOptions = { readonly session?: ClientSession }
export type Bound<S extends Shape> = { findOne(filter: Filter<S>, options?: FindOptions): Promise<Infer<S> | null> }

const actualKind = (value: unknown): string => value === null ? "null" : Array.isArray(value) ? "array" : value instanceof ObjectId ? "ObjectId" : typeof value
const fail = (path: string, reason: string, expected: string, actual: string, storedPath?: string): never => {
  throw new MongoShapeValidationError("findOne", "input", path, reason, expected, actual, storedPath)
}
const plainRecord = (value: unknown): value is Record<string, unknown> => {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false
  const prototype = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

export function createFindOne<S extends Shape>(fields: S, native: Pick<DriverCollection, "findOne">): Bound<S> {
  return { async findOne(filter: Filter<S>, options?: FindOptions): Promise<Infer<S> | null> {
    if (!plainRecord(filter)) fail("filter", "invalidFilter", "plain object", actualKind(filter))
    if (options !== undefined && !plainRecord(options)) fail("options", "invalidOptions", "plain object", actualKind(options))
    if (options) for (const key of Object.keys(options)) if (key !== "session") fail(key, "unsupportedOption", "session", "present")
    if (options && "session" in options && !(options.session instanceof Object)) fail("session", "invalidOption", "ClientSession", actualKind(options.session))

    const mapped: Record<string, unknown> = {}
    for (const [key, value] of Object.entries(filter)) {
      const field = fields[key]
      if (field === undefined) return fail(key, "unknownField", "declared field", actualKind(value))
      const valid = field.kind === "objectId" ? value instanceof ObjectId : typeof value === field.kind
      if (!valid) fail(key, "typeMismatch", field.kind, actualKind(value), field.storedName && field.storedName !== key ? field.storedName : undefined)
      mapped[field.storedName ?? key] = value
    }
    const raw = await native.findOne(mapped, options?.session ? { session: options.session } : {})
    if (raw === null) return null
    const output: Record<string, unknown> = {}
    for (const [key, field] of Object.entries(fields)) {
      const stored = field.storedName ?? key
      if (!Object.hasOwn(raw, stored)) {
        if (!field.optional) throw new MongoShapeValidationError("findOne", "result", key, "missingField", field.kind, "missing", stored === key ? undefined : stored)
        continue
      }
      const value: unknown = raw[stored]
      const valid = field.kind === "objectId" ? value instanceof ObjectId : typeof value === field.kind
      if (!valid && !(value === null && field.nullable)) throw new MongoShapeValidationError("findOne", "result", key, "typeMismatch", field.kind, actualKind(value), stored === key ? undefined : stored)
      output[key] = value
    }
    return output as Infer<S>
  } }
}
