import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, normalize, relative, sep } from "node:path";

const root = process.cwd();
const checkExternal = process.argv.includes("--external");
const failures = [];
const externalUrls = new Map();

function walkHtml(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === ".git" || entry.name === "node_modules") continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walkHtml(full, out);
    else if (entry.name.endsWith(".html")) out.push(full);
  }
  return out;
}

function lineAt(text, index) {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i += 1) {
    if (text[i] === "\n") line += 1;
  }
  return line;
}

function parseTags(html) {
  const tags = [];
  let i = 0;
  while (i < html.length) {
    if (html.startsWith("<!--", i)) {
      const end = html.indexOf("-->", i + 4);
      i = end === -1 ? html.length : end + 3;
      continue;
    }
    if (html[i] !== "<" || html.startsWith("</", i)) {
      i += 1;
      continue;
    }
    const start = i;
    i += 1;
    const nameMatch = /^([A-Za-z][\w:-]*)/.exec(html.slice(i));
    if (!nameMatch) continue;
    const name = nameMatch[1].toLowerCase();
    i += name.length;
    let attrs = "";
    let quote = null;
    while (i < html.length) {
      const ch = html[i];
      if (quote) {
        attrs += ch;
        if (ch === quote && html[i - 1] !== "\\") quote = null;
        i += 1;
        continue;
      }
      if (ch === '"' || ch === "'") {
        quote = ch;
        attrs += ch;
        i += 1;
        continue;
      }
      if (ch === ">") {
        i += 1;
        break;
      }
      attrs += ch;
      i += 1;
    }
    tags.push({ name, attrs, index: start });
    if (name === "script" || name === "style") {
      const close = new RegExp(`</${name}\\s*>`, "i");
      const match = close.exec(html.slice(i));
      if (match) i += match.index + match[0].length;
    }
  }
  return tags;
}

function attrValues(attrs, attrName) {
  const re = new RegExp(
    `(?:^|\\s)${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'=<>]+))`,
    "gi"
  );
  const values = [];
  let match;
  while ((match = re.exec(attrs))) {
    values.push(match[1] ?? match[2] ?? match[3] ?? "");
  }
  return values;
}

function classify(raw) {
  const value = raw.trim();
  if (
    value === "" ||
    value.startsWith("#") ||
    value.startsWith("?") ||
    value.startsWith("data:") ||
    value.startsWith("mailto:") ||
    value.startsWith("tel:") ||
    value.startsWith("javascript:")
  ) {
    const hash = value.startsWith("#") ? safeDecode(value.slice(1)) : "";
    return { kind: value.startsWith("#") ? "fragment" : "skip", hash };
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(value) || value.startsWith("//")) {
    return { kind: "external", url: value.startsWith("//") ? `https:${value}` : value };
  }
  const hashAt = value.indexOf("#");
  const queryAt = value.indexOf("?");
  let end = value.length;
  if (hashAt >= 0) end = Math.min(end, hashAt);
  if (queryAt >= 0) end = Math.min(end, queryAt);
  const hash = hashAt >= 0 ? safeDecode(value.slice(hashAt + 1)) : "";
  return { kind: "local", path: safeDecode(value.slice(0, end)), hash };
}

function safeDecode(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function insideRoot(abs) {
  const normal = normalize(abs);
  const rootWithSep = root.endsWith(sep) ? root : root + sep;
  return normal === root || normal.startsWith(rootWithSep);
}

function resolveLocal(fromFile, pathPart) {
  const decoded = pathPart;
  let rel = decoded.startsWith("/")
    ? decoded.slice(1)
    : join(relative(root, dirname(fromFile)), decoded);
  if (rel === "" || rel.endsWith("/")) rel += "index.html";
  const abs = normalize(join(root, rel));
  if (!insideRoot(abs)) return { error: `path escapes the repository (${pathPart})` };
  return { abs, rel: relative(root, abs) };
}

function fileExists(abs) {
  try {
    return statSync(abs).isFile();
  } catch {
    return false;
  }
}

function cssUrls(css) {
  const re = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)"'\s]+))\s*\)/g;
  const urls = [];
  let match;
  while ((match = re.exec(css))) urls.push(match[1] ?? match[2] ?? match[3] ?? "");
  return urls;
}

function manifestRefs(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return { error: "invalid JSON" };
  }
  const refs = [];
  if (Array.isArray(data.icons)) {
    for (const icon of data.icons) {
      if (icon && typeof icon.src === "string") refs.push(icon.src);
    }
  }
  if (typeof data.start_url === "string") refs.push(data.start_url);
  return { refs };
}

const htmlFiles = walkHtml(root);
const idsByFile = new Map();
const htmlByFile = new Map();

for (const file of htmlFiles) {
  const html = readFileSync(file, "utf8");
  htmlByFile.set(file, html);
  const ids = new Set();
  for (const tag of parseTags(html)) {
    for (const id of attrValues(tag.attrs, "id")) ids.add(id);
  }
  idsByFile.set(file, ids);
}

const seenLocal = new Set();
let localCount = 0;

