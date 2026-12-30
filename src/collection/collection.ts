import type { Collection as DriverCollection, FindCursor } from "mongodb"
import {
  matchesField,
  type DocumentOf,
  type FieldShape,
  type InsertDocument,
  type ReplacementDocument,
  type RootKey,
  type RootIdValue,
} from "../field-model.js"
import type { AtLeastOne, Exact } from "./constraints.js"
import { bsonReadOptions, validateStoredDocument, type ScalarValue } from "./document.js"
import { validatedCursorRows } from "./cursor.js"
import { resolveFieldPath, type ScalarFieldPath, type FieldAtPath } from "./field-path.js"
import { mapFilter, type Filter, type ExactFilter } from "./filter.js"
import {
  prepareInsert,
  prepareInsertBatch,
  prepareReplacement,
  type ValidInsertBatch,
} from "./insert.js"
import type { QueryDocument } from "./projection.js"
import {
  validateReadOptions,
  prepareFilteredRead,
  type FindOneOptions,
  type FindOptions,
  type ExactOptions,
} from "./read-options.js"
import {
  assertUpdateResult,
  executeUpdate,
  type UpdateArgument,
  type UpdateContext,
  type UpdateOptions,
  type UpdateResult,
} from "./update.js"
import { executeDelete } from "./delete.js"
import {
  hasFilterCondition,
  type UpdatePathsValid,
  type UpdateGuardsValid,
} from "./update-guards.js"
import {
  MongoShapeValidationError,
  actualKind,
  typeMismatch,
  inputError,
  plainRecord,
  arrayItems,
} from "./validation.js"
import { assertAcknowledgedConcern, assertAcknowledgedResult } from "./write-concern.js"
import { createAggregate, type AggregateOptions, type AggregateQuery } from "./aggregate.js"
import {
  validateDriverOptions,
  type DriverOperationOptions,
  type InsertOptions,
  insertOptionKeys,
} from "./driver-options.js"

type DistinctValues<S extends FieldShape, Path extends string> = Path extends unknown
  ? ScalarValue<FieldAtPath<S, Path>>[]
  : never

type UpdatePathKeys<U> = U extends object
  ? { [Operator in keyof U]: U[Operator] extends object ? keyof U[Operator] : never }[keyof U]
  : never
type UpdateRequiresUpsert<U, Args> =
  Extract<UpdatePathKeys<U>, `${string}.$${string}`> extends never
    ? "$setOnInsert" extends keyof U
      ? Args extends [{ readonly upsert: true }]
        ? unknown
        : never
      : unknown
    : Args extends [{ readonly upsert: true }]
      ? never
      : "$setOnInsert" extends keyof U
        ? never
        : unknown
export type ReplaceOptions<S extends FieldShape> = DriverOperationOptions<S> & {
  readonly upsert?: boolean
}
type HasReplacementId<F, Id extends PropertyKey> = Id extends keyof F
  ? true
  : "$and" extends keyof F
    ? F extends { readonly $and: readonly (infer Branch)[] }
      ? Branch extends unknown
        ? HasReplacementId<Branch, Id>
        : never
      : false
    : false
type ReplacementUpsertConstraint<S extends FieldShape, F, Args> = Args extends [
  { readonly upsert: true },
]
  ? S[RootKey<S>] extends { readonly kind: "objectId" }
    ? unknown
    : true extends HasReplacementId<F, RootKey<S>>
      ? unknown
      : never
  : unknown

interface FindQuery<S extends FieldShape, D = DocumentOf<S>> extends AsyncIterable<D> {
  toArray(): Promise<D[]>
}

export type Collection<
  S extends FieldShape,
  Registry extends Record<string, FieldShape> = Record<string, FieldShape>,
  IncludeUndeclared extends boolean = false,
