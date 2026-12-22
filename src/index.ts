import type { Db } from "mongodb"
import { createFindOne, type Bound } from "./find-one.js"
import {
  createField,
  isField,
  type FieldKind,
  Field,
  type FieldValueOf,
  type FieldShape,
  type DocumentOf,
  type FieldValue,
} from "./field-model.js"
export { MongoShapeValidationError } from "./find-one.js"

type Shape = FieldShape
export type InferCollectionSelect<C> = C extends Collection<string, infer F> ? DocumentOf<F> : never
type RootKey<S extends Shape> = RootKeys<S>
type InputValue<F> = FieldValueOf<F>
type RequiredInsertKeys<S extends Shape> = Exclude<keyof S, RootKey<S>>
type OptionalInsertKeys<S extends Shape> = RootKey<S>
type InsertDocument<S extends Shape> = { -readonly [K in RequiredInsertKeys<S>]: InputValue<S[K]> } & { -readonly [K in OptionalInsertKeys<S>]?: InputValue<S[K]> }
type Simplify<T> = { [K in keyof T]: T[K] }
export type InferCollectionInput<C> = C extends Collection<string, infer F> ? Simplify<InsertDocument<F>> : never
type BadName<N> = N extends string
  ? N extends "" | `${string}.${string}` | `$${string}` | `${string}\0${string}`
    ? true
    : false
  : false
type EffectiveName<K extends string, F> = F extends { readonly storedName: infer Stored }
  ? undefined extends Stored
    ? K
    : Extract<Stored, string>
  : K
type DuplicateNames<S extends Shape> = {
  [K in keyof S]: K extends string
    ? {
        [P in Exclude<keyof S, K>]: EffectiveName<K, S[K]> extends EffectiveName<
          Extract<P, string>,
          S[P]
        >
          ? K
          : never
      }[Exclude<keyof S, K>]
    : never
}[keyof S]
type ValidFields<S extends Shape> = {
  [K in keyof S]: K extends string
    ? BadName<K> extends true
      ? never
      : BadName<EffectiveName<K, S[K]>> extends true
        ? never
        : S[K]
    : never
} & (DuplicateNames<S> extends never ? unknown : never)
type RootKeys<S extends Shape> = {
  [K in keyof S]: EffectiveName<Extract<K, string>, S[K]> extends "_id" ? K : never
}[keyof S]
type ValidRoot<S extends Shape> = [RootKeys<S>] extends [never]
  ? never
  : { [K in RootKeys<S>]: S[K] extends Field<"objectId", string | undefined> ? unknown : never }
type ValidCollectionName<N extends string> = BadName<N> extends true ? never : N

interface Constructor<K extends FieldKind> {
  (): Field<K, undefined>
  <const N extends string>(storedName: N & ValidCollectionName<N>): Field<K, N>
}
function constructor<K extends FieldKind>(kind: K): Constructor<K> {
  return ((storedName?: string) => createField(kind, storedName)) as Constructor<K>
}
export const string = constructor("string")
export const number = constructor("number")
export const objectId = constructor("objectId")
export const boolean = constructor("boolean")
export const date = constructor("date")
export const decimal128 = constructor("decimal128")
export const binary = constructor("binary")
export const uuid = constructor("uuid")
export function oneOf<const Values extends readonly [string, ...string[]]>(values: Values): Field<"oneOf", undefined, Values[number]>
export function oneOf<const N extends string, const Values extends readonly [string, ...string[]]>(storedName: N, values: Values): Field<"oneOf", N, Values[number]>
export function oneOf<const Values extends readonly [string, ...string[]]>(values: Values, storedName: string): Field<"oneOf", string, Values[number]>
export function oneOf<const Values extends readonly [string, ...string[]]>(first: Values | string, second?: Values | string): Field<"oneOf", string | undefined, Values[number]> {
  const values = typeof first === "string" ? second as Values : first
  const storedName = typeof first === "string" ? first : second as string | undefined
  if (!Array.isArray(values) || values.length === 0 || values.some(value => typeof value !== "string")) throw new TypeError("oneOf requires literal strings")
  return new Field("oneOf", storedName, Object.freeze([...values])) as Field<"oneOf", string | undefined, Values[number]>
}

class Collection<Name extends string, S extends Shape> {
  private readonly brand = true
  readonly fields: S
  constructor(
    readonly name: Name,
    fields: S,
  ) {
    validateName(name)
    let roots = 0
    const stored = new Set<string>()
    for (const [key, value] of Object.entries(fields)) {
      validateName(key)
      if (!isField(value)) throw new TypeError("Invalid field definition")
      const field = value
      const target = field.storedName ?? key
      validateName(target)
      if (stored.has(target)) throw new TypeError("Duplicate stored field name")
      stored.add(target)
      if (target === "_id") {
        roots++
        if (field.kind !== "objectId") throw new TypeError("Root _id must be a required ObjectId")
      }
    }
    if (roots !== 1) throw new TypeError("Collection definition requires one root ObjectId")
    this.fields = Object.freeze(Object.fromEntries(Object.entries(fields))) as S
    Object.freeze(this)
  }
}
function validateName(value: string): void {
  if (!value || value.includes(".") || value.startsWith("$") || value.includes("\0"))
    throw new TypeError("Invalid MongoDB name")
}
export function collection<const N extends string, const S extends Shape>(
  name: N & ValidCollectionName<N>,
  fields: S & ValidFields<S> & ValidRoot<S>,
): Collection<N, S> {
  return new Collection(name, fields)
}

type DuplicateCollections<S extends Readonly<Record<string, object>>> = {
  [K in keyof S]: S[K] extends Collection<infer N, Shape>
    ? { [P in Exclude<keyof S, K>]: S[P] extends Collection<N, Shape> ? K : never }[Exclude<
        keyof S,
        K
      >]
    : never
}[keyof S]
type CollectionSchema<S extends Readonly<Record<string, object>>> =
  DuplicateCollections<S> extends never
    ? { [K in keyof S]: S[K] extends Collection<string, Shape> ? S[K] : never }
    : never
export function mongoshape<const S extends Readonly<Record<string, object>>>(
  nativeDb: Db,
  options: { readonly schema: S & CollectionSchema<S> },
): { readonly [K in keyof S]: S[K] extends Collection<string, infer F> ? Bound<F> : never } {
  const names = new Set<string>()
  const result: Record<string, Bound<Shape>> = Object.create(null) as Record<string, Bound<Shape>>
  for (const [key, def] of Object.entries(options.schema)) {
    if (!(def instanceof Collection)) throw new TypeError(`Invalid collection definition: ${key}`)
    if (names.has(def.name)) throw new TypeError(`Duplicate stored collection: ${def.name}`)
    names.add(def.name)
    result[key] = createFindOne(def.fields, nativeDb.collection(def.name))
  }
  return Object.freeze(result) as {
    readonly [K in keyof S]: S[K] extends Collection<string, infer F> ? Bound<F> : never
  }
}
