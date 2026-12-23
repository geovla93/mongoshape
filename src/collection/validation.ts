import { Binary, ClientSession, Decimal128, Long, ObjectId, UUID } from "mongodb"
import type { FieldShape } from "../field-model.js"

export class MongoShapeValidationError extends Error {
  declare readonly storedPath?: string
  declare readonly rowIndex?: number

  constructor(details: {
    operation: string
    phase: "input" | "default" | "result"
    path: string
    reason: string
    expected: string
    actual: string
    storedPath?: string
  }) {
    super(
      `${details.operation} ${details.phase} validation failed at ${details.path}: expected ${details.expected}, got ${details.actual}`,
    )
    this.operation = details.operation
    this.phase = details.phase
    this.path = details.path
    this.reason = details.reason
    this.expected = details.expected
    this.actual = details.actual
    this.name = "MongoShapeValidationError"
    if (details.storedPath !== undefined && details.storedPath !== details.path)
      this.storedPath = details.storedPath
  }
  readonly operation: string
  readonly phase: "input" | "default" | "result"
  readonly path: string
  readonly reason: string
  readonly expected: string
  readonly actual: string
}

export const actualKind = (value: unknown): string => {
  if (value === null) return "null"
  if (Array.isArray(value)) return "array"
  if (value instanceof ObjectId) return "ObjectId"
  if (value instanceof Decimal128) return "Decimal128"
  if (value instanceof UUID) return "UUID"
  if (value instanceof Binary) return "Binary"
  if (value instanceof Long) return "Long"
  return typeof value
}

export const typeMismatch = (
  operation: string,
  phase: "input" | "default" | "result",
  path: string,
  storedPath: string,
  expected: string,
  actual: string,
): MongoShapeValidationError =>
  new MongoShapeValidationError({
    operation,
    phase,
    path,
    reason: "typeMismatch",
    expected,
    actual,
    storedPath,
  })

export const inputError = (
  path: string,
  reason: string,
  expected: string,
  actual: string,
  storedPath?: string,
  operation = "findOne",
): never => {
  throw new MongoShapeValidationError({
    operation,
    phase: "input",
    path,
    reason,
    expected,
    actual,
    ...(storedPath === undefined ? {} : { storedPath }),
  })
}

const batchError = (error: unknown, rowIndex: number): unknown => {
  if (error instanceof MongoShapeValidationError && error.rowIndex === undefined)
    Object.defineProperty(error, "rowIndex", { value: rowIndex, enumerable: true })
  return error
}

export const withBatchRowIndex = <T>(rowIndex: number, validate: () => T): T => {
  try {
    return validate()
  } catch (error) {
    throw batchError(error, rowIndex)
  }
}

export const plainRecord = (value: unknown): value is Record<string, unknown> => {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false
  const prototype = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

export const ownKeys = (value: object): (string | symbol)[] => Reflect.ownKeys(value)

export function arrayItems(
  value: readonly unknown[],
  operation: string,
  phase: "input" | "default" | "result",
  path: string,
  storedPath: string,
  visit?: (item: unknown, index: number) => void,
): unknown[] {
  const keys = ownKeys(value)
  const hasExtraKey = keys.some(
    (key) =>
      typeof key !== "string" ||
      (key !== "length" && (!/^(0|[1-9]\d*)$/.test(key) || Number(key) >= value.length)),
  )
  if (hasExtraKey) {
    throw new MongoShapeValidationError({
      operation,
      phase,
      path,
      ...(storedPath === path ? {} : { storedPath }),
      reason: "invalidArray",
      expected: "dense array without extra properties",
      actual: "array",
    })
  }
  const items: unknown[] = []
  for (let index = 0; index < value.length; index++) {
    const readItem = (): unknown => {
      if (!Object.hasOwn(value, index)) {
        throw new MongoShapeValidationError({
          operation,
          phase,
          path: `${path}.${index}`,
          storedPath: `${storedPath}.${index}`,
          reason: "sparseArray",
          expected: "array element",
          actual: "missing",
        })
      }
      const descriptor = Object.getOwnPropertyDescriptor(value, String(index))
      if (!descriptor || !("value" in descriptor)) {
        throw new MongoShapeValidationError({
          operation,
          phase,
          path: `${path}.${index}`,
          storedPath: `${storedPath}.${index}`,
          reason: "invalidArrayElement",
          expected: "data property",
          actual: "accessor",
        })
      }
      return descriptor.value
    }
    const item = visit ? withBatchRowIndex(index, readItem) : readItem()
    items.push(item)
    visit?.(item, index)
  }
  return items
}

export const ownDataSnapshot = (
  value: Record<string, unknown>,
  operation: string,
  label: string,
  phase: "input" | "default" = "input",
  storedPath?: string,
  fields?: FieldShape,
): Record<string, unknown> => {
  const snapshot: Record<string, unknown> = Object.create(null) as Record<string, unknown>
  for (const key of ownKeys(value)) {
    if (typeof key !== "string") {
      throw new MongoShapeValidationError({
        operation,
        phase,
        path: label,
        reason: "unsupportedKey",
        expected: "string keys",
        actual: "symbol",
        ...(storedPath ? { storedPath } : {}),
      })
    }
    const descriptor = Object.getOwnPropertyDescriptor(value, key)
    if (!descriptor || !("value" in descriptor)) {
      const path = label === "input" ? key : `${label}.${key}`
      const mapped = fields?.[key]?.storedName ?? key
      const fullStored = storedPath ? `${storedPath}.${mapped}` : mapped
      throw new MongoShapeValidationError({
        operation,
        phase,
        path,
        reason: "invalidInput",
        expected: "data property",
        actual: "accessor",
        ...(fullStored === path ? {} : { storedPath: fullStored }),
      })
    }
    snapshot[key] = descriptor.value
  }
  return snapshot
}

export type SessionOptions = { readonly session?: ClientSession }

export function readOptionValues(
  options: unknown,
  operation: string,
  allowed: readonly string[],
): Record<string, unknown> | undefined {
  if (options === undefined) return undefined
  if (!plainRecord(options)) {
    return inputError(
      "options",
      "invalidOptions",
      "plain object",
      actualKind(options),
      undefined,
      operation,
    )
  }
  const values = ownDataSnapshot(options, operation, "options")
  for (const key of Object.keys(values)) {
    if (!allowed.includes(key)) {
      inputError(
        key,
        "unsupportedOption",
        allowed.join(" or "),
        actualKind(values[key]),
        undefined,
        operation,
      )
    }
  }
  if (Object.hasOwn(values, "session") && !(values.session instanceof ClientSession)) {
    inputError(
      "session",
      "invalidOption",
      "ClientSession",
      actualKind(values.session),
      undefined,
      operation,
    )
  }
  return values
}

export function validateSessionOptions(
  options: SessionOptions | undefined,
  operation: string,
): ClientSession | undefined {
  return readOptionValues(options, operation, ["session"])?.session as ClientSession | undefined
}
