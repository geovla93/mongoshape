import { Binary, Decimal128, ObjectId, UUID } from "mongodb"

export type FieldKind =
  | "object"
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
export class Field<
  K extends FieldKind = FieldKind,
  Stored extends string | undefined = string | undefined,
  Value = FieldValue[K],
  Optional extends boolean = false,
  Nullable extends boolean = false,
  HasDefault extends boolean = false,
> {
  private readonly [fieldBrand] = true
  declare private readonly valueType: Value
  constructor(
    readonly kind: K,
    readonly storedName: Stored,
    readonly choices?: readonly string[],
    readonly children?: FieldShape,
    readonly element?: Field,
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
  optionalField(): Field<K, Stored, Value, true, Nullable, HasDefault> {
    return new Field(this.kind, this.storedName, this.choices, this.children, this.element, true, this.isNullable, this.hasDefault, this.defaultValue)
  }
  nullableField(): Field<K, Stored, Value, Optional, true, HasDefault> {
    return new Field(this.kind, this.storedName, this.choices, this.children, this.element, this.isOptional, true, this.hasDefault, this.defaultValue)
  }
  defaultField<D extends Value | (Nullable extends true ? null : never)>(value: D | (() => D)): Field<K, Stored, Value, Optional, Nullable, true> {
    return new Field(this.kind, this.storedName, this.choices, this.children, this.element, this.isOptional, this.isNullable, true, value)
  }
  optional(): Field<K, Stored, Value, true, Nullable, HasDefault> { return this.optionalField() }
  nullable(): Field<K, Stored, Value, Optional, true, HasDefault> { return this.nullableField() }
  default<D extends Value | (Nullable extends true ? null : never)>(value: D | (() => D)): Field<K, Stored, Value, Optional, Nullable, true> { return this.defaultField(value) }
}
export function createField<K extends FieldKind, Stored extends string | undefined>(
  kind: K,
  storedName: Stored,
  choices?: readonly string[],
): Field<K, Stored> {
  return new Field(kind, storedName, choices)
}
export function isField(value: unknown): value is Field {
  return value instanceof Field
}
export type FieldShape = Readonly<Record<string, Field<FieldKind>>>
export type FieldValueOf<F> = F extends Field<FieldKind, string | undefined, infer Value>
  ? Value
  : never
export type DocumentOf<S extends FieldShape> = {
  -readonly [K in keyof S as S[K] extends Field<FieldKind, string | undefined, unknown, true> ? never : K]: FieldValueOf<S[K]> | (S[K] extends Field<FieldKind, string | undefined, unknown, boolean, true> ? null : never)
} & {
  -readonly [K in keyof S as S[K] extends Field<FieldKind, string | undefined, unknown, true> ? K : never]?: FieldValueOf<S[K]> | (S[K] extends Field<FieldKind, string | undefined, unknown, boolean, true> ? null : never)
}
export type RootKey<S extends FieldShape> = {
  [K in keyof S]: S[K] extends { readonly storedName: "_id" }
    ? K
    : K extends "_id"
      ? S[K] extends { readonly storedName: undefined }
        ? K
        : never
      : never
}[keyof S]
export type InsertDocument<S extends FieldShape> = {
  -readonly [K in Exclude<keyof S, RootKey<S>> as S[K] extends Field<FieldKind, string | undefined, unknown, true> ? never : K]: FieldValueOf<S[K]> | (S[K] extends Field<FieldKind, string | undefined, unknown, boolean, true> ? null : never)
} & {
  -readonly [K in keyof S as K extends RootKey<S> ? K : S[K] extends Field<FieldKind, string | undefined, unknown, true> | Field<FieldKind, string | undefined, unknown, boolean, boolean, true> ? K : never]?: FieldValueOf<S[K]> | (S[K] extends Field<FieldKind, string | undefined, unknown, boolean, true> ? null : never)
}
export function matchesField(kind: FieldKind, value: unknown, choices?: readonly string[]): boolean {
  if (kind === "object") return value !== null && typeof value === "object" && !Array.isArray(value)
  if (kind === "objectId") return value instanceof ObjectId
  if (kind === "decimal128") return value instanceof Decimal128
  if (kind === "binary") return value instanceof Binary
  if (kind === "uuid") return value instanceof UUID
  if (kind === "date") return value instanceof Date && !Number.isNaN(value.getTime())
  if (kind === "oneOf") return typeof value === "string" && choices?.includes(value) === true
  return typeof value === kind
}
