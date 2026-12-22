import type { ClientSession, Db } from "mongodb"
import { ObjectId } from "mongodb"

const definition = Symbol("mongoshape.definition")
type FieldKind = "string" | "number" | "objectId"
type KindValue = { string: string; number: number; objectId: ObjectId }
export interface Field<K extends FieldKind, Stored extends string | undefined = string | undefined> {
  readonly [definition]: true
  readonly kind: K
  readonly storedName: Stored
}
type Shape = Readonly<Record<string, Field<FieldKind>>>
type Value<F> = F extends Field<infer K> ? K extends FieldKind ? KindValue[K] : never : never
type Infer<S extends Shape> = { -readonly [K in keyof S]: Value<S[K]> }
export type InferCollectionSelect<C> = C extends Collection<string, infer F> ? Infer<F> : never
type BadName<N> = N extends string ? N extends "" | `${string}.${string}` | `$${string}` | `${string}\0${string}` ? true : false : false
type EffectiveName<K extends string, F> = F extends { readonly storedName: infer Stored } ? undefined extends Stored ? K : Extract<Stored, string> : K
type DuplicateNames<S extends Shape> = { [K in keyof S]: K extends string ? { [P in Exclude<keyof S, K>]: EffectiveName<K, S[K]> extends EffectiveName<Extract<P, string>, S[P]> ? K : never }[Exclude<keyof S, K>] : never }[keyof S]
type ValidFields<S extends Shape> = { [K in keyof S]: K extends string ? BadName<K> extends true ? never : BadName<EffectiveName<K, S[K]>> extends true ? never : S[K] : never } & (DuplicateNames<S> extends never ? unknown : never)
type RootKeys<S extends Shape> = { [K in keyof S]: EffectiveName<Extract<K, string>, S[K]> extends "_id" ? K : never }[keyof S]
type RootFieldsValid<S extends Shape> = { [K in keyof S]: EffectiveName<Extract<K, string>, S[K]> extends "_id" ? S[K] extends { readonly kind: "objectId" } ? K : never : never }[keyof S]
type IsUnion<T, Whole = T> = T extends Whole ? [Whole] extends [T] ? false : true : never
type ValidRoot<S extends Shape> = [RootKeys<S>] extends [never] ? never : IsUnion<RootKeys<S>> extends true ? never : RootKeys<S> extends RootFieldsValid<S> ? unknown : never
type ValidCollectionName<N extends string> = BadName<N> extends true ? never : N

function makeField<K extends FieldKind, N extends string | undefined>(kind: K, storedName: N): Field<K, N> {
  return Object.freeze({ [definition]: true as const, kind, storedName }) as Field<K, N>
}
interface Constructor<K extends FieldKind> {
  (): Field<K, undefined>
  <const N extends string>(storedName: N): Field<K, N>
}
function constructor<K extends FieldKind>(kind: K): Constructor<K> {
  return ((storedName?: string) => makeField(kind, storedName)) as Constructor<K>
}
export const string = constructor("string")
export const number = constructor("number")
export const objectId = constructor("objectId")

class Collection<Name extends string, S extends Shape> {
  readonly [definition] = true as const
  constructor(readonly name: Name, readonly fields: S) {
    validateName(name)
    let roots = 0
    const stored = new Set<string>()
    for (const [key, value] of Object.entries(fields)) {
      validateName(key); if (!(definition in value)) throw new TypeError("Invalid field definition")
      const field = value
      const target = field.storedName ?? key
      validateName(target)
      if (stored.has(target)) throw new TypeError("Duplicate stored field name")
      stored.add(target)
      if (target === "_id") { roots++; if (field.kind !== "objectId") throw new TypeError("Root _id must be a required ObjectId") }
    }
    if (roots !== 1) throw new TypeError("Collection definition requires one root ObjectId")
    Object.freeze(this.fields)
    Object.freeze(this)
  }
}
function validateName(value: string): void { if (!value || value.includes(".") || value.startsWith("$") || value.includes("\0")) throw new TypeError("Invalid MongoDB name") }
export function collection<const N extends string, const S extends Shape>(name: N & ValidCollectionName<N>, fields: S & ValidFields<S> & ValidRoot<S>): Collection<N, S> { return new Collection(name, fields) }

