# How do insert and read documents differ?

Status: open
Type: grilling
Label: wayfinder:grilling
Blocked by: 01, 02, 03
Parent: [Plan the first release of a type-safe MongoDB ODM](../map.md)

## Question

What does a single collection definition need to express for a new order and a stored order to have the right types?

Work through generated and caller-supplied IDs, defaults, required fields, absent versus null values, nested documents, arrays and BSON values. Decide which distinctions the release must preserve and where a field can be omitted, supplied or changed.

## Depends on

- [What must type safety guarantee?](01-type-safety.md)
- [Where do the MongoDB driver's types stop?](02-driver-types.md)
- [How do Drizzle and Mongoose infer different operation types?](03-inference-patterns.md)

## Comments
