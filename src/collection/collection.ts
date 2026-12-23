import type { ObjectId, Collection as DriverCollection, FindCursor } from "mongodb"
import {
  matchesField,
  type DocumentOf,
  type FieldShape,
  type InsertDocument,
} from "../field-model.js"
import type { AtLeastOne, Exact } from "./constraints.js"
import { bsonReadOptions, validateStoredDocument, type ScalarValue } from "./document.js"
import { resolveFieldPath, type ScalarFieldPath, type FieldAtPath } from "./field-path.js"
import { mapFilter, type Filter, type ExactFilter } from "./filter.js"
import { prepareInsert, prepareInsertBatch, type ValidInsertBatch } from "./insert.js"
import type { QueryDocument } from "./projection.js"
import {
  validateReadOptions,
  prepareFilteredRead,
  type FindOneOptions,
  type FindOptions,
  type ExactOptions,
} from "./read-options.js"
import { executeUpdate, type UpdateArgument, type UpdateResult } from "./update.js"
import { executeDelete } from "./delete.js"
import type { UpdatePathsValid, UpdateGuardsValid } from "./update-guards.js"
import {
  MongoShapeValidationError,
  actualKind,
  typeMismatch,
  inputError,
  plainRecord,
  arrayItems,
  validateSessionOptions,
  type SessionOptions,
} from "./validation.js"
import { assertAcknowledgedConcern, assertAcknowledgedResult } from "./write-concern.js"
import { createAggregate, type AggregateQuery } from "./aggregate.js"

type DistinctValues<S extends FieldShape, Path extends string> = Path extends unknown
  ? ScalarValue<FieldAtPath<S, Path>>[]
  : never

interface FindQuery<S extends FieldShape, D = DocumentOf<S>> extends AsyncIterable<D> {
  toArray(): Promise<D[]>
}

