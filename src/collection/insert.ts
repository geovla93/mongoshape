import { ObjectId } from "mongodb"
import {
  matchesField,
  type FieldShape,
  type InsertDocument,
  type RootIdValue,
} from "../field-model.js"
import type { ExactUnion, InvalidExactAlternative } from "./constraints.js"
import { cloneScalarValue, validateStoredDocument } from "./document.js"
import { joinPath } from "./field-path.js"
import {
  MongoShapeValidationError,
  actualKind,
  inputError,
  withBatchRowIndex,
  typeMismatch,
  plainRecord,
  arrayItems,
  ownDataSnapshot,
} from "./validation.js"

export type ValidInsertBatch<I extends readonly unknown[], S extends FieldShape> = [
  I[number],
] extends [never]
  ? never
  : [I[number]] extends [InsertDocument<S>]
    ? [InvalidExactAlternative<I[number], InsertDocument<S>>] extends [never]
      ? readonly ExactUnion<I[number], InsertDocument<S>>[]
      : never
    : never

function preflightValue(
  field: FieldShape[string],
  value: unknown,
  path: string,
  stored: string,
  operation: string,
  phase: "input" | "default",
): unknown {
  if (value === null && field.isNullable) return null
  if (field.kind === "object" && field.children) {
    if (!plainRecord(value))
      throw typeMismatch(operation, phase, path, stored, "object", actualKind(value))
    return preflightDocument(field.children, value, operation, phase, path, stored)
  }
  if (field.kind === "array" && field.element) {
    if (!Array.isArray(value))
      throw typeMismatch(operation, phase, path, stored, "array", actualKind(value))
    const element = field.element
    return arrayItems(value, operation, phase, path, stored).map((item, index) =>
      preflightValue(element, item, `${path}.${index}`, `${stored}.${index}`, operation, phase),
    )
  }
  if (!matchesField(field.kind, value, field.choices))
    throw typeMismatch(operation, phase, path, stored, field.kind, actualKind(value))
  return phase === "default" ? cloneScalarValue(field, value) : value
}

function preflightDocument(
  fields: FieldShape,
  input: Record<string, unknown>,
  operation: string,
  phase: "input" | "default",
  pathPrefix = "",
  storedPrefix = "",
): Record<string, unknown> {
  const fullPath = pathPrefix || "input"
  const fullStoredPrefix = storedPrefix || undefined
  const snapshot = ownDataSnapshot(input, operation, fullPath, phase, fullStoredPrefix, fields)
  for (const key of Object.keys(snapshot)) {
    if (!Object.hasOwn(fields, key)) {
      const path = joinPath(pathPrefix, key)
      throw new MongoShapeValidationError({
        operation,
        phase,
        path,
        reason: "unknownField",
        expected: "declared field",
        actual: actualKind(snapshot[key]),
      })
    }
  }
  const copy: Record<string, unknown> = Object.create(null) as Record<string, unknown>
  for (const [key, field] of Object.entries(fields)) {
    const path = joinPath(pathPrefix, key)
    const stored = field.storedName ?? key
    const storedPath = joinPath(storedPrefix, stored)
    if (!Object.hasOwn(snapshot, key)) {
      if (
        field.hasDefault ||
        field.isOptional ||
        field.isNullable ||
        (!pathPrefix && (field.storedName ?? key) === "_id" && field.kind === "objectId")
      )
        continue
      throw new MongoShapeValidationError({
        operation,
        phase,
        path,
        reason: "missingField",
        expected: field.kind,
        actual: "missing",
        ...(storedPath === path ? {} : { storedPath }),
      })
    }
    const value = snapshot[key]
    copy[key] = preflightValue(field, value, path, storedPath, operation, phase)
  }
  return copy
}

function preflightReplacementValue(
  field: FieldShape[string],
  value: unknown,
  path: string,
  stored: string,
  operation: string,
): unknown {
  if (value === null && field.isNullable) return null
  if (field.kind === "object" && field.children) {
    if (!plainRecord(value))
      throw typeMismatch(operation, "input", path, stored, "object", actualKind(value))
    return preflightReplacementDocument(field.children, value, operation, path, stored)
  }
  if (field.kind === "array" && field.element) {
    if (!Array.isArray(value))
      throw typeMismatch(operation, "input", path, stored, "array", actualKind(value))
    return arrayItems(value, operation, "input", path, stored).map((item, index) =>
      preflightReplacementValue(
        field.element!,
        item,
        `${path}.${index}`,
        `${stored}.${index}`,
        operation,
      ),
    )
  }
  if (!matchesField(field.kind, value, field.choices))
    throw typeMismatch(operation, "input", path, stored, field.kind, actualKind(value))
  return value
}

