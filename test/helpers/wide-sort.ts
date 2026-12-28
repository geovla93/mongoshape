import type { api } from "./installed.ts"

// Keep the finite set of keys when building the 32-field boundary fixture.
const indexes = [
  0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26,
  27, 28, 29, 30, 31,
] as const
type Index = (typeof indexes)[number]
type Key = `field${Index}`

export function wideSortFixture(number: typeof api.number) {
  const keys = indexes.map((index) => `field${index}`)
  const field = () => number()
  const fields = Object.fromEntries(keys.map((key) => [key, field()])) as Record<
    Key,
    ReturnType<typeof field>
  >
  const values = Object.fromEntries(keys.map((key, index) => [key, index]))
  const wideSort = Object.fromEntries(
    keys.map((key, index) => [key, index % 2 === 0 ? 1 : -1]),
  ) as Record<Key, 1 | -1>
  return { fields, values, wideSort }
}
