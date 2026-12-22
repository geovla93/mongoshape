# What is the smallest useful typed aggregation pipeline?

Status: open
Type: grilling
Label: wayfinder:grilling
Blocked by: 01, 04, 06
Parent: [Plan the first release of a type-safe MongoDB ODM](../map.md)

## Question

Which stages and expressions will the first release type, and what does each accept and emit?

Start with paid orders grouped by customer, followed by a condition on the computed total. Decide what to promise for the group key, totals, aliases, optional and nullable fields and unsupported expressions. Identify when a stage must reject an input or widen its output to stay truthful about the database result.

Consider a missing customer ID and a sum that exceeds the range the driver decodes to a JavaScript number. Which assumptions about stored values and driver settings would justify a narrower output?

## Depends on

- [What must type safety guarantee?](01-type-safety.md)
- [What does MongoDB return for paid orders grouped by customer?](04-aggregation-semantics.md)
- [How do insert and read documents differ?](06-document-shapes.md)

## Comments
