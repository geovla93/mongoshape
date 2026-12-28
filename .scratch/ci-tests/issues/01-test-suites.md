# Split and type-check the suites

Status: resolved
Type: task
Blocked by: none

## Answer

Split the runtime suites into 40 feature files across unit, integration and package projects. Converted all handwritten test and release scripts to TypeScript. Compared the 226 original case names and all 1,272 non-import statements in the large consumer fixture with their migrated equivalents. Added five unit tests for filter mapping, insert preflight and write results. The 231 tests passed in a clean install. The lookup file passed independently and the TypeScript 7.1.2 bundler smoke test passed with driver 7.10.1.
