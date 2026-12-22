import type { Db } from "mongodb"
import { ObjectId } from "mongodb"
import { createFindOne, type Bound } from "./find-one.js"

const definition = Symbol("mongoshape.definition")
type FieldKind = "string" | "number" | "objectId"
type KindValue = { string: string; number: number; objectId: ObjectId }
export interface Field<K extends FieldKind, Stored extends string | undefined = string | undefined> {
  readonly [definition]: true
  readonly kind: K
  readonly storedName: Stored
  readonly optional: boolean
  readonly nullable: boolean
  readonly defaultValue?: unknown
}
type Shape = Readonly<Record<string, Field<FieldKind>>>
interface CollectionShape { readonly [definition]: true; readonly fields: Shape; readonly name: string }
type Value<F> = F extends Field<infer K> ? K extends FieldKind ? KindValue[K] : never : never
type Infer<S extends Shape> = { -readonly [K in keyof S]: Value<S[K]> }
export type InferCollectionSelect<C> = C extends Collection<infer F> ? Infer<F> : never
export type InferCollectionInput<C> = C extends Collection<infer F> ? Omit<Infer<F>, "id" | "_id"> & Partial<Pick<Infer<F>, Extract<keyof Infer<F>, "id" | "_id">>> : never
type ValidNames<S extends Record<string, unknown>> = { [K in keyof S]: K extends string ? K extends "" | `${string}.${string}` | `$${string}` | `${string}\0${string}` ? never : S[K] : never }

function makeField<K extends FieldKind, N extends string | undefined>(kind: K, storedName: N): Field<K, N> {
  return Object.freeze({ [definition]: true as const, kind, storedName, optional: false, nullable: false }) as Field<K, N>
}
export const string = <const N extends string | undefined = undefined>(storedName?: N): Field<"string", N | undefined> => makeField("string", storedName)
export const number = <const N extends string | undefined = undefined>(storedName?: N): Field<"number", N | undefined> => makeField("number", storedName)
export const objectId = <const N extends string | undefined = undefined>(storedName?: N): Field<"objectId", N | undefined> => makeField("objectId", storedName)

export class Collection<S extends Shape> {
  readonly [definition] = true as const
  constructor(readonly name: string, readonly fields: S) {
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
      if (target === "_id") { roots++; if (field.kind !== "objectId" || field.optional || field.nullable || field.defaultValue !== undefined) throw new TypeError("Root _id must be a required ObjectId") }
    }
    if (roots !== 1) throw new TypeError("Collection definition requires one root ObjectId")
    Object.freeze(this.fields)
    Object.freeze(this)
  }
}
function validateName(value: string): void { if (!value || value.includes(".") || value.startsWith("$") || value.includes("\0")) throw new TypeError("Invalid MongoDB name") }
export function collection<const N extends string, const S extends Shape>(name: N, fields: S & ValidNames<S>): Collection<S> { return new Collection(name, fields) }

export class MongoShapeValidationError extends Error {
  readonly storedPath?: string
  constructor(readonly operation: string, readonly phase: "input" | "result", readonly path: string, readonly reason: string, readonly expected: string, readonly actual: string, storedPath?: string) {
    super(`${operation} ${phase} validation failed at ${path}: expected ${expected}, got ${actual}`)
    this.name = "MongoShapeValidationError"
    if (storedPath !== undefined) this.storedPath = storedPath
  }
}
export function mongoshape<const S extends Readonly<Record<string, Collection<Shape>>>>(nativeDb: Db, options: { readonly schema: S }): { readonly [K in keyof S]: S[K] extends Collection<infer F> ? Bound<F> : never } {
  const names = new Set<string>()
  const result: Record<string, Bound<Shape>> = Object.create(null) as Record<string, Bound<Shape>>
  for (const [key, def] of Object.entries(options.schema)) {
    if (!def || def[definition] !== true || !(def instanceof Collection)) throw new TypeError(`Invalid collection definition: ${key}`)
    if (names.has(def.name)) throw new TypeError(`Duplicate stored collection: ${def.name}`)
    names.add(def.name)
    result[key] = createFindOne(def.fields, nativeDb.collection(def.name))
  }
  return Object.freeze(result) as { readonly [K in keyof S]: S[K] extends Collection<infer F> ? Bound<F> : never }
}
