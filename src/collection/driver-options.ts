import type { CollationOptions, ClientSession } from "mongodb"
import type { FieldShape } from "../field-model.js"
import { fieldEntries, resolveFieldPath, type IndexFieldPath } from "./field-path.js"
import {
  actualKind,
  inputError,
  ownDataSnapshot,
  plainRecord,
  readOptionValues,
} from "./validation.js"

export type HintDirection = 1 | -1 | "hashed" | "2d" | "2dsphere"
export type Hint<S extends FieldShape> =
  | string
  | import("./constraints.js").AtLeastOne<Partial<Record<IndexFieldPath<S>, HintDirection>>>
type RequiredHintKeys<A> = A extends object
  ? { [K in keyof A]-?: {} extends Pick<A, K> ? never : K }[keyof A]
  : never
type HintAlternativeValid<S extends FieldShape, A> = A extends string
  ? string extends A
    ? true
    : A extends ""
      ? false
      : true
  : A extends object
    ? [RequiredHintKeys<A>] extends [never]
      ? false
      : Exclude<keyof A, IndexFieldPath<S>> extends never
        ? Exclude<A[keyof A], HintDirection | undefined> extends never
          ? true
          : false
        : false
    : false
export type HintOptionConstraint<Option, S extends FieldShape> = false extends (
  Option extends unknown
    ? import("./constraints.js").ValuesAtKey<Option, "hint"> extends infer HintValue
      ? HintValue extends undefined
        ? true
        : HintValue extends unknown
          ? HintAlternativeValid<S, HintValue>
          : never
      : never
    : never
)
  ? never
  : unknown
export type DriverOperationOptions<S extends FieldShape> = {
  readonly session?: ClientSession
  readonly maxTimeMS?: number
  readonly hint?: Hint<S>
  readonly collation?: CollationOptions
}
export type InsertOptions = { readonly session?: ClientSession; readonly maxTimeMS?: number }
export const insertOptionKeys = ["session", "maxTimeMS"] as const

function isHintDirection(value: unknown): value is import("mongodb").IndexDirection {
  return value === 1 || value === -1 || value === "hashed" || value === "2d" || value === "2dsphere"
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
      values.maxTimeMS < 0 ||
      values.maxTimeMS > 2_147_483_647)
  )
    inputError(
      "maxTimeMS",
      "invalidOption",
      "integer from 0 to 2147483647",
      actualKind(values.maxTimeMS),
      undefined,
      operation,
    )
  if (Object.hasOwn(values, "hint")) {
    const hint = values.hint
    if (typeof hint === "string") {
      if (hint.length === 0)
        inputError(
          "hint",
          "invalidOption",
          "nonempty index name",
          "empty string",
          undefined,
          operation,
        )
      values.hint = hint
    } else {
      if (!plainRecord(hint))
        return inputError(
          "hint",
          "invalidOption",
          "index name or key document",
          actualKind(hint),
          undefined,
          operation,
        )
      const hintRecord = hint
      const mapped: Record<string, import("mongodb").IndexDirection> = Object.create(
        null,
      ) as Record<string, import("mongodb").IndexDirection>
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
        if (!isHintDirection(direction))
          return inputError(
            `hint.${path}`,
            "invalidOption",
            "declared field path with a supported index direction",
            actualKind(direction),
            resolved.storedPath,
            operation,
          )
        mapped[resolved.storedPath] = direction
      }
      values.hint = mapped
    }
  }
  if (Object.hasOwn(values, "collation")) {
    const rawCollation = values.collation
    if (!plainRecord(rawCollation))
      return inputError(
        "collation",
        "invalidOption",
        "flat collation object",
        actualKind(rawCollation),
        undefined,
        operation,
      )
    const collation = ownDataSnapshot(rawCollation, operation, "collation", "input")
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
      if (value !== null && typeof value === "object")
        inputError(
          `collation.${key}`,
          "invalidOption",
          "primitive collation value",
          actualKind(value),
          undefined,
          operation,
        )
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
