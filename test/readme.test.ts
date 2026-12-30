import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ParallaxClient } from "@nodak-tech/parallax-cms-client";

const root = fileURLToPath(new URL("../", import.meta.url));
const readme = readFileSync(join(root, "README.md"), "utf8");
const tsc = createRequire(import.meta.url).resolve("typescript/bin/tsc");

test("every TypeScript example in the README type-checks against the client", t => {
  // One file per section, so a later example can use what an earlier one in the same section declared.
  const work = mkdtempSync(join(root, ".readme-check-"));
  t.after(() => rmSync(work, { recursive: true, force: true }));
  const files: string[] = [];
  for (const section of readme.split(/^## /m).slice(1)) {
    const blocks = [...section.matchAll(/^```(ts|tsx)\n([\s\S]*?)^```/gm)].filter(([, , code]) => {
      // An example that starts with its own path is a file of the website, which others import.
      const path = /^\/\/ (app\/\S+\.tsx?)\n/.exec(code)?.[1];
      if (!path) return true;
      mkdirSync(dirname(join(work, path)), { recursive: true });
      writeFileSync(join(work, path), code);
      files.push(path);
      return false;
    });
    if (!blocks.length) continue;
    let code = blocks.map(block => block[2]).join("\n");
    if (!code.includes("new ParallaxClient(")) {
      code = `import type { ParallaxClient } from "@nodak-tech/parallax-cms-client";\ndeclare const cms: ParallaxClient;\n${code}`;
    }
    const file = `example-${files.length}.${blocks.some(block => block[1] === "tsx") ? "tsx" : "ts"}`;
    writeFileSync(join(work, file), `${code}\nexport {};\n`);
    files.push(file);
  }
  // What those files import from the website and from Next.js, which is not installed here.
  mkdirSync(join(work, "lib"));
  writeFileSync(join(work, "lib/parallax.ts"), 'import type { ParallaxClient } from "@nodak-tech/parallax-cms-client";\nexport declare const cms: ParallaxClient;\n');
  writeFileSync(join(work, "next.d.ts"), 'declare module "next/headers" { export function headers(): Promise<Headers>; }\ndeclare module "next/server" { export function connection(): Promise<void>; }\n');
  files.push("next.d.ts");
  assert.ok(files.length >= 7, "the README keeps an example for each kind of content");
  writeFileSync(join(work, "tsconfig.json"), JSON.stringify({
    compilerOptions: {
      target: "ES2022", lib: ["es2022", "dom"], types: ["node"], module: "ESNext", moduleResolution: "bundler",
      jsx: "react-jsx", strict: true, skipLibCheck: true, noEmit: true, paths: { "@/*": ["./*"] },
    },
    files,
  }));
  const result = spawnSync(process.execPath, [tsc, "-p", join(work, "tsconfig.json")], { encoding: "utf8" });
  assert.equal(result.status, 0, `${result.stdout}${result.stderr}`);
});

test("the README names only methods and error messages the client has", async () => {
  const source = ["index", "forms"].map(name => readFileSync(join(root, `src/${name}.ts`), "utf8")).join("\n");
  const methods = [...readme.matchAll(/\bcms\.(\w+)[(<]/g)].map(match => match[1]);
  assert.ok(methods.length > 10);
  for (const method of methods) {
    assert.equal(typeof (ParallaxClient.prototype as unknown as Record<string, unknown>)[method], "function", `cms.${method}() is in the README but not in the client`);
  }
  for (const message of ["ParallaxClient must run on your server.", "Check application credentials.", "Page size must be an integer from 1 to 100.", "is shared with this application.", "Content request failed (", "Unable to obtain a forms token ("]) {
    assert.ok(readme.includes(message) && source.includes(message), `"${message}" must match between the README and the client`);
  }
});

test("the README's signed time tells how long a visitor took, and counts anything else as too fast", async t => {
  const { transpileModule, ModuleKind } = (await import("typescript")).default;
  const code = [...readme.matchAll(/^```ts\n([\s\S]*?)^```/gm)].map(match => match[1]).find(block => block.includes("elapsedSince"))!;
  const { outputText } = transpileModule(code, { compilerOptions: { module: ModuleKind.ESNext } });
  process.env.CMS_CLIENT_SECRET = "for-this-test";
  t.after(() => { delete process.env.CMS_CLIENT_SECRET; });
  t.mock.timers.enable({ apis: ["Date"], now: 1_800_000_000_000 });
  const { shownNow, elapsedSince } = await import(`data:text/javascript,${encodeURIComponent(outputText)}`);
  const shown = shownNow();
  t.mock.timers.tick(8_400);
  assert.equal(elapsedSince(shown), 8_400);
  const [time, signature] = shown.split(".");
  for (const changed of ["", ".", time, `${time}.`, `${Number(time) - 60_000}.${signature}`, `.${signature}`, `${time}.${"0".repeat(64)}`]) assert.equal(elapsedSince(changed), 0, changed);
});
