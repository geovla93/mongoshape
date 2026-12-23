import type { Collection as DriverCollection } from "mongodb"
import type { FieldShape } from "../field-model.js"
import { mapFilter, type Filter } from "./filter.js"
import { hasFilterCondition } from "./update-guards.js"
import {
  MongoShapeValidationError,
  actualKind,
  inputError,
  plainRecord,
  validateSessionOptions,
  type SessionOptions,
} from "./validation.js"
import { assertAcknowledgedConcern, assertAcknowledgedResult } from "./write-concern.js"

export type DeleteResult = number

export async function executeDelete(
  fields: FieldShape,
  native: Pick<DriverCollection, "deleteOne" | "deleteMany" | "writeConcern">,
  filter: Filter<FieldShape>,
  options: SessionOptions | undefined,
  operation: "deleteOne" | "deleteMany",
): Promise<DeleteResult> {
  if (!plainRecord(filter))
    inputError("filter", "invalidFilter", "plain object", actualKind(filter), undefined, operation)
  const session = validateSessionOptions(options, operation)
  assertAcknowledgedConcern(native.writeConcern, session, operation)
  const mappedFilter = mapFilter(fields, filter, operation, false)
  if (operation === "deleteOne" && !hasFilterCondition(mappedFilter, operation))
    inputError("filter", "emptyFilter", "non-empty filter", "empty object", undefined, operation)
  const result =
    operation === "deleteOne"
      ? session
        ? await native.deleteOne(mappedFilter, { session })
        : await native.deleteOne(mappedFilter)
      : session
        ? await native.deleteMany(mappedFilter, { session })
        : await native.deleteMany(mappedFilter)
  assertAcknowledgedResult(result, operation)
  if (typeof result.deletedCount !== "number")
    throw new MongoShapeValidationError({
      operation,
      phase: "result",
      path: "result.deletedCount",
      reason: "invalidDeleteResult",
      expected: "number",
      actual: actualKind(result.deletedCount),
    })
  return result.deletedCount
}
