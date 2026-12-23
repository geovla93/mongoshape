# Add Oxlint and Oxfmt

Status: resolved
Type: task
Blocked by: none

Implement the [spec](../spec.md), format the existing code and document the commands. Verify the checks, formatting stability, build and consumer tests.

## Answer

Added Oxlint and Oxfmt, formatted the package and moved six TypeScript error assertions next to the invalid arguments or properties. Two line-specific lint exceptions preserve the private collection brand and cursor cleanup error handling.

The frozen install, `pnpm check`, `pnpm build` and all 72 tests passed with a temporary MongoDB 8.2.6 replica set. Repeating `pnpm lint:fix` and `pnpm format` left all checked files unchanged.

## Comments
