import { existsSync, globSync, readFileSync } from "node:fs"
import { dirname, resolve } from "node:path"
import ts from "typescript"

const readme = readFileSync("README.md", "utf8")
const examples = [...readme.matchAll(/^```ts\r?\n([\s\S]*?)^```\s*$/gm)]
if (!examples.length) throw new Error("Missing README TypeScript example")

// Compile the Markdown itself as a consumer, without keeping a second copy of the example.
const config = ts.readConfigFile("tsconfig.consumer.json", ts.sys.readFile)
if (config.error) throw new Error(ts.flattenDiagnosticMessageText(config.error.messageText, "\n"))
const { options, errors } = ts.parseJsonConfigFileContent(config.config, ts.sys, process.cwd())
const host = ts.createCompilerHost(options)
const readFile = host.readFile
const files = new Map(
  examples.map(([, code], index) => [resolve(`README.example-${index + 1}.ts`), code]),
)
host.readFile = (file) => files.get(file) ?? readFile(file)
const program = ts.createProgram([...files.keys()], options, host)
const diagnostics = [...errors, ...ts.getPreEmitDiagnostics(program)]
if (diagnostics.length) throw new Error(ts.formatDiagnostics(diagnostics, host))

// The guides use inline links and plain-text headings. Ignore code and external URLs.
function prose(path: string) {
  return readFileSync(path, "utf8").replace(/^```[^\n]*\n[\s\S]*?^```\s*$/gm, "")
}

for (const path of ["README.md", "CONTRIBUTING.md", ...globSync("docs/guides/**/*.md")]) {
  for (const [, href] of prose(path).matchAll(/\]\(([^)]+)\)/g)) {
    if (!href || /^(?:[a-z]+:|\/\/)/i.test(href)) continue
    const [file, fragment] = decodeURIComponent(href).split("#")
    const target = file ? resolve(dirname(path), file) : path
    if (!existsSync(target)) throw new Error(`${path} links to missing file ${href}`)
    if (fragment) {
      const headings = [...prose(target).matchAll(/^#{1,6} (.+)$/gm)]
      const ids = headings.map(([, title]) =>
        title!
          .trim()
          .toLowerCase()
          .replace(/[^\w -]/g, "")
          .replaceAll(" ", "-"),
      )
      if (!ids.includes(fragment)) throw new Error(`${path} links to missing heading ${href}`)
    }
  }
}
