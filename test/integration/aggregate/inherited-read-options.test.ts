import { it, expect } from "vitest"
import { api } from "../../helpers/installed.ts"
import { useDatabase } from "../../helpers/database.ts"

const { first } = useDatabase()

it("keeps projected, joined and facet rows shaped when full reads inherit undeclared fields", async () => {
  const orders = api.collection("inherited_option_orders", {
    id: api.objectId("_id"),
    customerId: api.string("customer_id"),
  })
  const customers = api.collection("inherited_option_customers", {
    id: api.objectId("_id"),
    code: api.string("customer_code"),
    name: api.string("display_name"),
  })
  const bound = api.mongoshape(first, {
    schema: { orders, customers },
    includeUndeclared: true,
  })
  const orderId = new api.ObjectId()
  const customerId = new api.ObjectId()
  await first.collection("inherited_option_orders").insertOne({
    _id: orderId,
    customer_id: "c1",
    legacy_ref: "PO-9",
  })
  await first.collection("inherited_option_customers").insertOne({
    _id: customerId,
    customer_code: "c1",
    display_name: "Ada",
    internal_note: "private",
  })

  await expect(bound.orders.findOne({ id: orderId })).resolves.toStrictEqual({
    id: orderId,
    customerId: "c1",
    legacy_ref: "PO-9",
  })
  await expect(
    bound.orders.findOne({}, { projection: { id: 0, customerId: 1 } }),
  ).resolves.toStrictEqual({ customerId: "c1" })

  await expect(
    bound.orders
      .aggregate()
      .lookup({ from: "customers", localField: "customerId", foreignField: "code", as: "matches" })
      .toArray(),
  ).resolves.toStrictEqual([
    {
      id: orderId,
      customerId: "c1",
      matches: [{ id: customerId, code: "c1", name: "Ada" }],
    },
  ])

  await expect(
    bound.orders
      .aggregate()
      .facet({ rows: (branch) => branch.project({ id: 0, customerId: 1 }) })
      .toArray(),
  ).resolves.toStrictEqual([{ rows: [{ customerId: "c1" }] }])
})
