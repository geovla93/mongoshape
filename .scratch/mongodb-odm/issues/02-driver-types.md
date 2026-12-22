# Where do the MongoDB driver's types stop?

Status: resolved
Type: research
Label: wayfinder:research
Blocked by:
Parent: [Plan the first release of a type-safe MongoDB ODM](../map.md)

## Question

Which parts of the paid-order scenario can the official Node.js driver already check or infer, and where must an application supply or trust a type?

Check a versioned driver against inserts with and without an ID, nested filters and updates, projected reads, aggregation results and BSON number conversion. Distinguish declared TypeScript behavior from checks the driver performs on actual documents. Cite primary sources and show a small example for each gap.

## Answer

The Node.js driver can check a declared field and model a generated identifier. Unknown keys and dotted paths can bypass those checks. A projected read can still appear to have the full document type. An aggregation accepts a caller-supplied result type without checking how each stage changes the fields. BSON conversion also affects the JavaScript type of a total.

[Read the research report](../research/driver-types.md) with examples, sources and limitations. The local branch also holds the report.

```sh
git show research/driver-types:.scratch/mongodb-odm/research/driver-types.md
```

## Comments

**Resolved** — Reviewed the 6.20 driver and BSON sources and checked the projection and aggregation signatures in 7.0.0. No compiler or database tests were run.
