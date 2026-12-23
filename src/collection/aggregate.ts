import type { ClientSession, Collection as DriverCollection, Document } from "mongodb"
import { Field, type DocumentOf, type FieldShape } from "../field-model.js"
import type { Exact } from "./constraints.js"
import { bsonReadOptions, validateStoredDocument } from "./document.js"
import { resolveFieldPath, type FieldAtPath, type ScalarFieldPath } from "./field-path.js"
import { mapFilter, type ExactFilter, type Filter } from "./filter.js"
import { validatedCursorRows } from "./cursor.js"
import {
  actualKind,
  inputError,
  plainRecord,
  ownDataSnapshot,
  validateSessionOptions,
} from "./validation.js"

type Ref<S extends FieldShape> = `$${ScalarFieldPath<S>}`
type SumPath<S extends FieldShape> = {
  [P in ScalarFieldPath<S>]: FieldAtPath<S, P> extends { readonly kind: "number" | "decimal128" }
    ? FieldAtPath<S, P> extends { readonly kind: "decimal128" }
      ? DecimalPathAllowed<S, P> extends true
        ? P
        : never
      : P
    : never
}[ScalarFieldPath<S>]
type ParentFields<S extends FieldShape, P extends string> = P extends `${infer H}.${infer T}`
  ? H extends keyof S
    ? S[H] extends { readonly kind: "object"; readonly children?: infer C }
      ? C extends FieldShape
        ? [S[H], ...ParentFields<C, T>]
        : [S[H]]
      : [S[H]]
    : []
  : []
type DecimalPathAllowed<S extends FieldShape, P extends string> =
  FieldAtPath<S, P> extends { readonly isNullable: false; readonly isOptional: false }
    ? ParentFields<S, P> extends infer Parents extends readonly unknown[]
      ? Extract<
          Parents[number],
          { readonly isNullable: true } | { readonly isOptional: true }
        > extends never
        ? true
        : false
      : false
    : false
type HasNullableParent<S extends FieldShape, P extends string> =
  Extract<
    ParentFields<S, P>[number],
    { readonly isOptional: true } | { readonly isNullable: true }
  > extends never
    ? false
    : true
type SumReference<S extends FieldShape> = `$${Extract<SumPath<S>, string>}`
type GroupArgument<S extends FieldShape> = {
  readonly _id: Ref<S> | null
}
type GroupKeyField<S extends FieldShape, A> = A extends { readonly _id: infer Key }
  ? GroupKeyFieldValue<S, Key>
  : never
type GroupKeyFieldValue<S extends FieldShape, Key> = Key extends null
  ? Field<"oneOf", undefined, null, false, true>
  : Key extends `$${infer P}`
    ? P extends ScalarFieldPath<S>
      ? FieldAtPath<S, P> extends Field<
          infer K,
          string | undefined,
          infer V,
          infer O,
          infer N,
          boolean,
          infer C,
          infer E
        >
        ? Field<
            K,
            undefined,
            | V
            | (O extends true ? null : never)
            | (N extends true ? null : never)
            | (HasNullableParent<S, P> extends true ? null : never),
            false,
            O extends true
              ? true
              : N extends true
                ? true
                : HasNullableParent<S, P> extends true
                  ? true
                  : false,
            false,
            C,
            E
          >
        : never
      : never
    : never
type Simplify<T> = { [K in keyof T]: T[K] } & {}
type AccumulatorField<S extends FieldShape, E> = E extends { readonly $count: Record<never, never> }
  ? Field<"number", undefined>
  : E extends { readonly $sum: `$${infer P}` }
    ? FieldAtPath<S, P> extends { readonly kind: "decimal128" }
      ? Field<"decimal128", undefined>
      : Field<"number", undefined>
    : never
type GroupAccumulatorKeys<A> = {
  [K in Exclude<keyof A, "_id">]: Exclude<A[K], undefined> extends never
    ? {} extends Pick<A, K>
      ? never
      : K
    : K
}[Exclude<keyof A, "_id">]
type ValidGroupAlias<K> = K extends string
  ? K extends "" | `$${string}` | `${string}.${string}` | `${string}\0${string}`
    ? false
    : true
  : false