> = {
  aggregate<const Args extends [] | [AggregateOptions<S>] = []>(
    ...options: Args & NoInfer<ExactOptions<Args, AggregateOptions<S>, S>>
  ): AggregateQuery<S, Registry>
  insertOne<const I extends InsertDocument<S>, const Args extends [] | [InsertOptions] = []>(
    input: InsertDocument<S> & I & NoInfer<Exact<I, InsertDocument<S>>>,
    ...options: Args & NoInfer<ExactOptions<Args, InsertOptions>>
  ): Promise<RootIdValue<S>>
  insertMany<
    const I extends readonly InsertDocument<S>[],
    const Args extends [] | [InsertOptions] = [],
  >(
    inputs: readonly InsertDocument<S>[] & I & ValidInsertBatch<I, S>,
    ...options: Args & NoInfer<ExactOptions<Args, InsertOptions>>
  ): Promise<RootIdValue<S>[]>
  updateOne<
    const F extends Filter<S>,
    const U extends UpdateContext<S>,
    const Args extends [] | [UpdateOptions<S, U>] = [],
  >(
    filter: F & AtLeastOne<Filter<S>> & NoInfer<ExactFilter<F, Filter<S>>>,
    update: UpdateGuardsValid<S, F, U> &
      UpdateContext<S> &
      U &
      NoInfer<Exact<U, UpdateArgument<S>>> &
      UpdateArgument<S> &
      UpdatePathsValid<U> &
      UpdateRequiresUpsert<U, Args>,
    ...options: Args & NoInfer<ExactOptions<Args, UpdateOptions<S, U>, S>>
  ): Promise<
    Args extends [UpdateOptions<S, U>]
      ? Args[0] extends { readonly upsert: true }
        ? UpdateResult<RootIdValue<S>, true>
        : UpdateResult<RootIdValue<S>>
      : UpdateResult<RootIdValue<S>>
  >
  replaceOne<
    const F extends Filter<S>,
    const R extends ReplacementDocument<S>,
    const Args extends [] | [ReplaceOptions<S>] = [],
  >(
    filter: F &
      AtLeastOne<Filter<S>> &
      NoInfer<ExactFilter<F, Filter<S>>> &
      ReplacementUpsertConstraint<S, F, Args>,
    replacement: R & NoInfer<Exact<R, ReplacementDocument<S>>>,
    ...options: Args & NoInfer<ExactOptions<Args, ReplaceOptions<S>, S>>
  ): Promise<
    Args extends [ReplaceOptions<S>]
      ? Args[0] extends { readonly upsert: true }
        ? UpdateResult<RootIdValue<S>, true>
        : UpdateResult<RootIdValue<S>>
      : UpdateResult<RootIdValue<S>>
  >
  updateMany<
    const F extends Filter<S>,
    const U extends UpdateContext<S>,
    const Args extends [] | [UpdateOptions<S, U>] = [],
  >(
    filter: F & NoInfer<ExactFilter<F, Filter<S>>>,
    update: UpdateGuardsValid<S, F, U> &
      UpdateContext<S> &
      U &
      NoInfer<Exact<U, UpdateArgument<S>>> &
      UpdateArgument<S> &
      UpdatePathsValid<U> &
      UpdateRequiresUpsert<U, Args>,
    ...options: Args & NoInfer<ExactOptions<Args, UpdateOptions<S, U>, S>>
  ): Promise<
    Args extends [UpdateOptions<S, U>]
      ? Args[0] extends { readonly upsert: true }
        ? UpdateResult<RootIdValue<S>, true>
        : UpdateResult<RootIdValue<S>>
      : UpdateResult<RootIdValue<S>>
  >
  deleteOne<const F extends Filter<S>, const Args extends [] | [DriverOperationOptions<S>] = []>(
    filter: F & AtLeastOne<Filter<S>> & NoInfer<ExactFilter<F, Filter<S>>>,
    ...options: Args & NoInfer<ExactOptions<Args, DriverOperationOptions<S>, S>>
  ): Promise<number>
  deleteMany<const F extends Filter<S>, const Args extends [] | [DriverOperationOptions<S>] = []>(
    filter: F & NoInfer<ExactFilter<F, Filter<S>>>,
    ...options: Args & NoInfer<ExactOptions<Args, DriverOperationOptions<S>, S>>
  ): Promise<number>
  findOne<const F extends Filter<S>, const Args extends [] | [FindOneOptions<S>] = []>(
    filter: F & NoInfer<ExactFilter<F, Filter<S>>>,
    ...options: Args & NoInfer<ExactOptions<Args, FindOneOptions<S>, S>>
  ): Promise<QueryDocument<S, Args, IncludeUndeclared> | null>
  find(): FindQuery<S, QueryDocument<S, [], IncludeUndeclared>>
  find<const F extends Filter<S>, const Args extends [] | [FindOptions<S>] = []>(
    filter: F & NoInfer<ExactFilter<F, Filter<S>>>,
    ...options: Args & NoInfer<ExactOptions<Args, FindOptions<S>, S>>
  ): FindQuery<S, QueryDocument<S, Args, IncludeUndeclared>>
  countDocuments<
    const F,
    const Args extends [] | [DriverOperationOptions<S> & { readonly allowDiskUse?: boolean }] = [],
  >(
    filter: F & Filter<S> & NoInfer<ExactFilter<F, Filter<S>>>,
    ...options: Args &
      NoInfer<
        ExactOptions<Args, DriverOperationOptions<S> & { readonly allowDiskUse?: boolean }, S>
      >
  ): Promise<number>
  distinct<
    const Path extends ScalarFieldPath<S>,
    const F,
    const Args extends [] | [DriverOperationOptions<S>] = [],
  >(
    path: Path,
    filter: F & Filter<S> & NoInfer<ExactFilter<F, Filter<S>>>,
    ...options: Args & NoInfer<ExactOptions<Args, DriverOperationOptions<S>, S>>
  ): Promise<DistinctValues<S, Path>>
}

