import { ObjectId } from "mongodb"

export type FieldKind = "string" | "number" | "objectId"
export type FieldValue = { string: string; number: number; objectId: ObjectId }
export interface Field<K extends FieldKind = FieldKind, Stored extends string | undefined = string | undefined> {
  readonly kind: K
  readonly storedName: Stored
}
export type FieldShape = Readonly<Record<string, Field<FieldKind>>>
export type FieldValueOf<F> = F extends Field<infer K> ? FieldValue[K] : never
export type DocumentOf<S extends FieldShape> = { -readonly [K in keyof S]: FieldValueOf<S[K]> }
export function matchesField(kind: FieldKind, value: unknown): boolean {
  return kind === "objectId" ? value instanceof ObjectId : typeof value === kind
}
