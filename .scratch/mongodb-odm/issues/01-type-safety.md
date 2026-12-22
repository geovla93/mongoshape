# What must type safety guarantee?

Status: open
Type: grilling
Label: wayfinder:grilling
Blocked by:
Parent: [Plan the first release of a type-safe MongoDB ODM](../map.md)

## Question

For an order with a customer ID, a payment status, a numeric amount and an optional nested shipping address, which mistakes must fail at compile time, which require a runtime check, and which depend on a documented assumption?

Use these cases to draw the line.

- A filter contains `statuz`. Does it matter if it was assigned to a variable first?
- An insert supplies `amount: "45"`, or an update sets `shipping.postalCode` to a number when the definition expects a string.
- A projection requests just `customerId`. What happens if the caller reads `amount`, or if the selected field only becomes known at runtime?
- A stored order predates the definition and has a string amount. What can callers trust after a read or a grouped sum?

What type should callers get when the library cannot prove the result? Identify what must work without casts, manual result types or duplicate interfaces.

## Comments