export type Collection<S extends FieldShape> = {
  aggregate<const Args extends [] | [SessionOptions] = []>(
    ...options: Args & NoInfer<ExactOptions<Args, SessionOptions>>
  ): AggregateQuery<S>
  insertOne<const I extends InsertDocument<S>, const Args extends [] | [SessionOptions] = []>(
    input: Exact<I, InsertDocument<S>>,
    ...options: Args & NoInfer<ExactOptions<Args, SessionOptions>>
  ): Promise<ObjectId>
  insertMany<
    const I extends readonly InsertDocument<S>[],
    const Args extends [] | [SessionOptions] = [],
  >(
    inputs: I & ValidInsertBatch<I, S>,
    ...options: Args & NoInfer<ExactOptions<Args, SessionOptions>>
  ): Promise<ObjectId[]>
  updateOne<
    const F extends Filter<S>,
    const U extends UpdateArgument<S>,
    const Args extends [] | [SessionOptions] = [],
  >(
    filter: F & AtLeastOne<Filter<S>> & NoInfer<ExactFilter<F, Filter<S>>>,
    update: U &
      NoInfer<Exact<U, UpdateArgument<S>>> &
      UpdatePathsValid<U> &
      UpdateGuardsValid<S, F, U>,
    ...options: Args & NoInfer<ExactOptions<Args, SessionOptions>>
  ): Promise<UpdateResult>
  updateMany<
    const F extends Filter<S>,
    const U extends UpdateArgument<S>,
    const Args extends [] | [SessionOptions] = [],
  >(
    filter: F & NoInfer<ExactFilter<F, Filter<S>>>,
    update: U &
      NoInfer<Exact<U, UpdateArgument<S>>> &
      UpdatePathsValid<U> &
      UpdateGuardsValid<S, F, U>,
    ...options: Args & NoInfer<ExactOptions<Args, SessionOptions>>
  ): Promise<UpdateResult>
  deleteOne<const F extends Filter<S>, const Args extends [] | [SessionOptions] = []>(
    filter: F & AtLeastOne<Filter<S>> & NoInfer<ExactFilter<F, Filter<S>>>,
    ...options: Args & NoInfer<ExactOptions<Args, SessionOptions>>
  ): Promise<number>
  deleteMany<const F extends Filter<S>, const Args extends [] | [SessionOptions] = []>(
    filter: F & NoInfer<ExactFilter<F, Filter<S>>>,
    ...options: Args & NoInfer<ExactOptions<Args, SessionOptions>>
  ): Promise<number>
  findOne<const F extends Filter<S>, const Args extends [] | [FindOneOptions<S>] = []>(
    filter: F & NoInfer<ExactFilter<F, Filter<S>>>,
    ...options: Args & NoInfer<ExactOptions<Args, FindOneOptions<S>, S>>
  ): Promise<QueryDocument<S, Args> | null>
  find(): FindQuery<S>
  find<const F extends Filter<S>, const Args extends [] | [FindOptions<S>] = []>(
    filter: F & NoInfer<ExactFilter<F, Filter<S>>>,
    ...options: Args & NoInfer<ExactOptions<Args, FindOptions<S>, S>>
  ): FindQuery<S, QueryDocument<S, Args>>
  countDocuments<const F, const Args extends [] | [SessionOptions] = []>(
    filter: F & Filter<S> & NoInfer<ExactFilter<F, Filter<S>>>,
    ...options: Args & NoInfer<ExactOptions<Args, SessionOptions>>
  ): Promise<number>
  distinct<
    const Path extends ScalarFieldPath<S>,
    const F,
    const Args extends [] | [SessionOptions] = [],
  >(
    path: Path,
    filter: F & Filter<S> & NoInfer<ExactFilter<F, Filter<S>>>,
    ...options: Args & NoInfer<ExactOptions<Args, SessionOptions>>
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

export function createCollection<S extends FieldShape>(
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
    | "deleteOne"
    | "deleteMany"
    | "writeConcern"
    | "aggregate"
  >,
): Collection<S> {
  return {
    aggregate(options?: SessionOptions): AggregateQuery<S> {
      assertArgumentCount(arguments, 1, "options", "aggregate")
      return createAggregate(fields, native, options) as AggregateQuery<S>
    },
    async insertOne(input: InsertDocument<S>, options?: SessionOptions): Promise<ObjectId> {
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
      const session = validateSessionOptions(options, "insertOne")
      assertAcknowledgedConcern(native.writeConcern, session, "insertOne")
      const { document, rootId } = prepareInsert(fields, input)
      const result = session
        ? await native.insertOne(document, { session })
        : await native.insertOne(document)
      assertAcknowledgedResult(result, "insertOne")
      return rootId
    },
    async insertMany(
      inputs: readonly InsertDocument<S>[],
      options?: SessionOptions,
    ): Promise<ObjectId[]> {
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
      const session = validateSessionOptions(options, "insertMany")
      assertAcknowledgedConcern(native.writeConcern, session, "insertMany")
      const documents = prepareInsertBatch(fields, inputs)
      const result = session
        ? await native.insertMany(documents, { session, ordered: true })
        : await native.insertMany(documents, { ordered: true })
      assertAcknowledgedResult(result, "insertMany")
      return documents.map((_, index) => result.insertedIds[index]!)
    },
    async updateOne(
      filter: Filter<S>,
      update: UpdateArgument<S>,
      options?: SessionOptions,
    ): Promise<UpdateResult> {
      assertArgumentCount(arguments, 3, "filter, update and options", "updateOne")
      return executeUpdate(fields, native, filter, update, options, "updateOne")
    },
    async updateMany(
      filter: Filter<S>,
      update: UpdateArgument<S>,
      options?: SessionOptions,
    ): Promise<UpdateResult> {
      assertArgumentCount(arguments, 3, "filter, update and options", "updateMany")
      return executeUpdate(fields, native, filter, update, options, "updateMany")
    },
    async deleteOne(filter: Filter<S>, options?: SessionOptions): Promise<number> {
      assertArgumentCount(arguments, 2, "filter and options", "deleteOne")
      return executeDelete(fields, native, filter, options, "deleteOne")
    },
    async deleteMany(filter: Filter<S>, options?: SessionOptions): Promise<number> {
      assertArgumentCount(arguments, 2, "filter and options", "deleteMany")
      return executeDelete(fields, native, filter, options, "deleteMany")
    },
    async findOne(filter: Filter<S>, options?: FindOneOptions<S>): Promise<DocumentOf<S> | null> {
      assertArgumentCount(arguments, 2, "filter and options", "findOne")
      if (!plainRecord(filter))
        inputError("filter", "invalidFilter", "plain object", actualKind(filter))
      const { driverOptions, selectedFields } = validateReadOptions(options, fields, "findOne")
      const mappedFilter = mapFilter(fields, filter, "findOne", false)
      const raw = await native.findOne(mappedFilter, {
        ...driverOptions,
        ...bsonReadOptions,
      })
      if (raw === null) return null
      return validateStoredDocument(selectedFields, raw, "findOne", "result") as DocumentOf<S>
    },
    async countDocuments(filter: Filter<S>, options?: SessionOptions): Promise<number> {
      assertArgumentCount(arguments, 2, "filter and options", "countDocuments")
      const { session, mappedFilter } = prepareFilteredRead(
        fields,
        filter,
        options,
        "countDocuments",
      )
      const result = await native.countDocuments(mappedFilter, {
        ...(session ? { session } : {}),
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
    async distinct(path: string, filter: Filter<S>, options?: SessionOptions): Promise<unknown[]> {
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
      const { session, mappedFilter } = prepareFilteredRead(fields, filter, options, "distinct")
      const values = await native.distinct(resolved.storedPath, mappedFilter, {
        ...(session ? { session } : {}),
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
      const { driverOptions, selectedFields } = validateReadOptions(options, fields, "find")
      const mappedFilter = mapFilter(fields, providedFilter, "find", true)
      const makeCursor = (): FindCursor =>
        native.find(mappedFilter, {
          ...driverOptions,
          ...bsonReadOptions,
        })

      const validatedRows = async function* (): AsyncIterableIterator<DocumentOf<S>> {
        const cursor = makeCursor()
        let rowIndex = 0
        let failed = false
        try {
          while (true) {
            const raw = await cursor.next()
            if (raw === null) return
            let row: DocumentOf<S>
            try {
              row = validateStoredDocument(selectedFields, raw, "find", "result") as DocumentOf<S>
            } catch (error) {
              if (error instanceof MongoShapeValidationError && error.phase === "result") {
                Object.assign(error, { rowIndex })
              }
              throw error
            }
            rowIndex++
            yield row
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
