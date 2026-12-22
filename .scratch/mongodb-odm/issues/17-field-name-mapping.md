# How should field name mapping work across operations?

Status: open
Type: grilling
Label: wayfinder:grilling
Blocked by: 08
Parent: [Plan the first release of a type-safe MongoDB ODM](../map.md)

## Question

Which names do callers use in field paths and see in operation results and validation errors? Where does MongoShape translate between application and stored names?

Use an order whose application fields `id`, `customerId` and `shipping.postalCode` are stored as `_id`, `customer_id` and `shipping_address.postal_code`. Trace a filter, a projection excluding the ID, a partial update and a validation failure on a nested field. What happens when a caller supplies a stored path or mixes both names? What names may be used if a key contains a path separator?

Follow the paid-order pipeline through grouping by customer. Where does the source field mapping stop applying? How are the group's `_id` and computed aliases distinguished from the order's root ID? Include what a caller sees when handing an operation to the driver.

## Depends on

- [How should developers declare a collection?](08-collection-definition.md)

## Comments
