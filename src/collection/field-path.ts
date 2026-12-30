import type { FieldShape } from "../field-model.js"
import { MongoShapeValidationError, inputError, ownKeys } from "./validation.js"

export type ScalarFieldPath<S extends FieldShape, Prefix extends string = ""> = {
  [K in keyof S & string]: S[K] extends { readonly kind: "object"; readonly children?: infer C }
    ? C extends FieldShape
      ? ScalarFieldPath<C, `${Prefix}${K}.`>
      : never
    : S[K] extends { readonly kind: "array" }
      ? never
      : `${Prefix}${K}`
}[keyof S & string]

export type IndexFieldPath<S extends FieldShape, Prefix extends string = ""> = {
  [K in keyof S & string]: S[K] extends { readonly kind: "object"; readonly children?: infer C }
    ? `${Prefix}${K}` | (C extends FieldShape ? IndexFieldPath<C, `${Prefix}${K}.`> : never)
    : `${Prefix}${K}`
}[keyof S & string]

export type FieldAtPath<
  S extends FieldShape,
  Path extends string,
> = Path extends `${infer Head}.${infer Tail}`
  ? Head extends keyof S
    ? S[Head] extends { readonly kind: "object"; readonly children?: infer Children }
      ? Children extends FieldShape
        ? FieldAtPath<Children, Tail>
        : never
      : never
    : never
  : Path extends keyof S
    ? S[Path]
    : never

export type FieldPathOperation =
  | "find"
  | "findOne"
  | "countDocuments"
  | "distinct"
  | "updateOne"
  | "updateMany"
  | "replaceOne"
  | "deleteOne"
  | "deleteMany"
  | "aggregate"

export const joinPath = (prefix: string, key: string): string => (prefix ? `${prefix}.${key}` : key)

export function* fieldEntries(
  value: Record<string, unknown>,
  operation: FieldPathOperation,
  path: string,
  storedPath?: string,
  fields?: FieldShape,
  accessorReason = "invalidFilter",
  keys: readonly (string | symbol)[] = ownKeys(value),
): IterableIterator<[string, unknown]> {
  for (const key of keys) {
    if (typeof key !== "string") {
      inputError(path || "filter", "unsupportedKey", "string keys", "symbol", storedPath, operation)
      continue
    }
    const descriptor = Object.getOwnPropertyDescriptor(value, key)
    if (!descriptor || !("value" in descriptor)) {
      const appPath = path ? joinPath(path, key) : key
      let fullStored: string | undefined
      if (storedPath && key.startsWith("$")) fullStored = joinPath(storedPath, key)
      else if (fields) {
        try {
          const resolved = resolveFieldPath(fields, key, operation, appPath, "accessor")
          const mapped = storedPath
            ? joinPath(storedPath, resolved.storedPath)
            : resolved.storedPath
          if (mapped !== appPath) fullStored = mapped
        } catch (error) {
          if (!(error instanceof MongoShapeValidationError)) throw error
        }
      }
      inputError(
        appPath,
        accessorReason,
        "data property",
        "accessor",
        fullStored === appPath ? undefined : fullStored,
        operation,
      )
      continue
    }
    yield [key, descriptor.value]
  }
}

export function resolveFieldPath(
  fields: FieldShape,
  schemaPath: string,
  operation: FieldPathOperation,
  errorPath: string,
  actual: string,
  arrayPathReason = "unsupportedFilter",
): { field: FieldShape[string]; storedPath: string; parents: FieldShape[string][] } {
  const parts = schemaPath.split(".")
  let current = fields
  let storedPath = ""
  const parents: FieldShape[string][] = []
  for (let index = 0; index < parts.length; index++) {
    const part = parts[index]!
    const field = Object.hasOwn(current, part) ? current[part] : undefined
    if (!field)
      return inputError(
        errorPath,
        "unknownField",
        "declared field path",
        actual,
        undefined,
        operation,
      )
    storedPath = joinPath(storedPath, field.storedName ?? part)
    if (index < parts.length - 1) {
      if (field.kind === "array")
        inputError(
          errorPath,
          arrayPathReason,
          "path that does not cross an array",
          "array path",
          storedPath,
          operation,
        )
      if (field.kind !== "object" || !field.children)
        return inputError(
          errorPath,
          "unknownField",
          "declared field path",
          actual,
          undefined,
          operation,
        )
      current = field.children
      parents.push(field)
    }
  }
  return { field: current[parts.at(-1)!]!, storedPath, parents }
}
