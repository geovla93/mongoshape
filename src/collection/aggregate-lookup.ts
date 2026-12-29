import { Field, type DocumentOf, type FieldShape } from "../field-model.js"
import type { InvalidExactAlternative } from "./constraints.js"
import { resolveFieldPath } from "./field-path.js"
import { actualKind, inputError, ownDataSnapshot, plainRecord } from "./validation.js"

type Simplify<T> = { [K in keyof T]: T[K] } & {}

type LookupKind<F> = F extends { readonly kind: "string" | "objectId" | "uuid" }
  ? F extends { readonly isNullable: false; readonly isOptional: false }
    ? F["kind"]
    : never
  : never
type LookupFieldAtPath<S extends FieldShape, P extends string> = P extends keyof S
  ? S[P] extends { readonly isNullable: false; readonly isOptional: false }
    ? S[P]
    : never
  : never
type LookupPathOfKind<S extends FieldShape, K extends "string" | "objectId" | "uuid"> = {
  [P in keyof S & string]: false extends (
    S extends unknown
      ? LookupKind<LookupFieldAtPath<S, P>> extends K
        ? K extends LookupKind<LookupFieldAtPath<S, P>>
          ? true
          : false
        : false
      : never
  )
    ? never
    : P
}[keyof S & string]
type LookupPairsOfKind<
  S extends FieldShape,
  F extends FieldShape,
  K extends "string" | "objectId" | "uuid",
> = {
  readonly localField: LookupPathOfKind<S, K>
  readonly foreignField: LookupPathOfKind<F, K>
}
type LookupPairs<S extends FieldShape, F extends FieldShape> =
  | LookupPairsOfKind<S, F, "string">
  | LookupPairsOfKind<S, F, "objectId">
  | LookupPairsOfKind<S, F, "uuid">
type LookupSpecFor<
  S extends FieldShape,
  Registry extends Record<string, FieldShape>,
  From extends keyof Registry & string,
> =
  LookupPairs<S, Registry[From]> extends infer Pair
    ? Pair extends {
        readonly localField: infer Local extends string
        readonly foreignField: infer Foreign extends string
      }
      ? {
          readonly from: From
          readonly localField: Local
          readonly foreignField: Foreign
          readonly as: string
        }
      : never
    : never
export type LookupSpec<S extends FieldShape, Registry extends Record<string, FieldShape>> = {
  [From in keyof Registry & string]: LookupSpecFor<S, Registry, From>
}[keyof Registry & string]
type LookupStoredAlias<S extends FieldShape, A extends string> = true extends {
  [K in keyof S & string]: S[K] extends { readonly storedName: A } ? true : never
}[keyof S & string]
  ? true
  : false
type LookupAliasFree<S extends FieldShape, A extends string> = false extends (
  S extends unknown
    ? A extends keyof S
      ? false
      : LookupStoredAlias<S, A> extends true
        ? false
        : true
    : never
)
  ? false
  : true
type LookupOutputField<Registry extends Record<string, FieldShape>, A> = A extends {
  readonly from: infer F extends keyof Registry
  readonly as: string
}
  ? Field<
      "array",
      undefined,
      DocumentOf<Registry[F]>[],
      false,
      false,
      false,
      undefined,
      Field<"object", undefined, DocumentOf<Registry[F]>, false, false, false, Registry[F]>
    >
  : never
export type LookupShape<
  S extends FieldShape,
  Registry extends Record<string, FieldShape>,
  A,
> = A extends unknown
  ? A extends { readonly as: infer Alias extends string }
    ? Alias extends unknown
      ? Simplify<S & { [K in Alias]: LookupOutputField<Registry, A> }>
      : never
    : never
  : never
type LookupSpecValid<S extends FieldShape, Registry extends Record<string, FieldShape>, A> =
  A extends LookupSpec<S, Registry>
    ? [InvalidExactAlternative<A, LookupSpec<S, Registry>>] extends [never]
      ? A extends { readonly as: infer Alias extends string }
        ? Alias extends "" | "_id" | `${string}.${string}` | `$${string}` | `${string}\0${string}`
          ? false
          : string extends Alias
            ? false
            : LookupAliasFree<S, Alias>
        : false
      : false
    : false
