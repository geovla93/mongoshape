# MongoDB data access

The package gives TypeScript applications a way to work with MongoDB collections and plain documents.

## Language

**Collection**

A named group of **Documents** in a MongoDB database. An application targets a collection when it reads or writes data.

**Document**

A record of named fields and values, which can include arrays and embedded documents. Applications work with documents as plain data.

_Avoid_ calling a document a model instance.

**Collection definition**

The application's single description of the fields and values it expects in a **Collection**. It describes the common structure behind reads, writes and queries, even when those operations use different subsets of fields.

**Field name mapping**

The association between the name an application uses for a field and the name stored in a **Document**. For example, an order's application field `id` can correspond to the stored field `_id`.

**Insert default**

A value the **Collection definition** provides when the caller omits a field from a new **Document**. It applies only when inserting the document.

**Insert input**

The fields and values the caller supplies for a new **Document** before **Insert defaults** take effect. A field required on a **Full read** can still be absent from the insert input.

**Optional field**

A field whose key may be absent from a **Document** even on a **Full read**. An **Insert default** alone does not make a field optional.

**Nullable field**

A field that may hold `null` when present. A field can be both nullable and optional.

**Filter**

A condition that determines which **Documents** match an operation.

**Partial update**

A change to selected fields of an existing **Document**. Fields outside the change keep their stored values.

**Projection**

A selection of fields to include in or exclude from the returned **Documents**.

**Full read**

A read of a **Document** without a **Projection** restricting its fields. It expects every required field in the **Collection definition**.

**Validated read**

A read that checks the returned **Documents** against the shape expected for that operation. A valid **Aggregation pipeline** result does not establish that every source document matched the **Collection definition**.

**Aggregation pipeline**

An ordered sequence of **Stages** that processes **Documents** to produce a result.

**Stage**

One operation in an **Aggregation pipeline**. The documents a stage emits determine which fields the next stage can use.