export class MongoShapeValidationError extends Error {
  constructor(readonly operation: string, readonly phase: "input" | "result", readonly path: string, readonly reason: string, readonly expected: string, readonly actual: string, readonly storedPath?: string) {
    super(`${operation} ${phase} validation failed at ${path}: expected ${expected}, got ${actual}`)
    this.name = "MongoShapeValidationError"
  }
}
type Filter<S extends Shape> = Partial<{ [K in keyof S]: Value<S[K]> }>
type FindOptions = { readonly session?: ClientSession }
type ExactOptions<O extends FindOptions> = O & Record<Exclude<keyof O, keyof FindOptions>, never>
type Bound<S extends Shape> = { findOne<const F extends Filter<S>, const O extends FindOptions = FindOptions>(filter: F, options?: ExactOptions<O>): Promise<Infer<S> | null> }
type DuplicateCollections<S extends Readonly<Record<string, object>>> = { [K in keyof S]: S[K] extends Collection<infer N, Shape> ? { [P in Exclude<keyof S, K>]: S[P] extends Collection<N, Shape> ? K : never }[Exclude<keyof S, K>] : never }[keyof S]
type CollectionSchema<S extends Readonly<Record<string, object>>> = DuplicateCollections<S> extends never ? { [K in keyof S]: S[K] extends Collection<string, Shape> ? S[K] : never } : never
export function mongoshape<const S extends Readonly<Record<string, object>>>(nativeDb: Db, options: { readonly schema: S & CollectionSchema<S> }): { readonly [K in keyof S]: S[K] extends Collection<string, infer F> ? Bound<F> : never } {
  const names = new Set<string>()
  const result: Record<string, Bound<Shape>> = Object.create(null) as Record<string, Bound<Shape>>
  for (const [key, def] of Object.entries(options.schema)) {
    if (!def || def[definition] !== true || !(def instanceof Collection)) throw new TypeError("Invalid collection definition")
    if (names.has(def.name)) throw new TypeError("Duplicate stored collection")
    names.add(def.name)
    const native = nativeDb.collection(def.name)
    const bound: Bound<Shape> = { async findOne(filter, opts) {
      const mapped = mapFilter(filter, def.fields)
      if (opts && Object.keys(opts).some(keyName => keyName !== "session")) {
        const keyName = Object.keys(opts).find(item => item !== "session") ?? ""
        throw new MongoShapeValidationError("findOne", "input", keyName, "unsupportedOption", "session", "present")
      }
      if (opts?.session !== undefined && (typeof opts.session !== "object" || opts.session === null || typeof opts.session.endSession !== "function")) {
        throw new MongoShapeValidationError("findOne", "input", "session", "invalidSession", "ClientSession", kind(opts.session))
      }
      const raw = await native.findOne(mapped, opts?.session ? { session: opts.session } : {})
      if (raw === null) return null
      return mapResult(raw, def.fields) as Infer<Shape>
    } }
    result[key] = bound
  }
  return Object.freeze(result) as { readonly [K in keyof S]: S[K] extends Collection<string, infer F> ? Bound<F> : never }
}
function kind(value: unknown): string { return value === null ? "null" : Array.isArray(value) ? "array" : value instanceof ObjectId ? "ObjectId" : typeof value }
function mapFilter(filter: unknown, fields: Shape): Record<string, unknown> {
  if (typeof filter !== "object" || filter === null || Array.isArray(filter)) throw new MongoShapeValidationError("findOne", "input", "", "invalidShape", "filter object", kind(filter))
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(filter)) {
    const field = fields[key]
    if (!field) throw new MongoShapeValidationError("findOne", "input", key, "unknownField", "declared field", kind(value))
    const stored = field.storedName ?? key
    if (value !== null && typeof value === "object" && !(value instanceof ObjectId) && !(value instanceof Date)) throw new MongoShapeValidationError("findOne", "input", key, "unsupportedValue", field.kind, kind(value), stored !== key ? stored : undefined)
    if (value !== null && kind(value) !== field.kind && !(field.kind === "objectId" && value instanceof ObjectId)) throw new MongoShapeValidationError("findOne", "input", key, "typeMismatch", field.kind, kind(value), stored !== key ? stored : undefined)
    out[stored] = value
  }
  return out
}
function mapResult(raw: Record<string, unknown>, fields: Shape): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [key, field] of Object.entries(fields)) {
    const stored = field.storedName ?? key
    if (!Object.hasOwn(raw, stored)) throw new MongoShapeValidationError("findOne", "result", key, "missingField", field.kind, "missing", stored !== key ? stored : undefined)
    const value = raw[stored]
    if (kind(value) !== field.kind && !(field.kind === "objectId" && value instanceof ObjectId)) throw new MongoShapeValidationError("findOne", "result", key, "typeMismatch", field.kind, kind(value), stored !== key ? stored : undefined)
    out[key] = value
  }
  return out
}