export type LookupValid<
  S extends FieldShape,
  Registry extends Record<string, FieldShape>,
  A,
> = false extends (A extends unknown ? LookupSpecValid<S, Registry, A> : never) ? never : unknown

export type LookupRegistry = Readonly<
  Record<string, { readonly name: string; readonly fields: FieldShape }>
>

export function createLookupStage(
  fields: FieldShape,
  registry: LookupRegistry,
  specification: unknown,
): { readonly stage: Record<string, unknown>; readonly fields: FieldShape } {
  if (!plainRecord(specification))
    inputError(
      "lookup",
      "invalidLookup",
      "one plain specification",
      actualKind(specification),
      undefined,
      "aggregate",
    )
  const snapshot = ownDataSnapshot(
    specification as Record<string, unknown>,
    "aggregate",
    "lookup",
    "input",
    undefined,
    fields,
  )
  const expected = ["from", "localField", "foreignField", "as"]
  const keys = Reflect.ownKeys(snapshot)
  if (keys.length !== expected.length || expected.some((key) => !Object.hasOwn(snapshot, key)))
    inputError(
      "lookup",
      "invalidLookup",
      "exactly from, localField, foreignField and as",
      "extra or missing option",
      undefined,
      "aggregate",
    )
  const { from, localField, foreignField, as: alias } = snapshot
  if (typeof from !== "string" || !Object.hasOwn(registry, from))
    inputError(
      "lookup.from",
      "unknownCollection",
      "schema key in originating binding",
      actualKind(from),
      undefined,
      "aggregate",
    )
  if (
    typeof localField !== "string" ||
    typeof foreignField !== "string" ||
    typeof alias !== "string"
  )
    inputError(
      "lookup",
      "invalidLookup",
      "string field names and alias",
      "invalid option kind",
      undefined,
      "aggregate",
    )
  const fromKey = from as string
  const localPath = localField as string
  const foreignPath = foreignField as string
  const outputAlias = alias as string
  if (
    !outputAlias ||
    outputAlias === "_id" ||
    outputAlias.includes(".") ||
    outputAlias.startsWith("$") ||
    outputAlias.includes("\0") ||
    Object.hasOwn(fields, outputAlias) ||
    Object.entries(fields).some(([key, field]) => (field.storedName ?? key) === outputAlias)
  )
    inputError(
      "lookup.as",
      "invalidOutputAlias",
      "fresh output alias",
      actualKind(alias),
      undefined,
      "aggregate",
    )
  if (localPath.includes(".") || foreignPath.includes("."))
    inputError(
      localPath.includes(".") ? "lookup.localField" : "lookup.foreignField",
      "unsupportedLookup",
      "top-level application field names",
      "dotted field path",
      localPath.includes(".") ? localPath : foreignPath,
      "aggregate",
    )
  const foreign = registry[fromKey]!
  const left = resolveFieldPath(
    fields,
    localPath,
    "aggregate",
    "lookup.localField",
    "string",
    "unsupportedLookup",
  )
  const right = resolveFieldPath(
    foreign.fields,
    foreignPath,
    "aggregate",
    "lookup.foreignField",
    "string",
    "unsupportedLookup",
  )
  const valid = (field: FieldShape[string], parents: FieldShape[string][]) =>
    (field.kind === "string" || field.kind === "objectId" || field.kind === "uuid") &&
    !field.isOptional &&
    !field.isNullable &&
    parents.every((parent) => !parent.isOptional && !parent.isNullable)
  if (
    !valid(left.field, left.parents) ||
    !valid(right.field, right.parents) ||
    left.field.kind !== right.field.kind
  )
    inputError(
      "lookup",
      "unsupportedLookup",
      "matching required non-nullable string, ObjectId or UUID fields",
      "incompatible fields",
      right.storedPath,
      "aggregate",
    )
  const element = new Field("object", undefined, undefined, foreign.fields)
  const nextFields = {
    ...fields,
    [outputAlias]: new Field("array", undefined, undefined, undefined, element),
  }
  return {
    stage: {
      $lookup: {
        from: foreign.name,
        localField: left.storedPath,
        foreignField: right.storedPath,
        as: outputAlias,
      },
    },
    fields: nextFields,
  }
}
