# 27: Count orders and list distinct values

**What to build:** Show the number of matching orders and the unique customers and postal codes across the full selection, independently of any displayed page.

**Blocked by:** 24 (Search nested fields and arrays)

**Status:** ready-for-agent

- [ ] `countDocuments` accepts a filter and optional session and returns a number. `distinct` takes an application scalar path followed by its filter and optional session. Compare results with direct commands, including nested filters and mapped names. With no matches expect zero and an empty array respectively.
- [ ] Check the exact element types. Missing paths contribute nothing. A missing or null address contributes no postal code. A nullable leaf can contribute null. No result includes undefined. A single invalid scalar rejects the entire result with its validation details.
- [ ] Assert that a scalar postal code selection returns strings and duplicate customer IDs appear only once. Inspect the stored path in the driver call and confirm session identity.
- [ ] Reject array or embedded-document targets, paths through arrays, unsupported options including paging, and invalid filters. Check diagnostics and rejected promises with zero driver operations on bad inputs.
