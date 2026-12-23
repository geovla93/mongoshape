import { Binary, Decimal128, ObjectId, UUID } from "mongodb"

export type FieldKind =
  | "object"
  | "array"
  | "string"
  | "number"
  | "boolean"
  | "date"
  | "objectId"
  | "decimal128"
  | "binary"
  | "uuid"
  | "oneOf"
export type FieldValue = {
  object: Record<string, unknown>
  array: unknown[]
  string: string
  number: number
  boolean: boolean
  date: Date
  objectId: ObjectId
  decimal128: Decimal128
  binary: Binary
  uuid: UUID
  oneOf: string
}
const fieldBrand = Symbol("field")
const valueType = Symbol("field value type")
export class Field<
  K extends FieldKind = FieldKind,
  Stored extends string | undefined = string | undefined,
  Value = FieldValue[K],
  Optional extends boolean = false,
  Nullable extends boolean = false,
  HasDefault extends boolean = false,
  Children extends FieldShape | undefined = undefined,
  Element extends Field<any, any, any, any, any, any, any, any> | undefined = undefined,
> {
  private readonly [fieldBrand] = true
  declare readonly [valueType]: Value
  constructor(
    readonly kind: K,
    readonly storedName: Stored,
    readonly choices?: readonly string[],
    readonly children?: Children,
    readonly element?: Element,
    readonly isOptional = false as Optional,
    readonly isNullable = false as Nullable,
    readonly hasDefault = false as HasDefault,
    readonly defaultValue?: unknown,
  ) {
    if (
      storedName !== undefined &&
      (typeof storedName !== "string" ||
        !storedName ||
        storedName.includes(".") ||
        storedName.startsWith("$") ||
        storedName.includes("\0"))
    ) {
      throw new TypeError("Invalid MongoDB name")
    }
    Object.freeze(this)
  }
  optional(): Field<K, Stored, Value, true, Nullable, HasDefault, Children, Element> {
    return new Field(this.kind, this.storedName, this.choices, this.children, this.element, true, this.isNullable, this.hasDefault, this.defaultValue)
  }
  nullable(): Field<K, Stored, Value, Optional, true, HasDefault, Children, Element> {
    return new Field(this.kind, this.storedName, this.choices, this.children, this.element, this.isOptional, true, this.hasDefault, this.defaultValue)
  }
  default<
    D extends FieldInsertValue<K, Value, Children> | (Nullable extends true ? null : never),
  >(
    value: D | (() => D),
  ): Field<K, Stored, Value, Optional, Nullable, true, Children, Element> {
    return new Field(this.kind, this.storedName, this.choices, this.children, this.element, this.isOptional, this.isNullable, true, value)
  }
}
export function createField<K extends FieldKind, Stored extends string | undefined>(
  kind: K,
  storedName: Stored,
  choices?: readonly string[],
): Field<K, Stored> {
  return new Field(kind, storedName, choices)
}
export type ArrayItem<F extends Field<any, any, any, any, any, any, any>> = FieldValueOf<F> | (F extends { readonly isNullable: true } ? null : never)
export type ArrayValue<E extends Field<any, any, any, any, any, any, any>> = ArrayItem<E>[]
export function createArrayField<E extends Field<any, any, any, any, any, any, any, any>, Stored extends string | undefined = undefined>(element: E, storedName?: Stored): Field<"array", Stored, ArrayValue<E>, false, false, false, undefined, E> {
  return new Field("array", storedName, undefined, undefined, element) as Field<"array", Stored, ArrayValue<E>, false, false, false, undefined, E>
}
export function isField(value: unknown): value is Field {
  return value instanceof Field
}
// Collection shapes contain fields with any modifier state. Keep the runtime
// default generic arguments on Field useful for newly constructed fields, but
// do not constrain a declared shape to those defaults.
export interface FieldShape {
  readonly [key: string]: Field<FieldKind, string | undefined, unknown, boolean, boolean, boolean, FieldShape | undefined, any>
}
export type FieldValueOf<F> = F extends { readonly [valueType]: infer Value } ? Value : never
type FieldInsertValue<K, Value, Children> = K extends "object"
  ? NonNullable<Children> extends FieldShape ? InsertDocument<NonNullable<Children>, false> : Value
  : Value
type IsOptional<F> = F extends { readonly isOptional: infer O } ? O : false
type IsNullable<F> = F extends { readonly isNullable: infer N } ? N : false
type HasInsertDefault<F> = F extends { readonly hasDefault: infer D } ? D : false
type FullValue<F> = FieldValueOf<F> | (IsNullable<F> extends true ? null : never)
type InsertValueOf<F> = F extends { readonly kind: "object"; readonly children?: infer C }
  ? NonNullable<C> extends FieldShape ? InsertDocument<NonNullable<C>, false> : FieldValueOf<F>
  : F extends Field<"array", any, any, any, any, any, any, infer E>
    ? E extends Field<any, any, any, any, any, any, any, any>
      ? (E extends Field<"object", any, any, any, any, any, infer C, any> ? NonNullable<C> extends FieldShape ? InsertDocument<NonNullable<C>, false> : FieldValueOf<E> : FieldValueOf<E> | (E extends { readonly isNullable: true } ? null : never))[]
      : FieldValueOf<F>
  : FieldValueOf<F>
type Simplify<T> = { [K in keyof T]: T[K] }
export type DocumentOf<S extends FieldShape> = Simplify<{
  -readonly [K in keyof S as IsOptional<S[K]> extends true ? never : K]: FullValue<S[K]>
} & {
  -readonly [K in keyof S as IsOptional<S[K]> extends true ? K : never]?: FullValue<S[K]>
}>
export type RootKey<S extends FieldShape> = {
  [K in keyof S]: S[K] extends { readonly storedName: "_id" }
    ? K
    : K extends "_id"
      ? S[K] extends { readonly storedName: undefined }
        ? K
        : never
      : never
}[keyof S]
type InsertOptionalKeys<S extends FieldShape, Root extends boolean> = {
  [K in keyof S]: IsOptional<S[K]> extends true
    ? K
    : IsNullable<S[K]> extends true
      ? K
      : HasInsertDefault<S[K]> extends true
        ? K
        : Root extends true
          ? K extends RootKey<S> ? K : never
          : never
}[keyof S]
export type InsertDocument<S extends FieldShape, Root extends boolean = true> = Simplify<{
  -readonly [K in Exclude<keyof S, InsertOptionalKeys<S, Root>>]: InsertValueOf<S[K]>
} & {
  -readonly [K in InsertOptionalKeys<S, Root>]?: InsertValueOf<S[K]> | (IsNullable<S[K]> extends true ? null : never)
}>
export function matchesField(kind: FieldKind, value: unknown, choices?: readonly string[]): boolean {
  if (kind === "object") return value !== null && typeof value === "object" && !Array.isArray(value)
  if (kind === "array") return Array.isArray(value)
  if (kind === "objectId") return value instanceof ObjectId
  if (kind === "decimal128") return value instanceof Decimal128
  if (kind === "binary") return value instanceof Binary
  if (kind === "uuid") return value instanceof UUID
  if (kind === "date") return value instanceof Date && !Number.isNaN(value.getTime())
  if (kind === "oneOf") return typeof value === "string" && choices?.includes(value) === true
  return typeof value === kind
}
