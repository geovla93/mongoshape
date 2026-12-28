import { collection, objectId, number, mongoshape } from "mongoshape"
import { nativeDb } from "./fixtures.types.js"

const wideSortDefinition = collection("wide-sort-orders", {
  id: objectId("_id"),
  field00: number(),
  field01: number(),
  field02: number(),
  field03: number(),
  field04: number(),
  field05: number(),
  field06: number(),
  field07: number(),
  field08: number(),
  field09: number(),
  field10: number(),
  field11: number(),
  field12: number(),
  field13: number(),
  field14: number(),
  field15: number(),
  field16: number(),
  field17: number(),
  field18: number(),
  field19: number(),
  field20: number(),
  field21: number(),
  field22: number(),
  field23: number(),
  field24: number(),
  field25: number(),
  field26: number(),
  field27: number(),
  field28: number(),
  field29: number(),
  field30: number(),
  field31: number(),
})
const wideSortOrders = mongoshape(nativeDb, { schema: { wideSort: wideSortDefinition } }).wideSort
const width32Sort = {
  field00: 1,
  field01: 1,
  field02: 1,
  field03: 1,
  field04: 1,
  field05: 1,
  field06: 1,
  field07: 1,
  field08: 1,
  field09: 1,
  field10: 1,
  field11: 1,
  field12: 1,
  field13: 1,
  field14: 1,
  field15: 1,
  field16: 1,
  field17: 1,
  field18: 1,
  field19: 1,
  field20: 1,
  field21: 1,
  field22: 1,
  field23: 1,
  field24: 1,
  field25: 1,
  field26: 1,
  field27: 1,
  field28: 1,
  field29: 1,
  field30: 1,
  field31: 1,
} as const
void wideSortOrders.find({}, { sort: width32Sort })
void wideSortOrders.findOne({}, { sort: width32Sort })
void wideSortOrders.aggregate().sort(width32Sort)
const width33Sort = { id: 1, ...width32Sort } as const
// @ts-expect-error find sort arguments are limited to 32 declared fields.
void wideSortOrders.find({}, { sort: width33Sort })
// @ts-expect-error findOne sort arguments are limited to 32 declared fields.
void wideSortOrders.findOne({}, { sort: width33Sort })
// @ts-expect-error visible sort arguments are limited to 32 declared fields.
void wideSortOrders.aggregate().sort(width33Sort)
declare const validWideSortAlternatives: typeof width32Sort | { id: -1 }
void wideSortOrders.find({}, { sort: validWideSortAlternatives })
void wideSortOrders.findOne({}, { sort: validWideSortAlternatives })
declare const invalidWideSortAlternatives: typeof width33Sort | { id: -1 }
// @ts-expect-error every find sort alternative must have at most 32 fields.
void wideSortOrders.find({}, { sort: invalidWideSortAlternatives })
// @ts-expect-error every findOne sort alternative must have at most 32 fields.
void wideSortOrders.findOne({}, { sort: invalidWideSortAlternatives })
