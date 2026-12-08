import fs from "node:fs";
import path from "node:path";

function patchCodegen() {
  const targetPath = path.join(process.cwd(), "node_modules", "@protobufjs", "codegen", "index.js");
  if (!fs.existsSync(targetPath)) return;

  const original = fs.readFileSync(targetPath, "utf8");
  const normalized = original.replace(/\r\n/g, "\n");

  // Revert previous partial patch if present so we apply the clean version with codegen.supported
  let content = normalized.replace(
`                scopeParams[scopeOffset] = source;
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
            }`,
`                scopeParams[scopeOffset] = source;
                return Function.apply(null, scopeParams).apply(null, scopeValues); // eslint-disable-line no-new-func
            }
            return Function(source)(); // eslint-disable-line no-new-func`
  );

  if (!content.includes("/* patched-for-workers-v2 */")) {
    const targetSnippet = `                scopeParams[scopeOffset] = source;
                return Function.apply(null, scopeParams).apply(null, scopeValues); // eslint-disable-line no-new-func
            }
            return Function(source)(); // eslint-disable-line no-new-func`;

    const patchedSnippet = `                scopeParams[scopeOffset] = source;
                try { /* patched-for-workers-v2 */
                    return Function.apply(null, scopeParams).apply(null, scopeValues); // eslint-disable-line no-new-func
                } catch (_err) {
                    return function () {};
                }
            }
            try { /* patched-for-workers-v2 */
                return Function(source)(); // eslint-disable-line no-new-func
            } catch (_err) {
                return function () {};
            }`;

    if (content.includes(targetSnippet)) {
      content = content.replace(targetSnippet, patchedSnippet);
    }

    const verboseLine = "codegen.verbose = false;";
    if (content.includes(verboseLine) && !content.includes("codegen.supported")) {
      content = content.replace(
        verboseLine,
        `${verboseLine}\ncodegen.supported = (function () { try { return typeof Function("") === "function"; } catch (_e) { return false; } })();`
      );
    }

    fs.writeFileSync(targetPath, content, "utf8");
    console.log("[patch-protobufjs-codegen] Patched @protobufjs/codegen for Workers runtime.");
  }
}

