# MongoDB data access

The package gives TypeScript applications a way to work with MongoDB collections and plain documents.

## Language

**MongoDB collection**

A named group of **Documents** stored in a MongoDB database.

**Document**

A record of named fields and values, which can include arrays and embedded documents. Applications work with documents as plain data.

_Avoid_ calling a document a model instance.

**Collection definition**

The application's single description of the fields and values it expects in a **MongoDB collection**. It describes the common structure behind reads, writes and queries, even when those operations use different subsets of fields.

**Database schema**

The application's set of **Collection definitions**, each named for use in the application. For example, `shopOrders` can refer to the **MongoDB collection** named `orders`.

**Collection**

A **Collection definition** paired with a particular database. An application uses a **Collection** to read and write **Documents**. The same **Database schema** can describe orders in two databases, each with its own **Collection**.

**Field name mapping**

The pairing of an application name and a stored name for a field in a **Document**. For example, an order's application field `id` can correspond to the stored field `_id`.

**Field path**

The sequence of field names leading to a field in a **Document**. With **Field name mapping**, the application path `shipping.postalCode` and the stored path `shipping_address.postal_code` identify the same postal code.

**Scalar field**

A field that holds a single value such as an amount, date or identifier. Arrays and embedded **Documents** are separate kinds of fields.

**Insert default**

A value the **Collection definition** provides when the caller omits a field from a new **Document**. It applies only when inserting the document.

**Insert input**

The fields and values the caller supplies for a new **Document** before **Insert defaults** take effect. A field required on a **Full read** can still be absent from the insert input.

**Optional field**

A field whose key may be absent from a **Document** even on a **Full read**. An **Insert default** alone does not make a field optional.

**Undeclared field**

A field in a stored **Document** whose stored name has no matching field in the **Collection definition** at that level. A declared field stays declared even when a **Projection** leaves it out.

**Nullable field**

A field that may hold `null` when present. A field can be both nullable and optional.

**Filter**

A condition that determines which **Documents** match an operation.

**Element condition**

A condition that a single array element must satisfy in full, including scalar comparison bounds or combined child-field conditions. An order with a Greek address and a separate US address with postal code 10558 fails a request for a Greek address with that postal code. An array with separate values 75 and 95 fails a request for one value between 80 and 90.

**Partial update**

A change to selected fields of an existing **Document**. Fields outside the change keep their stored values.

**Array filter**

An **Element condition** that selects which elements of an array a **Partial update** changes within each matching **Document**.

**Replacement**

A complete set of fields and values that takes the place of an existing **Document** while keeping its root identifier. Its body includes each required declared field except that root identifier. Optional fields may be omitted. Omitted fields, including **Undeclared fields**, are removed. A replacement upsert uses the body as supplied and does not apply **Insert defaults**.

**Upsert**

A write that updates or replaces matching **Documents** and inserts one **Document** if none matches the **Filter**.

**Projection**

A selection of fields to include in or exclude from the output **Documents**. In an **Aggregation pipeline**, a projection can also rename fields and compute values using **Aggregation expressions**.

**Full read**

A read of a **Document** without a **Projection** restricting its fields. It expects every required field in the **Collection definition**.

**Validated read**

A read that checks the returned **Documents** against the shape expected for that operation. A valid **Aggregation pipeline** result does not establish that every source document matched the **Collection definition**.

**Query row**

One **Document** in the result of a find or an **Aggregation pipeline**. Its fields reflect the **Projection** or the last **Stage** of that query.

**Aggregation pipeline**

An ordered sequence of **Stages** that processes **Documents** to produce a result.

**Pipeline branch**

An **Aggregation pipeline** that continues an existing pipeline with additional **Stages**. For example, one branch can filter customer totals while another ranks all customers. Neither changes the original pipeline.

**Stage**

One operation in an **Aggregation pipeline**. The documents a stage emits determine which fields the next stage can use.

**Aggregation expression**

A calculation that produces a value from a single **Query row**, such as the product of an order line's quantity and unit price. An **Accumulator** can combine values from multiple rows.

**Group key**

The value that determines which **Documents** belong to the same group. For example, grouping orders by customer gives each customer one group.

**Named group key**

A **Group key** made up of one or more named scalar values. For example, a customer and an order status together identify one group for each customer and status combination.

**Accumulator**

A calculation that combines the **Documents** in one group into a single value, such as a total amount or a count of orders.

**Output alias**

The name a **Stage** gives a result field in both the application and the output **Document**. A copied **Document** keeps its inner **Field name mapping**.

**Unwind**

A **Stage** that produces one **Query row** per array element, with that element in place of the array. Two equal elements represent two occurrences.

**Equality join**

A **Stage** that adds an array of matching **Documents** to each incoming **Query row** by comparing two fields for equality. A row with no matches keeps an empty array.

**Correlated join**

A join in which the foreign **Aggregation pipeline** uses values from the current incoming **Query row**. For example, an order can select warehouses with enough stock to fulfill its requested quantity.

**Facet**

A **Stage** that collects the results of independent **Pipeline branches** over the same input into one **Document**. Each branch has its own **Output alias** and array of **Query rows**.
