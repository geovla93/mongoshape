# Validate a possible insert before sending an upsert

An upsert can insert a document even when the caller expects an existing match. Require enough information to establish a valid insert before sending the write, accepting that some updates that would have matched are rejected. Reading first cannot settle this choice because the matching document may change before the write.

## Consequences

For an update with operators, prepare missing defaults locally and send them through `$setOnInsert`. A default factory may therefore run even when the server updates an existing document. Only the insert receives those values.

A replacement supplies one body for both outcomes. Require a complete replacement without insert defaults so a match cannot pick up values meant only for an insert.
