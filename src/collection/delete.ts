import type { Collection as DriverCollection } from "mongodb"
import type { FieldShape } from "../field-model.js"
import { mapFilter, type Filter } from "./filter.js"
import { hasFilterCondition } from "./update-guards.js"
import { MongoShapeValidationError, actualKind, inputError, plainRecord } from "./validation.js"
import { assertAcknowledgedConcern, assertAcknowledgedResult } from "./write-concern.js"
import { validateDriverOptions, type DriverOperationOptions } from "./driver-options.js"

export async function executeDelete(
  fields: FieldShape,
  native: Pick<DriverCollection, "deleteOne" | "deleteMany" | "writeConcern">,
  filter: Filter<FieldShape>,
  options: DriverOperationOptions<FieldShape> | undefined,
  operation: "deleteOne" | "deleteMany",
): Promise<number> {
  if (!plainRecord(filter))
    inputError("filter", "invalidFilter", "plain object", actualKind(filter), undefined, operation)
  const driverOptions = validateDriverOptions(fields, options, operation, [
    "session",
    "maxTimeMS",
    "hint",
    "collation",
  ])
  const session = driverOptions.session as import("mongodb").ClientSession | undefined
  assertAcknowledgedConcern(native.writeConcern, session, operation)
  const mappedFilter = mapFilter(fields, filter, operation, false)
  if (operation === "deleteOne" && !hasFilterCondition(mappedFilter, operation))
    inputError("filter", "emptyFilter", "non-empty filter", "empty object", undefined, operation)
  const result =
    Object.keys(driverOptions).length === 0
      ? await native[operation](mappedFilter)
      : await native[operation](mappedFilter, driverOptions)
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