type GroupAccumulatorArgument<S extends FieldShape, A> = {
  [K in GroupAccumulatorKeys<A>]: ValidGroupAlias<K> extends true
    ? ValidAccumulator<S, Exclude<A[K & keyof A], undefined>>
    : never
}
type GroupShape<S extends FieldShape, A> =
  A extends GroupArgument<S>
    ? Simplify<
        { _id: GroupKeyField<S, A> } & {
          [K in GroupAccumulatorKeys<A>]: AccumulatorField<S, Exclude<A[K], undefined>>
        }
      >
    : never
type ValidAccumulator<S extends FieldShape, E> = E extends { readonly $sum: infer P }
  ? P extends SumReference<S>
    ? Exact<E, { readonly $sum: P }>
    : never
  : E extends { readonly $count: infer C }
    ? C extends object
      ? keyof C extends never
        ? Exact<E, { readonly $count: Record<never, never> }>
        : never
      : never
    : never

export interface AggregateQuery<S extends FieldShape> extends AsyncIterable<DocumentOf<S>> {
  toArray(): Promise<DocumentOf<S>[]>
  match<const F>(filter: F & Filter<S> & NoInfer<ExactFilter<F, Filter<S>>>): AggregateQuery<S>
  group<const A extends GroupArgument<S>>(
    specification: A & NoInfer<GroupArgumentValid<S, A>>,
  ): AggregateQuery<GroupShape<S, A>>
}
type GroupArgumentValid<S extends FieldShape, A> =
  A extends GroupArgument<S> ? (A extends unknown ? GroupAccumulatorArgument<S, A> : never) : never

type DriverAggregate = Pick<DriverCollection, "aggregate">
type Stage = Record<string, unknown>

function defineOwn(target: Record<string, unknown>, key: string, value: unknown): void {
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    configurable: true,
    writable: true,
  })
}

