import { existsSync } from "node:fs"
import { registerHooks } from "node:module"
import path from "node:path"
import { pathToFileURL } from "node:url"

const srcRoot = path.resolve(process.cwd(), "src")
const extensions = [".ts", ".tsx", ".js", ".mjs", ".cjs"]

function resolveFile(base) {
    if (existsSync(base) && !base.endsWith("/")) {
        for (const ext of extensions) {
            if (base.endsWith(ext)) return base
        }
    }
    for (const ext of extensions) {
        if (existsSync(base + ext)) return base + ext
    }
    for (const ext of extensions) {
        const index = path.join(base, `index${ext}`)
        if (existsSync(index)) return index
    }
    return null
}

registerHooks({
    resolve(specifier, context, nextResolve) {
        if (specifier.startsWith("@/")) {
            const target = resolveFile(path.join(srcRoot, specifier.slice(2)))
            if (target) {
                return { url: pathToFileURL(target).href, shortCircuit: true }
            }
        }
        if ((specifier.startsWith("./") || specifier.startsWith("../")) && context.parentURL?.startsWith("file:")) {
            const parentDir = path.dirname(new URL(context.parentURL).pathname)
            const target = resolveFile(path.resolve(parentDir, specifier))
            if (target) {
                return { url: pathToFileURL(target).href, shortCircuit: true }
            }
        }
        return nextResolve(specifier, context)
    },
})
