# Average numeric values without changing counts

Status: open
Type: task
Blocked by: 01

[Specification](../spec.md) · [Shared acceptance](../../expansion/spec.md#verification)

Requires [01 · Report minimum and maximum values](01-extrema.md).

Add numeric and decimal means under the same accumulator constraints. Document what a validated result establishes about malformed source data.

## Acceptance

- [ ] Paid amounts 65 and 45 yield mean 55 and count 2. Decimal128 inputs 1.25 and 2.75 yield a Decimal128 numerically equal to 2. Check exact types for decimal, optional decimal and a conditional number or decimal reference.
- [ ] With stored 65 and string "45", the numeric mean is 65 and the count is 2. Inspect native extrema separately. Cover all nonnumeric, missing or null operands and empty input, with both nullable and required result validation.
- [ ] Reject averaging dates, mixed operators, malformed alternatives and unrecognized fields. Reject returned numeric zero for decimal and an unexpected Long. Check both consumers, later match and regroup, existing counts and all existing sum restrictions.

## Comments
