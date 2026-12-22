import type { Db } from "mongodb"
import { ObjectId } from "mongodb"
import { createFindOne, type Bound } from "./find-one.js"
export { MongoShapeValidationError } from "./find-one.js"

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

type DuplicateCollections<S extends Readonly<Record<string, object>>> = { [K in keyof S]: S[K] extends Collection<infer N, Shape> ? { [P in Exclude<keyof S, K>]: S[P] extends Collection<N, Shape> ? K : never }[Exclude<keyof S, K>] : never }[keyof S]
type CollectionSchema<S extends Readonly<Record<string, object>>> = DuplicateCollections<S> extends never ? { [K in keyof S]: S[K] extends Collection<string, Shape> ? S[K] : never } : never
export function mongoshape<const S extends Readonly<Record<string, object>>>(nativeDb: Db, options: { readonly schema: S & CollectionSchema<S> }): { readonly [K in keyof S]: S[K] extends Collection<string, infer F> ? Bound<F> : never } {
  const names = new Set<string>()
  const result: Record<string, Bound<Shape>> = Object.create(null) as Record<string, Bound<Shape>>
  for (const [key, def] of Object.entries(options.schema)) {
    if (!def || def[definition] !== true || !(def instanceof Collection)) throw new TypeError(`Invalid collection definition: ${key}`)
    if (names.has(def.name)) throw new TypeError(`Duplicate stored collection: ${def.name}`)
    names.add(def.name)
    result[key] = createFindOne(def.fields, nativeDb.collection(def.name))
  }
  return Object.freeze(result) as { readonly [K in keyof S]: S[K] extends Collection<string, infer F> ? Bound<F> : never }
}
