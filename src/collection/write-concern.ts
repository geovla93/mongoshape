import type { ClientSession, Collection as DriverCollection } from "mongodb"
import { MongoShapeValidationError, inputError } from "./validation.js"

export function assertAcknowledgedConcern(
  concern: DriverCollection["writeConcern"],
  session: ClientSession | undefined,
  operation: "insertOne" | "insertMany" | "updateOne" | "updateMany" | "deleteOne" | "deleteMany",
): void {
  if (concern?.w === 0 && !session?.inTransaction()) {
    inputError(
      "writeConcern",
      "unacknowledgedWrite",
      "acknowledged write concern",
      "unacknowledged",
      undefined,
      operation,
    )
  }
}

export function assertAcknowledgedResult(
  result: { acknowledged: boolean },
  operation: "insertOne" | "insertMany" | "updateOne" | "updateMany" | "deleteOne" | "deleteMany",
): void {
  if (!result.acknowledged) {
    throw new MongoShapeValidationError({
      operation,
      phase: "result",
      path: "result",
      reason: "unacknowledged",
      expected: "acknowledged write",
      actual: "unacknowledged",
    })
  }
}
