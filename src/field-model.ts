import { ObjectId } from "mongodb"

export type FieldKind = "string" | "number" | "objectId"
export type FieldValue = { string: string; number: number; objectId: ObjectId }
const fieldBrand = Symbol("field")
export class Field<
  K extends FieldKind = FieldKind,
  Stored extends string | undefined = string | undefined,
> {
  private readonly [fieldBrand] = true
  constructor(
    readonly kind: K,
    readonly storedName: Stored,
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
): Field<K, Stored> {
  return new Field(kind, storedName)
}
export function isField(value: unknown): value is Field {
  return value instanceof Field
}
export type FieldShape = Readonly<Record<string, Field<FieldKind>>>
export type FieldValueOf<F> = F extends Field<infer K> ? FieldValue[K] : never
export type DocumentOf<S extends FieldShape> = { -readonly [K in keyof S]: FieldValueOf<S[K]> }
export function matchesField(kind: FieldKind, value: unknown): boolean {
  return kind === "objectId" ? value instanceof ObjectId : typeof value === kind
}
