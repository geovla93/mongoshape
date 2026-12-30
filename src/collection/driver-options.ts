import type { CollationOptions, ClientSession } from "mongodb"
import type { FieldShape } from "../field-model.js"
import { fieldEntries, resolveFieldPath, type ScalarFieldPath } from "./field-path.js"
import {
  actualKind,
  inputError,
  ownDataSnapshot,
  plainRecord,
  readOptionValues,
} from "./validation.js"

export type Hint<S extends FieldShape> = string | Partial<Record<ScalarFieldPath<S>, 1 | -1>>
export type DriverOperationOptions<S extends FieldShape> = {
  readonly session?: ClientSession
  readonly maxTimeMS?: number
  readonly hint?: Hint<S>
  readonly collation?: CollationOptions
}
export type InsertOptions = { readonly session?: ClientSession; readonly maxTimeMS?: number }

function snapshotDocument(
  value: unknown,
  path: string,
  operation: string,
): Record<string, unknown> {
  if (!plainRecord(value))
    return inputError(
      path,
      "invalidOption",
      "plain object",
      actualKind(value),
      undefined,
      operation,
    )
  const result: Record<string, unknown> = Object.create(null) as Record<string, unknown>
  const entries = ownDataSnapshot(value, operation, path, "input")
  for (const [key, item] of Object.entries(entries)) {
    if (plainRecord(item)) result[key] = snapshotDocument(item, `${path}.${key}`, operation)
    else if (Array.isArray(item)) result[key] = item.slice()
    else result[key] = item
  }
  return result
}

export function validateDriverOptions(
  fields: FieldShape,
  options: unknown,
  operation: string,
  allowed: readonly string[],
): Record<string, unknown> {
  const values = readOptionValues(options, operation, allowed) ?? {}
  if (
    Object.hasOwn(values, "maxTimeMS") &&
    (typeof values.maxTimeMS !== "number" ||
      !Number.isInteger(values.maxTimeMS) ||
      values.maxTimeMS < 0)
  )
    inputError(
      "maxTimeMS",
      "invalidOption",
      "nonnegative integer",
      actualKind(values.maxTimeMS),
      undefined,
      operation,
    )
  if (Object.hasOwn(values, "hint")) {
    const hint = values.hint
    if (typeof hint === "string") values.hint = hint
    else {
      if (!plainRecord(hint))
        inputError(
          "hint",
          "invalidOption",
          "index name or key document",
          actualKind(hint),
          undefined,
          operation,
        )
      const hintRecord = hint as Record<string, unknown>
      const mapped: Record<string, 1 | -1> = Object.create(null) as Record<string, 1 | -1>
      const keys = Reflect.ownKeys(hintRecord)
      if (keys.length === 0)
        inputError(
          "hint",
          "invalidOption",
          "nonempty index key document",
          "empty object",
          undefined,
          operation,
        )
      for (const [path, direction] of fieldEntries(
        hintRecord,
        operation as import("./field-path.js").FieldPathOperation,
        "hint",
        undefined,
        fields,
        "invalidOption",
        keys,
      )) {
        const resolved = resolveFieldPath(
          fields,
          path,
          operation as import("./field-path.js").FieldPathOperation,
          `hint.${path}`,
          "string",
          "invalidOption",
        )
        if (
          resolved.field.kind === "object" ||
          resolved.field.kind === "array" ||
          (direction !== 1 && direction !== -1)
        )
          inputError(
            `hint.${path}`,
            "invalidOption",
            "scalar field path with direction 1 or -1",
            actualKind(direction),
            resolved.storedPath,
            operation,
          )
        mapped[resolved.storedPath] = direction as 1 | -1
      }
      values.hint = mapped
    }
  }
  if (Object.hasOwn(values, "collation")) {
    const collation = snapshotDocument(values.collation, "collation", operation)
    const accepted = new Set([
      "locale",
      "caseLevel",
      "caseFirst",
      "strength",
      "numericOrdering",
      "alternate",
      "maxVariable",
      "normalization",
      "backwards",
    ])
    for (const [key, value] of Object.entries(collation)) {
      if (!accepted.has(key))
        inputError(
          `collation.${key}`,
          "unsupportedOption",
          [...accepted].join(" or "),
          actualKind(value),
          undefined,
          operation,
        )
      if (
        ["caseLevel", "numericOrdering", "normalization", "backwards"].includes(key) &&
        typeof value !== "boolean"
      )
        inputError(
          `collation.${key}`,
          "invalidOption",
          "boolean",
          actualKind(value),
          undefined,
          operation,
        )
      if (
        key === "strength" &&
        (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 5)
      )
        inputError(
          `collation.${key}`,
          "invalidOption",
          "integer from 1 to 5",
          actualKind(value),
          undefined,
          operation,
        )
      if (key === "caseFirst" && value !== "upper" && value !== "lower" && value !== "off")
        inputError(
          `collation.${key}`,
          "invalidOption",
          "upper, lower or off",
          actualKind(value),
          undefined,
          operation,
        )
      if (key === "alternate" && value !== "non-ignorable" && value !== "shifted")
        inputError(
          `collation.${key}`,
          "invalidOption",
          "non-ignorable or shifted",
          actualKind(value),
          undefined,
          operation,
        )
      if (key === "maxVariable" && value !== "punct" && value !== "space")
        inputError(
          `collation.${key}`,
          "invalidOption",
          "punct or space",
          actualKind(value),
          undefined,
          operation,
        )
    }
    if (typeof collation.locale !== "string" || collation.locale.length === 0)
      inputError(
        "collation.locale",
        "invalidOption",
        "nonempty locale string",
        actualKind(collation.locale),
        undefined,
        operation,
      )
    values.collation = collation
  }
  if (
    Object.hasOwn(values, "batchSize") &&
    (typeof values.batchSize !== "number" ||
      !Number.isInteger(values.batchSize) ||
      values.batchSize < 0)
  )
    inputError(
      "batchSize",
      "invalidOption",
      "nonnegative integer",
      actualKind(values.batchSize),
      undefined,
      operation,
    )
  if (Object.hasOwn(values, "allowDiskUse") && typeof values.allowDiskUse !== "boolean")
    inputError(
      "allowDiskUse",
      "invalidOption",
      "boolean",
      actualKind(values.allowDiskUse),
      undefined,
      operation,
    )
  return values
}