function patchProtobufType() {
  const typePath = path.join(process.cwd(), "node_modules", "protobufjs", "src", "type.js");
  if (!fs.existsSync(typePath)) return;

  const original = fs.readFileSync(typePath, "utf8");
  if (original.includes("/* patched-type-for-workers-v2 */")) return;

  // If v1 patch was applied, re-patch cleanly by checking either original or v1
  let content = original.replace(/\r\n/g, "\n");
  if (content.includes("/* patched-type-for-workers */")) {
    const oldMarker = "                var val = m[f.name];\n                if (val === undefined) continue;";
    const newMarker = "                if (!Object.prototype.hasOwnProperty.call(m, f.name)) continue;\n                var val = m[f.name];\n                if (val === undefined) continue;";
    content = content
      .replace("/* patched-type-for-workers */", "/* patched-type-for-workers-v2 */")
      .replace(oldMarker, newMarker);
    fs.writeFileSync(typePath, content, "utf8");
    console.log("[patch-protobufjs-codegen] Upgraded protobufjs/src/type.js to v2 for Workers runtime.");
    return;
  }

  const ctorTarget = `    ctor: {
        get: function() {
            return this._ctor || (this.ctor = Type.generateConstructor(this)());
        },`;

  const ctorPatched = `    ctor: {
        get: function() { /* patched-type-for-workers-v2 */
            if (this._ctor) return this._ctor;
            if (util.codegen.supported !== false) {
                return (this.ctor = Type.generateConstructor(this)());
            }
            var mtype = this;
            return (this.ctor = function (p) {
                for (var i = 0; i < mtype.fieldsArray.length; ++i) {
                    var f = mtype._fieldsArray[i];
                    if (f.map) this[f.name] = {};
                    else if (f.repeated) this[f.name] = [];
                }
                if (p) for (var ks = Object.keys(p), j = 0; j < ks.length; ++j) if (p[ks[j]] != null && ks[j] !== "__proto__") this[ks[j]] = p[ks[j]];
            });
        },`;

  const setupTarget = `    // Replace setup methods with type-specific generated functions
    this.encode = encoder(this)({
        Writer : Writer,
        types  : types,
        util   : util
    });
    this.decode = decoder(this)({
        Reader : Reader,
        types  : types,
        util   : util
    });
    this.verify = verifier(this)({
        types : types,
        util  : util
    });
    this.fromObject = converter.fromObject(this)({
        types : types,
        util  : util
    });
    this.toObject = converter.toObject(this)({
        types : types,
        util  : util
    });`;

  const setupPatched = `    // Replace setup methods with type-specific generated functions
    if (util.codegen.supported !== false) {
        this.encode = encoder(this)({
            Writer : Writer,
            types  : types,
            util   : util
        });
        this.decode = decoder(this)({
            Reader : Reader,
            types  : types,
            util   : util
        });
        this.verify = verifier(this)({
            types : types,
            util  : util
        });
        this.fromObject = converter.fromObject(this)({
            types : types,
            util  : util
        });
        this.toObject = converter.toObject(this)({
            types : types,
            util  : util
        });
    } else {
        var selfType = this;
        this.encode = function (_m, w) { return w || Writer.create(); };
        this.decode = function () { return new selfType.ctor(); };
        this.verify = function () { return null; };
        this.fromObject = function (d) {
            if (d instanceof selfType.ctor) return d;
            if (d == null) return d;
            var m = new selfType.ctor();
            var fields = selfType.fieldsArray;
            for (var i = 0; i < fields.length; ++i) {
                var f = fields[i];
                var val = d[f.name];
                if (val === undefined) continue;
                f.resolve();
                if (f.map) {
                    m[f.name] = {};
                    if (val && typeof val === "object") {
                        var ks = Object.keys(val);
                        for (var j = 0; j < ks.length; ++j) {
                            var mv = val[ks[j]];
                            m[f.name][ks[j]] = f.resolvedType && f.resolvedType.fromObject ? f.resolvedType.fromObject(mv) : mv;
                        }
                    }
                } else if (f.repeated) {
                    m[f.name] = [];
                    if (Array.isArray(val)) {
                        for (var k = 0; k < val.length; ++k) {
                            var rv = val[k];
                            m[f.name].push(f.resolvedType && f.resolvedType.fromObject ? f.resolvedType.fromObject(rv) : rv);
                        }
                    }
                } else if (f.resolvedType && f.resolvedType.fromObject) {
                    m[f.name] = f.resolvedType.fromObject(val);
                } else if (f.resolvedType && f.resolvedType.valuesById) {
                    m[f.name] = typeof val === "string" && f.resolvedType.values[val] !== undefined ? f.resolvedType.values[val] : val;
                } else {
                    m[f.name] = val;
                }
            }
            return m;
        };
        this.toObject = function (m, o) {
            if (!m) return m;
            var d = {};
            var fields = selfType.fieldsArray;
            for (var i = 0; i < fields.length; ++i) {
                var f = fields[i];
                if (!Object.prototype.hasOwnProperty.call(m, f.name)) continue;
                var val = m[f.name];
                if (val === undefined) continue;
                f.resolve();
                if (f.map && val && typeof val === "object") {
                    d[f.name] = {};
                    var ks = Object.keys(val);
                    for (var j = 0; j < ks.length; ++j) {
                        var mv = val[ks[j]];
                        d[f.name][ks[j]] = f.resolvedType && f.resolvedType.toObject ? f.resolvedType.toObject(mv, o) : mv;
                    }
                } else if (f.repeated && Array.isArray(val)) {
                    d[f.name] = [];
                    for (var k = 0; k < val.length; ++k) {
                        var rv = val[k];
                        d[f.name].push(f.resolvedType && f.resolvedType.toObject ? f.resolvedType.toObject(rv, o) : rv);
                    }
                } else if (f.resolvedType && f.resolvedType.toObject) {
                    d[f.name] = f.resolvedType.toObject(val, o);
                } else if (f.resolvedType && f.resolvedType.valuesById && o && o.enums === String) {
                    d[f.name] = f.resolvedType.valuesById[val] !== undefined ? f.resolvedType.valuesById[val] : val;
                } else {
                    d[f.name] = val;
                }
            }
            return d;
        };
    }`;

  if (!content.includes(ctorTarget) || !content.includes(setupTarget)) {
    console.warn("[patch-protobufjs-codegen] Expected protobufjs/src/type.js snippet not found; skipping.");
    return;
  }

  content = content.replace(ctorTarget, ctorPatched).replace(setupTarget, setupPatched);
  fs.writeFileSync(typePath, content, "utf8");
  console.log("[patch-protobufjs-codegen] Patched protobufjs/src/type.js for Workers runtime.");
}

function patchGoogleGaxFetch() {
  const gaxPath = path.join(process.cwd(), "node_modules", "google-gax", "build", "src", "fallbackServiceStub.js");
  if (!fs.existsSync(gaxPath)) return;

  const original = fs.readFileSync(gaxPath, "utf8");
  if (original.includes("/* patched-gax-for-workers */")) return;

  const normalized = original.replace(/\r\n/g, "\n");
  const target = "            const headers = new Headers(fetchParameters.headers);";
  const replacement = `            const headers = new Headers(fetchParameters.headers);
            /* patched-gax-for-workers */
            if (!headers.has('accept-encoding')) {
                headers.set('accept-encoding', 'identity');
            }`;

  if (!normalized.includes(target)) {
    console.warn("[patch-protobufjs-codegen] Expected google-gax fallbackServiceStub.js snippet not found; skipping.");
    return;
  }

  fs.writeFileSync(gaxPath, normalized.replace(target, replacement), "utf8");
  console.log("[patch-protobufjs-codegen] Patched google-gax fallbackServiceStub.js for Workers runtime.");
}

patchCodegen();
patchProtobufType();
patchGoogleGaxFetch();