function assertArgumentCount(
  args: IArguments,
  maximum: number,
  expected: string,
  operation: keyof Collection<FieldShape>,
): void {
  if (args.length > maximum)
    inputError(
      "arguments",
      "unsupportedArguments",
      expected,
      actualKind(args[maximum]),
      undefined,
      operation,
    )
}

function replacementIdEqualities(filter: Record<string, unknown>, idKey: string): unknown[] {
  const found: unknown[] = []
  for (const [path, condition] of Object.entries(filter)) {
    if (path === "$and" && Array.isArray(condition)) {
      for (const branch of condition)
        if (plainRecord(branch)) found.push(...replacementIdEqualities(branch, idKey))
      continue
    }
    if (path !== idKey) continue
    if (plainRecord(condition)) {
      const entries = Object.entries(condition)
      if (entries.length === 1 && entries[0]![0] === "$eq") found.push(entries[0]![1])
    } else found.push(condition)
  }
  return found
}

export function createCollection<S extends FieldShape, Registry extends Record<string, FieldShape>>(
  fields: S,
  native: Pick<
    DriverCollection,
    | "find"
    | "findOne"
    | "countDocuments"
    | "distinct"
    | "insertOne"
    | "insertMany"
    | "updateOne"
    | "updateMany"
    | "replaceOne"
    | "deleteOne"
    | "deleteMany"
    | "writeConcern"
    | "aggregate"
  >,
  registry: Readonly<{
    [K in keyof Registry]: { readonly name: string; readonly fields: Registry[K] }
  }> = {} as Readonly<{
    [K in keyof Registry]: { readonly name: string; readonly fields: Registry[K] }
  }>,
  inheritedIncludeUndeclared = false,
): Collection<S, Registry, boolean> {
  return {
    aggregate(options?: AggregateOptions<S>): AggregateQuery<S, Registry> {
      assertArgumentCount(arguments, 1, "options", "aggregate")
      return createAggregate<S, Registry>(fields, native, options, registry) as AggregateQuery<
        S,
        Registry
      >
    },
    async insertOne(input: InsertDocument<S>, options?: InsertOptions): Promise<RootIdValue<S>> {
      assertArgumentCount(arguments, 2, "input and options", "insertOne")
      if (!plainRecord(input))
        return inputError(
          "input",
          "invalidInput",
          "plain object",
          actualKind(input),
          undefined,
          "insertOne",
        )
      const driverOptions = validateDriverOptions(fields, options, "insertOne", insertOptionKeys)
      const session = driverOptions.session as import("mongodb").ClientSession | undefined
      assertAcknowledgedConcern(native.writeConcern, session, "insertOne")
      const { document, rootId } = prepareInsert(fields, input)
      const result =
        Object.keys(driverOptions).length === 0
          ? await native.insertOne(document)
          : await native.insertOne(document, driverOptions)
      assertAcknowledgedResult(result, "insertOne")
      return rootId as RootIdValue<S>
    },
    async insertMany(
      inputs: readonly InsertDocument<S>[],
      options?: InsertOptions,
    ): Promise<RootIdValue<S>[]> {
      assertArgumentCount(arguments, 2, "inputs and options", "insertMany")
      if (!Array.isArray(inputs))
        inputError(
          "inputs",
          "invalidInput",
          "nonempty array",
          actualKind(inputs),
          undefined,
          "insertMany",
        )
      if (inputs.length === 0)
        inputError("inputs", "emptyBatch", "nonempty array", "empty array", undefined, "insertMany")
      const driverOptions = validateDriverOptions(fields, options, "insertMany", insertOptionKeys)
      const session = driverOptions.session as import("mongodb").ClientSession | undefined
      assertAcknowledgedConcern(native.writeConcern, session, "insertMany")
      const documents = prepareInsertBatch(fields, inputs)
      const result = await native.insertMany(documents, { ...driverOptions, ordered: true })
      assertAcknowledgedResult(result, "insertMany")
      return documents.map((_, index) => result.insertedIds[index]!) as RootIdValue<S>[]
    },
    async updateOne(
      filter: Filter<S>,
      update: UpdateArgument<S>,
      options?: UpdateOptions<S>,
    ): Promise<UpdateResult<RootIdValue<S>, true> | UpdateResult<RootIdValue<S>>> {
      assertArgumentCount(arguments, 3, "filter, update and options", "updateOne")
      return executeUpdate(fields, native, filter, update, options, "updateOne")
    },
    async updateMany(
      filter: Filter<S>,
      update: UpdateArgument<S>,
      options?: UpdateOptions<S>,
    ): Promise<UpdateResult<RootIdValue<S>, true> | UpdateResult<RootIdValue<S>>> {
      assertArgumentCount(arguments, 3, "filter, update and options", "updateMany")
      return executeUpdate(fields, native, filter, update, options, "updateMany")
    },
    async replaceOne(
      filter: Filter<S>,
      replacement: ReplacementDocument<S>,
      options?: ReplaceOptions<S>,
    ): Promise<UpdateResult<RootIdValue<S>, true> | UpdateResult<RootIdValue<S>>> {
      assertArgumentCount(arguments, 3, "filter, replacement and options", "replaceOne")
      if (!plainRecord(filter))
        return inputError(
          "filter",
          "invalidFilter",
          "plain object",
          actualKind(filter),
          undefined,
          "replaceOne",
        )
      if (!hasFilterCondition(filter, "replaceOne"))
        inputError(
          "filter",
          "emptyFilter",
          "non-empty filter",
          "empty object",
          undefined,
          "replaceOne",
        )
      if (!plainRecord(replacement))
        return inputError(
          "replacement",
          "invalidInput",
          "plain object",
          actualKind(replacement),
          undefined,
          "replaceOne",
        )
      const driverOptions = validateDriverOptions(fields, options, "replaceOne", [
        "session",
        "maxTimeMS",
        "hint",
        "collation",
        "upsert",
      ])
      if (Object.hasOwn(driverOptions, "upsert") && typeof driverOptions.upsert !== "boolean")
        inputError(
          "upsert",
          "invalidOption",
          "boolean",
          actualKind(driverOptions.upsert),
          undefined,
          "replaceOne",
        )
      const session = driverOptions.session as import("mongodb").ClientSession | undefined
      assertAcknowledgedConcern(native.writeConcern, session, "replaceOne")
      const mappedFilter = mapFilter(fields, filter, "replaceOne", false)
      const document = prepareReplacement(fields, replacement)
      const idEntry = Object.entries(fields).find(
        ([key, field]) => (field.storedName ?? key) === "_id",
      )
      if (driverOptions.upsert === true) {
        const idField = idEntry?.[1]
        const idKey = idEntry?.[0]
        const equalities = idKey
          ? replacementIdEqualities(filter as Record<string, unknown>, idKey)
          : []
        if (equalities.length > 1)
          inputError(
            "filter",
            "ambiguousUpsertEquality",
            "one ID equality",
            "multiple ID equalities",
            undefined,
            "replaceOne",
          )
        if (
          !idField ||
          (idField.kind !== "objectId" && equalities.length !== 1) ||
          (equalities.length === 1 && !matchesField(idField.kind, equalities[0], idField.choices))
        )
          inputError(
            "filter",
            "missingUpsertId",
            "equality on the declared ID",
            "missing ID equality",
            undefined,
            "replaceOne",
          )
      }
      const result =
        Object.keys(driverOptions).length === 0
          ? await native.replaceOne(mappedFilter, document)
          : await native.replaceOne(mappedFilter, document, driverOptions)
      const checked = assertUpdateResult(result, "replaceOne", driverOptions.upsert === true)
      if (
        driverOptions.upsert === true &&
        result.upsertedCount === 1 &&
        (!idEntry || !matchesField(idEntry[1].kind, result.upsertedId, idEntry[1].choices))
      )
        throw new MongoShapeValidationError({
          operation: "replaceOne",
          phase: "result",
          path: "upsertedId",
          reason: "typeMismatch",
          expected: idEntry?.[1].kind ?? "declared root ID",
          actual: actualKind(result.upsertedId),
        })
      return driverOptions.upsert === true
        ? {
            ...checked,
            upsertedCount: result.upsertedCount,
            upsertedId: (result.upsertedId ?? null) as RootIdValue<S> | null,
          }
        : checked
    },
    async deleteOne(filter: Filter<S>, options?: DriverOperationOptions<S>): Promise<number> {
      assertArgumentCount(arguments, 2, "filter and options", "deleteOne")
      return executeDelete(fields, native, filter, options, "deleteOne")
    },
    async deleteMany(filter: Filter<S>, options?: DriverOperationOptions<S>): Promise<number> {
      assertArgumentCount(arguments, 2, "filter and options", "deleteMany")
      return executeDelete(fields, native, filter, options, "deleteMany")
    },
    async findOne(filter: Filter<S>, options?: FindOneOptions<S>): Promise<DocumentOf<S> | null> {
      assertArgumentCount(arguments, 2, "filter and options", "findOne")
      if (!plainRecord(filter))
        inputError("filter", "invalidFilter", "plain object", actualKind(filter))
      const { driverOptions, selectedFields, includeUndeclared } = validateReadOptions(
        options,
        fields,
        "findOne",
        inheritedIncludeUndeclared,
      )
      const mappedFilter = mapFilter(fields, filter, "findOne", false)
      const raw = await native.findOne(mappedFilter, {
        ...driverOptions,
        ...bsonReadOptions,
      })
      if (raw === null) return null
      return validateStoredDocument(
        selectedFields,
        raw,
        "findOne",
        "result",
        includeUndeclared,
      ) as DocumentOf<S>
    },
    async countDocuments(filter: Filter<S>, options?: DriverOperationOptions<S>): Promise<number> {
      assertArgumentCount(arguments, 2, "filter and options", "countDocuments")
      const { mappedFilter, driverOptions } = prepareFilteredRead(
        fields,
        filter,
        options,
        "countDocuments",
      )
      const result = await native.countDocuments(mappedFilter, {
        ...driverOptions,
        ...bsonReadOptions,
      })
      if (typeof result !== "number") {
        throw new MongoShapeValidationError({
          operation: "countDocuments",
          phase: "result",
          path: "result",
          reason: "typeMismatch",
          expected: "number",
          actual: actualKind(result),
        })
      }
      return result
    },
    async distinct(
      path: string,
      filter: Filter<S>,
      options?: DriverOperationOptions<S>,
    ): Promise<unknown[]> {
      assertArgumentCount(arguments, 3, "path, filter and options", "distinct")
      if (typeof path !== "string")
        inputError(
          "path",
          "typeMismatch",
          "scalar field path",
          actualKind(path),
          undefined,
          "distinct",
        )
      const resolved = resolveFieldPath(
        fields,
        path,
        "distinct",
        path,
        "string",
        "unsupportedDistinctPath",
      )
      if (resolved.field.kind === "object" || resolved.field.kind === "array")
        inputError(
          path,
          "unsupportedDistinctPath",
          "scalar field path",
          resolved.field.kind,
          resolved.storedPath === path ? undefined : resolved.storedPath,
          "distinct",
        )
      const { mappedFilter, driverOptions } = prepareFilteredRead(
        fields,
        filter,
        options,
        "distinct",
      )
      const values = await native.distinct(resolved.storedPath, mappedFilter, {
        ...driverOptions,
        ...bsonReadOptions,
      })
      if (!Array.isArray(values))
        throw new MongoShapeValidationError({
          operation: "distinct",
          phase: "result",
          path,
          reason: "typeMismatch",
          expected: "array of scalar values",
          actual: actualKind(values),
          ...(resolved.storedPath === path ? {} : { storedPath: resolved.storedPath }),
        })
      const items = arrayItems(values, "distinct", "result", path, resolved.storedPath)
      for (const [rowIndex, value] of items.entries()) {
        try {
          if (
            !(value === null && resolved.field.isNullable) &&
            !matchesField(resolved.field.kind, value, resolved.field.choices)
          ) {
            throw typeMismatch(
              "distinct",
              "result",
              path,
              resolved.storedPath,
              resolved.field.kind,
              actualKind(value),
            )
          }
        } catch (error) {
          if (error instanceof MongoShapeValidationError && error.phase === "result") {
            Object.assign(error, { rowIndex })
          }
          throw error
        }
      }
      return items
    },
    find(filter?: Filter<S>, options?: FindOptions<S>): FindQuery<S> {
      assertArgumentCount(arguments, 2, "filter and options", "find")
      const providedFilter: unknown = arguments.length === 0 ? {} : filter
      if (!plainRecord(providedFilter))
        return inputError(
          "filter",
          "invalidFilter",
          "plain object",
          actualKind(providedFilter),
          undefined,
          "find",
        )
      const { driverOptions, selectedFields, includeUndeclared } = validateReadOptions(
        options,
        fields,
        "find",
        inheritedIncludeUndeclared,
      )
      const mappedFilter = mapFilter(fields, providedFilter, "find", true)
      const makeCursor = (): FindCursor =>
        native.find(mappedFilter, {
          ...driverOptions,
          ...bsonReadOptions,
        })

      const validatedRows = async function* (): AsyncIterableIterator<DocumentOf<S>> {
        const cursor = makeCursor()
        yield* validatedCursorRows(
          cursor,
          (raw) =>
            validateStoredDocument(
              selectedFields,
              raw,
              "find",
              "result",
              includeUndeclared,
            ) as DocumentOf<S>,
        )
      }

      return {
        async toArray(): Promise<DocumentOf<S>[]> {
          const rows: DocumentOf<S>[] = []
          for await (const row of validatedRows()) rows.push(row)
          return rows
        },
        [Symbol.asyncIterator]: validatedRows,
      }
    },
  } as unknown as Collection<S>
}
