import { Binary, Decimal128, ObjectId, UUID } from "mongodb"

export type FieldKind =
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
> {
  private readonly [fieldBrand] = true
  declare private readonly valueType: Value
  constructor(
    readonly kind: K,
    readonly storedName: Stored,
    readonly choices?: readonly string[],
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
  -readonly [K in keyof S]: FieldValueOf<S[K]>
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
  -readonly [K in Exclude<keyof S, RootKey<S>>]: FieldValueOf<S[K]>
} & {
  -readonly [K in RootKey<S>]?: FieldValueOf<S[K]>
}
export function matchesField(kind: FieldKind, value: unknown, choices?: readonly string[]): boolean {
  if (kind === "objectId") return value instanceof ObjectId
  if (kind === "decimal128") return value instanceof Decimal128
  if (kind === "binary") return value instanceof Binary
  if (kind === "uuid") return value instanceof UUID
  if (kind === "date") return value instanceof Date && !Number.isNaN(value.getTime())
  if (kind === "oneOf") return typeof value === "string" && choices?.includes(value) === true
  return typeof value === kind
}
