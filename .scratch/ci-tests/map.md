# Test suite migration

## Notes

Baseline on Node 24 and MongoDB 8.0 was 226 passing Vitest cases.

## Decisions so far

- [Split the suites by public feature](issues/01-test-suites.md) and share a single installed package across database-backed projects.
- [Run three independent jobs](issues/02-ci.md) for pull requests and pushes to main. Keep the release matrix separate.

## Fog

The hosted GitHub Actions run and full release matrix have not been exercised locally.
