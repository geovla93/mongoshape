import type { Db } from "mongodb"
import { createCollection, type Collection } from "./collection/collection.js"
import {
  createField,
  createArrayField,
  isField,
  type FieldKind,
  Field,
  type FieldShape,
  type DocumentOf,
  type RootKey,
  type InsertDocument,
  type ArrayField,
  type FieldDefinition,
} from "./field-model.js"
export { MongoShapeValidationError } from "./collection/validation.js"

type Shape = FieldShape
export type InferCollectionSelect<C> =
  C extends CollectionDefinition<string, infer F, boolean | undefined> ? DocumentOf<F> : never
export type InferCollectionInput<C> =
  C extends CollectionDefinition<string, infer F, boolean | undefined> ? InsertDocument<F> : never
type QuerySurface = AsyncIterable<unknown> & {
  toArray(): Promise<unknown[]>
}
export type InferQueryRow<Q extends QuerySurface> = Q extends AsyncIterable<infer Row> ? Row : never
type ObjectDocument<S extends Shape> = DocumentOf<S>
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
type ValidRoot<S extends Shape> = [RootKey<S>] extends [never]
  ? never
  : { [K in RootKey<S>]: S[K] extends Field<"objectId", string | undefined> ? unknown : never }
type ValidCollectionName<N extends string> = BadName<N> extends true ? never : N

interface Constructor<K extends FieldKind> {
  (): Field<K, undefined>
  <const N extends string>(storedName: N & ValidCollectionName<N>): Field<K, N>
}
function constructor<K extends FieldKind>(kind: K): Constructor<K> {
  return ((storedName?: string) => createField(kind, storedName)) as Constructor<K>
}
function validateFieldMap(fields: Shape): void {
  const stored = new Set<string>()
  for (const [key, value] of Object.entries(fields)) {
    validateName(key)
    if (!isField(value)) throw new TypeError("Invalid field definition")
    const target = value.storedName ?? key
    validateName(target)
    if (stored.has(target)) throw new TypeError("Duplicate stored field name")
    stored.add(target)
    if (value.kind === "object" && value.children) validateFieldMap(value.children)
  }
}
function snapshotFieldMap<const S extends Shape>(fields: S): S {
  const entries = Object.getOwnPropertyNames(fields).map((name) => {
    const descriptor = Object.getOwnPropertyDescriptor(fields, name)
    if (!descriptor?.enumerable) throw new TypeError("Fields must be enumerable own properties")
    return [name, fields[name]] as const
  })
  const snapshot = Object.freeze(Object.fromEntries(entries)) as S
  validateFieldMap(snapshot)
  return snapshot
}
export const string = constructor("string")
export function array<const E extends FieldDefinition>(element: E): ArrayField<E>
export function array<const N extends string, const E extends FieldDefinition>(
  storedName: N & ValidCollectionName<N>,
  element: E,
): ArrayField<E, N>
export function array(
  first: string | FieldDefinition,
  second?: FieldDefinition,
): ArrayField<FieldDefinition, string | undefined> {
  if (typeof first !== "string" && second !== undefined) {
    throw new TypeError(
      "array expects an element field or stored name followed by an element field",
    )
  }
  if (typeof first === "string" && second === undefined) {
    throw new TypeError("array requires an element field definition")
  }
  const element: FieldDefinition | undefined = typeof first === "string" ? second : first
  if (!isField(element)) throw new TypeError("array requires an element field definition")
  return createArrayField(element, typeof first === "string" ? first : undefined)
}
export const number = constructor("number")
export const objectId = constructor("objectId")
export const boolean = constructor("boolean")
export const date = constructor("date")
export const decimal128 = constructor("decimal128")
export const binary = constructor("binary")
export const uuid = constructor("uuid")
export function object<const S extends Shape>(
  fields: S & ValidFields<S>,
): Field<"object", undefined, ObjectDocument<S>, false, false, false, S>
export function object<const N extends string, const S extends Shape>(
  storedName: N & ValidCollectionName<N>,
  fields: S & ValidFields<S>,
): Field<"object", N, ObjectDocument<S>, false, false, false, S>
export function object(
  first: string | Shape,
  second?: Shape,
): Field<"object", string | undefined, Record<string, unknown>, false, false, false, Shape> {
  if (typeof first !== "string" && second !== undefined)
    throw new TypeError("object expects a field map or stored name followed by a field map")
  const fields = (typeof first === "string" ? second : first) as Shape
  const prototype = fields && typeof fields === "object" ? Object.getPrototypeOf(fields) : undefined
  if (
    !fields ||
    typeof fields !== "object" ||
    Array.isArray(fields) ||
    (prototype !== Object.prototype && prototype !== null)
  ) {
    throw new TypeError("object requires a plain field map")
  }
  const snapshot = snapshotFieldMap(fields)
  return new Field(
    "object",
    typeof first === "string" ? first : undefined,
    undefined,
    snapshot,
  ) as Field<"object", string | undefined, Record<string, unknown>, false, false, false, Shape>
}
export function oneOf<const Values extends readonly [string, ...string[]]>(
  values: Values,
): Field<"oneOf", undefined, Values[number]>
export function oneOf<const N extends string, const Values extends readonly [string, ...string[]]>(
  storedName: N & ValidCollectionName<N>,
  values: Values,
): Field<"oneOf", N, Values[number]>
export function oneOf<const Values extends readonly [string, ...string[]]>(
  first: Values | string,
  second?: Values,
): Field<"oneOf", string | undefined, Values[number]> {
  if (typeof first !== "string" && second !== undefined) {
    throw new TypeError("oneOf expects choices or a stored name followed by choices")
  }
  const values = typeof first === "string" ? (second as Values) : first
  const storedName = typeof first === "string" ? first : undefined
  if (!Array.isArray(values)) throw new TypeError("oneOf requires literal strings")
  const length = values.length
  if (length === 0) throw new TypeError("oneOf requires literal strings")
  const choices: string[] = []
  for (let index = 0; index < length; index++) {
    if (!Object.hasOwn(values, index)) throw new TypeError("oneOf requires literal strings")
    const choice = values[index]
    if (typeof choice !== "string") throw new TypeError("oneOf requires literal strings")
    choices.push(choice)
  }
  return new Field("oneOf", storedName, Object.freeze(choices)) as Field<
    "oneOf",
    string | undefined,
    Values[number]
  >
}

