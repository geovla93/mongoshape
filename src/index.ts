import { ObjectId } from "mongodb"

type Scalar = string | number | boolean | Date | ObjectId
export type Field<T = unknown, Stored extends string = string> = {
  readonly __value?: T
  readonly storedName: Stored
  readonly kind: "string" | "number" | "objectId"
  readonly isOptional: boolean
  readonly isNullable: boolean
  readonly defaultValue?: unknown
  optional(): Field<T | undefined, Stored>
  nullable(): Field<T | null, Stored>
  default(value: Exclude<T, undefined> | (() => Exclude<T, undefined>)): Field<T, Stored>
}
interface Shape { [key: string]: Field<unknown, string> | Shape }
type InferValue<F> = F extends Field<infer T, string> ? Exclude<T, undefined> : F extends Shape ? InferSelect<F> : never
type RequiredKeys<S extends Shape> = { [K in keyof S]-?: S[K] extends Field<infer T, string> ? undefined extends T ? never : K : K }[keyof S]
type InferSelect<S extends Shape> = { [K in RequiredKeys<S>]: InferValue<S[K]> } & { [K in Exclude<keyof S, RequiredKeys<S>>]?: InferValue<S[K]> }
export type InferCollectionSelect<C> = C extends Collection<infer S> ? InferSelect<S> : never
export type InferCollectionInput<C> = C extends Collection<infer S> ? Omit<InferSelect<S>, "id" | "_id"> & Partial<Pick<InferSelect<S>, Extract<keyof InferSelect<S>, "id" | "_id">>> : never
const field = <T, N extends string>(kind: Field<T,N>["kind"], name: N): Field<T,N> => {
  const f: any = { kind, storedName: name, isOptional: false, isNullable: false }
  f.optional = () => Object.assign(Object.create(Object.getPrototypeOf(f)), f, { isOptional: true })
  f.nullable = () => Object.assign(Object.create(Object.getPrototypeOf(f)), f, { isNullable: true })
  f.default = (value: unknown) => Object.assign(Object.create(Object.getPrototypeOf(f)), f, { defaultValue: value })
  return f
}
const name = (n: string | undefined) => n ?? ""
export const string = <N extends string = "">(storedName?: N) => field<string,N>("string", name(storedName) as N)
export const number = <N extends string = "">(storedName?: N) => field<number,N>("number", name(storedName) as N)
export const objectId = <N extends string = "">(storedName?: N) => field<ObjectId,N>("objectId", name(storedName) as N)

export class Collection<S extends Shape> {
  constructor(readonly name: string, readonly fields: S) {
    if (!name || name.includes(".") || name.startsWith("$") || name.includes("\0")) throw new TypeError("Invalid collection name")
    const stored = new Set<string>(); let roots = 0
    for (const [key, f] of Object.entries(fields)) {
      if (!key || key.includes(".") || key.startsWith("$") || key.includes("\0")) throw new TypeError(`Invalid field name: ${key}`)
      const n = (f as Field).storedName || key
      if (!n || n.includes(".") || n.startsWith("$") || n.includes("\0")) throw new TypeError(`Invalid stored field name: ${n}`)
      if (stored.has(n)) throw new TypeError(`Duplicate stored field name: ${n}`)
      stored.add(n)
      if (n === "_id") { roots++; if ((f as Field).kind !== "objectId" || (f as Field).isOptional || (f as Field).isNullable || "defaultValue" in f) throw new TypeError("Root _id must be a required ObjectId") }
    }
    if (roots !== 1) throw new TypeError("Collection definition must declare exactly one root ObjectId stored as _id")
  }
}
export function collection<const S extends Shape>(name: string, fields: S): Collection<S> { return new Collection(name, fields) }

export class MongoShapeValidationError extends Error {
  constructor(readonly operation: string, readonly phase: "input" | "result", readonly path: string, readonly reason: string, readonly expected: string, readonly actual: string, readonly storedPath?: string) {
    super(`${operation} ${phase} validation failed at ${path}: expected ${expected}, got ${actual}`)
    this.name = "MongoShapeValidationError"
  }
}
const kind = (v: unknown) => v === null ? "null" : Array.isArray(v) ? "array" : v instanceof ObjectId ? "ObjectId" : typeof v
function mapFilter(filter: Record<string, unknown>, fields: Shape): Record<string, unknown> {
  const out: Record<string,unknown> = {}
  for (const [k,v] of Object.entries(filter)) {
    if (k.startsWith("$")) out[k] = Array.isArray(v) ? v.map(x => mapFilter(x as Record<string,unknown>, fields)) : v
    else { const f=fields[k]; if (!f || !("storedName" in f)) throw new MongoShapeValidationError("findOne","input",k,"unknownField","declared field",kind(v)); const descriptor = f as Field
      if (v !== null && typeof v !== "object") {
        const valid = descriptor.kind === "objectId" ? v instanceof ObjectId : typeof v === descriptor.kind
        if (!valid) throw new MongoShapeValidationError("findOne", "input", k, "typeMismatch", descriptor.kind, kind(v), descriptor.storedName && descriptor.storedName !== k ? descriptor.storedName : undefined)
      }
      out[descriptor.storedName || k]=v }
  }
  return out
}
export function mongoshape<DB>(nativeDb: DB, options: { schema: Record<string, Collection<Shape>> }): Record<string, any> {
  const seen = new Set<string>(), result: Record<string,any> = {}
  for (const [key, def] of Object.entries(options.schema)) {
    if (!(def instanceof Collection)) throw new TypeError(`Invalid collection definition: ${key}`)
    if (seen.has(def.name)) throw new TypeError(`Duplicate stored collection: ${def.name}`)
    seen.add(def.name)
    const native = (nativeDb as any).collection(def.name)
    result[key] = {
      findOne: async function (filter: Record<string,unknown>, opts?: {session?: unknown}) {
        if (arguments.length === 0) throw new TypeError("findOne requires a filter")
        if (opts && Object.keys(opts).some(k => k !== "session")) throw new MongoShapeValidationError("findOne","input",Object.keys(opts).find(k=>k!=="session")!,"unsupportedOption","session", "object")
        const mapped=mapFilter(filter, def.fields)
        const raw=await native.findOne(mapped, opts?.session ? {session:opts.session}: {})
        if (raw === null) return null
        const output: Record<string,unknown> = {}
        for (const [k,f] of Object.entries(def.fields)) {
          const sf=(f as Field).storedName || k
          if (!(sf in raw)) { if (!(f as Field).isOptional) throw new MongoShapeValidationError("findOne","result",k,"missingField",(f as Field).kind,"missing", sf===k?undefined:sf); continue }
          const value=raw[sf]
          const expected=(f as Field).kind
          const valid=expected==="objectId" ? value instanceof ObjectId : typeof value===expected
          if (!valid && !(value===null && (f as Field).isNullable)) throw new MongoShapeValidationError("findOne","result",k,"typeMismatch",expected,kind(value),sf===k?undefined:sf)
          output[k]=value
        }
        return output
      }
    }
  }
  return result
}
