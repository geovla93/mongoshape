import { it, expect, beforeEach } from "vitest"
import { useOrders, bind, validationError, spyOnFindOne } from "../helpers/database.ts"

let findOne: ReturnType<typeof spyOnFindOne>
beforeEach(() => {
  findOne = spyOnFindOne()
})
const { first, id, malformedId, missingFieldId } = useOrders()

it("reports the first bad input and includes only known, distinct stored paths", async () => {
  const bound = bind(first)
  // @ts-expect-error invalid filter field or value
  const error = await validationError(bound.findOne({ id: "private-id", amount: "bad" }))
  expect(error).toMatchObject({
    operation: "findOne",
    phase: "input",
    path: "id",
    storedPath: "_id",
    reason: "typeMismatch",
    expected: "objectId",
    actual: "string",
  })
  expect(error.message).not.toContain("private-id")
  for (const key of ["_id", "typo"]) {
    // @ts-expect-error invalid filter field or value
    const unknown = await validationError(bound.findOne({ id, [key]: id }))
    expect(unknown).toMatchObject({ phase: "input", path: key, reason: "unknownField" })
    expect(unknown).not.toHaveProperty("storedPath")
  }
  expect(findOne).not.toHaveBeenCalled()
})

it.each([false, true])(
  "rejects a string amount without exposing or changing it with includeUndeclared=%s",
  async (includeUndeclared) => {
    const error = await validationError(
      bind(first).findOne({ customerId: "c2" }, { includeUndeclared }),
    )
    expect(error).toMatchObject({
      operation: "findOne",
      phase: "result",
      path: "amount",
      reason: "typeMismatch",
      expected: "number",
      actual: "string",
    })
    expect(error).not.toHaveProperty("storedPath")
    expect(error.message).not.toContain("private-value")
    expect(JSON.stringify(error)).not.toContain("private-value")
    const stored = await first.collection("orders").findOne({ _id: malformedId })
    expect(stored!.amount).toBe("private-value")
  },
)

it.each([false, true])(
  "requires the mapped stored field even if the application spelling exists with includeUndeclared=%s",
  async (includeUndeclared) => {
    const error = await validationError(
      bind(first).findOne({ id: missingFieldId }, { includeUndeclared }),
    )
    expect(error).toMatchObject({
      phase: "result",
      path: "customerId",
      storedPath: "customer_id",
      reason: "missingField",
      expected: "string",
      actual: "missing",
    })
  },
)
