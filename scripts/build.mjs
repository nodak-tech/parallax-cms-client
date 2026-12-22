// Builds the publishable package: compiled ESM and type declarations for `.`,
// `./captions` and `./images`, no source maps, plus a package.json carrying the published
// name. The repository's own package.json points at the TypeScript source for
// the tests; this output is the only thing published.
//
// Usage: node scripts/build.mjs [outDir]   (default: dist)
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const PUBLISHED_NAME = "@nodak-tech/parallax-cms-client";
export const REGISTRY = "https://registry.npmjs.org";
export const LICENSE = "MIT";

const packageDir = fileURLToPath(new URL("../", import.meta.url));

export function buildClient(outDir = join(packageDir, "dist")) {
  outDir = resolve(outDir);
  const source = JSON.parse(readFileSync(join(packageDir, "package.json"), "utf8"));
  if (source.name !== PUBLISHED_NAME) {
    throw new Error(`package.json is named "${source.name}" but publishes as "${PUBLISHED_NAME}". Use one name in both, so the imports in the README work in the tests and on websites.`);
  }
  if (!/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(source.version)) {
    throw new Error(`package.json version "${source.version}" is not semver. Set it to the version you are releasing, such as 0.1.0.`);
  }
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });

  const tsc = createRequire(import.meta.url).resolve("typescript/bin/tsc");
  const result = spawnSync(process.execPath, [tsc, "-p", join(packageDir, "tsconfig.build.json"), "--outDir", outDir], {
    cwd: packageDir, stdio: "inherit",
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error("TypeScript build of the client failed; see the errors above.");

  // Node's ESM loader needs file extensions on relative imports. The source
  // omits them (bundler resolution), so add `.js` to the emitted specifiers.
  const relative = /((?:from|import)\s*\(?\s*)(["'])(\.{1,2}\/[^"']+?)\2/g;
  for (const file of readdirSync(outDir)) {
    if (!/\.(js|d\.ts)$/.test(file)) continue;
    const path = join(outDir, file);
    const text = readFileSync(path, "utf8").replace(relative, (match, lead, quote, spec) =>
      /\.(js|mjs|json)$/.test(spec) ? match : `${lead}${quote}${spec}.js${quote}`);
    writeFileSync(path, text);
  }

  const entry = name => ({ types: `./${name}.d.ts`, import: `./${name}.js`, default: `./${name}.js` });
  const manifest = {
    name: PUBLISHED_NAME,
    version: source.version,
    description: source.description,
    license: LICENSE,
    type: "module",
    keywords: ["parallax", "cms", "headless-cms", "graphql", "client"],
    sideEffects: false,
    engines: { node: ">=20" },
    exports: { ".": entry("index"), "./captions": entry("captions"), "./images": entry("images"), "./package.json": "./package.json" },
    types: "./index.d.ts",
    // npm checks this against the publishing workflow's repository for trusted
    // publishing and provenance, so it must name this repository exactly.
    repository: { type: "git", url: "git+https://github.com/nodak-tech/parallax-cms-client.git" },
    homepage: "https://github.com/nodak-tech/parallax-cms-client#readme",
    bugs: { url: "https://github.com/nodak-tech/parallax-cms-client/issues" },
    publishConfig: { registry: REGISTRY, access: "public" },
  };
  writeFileSync(join(outDir, "package.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  for (const file of ["README.md", "CHANGELOG.md", "LICENSE"]) copyFileSync(join(packageDir, file), join(outDir, file));
  return { outDir, manifest };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { outDir, manifest } = buildClient(process.argv[2]);
    console.log(`Built ${manifest.name}@${manifest.version} in ${outDir}`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
