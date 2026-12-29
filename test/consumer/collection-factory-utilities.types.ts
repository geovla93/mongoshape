import { collection, objectId } from "mongoshape"

const fields = { id: objectId("_id") }
type CollectionArguments = Parameters<typeof collection<"orders", typeof fields>>
type CollectionResult = ReturnType<typeof collection<"orders", typeof fields>>

const define = (...args: CollectionArguments): CollectionResult => collection(...args)
const orders = define("orders", fields)
void orders
