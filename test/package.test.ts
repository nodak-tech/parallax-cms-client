import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, mkdirSync, cpSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildClient, LICENSE, PUBLISHED_NAME, REGISTRY } from "../scripts/build.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const tsc = createRequire(import.meta.url).resolve("typescript/bin/tsc");

test("the published client is compiled ESM with types for ., ./captions and ./images, and nothing else", async t => {
  const work = mkdtempSync(join(tmpdir(), "parallax-client-"));
  t.after(() => rmSync(work, { recursive: true, force: true }));
  const { outDir, manifest } = buildClient(join(work, "dist"));
  const source = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));

  assert.equal(manifest.name, PUBLISHED_NAME);
  assert.equal(manifest.version, source.version);
  assert.equal(source.name, PUBLISHED_NAME, "the workspace and the published package share one name, so documented imports work in both");
  assert.equal(REGISTRY, "https://registry.npmjs.org");
  assert.equal(manifest.publishConfig.registry, REGISTRY);
  assert.equal(manifest.publishConfig.access, "public");
  assert.equal(manifest.license, LICENSE);
  assert.match(readFileSync(join(outDir, "LICENSE"), "utf8"), /^MIT License/);
  assert.equal(manifest.repository.url, "git+https://github.com/nodak-tech/parallax-cms-client.git");
  assert.equal(manifest.dependencies, undefined, "the client must stay free of runtime dependencies");
  assert.deepEqual(readdirSync(outDir).sort(), [
    "CHANGELOG.md", "LICENSE", "README.md", "captions.d.ts", "captions.js", "forms.d.ts", "forms.js", "images.d.ts", "images.js", "index.d.ts", "index.js", "package.json",
  ]);
  for (const file of readdirSync(outDir)) {
    const text = readFileSync(join(outDir, file), "utf8");
    assert.doesNotMatch(text, /sourceMappingURL/, `${file} must not reference a source map`);
    assert.equal(text.includes(root), false, `${file} must not contain local paths`);
  }
  assert.match(readFileSync(join(outDir, "CHANGELOG.md"), "utf8"), new RegExp(`## ${source.version.replaceAll(".", "\\.")} `),
    "CHANGELOG.md needs an entry for the version being published");

  // Install it the way a website would: node_modules/<published name>.
  const site = join(work, "site");
  const installed = join(site, "node_modules", ...PUBLISHED_NAME.split("/"));
  mkdirSync(installed, { recursive: true });
  cpSync(outDir, installed, { recursive: true });
  const entry = (subpath: string) => pathToFileURL(join(installed, manifest.exports[subpath].import)).href;
  const client = await import(entry("."));
  assert.equal(typeof client.ParallaxClient, "function");
  assert.equal(typeof client.rehypeImageCaptions, "function");
  assert.equal(new client.ParallaxFormError("rate_limited", "Wait.", { status: 429 }).code, "rate_limited");
  const captions = await import(entry("./captions"));
  assert.equal(captions.markdownImage({ url: "/media/1", alt: "A", caption: "B" }), '![A](/media/1 "B")');
  const images = await import(entry("./images"));
  assert.equal(images.sizedUrl, client.sizedUrl, "the helpers are one copy, whichever entry imports them");
  assert.equal(images.sizedMediaUrl("/media/0f8c5e1a-2b7d-4c1e-9a3f-5d6e7f809a1b", 1024), "/media/0f8c5e1a-2b7d-4c1e-9a3f-5d6e7f809a1b/1024");
  assert.doesNotMatch(readFileSync(join(outDir, "images.js"), "utf8"), /^\s*import\s|\bfrom\s+["']|clientSecret/m, "./images stays free of the client and of dependencies");

  // A strict NodeNext consumer type-checks against the published declarations.
  writeFileSync(join(site, "package.json"), JSON.stringify({ name: "site", private: true, type: "module" }));
  writeFileSync(join(site, "check.ts"), [
    `import { ParallaxClient, ParallaxFormError, type Article, type CmsEventDetail, type Collection, type FormSubmissionResult } from "${PUBLISHED_NAME}";`,
    `import { rehypeImageCaptions } from "${PUBLISHED_NAME}/captions";`,
    `import { sizedSource, sizedUrl, type ImageSize } from "${PUBLISHED_NAME}/images";`,
    `const cms = new ParallaxClient({ url: "https://cms.example", clientId: "id", clientSecret: "secret" });`,
    `const article: Article | null = await cms.article({ applicationId: "app", slug: "story" });`,
    `export const title: string | undefined = article?.title;`,
    `const event: CmsEventDetail | null = await cms.event({ applicationId: "app", slug: "game" });`,
    `export const zone: string | undefined = event?.timezone;`,
    `const collection: Collection | null = await cms.collection({ applicationId: "app", slug: "news" });`,
    `if (collection) await cms.collectionArticles({ collectionId: collection.id });`,
    `export const plugin = rehypeImageCaptions;`,
    `const copies: ImageSize[] = article?.coverImage?.sizes ?? [];`,
    `export const cover = article?.coverImage ? sizedSource(article.coverImage, "100vw") : null;`,
    `const [photo] = await cms.images(["id"]);`,
    `const receipt: FormSubmissionResult = await cms.submitForm("contact", { fields: { name: "Ada", topics: ["Tickets"] } });`,
    `export const problem = (error: unknown): string | undefined => error instanceof ParallaxFormError ? error.fields?.name ?? error.code : receipt.id;`,
    `export const thumbnail = photo ? sizedUrl(photo, 240) : copies[0]?.url;`,
  ].join("\n"));
  writeFileSync(join(site, "tsconfig.json"), JSON.stringify({
    compilerOptions: {
      target: "ES2022", module: "NodeNext", moduleResolution: "NodeNext", strict: true, noEmit: true,
      lib: ["es2022", "dom"], types: [], typeRoots: [join(root, "node_modules/@types")],
    },
    files: ["check.ts"],
  }));
  const typed = spawnSync(process.execPath, [tsc, "-p", join(site, "tsconfig.json")], { encoding: "utf8" });
  assert.equal(typed.status, 0, `${typed.stdout}${typed.stderr}`);
});
