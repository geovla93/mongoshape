import type { AggregationCursor, ClientSession, Collection as DriverCollection } from "mongodb"
import { Field, type DocumentOf, type FieldShape, type FieldValueOf } from "../field-model.js"
import type { Exact } from "./constraints.js"
import { bsonReadOptions, validateStoredDocument } from "./document.js"
import { resolveFieldPath, type FieldAtPath, type ScalarFieldPath } from "./field-path.js"
import { mapFilter, type ExactFilter, type Filter } from "./filter.js"
import {
  actualKind,
  inputError,
  plainRecord,
  ownDataSnapshot,
  validateSessionOptions,
} from "./validation.js"

type Ref<S extends FieldShape> = `$${ScalarFieldPath<S>}`
type SumPath<S extends FieldShape> = {
  [P in ScalarFieldPath<S>]: FieldAtPath<S, P> extends { readonly kind: "number" } ? P : never
}[ScalarFieldPath<S>]
type Accumulator<S extends FieldShape> = { readonly $sum: `$${Extract<SumPath<S>, string>}` }
type GroupArgument<S extends FieldShape> = {
  readonly _id: Ref<S>
}
type GroupKey<S extends FieldShape, A> = A extends { readonly _id: `$${infer P}` }
  ? P extends ScalarFieldPath<S>
    ? | FieldValueOf<FieldAtPath<S, P>>
      | (FieldAtPath<S, P> extends { readonly isOptional: true } ? null : never)
      | (FieldAtPath<S, P> extends { readonly isNullable: true } ? null : never)
    : never
  : never
type AccumulatorValue<S extends FieldShape, E> = E extends { readonly $sum: `$${infer P}` }
  ? P extends SumPath<S>
    ? FieldValueOf<FieldAtPath<S, P>> extends import("../field-model.js").FieldValue["decimal128"]
      ? import("mongodb").Decimal128
      : number
    : never
  : never
type SyntheticField<V> = V extends import("mongodb").Decimal128
  ? Field<"decimal128", undefined, V>
  : V extends number
    ? Field<"number", undefined, V>
    : V extends string
      ? Field<"string", undefined, V>
      : Field<"oneOf", undefined, V>
type Simplify<T> = { [K in keyof T]: T[K] } & {}
type GroupShape<S extends FieldShape, A> = Simplify<
  {
    _id: SyntheticField<GroupKey<S, A>>
  } & { [K in keyof A as K extends "_id" ? never : K]: SyntheticField<AccumulatorValue<S, A[K]>> }
>

export interface AggregateQuery<S extends FieldShape> extends AsyncIterable<DocumentOf<S>> {
  toArray(): Promise<DocumentOf<S>[]>
  match<const F>(filter: F & Filter<S> & NoInfer<ExactFilter<F, Filter<S>>>): AggregateQuery<S>
  group<const A extends GroupArgument<S>>(
    specification: A &
      NoInfer<Exact<A, GroupArgument<S> & Record<string, Accumulator<S>>>> &
      GroupArgumentValid<S, A>,
  ): AggregateQuery<GroupShape<S, A>>
}
type GroupArgumentValid<S extends FieldShape, A> = A extends { readonly _id: infer Key }
  ? Key extends null | Ref<S>
    ? Record<Exclude<keyof A, "_id">, Accumulator<S>>
    : never
  : never

type DriverAggregate = Pick<DriverCollection, "aggregate">
type Stage = Record<string, unknown>

export function createAggregate<S extends FieldShape>(
  initial: S,
  native: DriverAggregate,
  options?: { readonly session?: ClientSession },
): AggregateQuery<S> {
  if (arguments.length > 3)
    inputError(
      "arguments",
      "unsupportedArguments",
      "optional aggregate options",
      "extra arguments",
      undefined,
      "aggregate",
    )
  const session = validateSessionOptions(options, "aggregate")
  if (options !== undefined) {
    if (!plainRecord(options))
      inputError(
        "options",
        "invalidOptions",
        "plain object",
        actualKind(options),
        undefined,
        "aggregate",
      )
    for (const key of Reflect.ownKeys(options)) {
      if (key !== "session")
        inputError(
          `options.${String(key)}`,
          "unsupportedOption",
          "session",
          "unsupported option",
          undefined,
          "aggregate",
        )
    }
  }
  const create = (fields: FieldShape, stages: readonly Stage[]): AggregateQuery<FieldShape> => {
    const append = (stage: Stage, nextFields = fields): AggregateQuery<FieldShape> =>
      create(nextFields, [...stages, stage])
    const consume = async function* (): AsyncIterableIterator<DocumentOf<FieldShape>> {
      const cursor = native.aggregate(stages as unknown as Document[], {
        ...(session ? { session } : {}),
        ...bsonReadOptions,
      }) as AggregationCursor<Record<string, unknown>>
      let rowIndex = 0
      let failed = false
      try {
        while (true) {
          const raw = await cursor.next()
          if (raw === null) return
          try {
            const row = validateStoredDocument(fields, raw, "aggregate", "result")
            rowIndex++
            yield row
          } catch (error) {
            if (error && typeof error === "object" && "phase" in error && error.phase === "result")
              Object.assign(error, { rowIndex })
            throw error
          }
        }
      } catch (error) {
        failed = true
        throw error
      } finally {
        try {
          await cursor.close()
        } catch (closeError) {
          // oxlint-disable-next-line no-unsafe-finally -- Surface close errors only when there is no earlier error.
          if (!failed) throw closeError
        }
      }
    }
    return {
      match(filter: Filter<FieldShape>) {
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
            "scalar reference or null",
            "missing",
            undefined,
            "aggregate",
          )
        const key = snapshot._id
        let mappedKey: unknown
        let keyField: FieldShape[string]
        if (typeof key === "string" && key.startsWith("$")) {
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
            resolved.field.isNullable || resolved.field.isOptional,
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
        const output: Record<string, FieldShape[string]> = { _id: keyField! }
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
          if (!plainRecord(expression) || Reflect.ownKeys(expression).length !== 1)
            inputError(
              `group.${name}`,
              "invalidAccumulator",
              "$sum field reference or $count object",
              actualKind(expression),
              undefined,
              "aggregate",
            )
          const accumulator = expression as Record<string, unknown>
          if (Object.hasOwn(accumulator, "$sum")) {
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
            if (resolved.field.kind !== "number")
              inputError(
                `group.${name}.$sum`,
                "unsupportedSum",
                "number field path",
                resolved.field.kind,
                resolved.storedPath,
                "aggregate",
              )
            mapped[name] = { $sum: `$${resolved.storedPath}` }
          } else
            inputError(
              `group.${name}`,
              "invalidAccumulator",
              "$sum",
              "object",
              undefined,
              "aggregate",
            )
          output[name] = new Field("number", undefined)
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
