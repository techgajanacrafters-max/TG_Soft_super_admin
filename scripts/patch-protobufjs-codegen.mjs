import fs from "node:fs";
import path from "node:path";

const targetPath = path.join(process.cwd(), "node_modules", "@protobufjs", "codegen", "index.js");

if (!fs.existsSync(targetPath)) {
  process.exit(0);
}

const original = fs.readFileSync(targetPath, "utf8");
if (original.includes("/* patched-for-workers */")) {
  process.exit(0);
}

const normalized = original.replace(/\r\n/g, "\n");

const targetSnippet = `                scopeParams[scopeOffset] = source;
                return Function.apply(null, scopeParams).apply(null, scopeValues); // eslint-disable-line no-new-func
            }
            return Function(source)(); // eslint-disable-line no-new-func`;

const patchedSnippet = `                scopeParams[scopeOffset] = source;
                try { /* patched-for-workers */
                    return Function.apply(null, scopeParams).apply(null, scopeValues); // eslint-disable-line no-new-func
                } catch (_err) {
                    return function () {};
                }
            }
            try { /* patched-for-workers */
                return Function(source)(); // eslint-disable-line no-new-func
            } catch (_err) {
                return function () {};
            }`;

if (!normalized.includes(targetSnippet)) {
  console.warn("[patch-protobufjs-codegen] Expected snippet not found; skipping.");
  process.exit(0);
}

fs.writeFileSync(targetPath, normalized.replace(targetSnippet, patchedSnippet), "utf8");
console.log("[patch-protobufjs-codegen] Patched @protobufjs/codegen for Workers runtime.");
