# When should the library validate data?

Status: open
Type: grilling
Label: wayfinder:grilling
Blocked by: 04, 06
Parent: [Plan the first release of a type-safe MongoDB ODM](../map.md)

## Question

Which boundaries should validate by default, what can an application opt into or out of, and what should it see on failure?

Compare a new order from an untrusted request, a partial update, an old order whose amount is a string, a projection that omits a required field and a grouped result. Decide which shape to check in each case, how to handle unexpected fields and whether conversion is ever implicit.

For two paid orders with amounts `65` and `"45"`, MongoDB can return a numeric total of `65`. Checking the result alone cannot detect the ignored string. Which guarantees, if any, extend to the documents that contributed to an aggregate?

## Depends on

- [What does MongoDB return for paid orders grouped by customer?](04-aggregation-semantics.md)
- [How do insert and read documents differ?](06-document-shapes.md)

## Comments