class CollectionDefinition<
  Name extends string,
  S extends Shape,
  IncludeUndeclared extends boolean | undefined = undefined,
> {
  // oxlint-disable-next-line no-unused-private-class-members -- Keeps object spreads from satisfying CollectionDefinition.
  private readonly brand = true
  readonly fields: S
  constructor(
    readonly name: Name,
    fields: S,
    readonly includeUndeclared: IncludeUndeclared,
  ) {
    validateName(name)
    let roots = 0
    const snapshot = snapshotFieldMap(fields)
    for (const [key, value] of Object.entries(snapshot)) {
      const field = value
      const target = field.storedName ?? key
      if (target === "_id") {
        roots++
        if (field.kind !== "objectId" || field.isOptional || field.isNullable || field.hasDefault)
          throw new TypeError("Root _id must be an unmodified ObjectId")
      }
    }
    if (roots !== 1) throw new TypeError("Collection definition requires one root ObjectId")
    this.fields = snapshot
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
): CollectionDefinition<N, S, undefined>
export function collection<
  const N extends string,
  const S extends Shape,
  const IncludeUndeclared extends boolean,
>(
  name: N & ValidCollectionName<N>,
  fields: S & ValidFields<S> & ValidRoot<S>,
  options: { readonly includeUndeclared: IncludeUndeclared },
): CollectionDefinition<N, S, IncludeUndeclared>
export function collection(
  name: string,
  fields: Shape,
  options?: { readonly includeUndeclared: boolean },
): CollectionDefinition<string, Shape, boolean | undefined> {
  const includeUndeclared = options?.includeUndeclared
  validateIncludeUndeclared(includeUndeclared)
  return new CollectionDefinition(name, fields, includeUndeclared)
}

type DuplicateCollections<S extends Readonly<Record<string, object>>> = {
  [K in keyof S]: S[K] extends CollectionDefinition<infer N, Shape, boolean | undefined>
    ? {
        [P in Exclude<keyof S, K>]: S[P] extends CollectionDefinition<N, Shape, boolean | undefined>
          ? K
          : never
      }[Exclude<keyof S, K>]
    : never
}[keyof S]
type CollectionSchema<S extends Readonly<Record<string, object>>> =
  DuplicateCollections<S> extends never
    ? {
        [K in keyof S]: S[K] extends CollectionDefinition<string, Shape, boolean | undefined>
          ? S[K]
          : never
      }
    : never
type SchemaFields<S extends Readonly<Record<string, object>>> = {
  readonly [K in keyof S]: S[K] extends CollectionDefinition<string, infer F, boolean | undefined>
    ? F
    : never
}
type BoundInclude<D, C> = C extends boolean ? C : D extends boolean ? D : false
type BoundCollections<
  S extends Readonly<Record<string, object>>,
  DatabaseInclude extends boolean | undefined,
> = {
  readonly [K in keyof S]: S[K] extends CollectionDefinition<
    string,
    infer F,
    infer CollectionInclude
  >
    ? Collection<F, SchemaFields<S>, BoundInclude<DatabaseInclude, CollectionInclude>>
    : never
}

function validateIncludeUndeclared(value: unknown): asserts value is boolean | undefined {
  if (value !== undefined && typeof value !== "boolean")
    throw new TypeError("includeUndeclared must be a boolean")
}

export function mongoshape<
  const S extends Readonly<Record<string, object>>,
  const DatabaseInclude extends boolean | undefined = undefined,
>(
  nativeDb: Db,
  options: {
    readonly schema: S & CollectionSchema<S>
    readonly includeUndeclared?: DatabaseInclude
  },
): BoundCollections<S, DatabaseInclude> {
  const databaseInclude = options.includeUndeclared
  validateIncludeUndeclared(databaseInclude)
  const names = new Set<string>()
  const definitions = Object.entries(options.schema)
  for (const [key, def] of definitions) {
    if (!(def instanceof CollectionDefinition))
      throw new TypeError(`Invalid collection definition: ${key}`)
    if (names.has(def.name)) throw new TypeError(`Duplicate stored collection: ${def.name}`)
    names.add(def.name)
  }
  const registry = Object.fromEntries(
    definitions.map(([key, def]) => [key, { name: def.name, fields: def.fields }]),
  ) as {
    readonly [K in keyof SchemaFields<S>]: {
      readonly name: string
      readonly fields: SchemaFields<S>[K]
    }
  }
  const result: Record<string, Collection<Shape>> = Object.create(null) as Record<
    string,
    Collection<Shape>
  >
  for (const [key, def] of definitions) {
    const includeUndeclared = def.includeUndeclared ?? databaseInclude ?? false
    result[key] = createCollection(
      def.fields,
      nativeDb.collection(def.name),
      registry,
      includeUndeclared,
    )
  }
  return Object.freeze(result) as BoundCollections<S, DatabaseInclude>
}
