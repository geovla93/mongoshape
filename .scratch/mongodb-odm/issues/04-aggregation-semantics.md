# What does MongoDB return for paid orders grouped by customer?

Status: resolved
Type: research
Label: wayfinder:research
Blocked by:
Parent: [Plan the first release of a type-safe MongoDB ODM](../map.md)

## Question

For a pipeline that matches paid orders, groups by customer ID, sums the amount into a total and filters on that total, which fields and BSON values can each stage actually emit?

Check missing or null customer IDs, missing and nonnumeric amounts, numeric promotion, no matching orders and a later reference to an order field omitted by the group. Distinguish server behavior from mistakes a TypeScript API could reject. Use primary MongoDB sources and state the server version or documentation baseline.

## Answer

After grouping, only `_id` and `total` remain in the example. A later equality check on `status` can silently discard every group. A missing customer ID can group with null, and `$sum` ignores string amounts. The numeric result depends on the inputs and overflow. No matching orders produce no groups.

[Read the research report](../research/aggregation-semantics.md) with examples, sources and limitations. The local branch also holds the report.

```sh
git show research/aggregation-semantics:.scratch/mongodb-odm/research/aggregation-semantics.md
```

## Comments

**Resolved** — Checked the MongoDB 8.0 manual and verified the treatment of a missing single-field group key in the 8.0.0 server source. No compiler or database tests were run.
