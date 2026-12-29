# Keep validation independent of access to undeclared fields

Applications adopting MongoShape one operation at a time may need stored fields they have not described yet. Keep validation of selected, declared fields and omit undeclared fields by default so an existing response does not silently grow when someone adds a stored field. Allow a database binding, collection definition or individual query to opt full reads with `find` and `findOne` into returning undeclared fields in a single document.

## Consequences

A shared opt-in can expose new stored fields to every full read that inherits it. Projections and aggregation pipelines keep their expected result shapes. Typed filters and writes still accept only declared fields.

An application name stays reserved even when its mapped field is optional and missing. Otherwise an undeclared stored value could occupy the declared field without ever passing validation. A caller that needs both spellings can use the native driver.