export function createAggregate<S extends FieldShape>(
  initial: S,
  native: DriverAggregate,
  options?: { readonly session?: ClientSession },
): AggregateQuery<S> {
  const session = validateSessionOptions(options, "aggregate")
  const create = (fields: FieldShape, stages: readonly Stage[]): AggregateQuery<FieldShape> => {
    const append = (stage: Stage, nextFields = fields): AggregateQuery<FieldShape> =>
      create(nextFields, [...stages, stage])
    const consume = async function* (): AsyncIterableIterator<DocumentOf<FieldShape>> {
      const cursor = native.aggregate(stages as Document[], {
        ...(session ? { session } : {}),
        ...bsonReadOptions,
      })
      yield* validatedCursorRows(cursor, (raw) =>
        validateStoredDocument(fields, raw, "aggregate", "result"),
      )
    }
    return {
      match(filter: Filter<FieldShape>) {
        if (arguments.length > 1)
          inputError(
            "arguments",
            "unsupportedArguments",
            "one filter",
            "extra arguments",
            undefined,
            "aggregate",
          )
        if (!plainRecord(filter))
          inputError(
            "filter",
            "invalidFilter",
            "plain object",
            actualKind(filter),
            undefined,
            "aggregate",
          )
        const snapshot = ownDataSnapshot(filter, "aggregate", "filter", "input", undefined, fields)
        const mapped = mapFilter(fields, snapshot, "aggregate", true)
        return append({ $match: mapped })
      },
      group(specification: Record<string, unknown>) {
        if (arguments.length > 1)
          inputError(
            "arguments",
            "unsupportedArguments",
            "one group specification",
            "extra arguments",
            undefined,
            "aggregate",
          )
        if (!plainRecord(specification))
          inputError(
            "group",
            "invalidGroup",
            "plain object",
            actualKind(specification),
            undefined,
            "aggregate",
          )
        const snapshot = ownDataSnapshot(specification, "aggregate", "group", "input")
        if (!Object.hasOwn(snapshot, "_id"))
          inputError(
            "group._id",
            "missingGroupKey",
            "scalar field reference or null",
            "missing",
            undefined,
            "aggregate",
          )
        const key = snapshot._id
        let mappedKey: unknown
        let keyField: FieldShape[string] | undefined
        if (key === null) {
          mappedKey = null
          keyField = new Field("oneOf", undefined, undefined, undefined, undefined, false, true)
        } else if (typeof key === "string" && key.startsWith("$")) {
          const path = key.slice(1)
          const resolved = resolveFieldPath(
            fields,
            path,
            "aggregate",
            `group._id`,
            "string",
            "unsupportedGroupKey",
          )
          if (resolved.field.kind === "object" || resolved.field.kind === "array")
            inputError(
              "group._id",
              "unsupportedGroupKey",
              "scalar field path",
              resolved.field.kind,
              resolved.storedPath,
              "aggregate",
            )
          mappedKey = `$${resolved.storedPath}`
          keyField = new Field(
            resolved.field.kind,
            undefined,
            resolved.field.choices,
            undefined,
            undefined,
            false,
            resolved.field.isNullable ||
              resolved.field.isOptional ||
              resolved.parents.some((parent) => parent.isNullable || parent.isOptional),
          )
        } else {
          inputError(
            "group._id",
            "invalidGroupKey",
            "scalar field reference or null",
            actualKind(key),
            undefined,
            "aggregate",
          )
        }
        const output: Record<string, FieldShape[string]> = {
          _id:
            keyField ??
            inputError(
              "group._id",
              "invalidGroupKey",
              "scalar field reference or null",
              actualKind(key),
              undefined,
              "aggregate",
            ),
        }
        const mapped: Record<string, unknown> = { _id: mappedKey }
        for (const [name, expression] of Object.entries(snapshot)) {
          if (name === "_id") continue
          if (!name || name.includes(".") || name.startsWith("$") || name.includes("\0"))
            inputError(
              `group.${name}`,
              "invalidOutputAlias",
              "valid field name",
              "string",
              name,
              "aggregate",
            )
          const expressionRecord = plainRecord(expression)
            ? expression
            : inputError(
                `group.${name}`,
                "invalidAccumulator",
                "$sum or $count accumulator",
                actualKind(expression),
                undefined,
                "aggregate",
              )
          const accumulator = ownDataSnapshot(expressionRecord, "aggregate", `group.${name}`)
          if (Reflect.ownKeys(accumulator).length !== 1)
            inputError(
              `group.${name}`,
              "invalidAccumulator",
              "$sum or $count accumulator",
              actualKind(expression),
              undefined,
              "aggregate",
            )
          if (Object.hasOwn(accumulator, "$count")) {
            const count = accumulator.$count
            if (!plainRecord(count) || Reflect.ownKeys(count).length !== 0)
              inputError(
                `group.${name}.$count`,
                "invalidAccumulator",
                "empty object",
                actualKind(count),
                undefined,
                "aggregate",
              )
            defineOwn(mapped, name, { $count: {} })
            defineOwn(output, name, new Field("number", undefined))
          } else if (Object.hasOwn(accumulator, "$sum")) {
            const reference = accumulator.$sum
            if (typeof reference !== "string" || !reference.startsWith("$"))
              return inputError(
                `group.${name}.$sum`,
                "invalidAccumulator",
                "scalar field reference",
                actualKind(reference),
                undefined,
                "aggregate",
              )
            const resolved = resolveFieldPath(
              fields,
              reference.slice(1),
              "aggregate",
              `group.${name}.$sum`,
              "string",
              "unsupportedSum",
            )
            const decimal = resolved.field.kind === "decimal128"
            if (resolved.field.kind !== "number" && !decimal)
              inputError(
                `group.${name}.$sum`,
                "unsupportedSum",
                "number or required non-nullable Decimal128 field path",
                resolved.field.kind,
                resolved.storedPath,
                "aggregate",
              )
            if (
              decimal &&
              (resolved.field.isNullable ||
                resolved.field.isOptional ||
                resolved.parents.some((parent) => parent.isNullable || parent.isOptional))
            )
              inputError(
                `group.${name}.$sum`,
                "unsupportedSum",
                "required non-nullable Decimal128 field path",
                "nullable or optional Decimal128 path",
                resolved.storedPath,
                "aggregate",
              )
            defineOwn(mapped, name, { $sum: `$${resolved.storedPath}` })
            defineOwn(output, name, new Field(decimal ? "decimal128" : "number", undefined))
          } else
            inputError(
              `group.${name}`,
              "invalidAccumulator",
              "$sum or $count",
              "object",
              undefined,
              "aggregate",
            )
        }
        return append({ $group: mapped }, Object.freeze(output))
      },
      async toArray() {
        const rows: DocumentOf<FieldShape>[] = []
        for await (const row of consume()) rows.push(row)
        return rows
      },
      [Symbol.asyncIterator]: consume,
    } as unknown as AggregateQuery<FieldShape>
  }
  return create(initial, []) as unknown as AggregateQuery<S>
}
