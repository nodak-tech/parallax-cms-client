# Contributing

Issues and pull requests are welcome. You need Node 20 or later:

```sh
npm ci
npm run typecheck
npm test
npm run build   # writes dist/, exactly what would be published
```

Tests run against mocked `fetch`, so they need no CMS or credentials. Every query the client sends is checked against [`schema/website.graphql`](schema/website.graphql); if you add a method, add any fields it reads there too, copied from the CMS schema. The client must stay free of runtime dependencies.

Please report security problems privately, as [SECURITY.md](SECURITY.md) describes, not in a public issue.

The README is written for two readers: a developer skimming it, and an AI coding agent following it. Keep examples complete enough to paste, and keep the rules under "For AI coding agents" true when behavior changes. `test/readme.test.ts` type-checks every TypeScript example in it.

## Releasing (maintainers)

The repository's `package.json` points at the TypeScript source for the tests. Publishing builds a separate copy in `dist/`:

1. In a pull request, set `version` in `package.json` and add a matching `## <version> (<date>)` section to `CHANGELOG.md`. CI fails if the section is missing.
2. Merge it. The **Publish** workflow sees that npm doesn't have that version yet: it type-checks and tests, builds `dist/`, uploads it to npm as a staged version that nobody can install yet, and drafts a GitHub release `v<version>` whose notes are that CHANGELOG section.
3. On npmjs.com, open **Staged Packages**, check the version and approve it with two-factor authentication. This is what makes it public.
4. Publish the draft release on GitHub, which creates the tag `v<version>`.

A merge that doesn't change the version stages nothing. If a run fails partway (for example npm was down), run **Publish** again from the Actions tab on `main`. To replace a staged version before approving it, reject it on npmjs.com, delete its draft release and run **Publish** again.

npm accepts uploads only from the trusted publisher set on the package: on npmjs.com, **Settings → Trusted publishing** names GitHub Actions, organization `nodak-tech`, repository `parallax-cms-client` and workflow `publish.yml`. Leave **Allow npm publish** unchecked there, so CI can only stage a version and a person has to approve it. **Publishing access** requires two-factor authentication and disallows tokens. No `NPM_TOKEN` secret is needed.

npm adds a provenance statement (a public record of which commit and workflow built the package) only when the repository is public, so the workflow skips it while this repository is private.

Only what reaches `main` is staged, so protect `main` (pull requests and passing CI) as well; the approval on npmjs.com is the last check before a release is public.

Versions up to 0.2.0 were published from the Parallax CMS repository; their GitHub releases are there, not here.
