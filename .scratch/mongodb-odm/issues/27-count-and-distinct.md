# 27: Count orders and list distinct values

**What to build:** Show the number of matching orders and the unique customers and postal codes across the full selection, independently of any displayed page.

**Blocked by:** 24 (Search nested fields and arrays)

**Status:** resolved

- [x] `countDocuments` accepts a filter and optional session and returns a number. `distinct` takes an application scalar path followed by its filter and optional session. Compare results with direct commands, including nested filters and mapped names. With no matches expect zero and an empty array respectively.
- [x] Check the exact element types. Missing paths contribute nothing. A missing or null address contributes no postal code. A nullable leaf can contribute null. No result includes undefined. A single invalid scalar rejects the entire result with its validation details.
- [x] Assert that a scalar postal code selection returns strings and duplicate customer IDs appear only once. Inspect the stored path in the driver call and confirm session identity.
- [x] Reject array or embedded-document targets, paths through arrays, unsupported options including paging, and invalid filters. Check diagnostics and rejected promises with zero driver operations on bad inputs.

## Answer

`countDocuments` and `distinct` match direct driver results for nested filters and mapped names, including zero and empty results. Distinct results have the exact scalar element types, omit missing values, allow null only for nullable leaves and reject invalid stored scalars with validation details. Postal codes are strings, duplicate customer IDs appear once, and driver calls use the stored path and supplied session. Invalid targets, paths, options and filters produce diagnostics or rejected promises before any driver operation. All four acceptance items passed.

Frozen install, `pnpm check`, `pnpm build` and `CI=true MONGODB_URI=... pnpm test` passed with 88/88 installed-consumer tests against a MongoDB 8.0.40 replica set. `git diff --check main..HEAD` passed. TypeScript 5.9.3 public declaration editor probes confirmed nullable path choices, application-name completions and diagnostics for invalid saved union filters. Verified on Node 24.21.0, pnpm 12.10.1 with a temporary launcher, MongoDB driver 8.0.0 and Vitest 5.1.2 at `df859b7`.
