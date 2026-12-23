import { MongoShapeValidationError } from "./validation.js"

export interface ValidatableCursor {
  next(): Promise<Record<string, unknown> | null>
  close(): Promise<unknown>
}

export async function* validatedCursorRows<T>(
  cursor: ValidatableCursor,
  validate: (raw: Record<string, unknown>) => T,
): AsyncIterableIterator<T> {
  let rowIndex = 0
  let failed = false
  try {
    while (true) {
      const raw = await cursor.next()
      if (raw === null) return
      let row: T
      try {
        row = validate(raw)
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
