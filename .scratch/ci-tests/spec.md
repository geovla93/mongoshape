# TypeScript tests and CI

Split the runtime and consumer type suites by public behavior. Keep the existing package and release guarantees, with fast database-free tests, strict checking of test code, isolated replica set tests and one tarball per run. Gate pull requests and main pushes on static checks and all ordinary suites. Compare against all 226 passing Vitest cases before migration.