function report(file, line, message) {
  const where = `${relative(root, file)}:${line}`;
  failures.push(`${where}: ${message}`);
}

function checkFragment(htmlFile, line, hash, targetFile) {
  if (!hash) return;
  const ids = idsByFile.get(targetFile);
  if (!ids) return;
  if (!ids.has(hash)) {
    report(
      htmlFile,
      line,
      `no id "${hash}" in ${relative(root, targetFile)}`
    );
  }
}

function checkLocalRef(fromFile, line, raw, baseFile) {
  const ref = classify(raw);
  if (ref.kind === "skip") return;
  if (ref.kind === "external") {
    if (!externalUrls.has(ref.url)) externalUrls.set(ref.url, `${relative(root, fromFile)}:${line}`);
    return;
  }
  if (ref.kind === "fragment") {
    localCount += 1;
    checkFragment(fromFile, line, ref.hash, fromFile);
    return;
  }

  localCount += 1;
  const resolved = resolveLocal(baseFile || fromFile, ref.path);
  if (resolved.error) {
    report(fromFile, line, resolved.error);
    return;
  }
  const key = `${resolved.rel}#${ref.hash}`;
  if (seenLocal.has(`${fromFile}:${line}:${key}`)) return;
  seenLocal.add(`${fromFile}:${line}:${key}`);
  if (!fileExists(resolved.abs)) {
    report(fromFile, line, `${raw} does not exist (${resolved.rel})`);
    return;
  }
  if (ref.hash && idsByFile.has(resolved.abs)) {
    checkFragment(fromFile, line, ref.hash, resolved.abs);
  }
  followAsset(fromFile, line, resolved.abs);
}

const followed = new Set();

function followAsset(fromFile, line, abs) {
  if (followed.has(abs)) return;
  followed.add(abs);
  const rel = relative(root, abs);
  if (rel.endsWith(".css")) {
    const css = readFileSync(abs, "utf8");
    for (const url of cssUrls(css)) checkLocalRef(fromFile, line, url, abs);
    return;
  }
  if (rel.endsWith(".webmanifest")) {
    const parsed = manifestRefs(readFileSync(abs, "utf8"));
    if (parsed.error) {
      report(fromFile, line, `${rel} is ${parsed.error}`);
      return;
    }
    for (const url of parsed.refs) checkLocalRef(fromFile, line, url, abs);
  }
}

for (const file of htmlFiles) {
  const html = htmlByFile.get(file);
  for (const tag of parseTags(html)) {
    const line = lineAt(html, tag.index);
    for (const attr of ["href", "src"]) {
      for (const value of attrValues(tag.attrs, attr)) {
        checkLocalRef(file, line, value, file);
      }
    }
  }
}

function delay(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function checkUrl(url) {
  let last = "network error";
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    try {
      const response = await fetch(url, {
        redirect: "follow",
        signal: controller.signal,
        headers: {
          accept: "text/html,application/xhtml+xml,*/*",
          "user-agent": "neeldire-site-check/1.0 (+https://neeldire.github.io)",
        },
      });
      clearTimeout(timer);
      try {
        await response.body?.cancel();
      } catch {
        /* response body is unused */
      }
      if (response.status === 404 || response.status === 410) {
        last = `HTTP ${response.status}`;
        if (attempt < 3) {
          await delay(1000 * attempt);
          continue;
        }
        return { fail: true, detail: last };
      }
      if (response.status >= 200 && response.status < 400) {
        return { fail: false, detail: `HTTP ${response.status}` };
      }
      return { fail: false, detail: `skipped HTTP ${response.status}` };
    } catch (error) {
      clearTimeout(timer);
      last = error.name === "AbortError" ? "timeout" : error.message;
      if (attempt < 3) await delay(1000 * attempt);
    }
  }
  return { fail: false, detail: `skipped (${last})` };
}

async function main() {
  const notes = [];
  if (checkExternal) {
    const entries = [...externalUrls.entries()];
    const results = await Promise.all(
      entries.map(async ([url, where]) => {
        const result = await checkUrl(url);
        return { url, where, ...result };
      })
    );
    for (const result of results) {
      if (result.fail) {
        failures.push(`${result.where}: ${result.url} returned ${result.detail}`);
      } else if (result.detail.startsWith("skipped")) {
        notes.push(`${result.url} ${result.detail}`);
      }
    }
  }

  if (failures.length) {
    console.error(`Link check failed (${failures.length}):`);
    for (const failure of failures) console.error(`  ${failure}`);
    process.exit(1);
  }

  const htmlNames = htmlFiles.map((file) => relative(root, file)).sort();
  console.log(
    `Checked ${htmlNames.length} HTML file${htmlNames.length === 1 ? "" : "s"} (${htmlNames.join(", ")}), ${localCount} local reference${localCount === 1 ? "" : "s"}.`
  );
  if (checkExternal) {
    console.log(`Checked ${externalUrls.size} external link${externalUrls.size === 1 ? "" : "s"}.`);
    for (const note of notes) console.log(`  note: ${note}`);
  }
}

await main();
