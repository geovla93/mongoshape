# Resolve equality joins within the originating database binding

A pipeline can change its row many times, but the schema keys it can join must stay tied to the database that created it. Keep an immutable snapshot of the validated collection definitions per binding and carry the schema type separately from the current row. A schema key supports self-joins and avoids accepting a collection handle from another database with an identical TypeScript shape.

The public database still exposes only its named collections. A stage resolves its local field on the current row and its foreign field on the selected definition. The registry needs neither a global cache nor a graph of executable collections.
