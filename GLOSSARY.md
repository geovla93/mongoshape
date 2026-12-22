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

**Aggregation pipeline**

An ordered sequence of **Stages** that processes **Documents** to produce a result.

**Stage**

One operation in an **Aggregation pipeline**. The documents a stage emits determine which fields the next stage can use.
