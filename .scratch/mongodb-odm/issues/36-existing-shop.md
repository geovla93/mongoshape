# 36: Adopt MongoShape on existing orders

**What to build:** Add MongoShape to a reproducible shop using the driver. Show what operators can safely read and update while older orders still have missing addresses or malformed amounts, and when they need to check source data separately.

**Blocked by:** 25 (Select customer and address fields), 27 (Count orders and list distinct values), 29 (Update payments and other selected fields), 33 (Regroup totals and count customers)

**Status:** ready-for-agent

- [ ] Run the shop’s direct calls before installation. Add only the tarball, retain one unchanged driver installation and rerun those calls alongside typed operations. Use separate bindings for required nullable shipping and optional nullable shipping with an explicit null default.
- [ ] Seed distinct IDs through the driver using stored names. Use an open c2 order for 45 without shipping, an open c3 order for 30 with postal code `"10558"`, a paid c1 order for 65 with null shipping and an open c1 order with the string amount `"45"` and null shipping.
- [ ] Read each ID under both bindings. Missing shipping stays absent under the optional definition and fails under the required one. An address or explicit null survives either full read on valid orders. The string amount fails under both. New orders with omitted shipping store null under both definitions.
- [ ] Both customer-only lists omit IDs and contain four rows including two for c1. Distinct customers give three strings. Distinct postal codes give only `"10558"`. Check key absence for nested selection under missing or null parents. Compare a mapped customer and postal code projection with the direct driver lookup.
- [ ] After independent payment confirmation, update the last order by ID. Expect one match and one modification. Verify directly that its amount remains a string. Customer-only selection succeeds. Full and amount-only reads report expected number and actual string at `amount` without repair or fallback.
- [ ] Typed and direct reports both return total 65 and count two for c1. No customer qualifies at 100 and no validation error occurs. Contrast with two numeric amounts yielding 110. Explain when to use limited reads, validate a legacy format directly, verify source amounts and require shipping from all writers.
