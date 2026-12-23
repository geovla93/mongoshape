# Refactor the Collection implementation

Organize collection operations under `src/collection/`. Keep related types and runtime behavior together, with shared modules for validation, field paths, type constraints and write concern. Keep a single factory and target 500 lines per source file as a guideline.

Use `CollectionDefinition` for the private class returned by `collection()`. Use `Collection` and `createCollection` for operations on a particular database. Distinguish a Collection from the underlying MongoDB collection in the glossary.

Preserve the public exports, inferred types, validation errors and driver behavior. Leave the existing consumer and tests unchanged. Verify lint, formatting, type checking, the package build and all tests on a temporary MongoDB replica set.
