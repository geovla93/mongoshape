import type { AggregationCursor, Db, Document, FindCursor } from "mongodb"

// Driver doubles implement only the methods exercised by the operation.
export function driverDb(driver: object): Db {
  return { collection: () => driver } as unknown as Db
}

export function findCursor(cursor: Pick<FindCursor, "next" | "close">): FindCursor {
  return cursor as FindCursor
}

export function aggregateCursor(
  cursor: Pick<AggregationCursor, "next" | "close">,
): AggregationCursor {
  return cursor as AggregationCursor
}

export function cursorFor(row: Document | null) {
  let returned = false
  return aggregateCursor({
    async next() {
      if (returned) return null
      returned = true
      return row
    },
    async close() {},
  })
}