function preflightReplacementDocument(
  fields: FieldShape,
  input: Record<string, unknown>,
  operation: string,
  pathPrefix = "",
  storedPrefix = "",
): Record<string, unknown> {
  const snapshot = ownDataSnapshot(
    input,
    operation,
    pathPrefix || "replacement",
    "input",
    storedPrefix || undefined,
    fields,
  )
  const checked: Record<string, unknown> = Object.create(null) as Record<string, unknown>
  for (const key of Object.keys(snapshot))
    if (!Object.hasOwn(fields, key))
      throw new MongoShapeValidationError({
        operation,
        phase: "input",
        path: joinPath(pathPrefix, key),
        reason: "unknownField",
        expected: "declared field",
        actual: actualKind(snapshot[key]),
      })
  for (const [key, field] of Object.entries(fields)) {
    const path = joinPath(pathPrefix, key)
    const stored = field.storedName ?? key
    const storedPath = joinPath(storedPrefix, stored)
    if (!Object.hasOwn(snapshot, key)) {
      if (field.isOptional) continue
      throw new MongoShapeValidationError({
        operation,
        phase: "input",
        path,
        reason: "missingField",
        expected: field.kind,
        actual: "missing",
        ...(storedPath === path ? {} : { storedPath }),
      })
    }
    checked[key] = preflightReplacementValue(field, snapshot[key], path, storedPath, operation)
  }
  return checked
}

export function prepareReplacement(fields: FieldShape, input: Record<string, unknown>) {
  const operation = "replaceOne"
  const root = rootIdKey(fields)
  const replacementFields = Object.fromEntries(
    Object.entries(fields).filter(([key]) => key !== root),
  ) as FieldShape
  const checked = preflightReplacementDocument(replacementFields, input, operation)
  return mapReplacementDocument(replacementFields, checked)
}

function mapReplacementValue(field: FieldShape[string], value: unknown): unknown {
  if (value === null) return null
  if (field.kind === "object" && field.children && plainRecord(value))
    return mapReplacementDocument(field.children, value)
  if (field.kind === "array" && field.element && Array.isArray(value))
    return value.map((item) => mapReplacementValue(field.element!, item))
  return value
}

function mapReplacementDocument(
  fields: FieldShape,
  input: Record<string, unknown>,
): Record<string, unknown> {
  const output: Record<string, unknown> = Object.create(null) as Record<string, unknown>
  for (const [key, field] of Object.entries(fields)) {
    if (!Object.hasOwn(input, key)) continue
    const value = input[key]
    output[field.storedName ?? key] = mapReplacementValue(field, value)
  }
  return output
}

function prepareDocument(
  fields: FieldShape,
  input: Record<string, unknown>,
  operation: string,
  pathPrefix = "",
  storedPrefix = "",
  skipDefaults: ReadonlySet<string> = new Set(),
): Record<string, unknown> {
  const output: Record<string, unknown> = Object.create(null) as Record<string, unknown>
  for (const [key, field] of Object.entries(fields)) {
    const path = joinPath(pathPrefix, key)
    const stored = field.storedName ?? key
    const storedPath = joinPath(storedPrefix, stored)
    if (!Object.hasOwn(input, key)) {
      const skipDefault = [...skipDefaults].some(
        (touched) =>
          touched === path || touched.startsWith(`${path}.`) || path.startsWith(`${touched}.`),
      )
      if (skipDefault && (field.isOptional || (!pathPrefix && stored === "_id"))) continue
      if (skipDefault)
        throw new MongoShapeValidationError({
          operation,
          phase: "input",
          path,
          reason: "missingField",
          expected: field.kind,
          actual: "missing",
          ...(storedPath === path ? {} : { storedPath }),
        })
      if (field.hasDefault && !skipDefault) {
        let raw = field.defaultValue
        if (typeof raw === "function") {
          if (raw.constructor?.name === "AsyncFunction") {
            throw new MongoShapeValidationError({
              operation,
              phase: "default",
              path,
              reason: "invalidDefault",
              expected: "synchronous default",
              actual: "async factory",
              ...(storedPath === path ? {} : { storedPath }),
            })
          }
          if (raw.length !== 0) {
            throw new MongoShapeValidationError({
              operation,
              phase: "default",
              path,
              reason: "invalidDefault",
              expected: "zero-argument synchronous factory",
              actual: "factory with required arguments",
              ...(storedPath === path ? {} : { storedPath }),
            })
          }
          raw = (raw as () => unknown)()
          if (raw instanceof Promise) {
            void raw.catch(() => {})
            throw new MongoShapeValidationError({
              operation,
              phase: "default",
              path,
              reason: "invalidDefault",
              expected: "synchronous default",
              actual: "promise",
              ...(storedPath === path ? {} : { storedPath }),
            })
          }
        }
        const checked = preflightDocument(
          { [key]: field } as FieldShape,
          { [key]: raw },
          operation,
          "default",
          pathPrefix,
          storedPrefix,
        )
        const preparedValue = checked[key]
        output[stored] = prepareFieldValue(field, preparedValue, operation, path, storedPath)
      } else if ((!pathPrefix && stored === "_id") || field.isOptional) continue
      else if (field.isNullable) output[stored] = null
      continue
    }
    const value = input[key]
    output[stored] = prepareFieldValue(field, value, operation, path, storedPath, skipDefaults)
  }
  return output
}

