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
  [P in ScalarFieldPath<S>]: FieldAtPath<S, P> extends { readonly kind: "number" } ? P : never
}[ScalarFieldPath<S>]
type Accumulator<S extends FieldShape> = { readonly $sum: `$${Extract<SumPath<S>, string>}` }
type GroupArgument<S extends FieldShape> = {
  readonly _id: Ref<S>
}
type GroupKeyField<S extends FieldShape, A> = A extends { readonly _id: `$${infer P}` }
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
          V | (O extends true ? null : never) | (N extends true ? null : never),
          false,
          false,
          false,
          C,
          E
        >
      : never
    : never
  : never
type Simplify<T> = { [K in keyof T]: T[K] } & {}
type GroupShape<S extends FieldShape, A> = Simplify<
  { _id: GroupKeyField<S, A> } & {
    [K in keyof A as K extends "_id" ? never : K]: Field<"number", undefined>
  }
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
            "scalar field reference",
            "missing",
            undefined,
            "aggregate",
          )
        const key = snapshot._id
        let mappedKey: unknown
        let keyField: FieldShape[string] | undefined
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
            "scalar field reference",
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
              "scalar field reference",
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
                "$sum field reference",
                actualKind(expression),
                undefined,
                "aggregate",
              )
          const accumulator = ownDataSnapshot(expressionRecord, "aggregate", `group.${name}`)
          if (Reflect.ownKeys(accumulator).length !== 1)
            inputError(
              `group.${name}`,
              "invalidAccumulator",
              "$sum field reference",
              actualKind(expression),
              undefined,
              "aggregate",
            )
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
            Object.defineProperty(mapped, name, {
              value: { $sum: `$${resolved.storedPath}` },
              enumerable: true,
              configurable: true,
              writable: true,
            })
            Object.defineProperty(output, name, {
              value: new Field("number", undefined),
              enumerable: true,
              configurable: true,
              writable: true,
            })
          } else
            inputError(
              `group.${name}`,
              "invalidAccumulator",
              "$sum",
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
