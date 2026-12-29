import { Binary, Decimal128, ObjectId, UUID } from "mongodb"
import {
  matchesField,
  type DocumentOf,
  type FieldShape,
  type FieldValueOf,
} from "../field-model.js"
import { joinPath } from "./field-path.js"
import {
  MongoShapeValidationError,
  actualKind,
  typeMismatch,
  plainRecord,
  arrayItems,
} from "./validation.js"

export type ScalarValue<F> =
  | FieldValueOf<F>
  | (F extends { readonly isNullable: true } ? null : never)

export const bsonReadOptions = {
  useBigInt64: false,
  promoteLongs: true,
  promoteValues: true,
  promoteBuffers: false,
  raw: false,
} as const

export function validateStoredDocument<S extends FieldShape>(
  fields: S,
  raw: Record<string, unknown>,
  operation: string,
  phase: "input" | "result",
  includeUndeclared = false,
  prefix = "",
  storedPrefix = "",
): DocumentOf<S> {
  const outputEntries: [string, unknown][] = []
  const storedNames = includeUndeclared ? new Set<string>() : undefined
  for (const [key, field] of Object.entries(fields)) {
    const stored = field.storedName ?? key
    storedNames?.add(stored)
    const path = joinPath(prefix, key)
    const fullStored = joinPath(storedPrefix, stored)
    if (!Object.hasOwn(raw, stored)) {
      if (field.isOptional) continue
      throw new MongoShapeValidationError({
        operation,
        phase,
        path,
        reason: "missingField",
        expected: field.kind,
        actual: "missing",
        ...(fullStored === path ? {} : { storedPath: fullStored }),
      })
    }
    const value: unknown = raw[stored]
    if (value === null && field.isNullable) {
      outputEntries.push([key, null])
      continue
    }
    const checked = validateFieldValue(
      field,
      value,
      path,
      fullStored,
      operation,
      phase,
      includeUndeclared,
    )
    outputEntries.push([key, checked])
  }
  if (storedNames) {
    for (const [name, value] of Object.entries(raw)) {
      if (!storedNames.has(name) && !Object.hasOwn(fields, name)) outputEntries.push([name, value])
    }
  }
  return Object.fromEntries(outputEntries) as DocumentOf<S>
}

function validateFieldValue(
  field: FieldShape[string],
  value: unknown,
  key: string,
  stored: string,
  operation: string,
  phase: "input" | "result",
  includeUndeclared: boolean,
): unknown {
  if (field.kind === "array" && field.element) {
    if (!Array.isArray(value))
      throw typeMismatch(operation, phase, key, stored, "array", actualKind(value))
    const element = field.element
    return arrayItems(value, operation, phase, key, stored).map((item, index) => {
      const itemPath = `${key}.${index}`
      const itemStored = `${stored}.${index}`
      if (item === null && element.isNullable) return null
      return validateFieldValue(
        element,
        item,
        itemPath,
        itemStored,
        operation,
        phase,
        includeUndeclared,
      )
    })
  }
  if (field.kind === "object" && field.children) {
    if (!plainRecord(value))
      throw typeMismatch(operation, phase, key, stored, "object", actualKind(value))
    return validateStoredDocument(
      field.children,
      value,
      operation,
      phase,
      includeUndeclared,
      key,
      stored,
    )
  }
  if (!matchesField(field.kind, value, field.choices)) {
    throw typeMismatch(operation, phase, key, stored, field.kind, actualKind(value))
  }
  return value
}

export function cloneScalarValue(field: FieldShape[string], value: unknown): unknown {
  if (value === null || typeof value !== "object") return value
  if (field.kind === "date" && value instanceof Date) return new Date(value.getTime())
  if (field.kind === "objectId" && value instanceof ObjectId)
    return new ObjectId(Buffer.from(value.id))
  if (field.kind === "decimal128" && value instanceof Decimal128)
    return new Decimal128(Buffer.from(value.bytes))
  if (field.kind === "binary" && value instanceof Binary)
    return new Binary(Buffer.from(value.buffer.subarray(0, value.position)), value.sub_type)
  if (field.kind === "uuid" && value instanceof UUID) return new UUID(Buffer.from(value.id))
  return value
}