function prepareFieldValue(
  field: FieldShape[string],
  value: unknown,
  operation: string,
  path: string,
  stored: string,
  skipDefaults: ReadonlySet<string> = new Set(),
): unknown {
  if (value === null) return null
  if (field.kind === "object" && field.children && plainRecord(value))
    return prepareDocument(field.children, value, operation, path, stored, skipDefaults)
  if (field.kind === "array" && field.element && Array.isArray(value)) {
    const element = field.element
    return value.map((item, index) =>
      prepareFieldValue(
        element,
        item,
        operation,
        `${path}.${index}`,
        `${stored}.${index}`,
        skipDefaults,
      ),
    )
  }
  return value
}

function rootIdKey(fields: FieldShape): string {
  const idField = Object.entries(fields).find(([key, field]) => (field.storedName ?? key) === "_id")
  if (!idField) throw new TypeError("Collection definition has no root ID")
  return idField[0]
}

function prepareRow(
  fields: FieldShape,
  supplied: Record<string, unknown>,
  operation: "insertOne" | "insertMany",
  rootKey?: string,
) {
  const document = prepareDocument(fields, supplied, operation)
  const key = rootKey ?? rootIdKey(fields)
  const rootField = fields[key]!
  const rootId = Object.hasOwn(supplied, key)
    ? supplied[key]
    : rootField.kind === "objectId"
      ? new ObjectId()
      : undefined
  if (rootId === undefined) throw new TypeError("Custom root identifiers are required")
  document._id = rootId
  validateStoredDocument(fields, document, operation, "input")
  return { document, rootId }
}

export function prepareInsert<S extends FieldShape>(fields: S, input: Record<string, unknown>) {
  const supplied = preflightDocument(fields, input, "insertOne", "input")
  return prepareRow(fields, supplied, "insertOne") as {
    document: Record<string, unknown>
    rootId: RootIdValue<S>
  }
}

export function prepareUpdateUpsert(
  fields: FieldShape,
  input: Record<string, unknown>,
  operation: "updateOne" | "updateMany",
  skipDefaults: ReadonlySet<string> = new Set(),
) {
  const supplied = preflightDocument(fields, input, operation, "input")
  const document = prepareDocument(fields, supplied, operation, "", "", skipDefaults)
  const key = rootIdKey(fields)
  const rootField = fields[key]!
  if (!Object.hasOwn(supplied, key)) {
    if (rootField.kind === "objectId") document._id = new ObjectId()
    else
      throw new MongoShapeValidationError({
        operation,
        phase: "input",
        path: key,
        reason: "missingField",
        expected: rootField.kind,
        actual: "missing",
        ...(rootField.storedName && rootField.storedName !== key
          ? { storedPath: rootField.storedName }
          : {}),
      })
  }
  validateStoredDocument(fields, document, operation, "input")
  return document
}

export function prepareInsertBatch(fields: FieldShape, inputs: readonly unknown[]) {
  // Validate every caller supplied value before invoking any insert default.
  const supplied: Record<string, unknown>[] = []
  arrayItems(inputs, "insertMany", "input", "inputs", "inputs", (input, rowIndex) =>
    supplied.push(
      withBatchRowIndex(rowIndex, () => {
        if (!plainRecord(input))
          return inputError(
            `inputs.${rowIndex}`,
            "invalidInput",
            "plain object",
            actualKind(input),
            undefined,
            "insertMany",
          )
        return preflightDocument(fields, input, "insertMany", "input")
      }),
    ),
  )

  const rootKey = rootIdKey(fields)
  return supplied.map((item, rowIndex) =>
    withBatchRowIndex(rowIndex, () => prepareRow(fields, item, "insertMany", rootKey).document),
  )
}
