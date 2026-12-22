# How do Drizzle and Mongoose infer different operation types?

Status: resolved
Type: research
Label: wayfinder:research
Blocked by:
Parent: [Plan the first release of a type-safe MongoDB ODM](../map.md)

## Question

How do Drizzle and Mongoose derive the type a caller can insert, the type they read and the type of a selected subset from one definition?

Trace a defaulted identifier, a field that may be absent, and a projected result through their public TypeScript APIs. Identify what comes from the definition, what depends on the query and where callers must assist inference. Include the distinction between plain documents and model instances. Use versioned primary sources and keep SQL-specific assumptions visible.

## Answer

Drizzle combines column metadata with the query's selection to infer distinct insert, full read and partial read types. Mongoose infers document fields and accepts partial creation inputs. Its model-level projection overloads can narrow results, while chained selection can keep the earlier type. A fair comparison must use the same fields and check both call styles.

[Read the research report](../research/inference-patterns.md) with examples, sources and limitations. The local branch also holds the report.

```sh
git show research/inference-patterns:.scratch/mongodb-odm/research/inference-patterns.md
```

## Comments

**Resolved** — Compared Drizzle 0.44.7 and Mongoose 9.13.6 using their guides and type declarations. No compiler or database tests were run.
