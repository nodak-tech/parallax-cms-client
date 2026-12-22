# Parallax server client

Keep `ParallaxClient` and credentials on your website's **server**. Browser code calls your server or consumes rendered HTML; never expose `CMS_CLIENT_SECRET` publicly.

**Server only.** The client authenticates with your application's client secret. Import it only from server code (route handlers, server components, build scripts); it throws if it runs in a browser.

## Install

```sh
npm install @nodak-tech/parallax-client
# or: yarn add @nodak-tech/parallax-client / pnpm add @nodak-tech/parallax-client / bun add @nodak-tech/parallax-client
```

It is on the public npm registry, so no registry setup or token is needed. It is published by the `nodak-tech` npm organization, which owns the `@nodak-tech` scope.

**Versions.** The package follows semver; before 1.0.0 a minor version may break things, so `^0.2.0` takes patches only. See [CHANGELOG.md](CHANGELOG.md). It is MIT licensed, has no runtime dependencies and needs Node 20 or later (for `fetch`).

## Use

To get the values: in the CMS, open **Applications**, connect an application and save the client secret it shows once. The application's card has Copy buttons for each ID and a **Copy .env** button for `CMS_URL`, `CMS_APPLICATION_ID` and `CMS_CLIENT_ID`; **Connect your website** on the same page has a token request and this example ready to copy. Working with a coding assistant? **Copy AI prompt** on the card copies the same setup as instructions you can paste into it; it never includes a secret.

```ts
import { ParallaxClient } from "@nodak-tech/parallax-client";

const cms = new ParallaxClient({
  url: process.env.CMS_URL!,
  clientId: process.env.CMS_CLIENT_ID!,
  clientSecret: process.env.CMS_CLIENT_SECRET!,
});

// Numbered pages: substitute the page requested by the visitor.
const news = await cms.collectionArticles({
  collectionId: process.env.CMS_COLLECTION_ID!,
  page: 3,
  pageSize: 12,
  tag: "IPA", // optional exact-match tag
});
// news: { items, total, limit, offset, hasMore, page, totalPages }

// Load more uses the same API; append the next response's items on your site.
const next = news.hasMore
  ? await cms.collectionArticles({
      collectionId: process.env.CMS_COLLECTION_ID!,
      page: news.page + 1,
      pageSize: news.limit,
      tag: "IPA",
    })
  : null;
```

Publication, owner and tag filters apply before pagination, excluding unpublished placeholders. Page size is 1–100 (default 24), pages start at 1, and maximum offset is 1,000,000. Queries use the collection's saved Manual/Date order; callers cannot override it. Missing publication dates sort last in either direction. Empty results have `totalPages: 0`.

Offset pagination can shift between requests as editors publish, move or reorder content. Choose a refresh/deduplication policy for Load more. Client fetches are uncached; **your website owns caching and static regeneration**. To refresh on publish instead of polling often, add a refresh URL to the application in **Applications**: Parallax then sends `POST <refresh URL>` with `Authorization: Bearer <refresh secret>` after content changes (best effort, no body). Parallax shows the refresh secret only once, when you add the URL; if it is lost, use **Regenerate refresh secret** on the application. Check the secret, revalidate, and keep a long fallback interval for scheduled publication times. **Applications** has an example route to copy under **Connect your website**, step 4.

## Events

Events are listed by when they happen, independently of when they were published. They never appear in article or collection lists.

```ts
const upcoming = await cms.events({
  applicationId: process.env.CMS_APPLICATION_ID!,
  when: "upcoming", // "upcoming" | "past" | "all" (default)
  pageSize: 12,
});
// upcoming.items[n]: { title, slug, startsAt, endsAt, timezone, allDay, venue, registrationUrl, coverImage, ... }

// One event with its Markdown content, or null when it isn't published.
const event = await cms.event({
  applicationId: process.env.CMS_APPLICATION_ID!,
  slug: "fall-classic",
});
// event: { title, content, startsAt, endsAt, timezone, allDay, venue, registrationUrl, seoTitle, socialImage, ... } | null
```

`startsAt` and `endsAt` are UTC instants. Format them in the event's `timezone` (an IANA name such as `America/Chicago`), not the server's or visitor's zone: `new Intl.DateTimeFormat("en-US", { timeZone: event.timezone, dateStyle: "long", timeStyle: "short" }).format(new Date(event.startsAt))`. When `allDay` is true, show dates without times. `endsAt` and every venue field may be empty.

An event is upcoming until it ends: until `endsAt`, or `startsAt` when there is no end, and through the end of that day when `allDay`. `upcoming` lists the soonest first; `past` and `all` list the latest first; `direction: "asc" | "desc"` overrides the order. Because "upcoming" is evaluated when the CMS answers, a cached page keeps showing an event as upcoming until your site revalidates. Events and articles share one set of slugs within an application, so the same slug never names both.

## Collection discovery and direct article reads

Use an application's stable content-container ID, not its OAuth client ID. Slugs are unique only within an application, so direct slug reads require both values:

```ts
// Keep a readable slug in your config and look the ID up once.
const collection = await cms.collection({
  applicationId: process.env.CMS_APPLICATION_ID!,
  slug: "news",
});
// collection: { id, applicationId, name, slug } | null
const news = collection ? await cms.collectionArticles({ collectionId: collection.id }) : null;

const article = await cms.article({
  applicationId: process.env.CMS_APPLICATION_ID!,
  slug: "first-story",
});
// article: { title, slug, content, author, tags, coverImage, socialImage, seoTitle, ... } | null
```

Tokens read only their owner's published content, across applications. Standalone articles support direct reads without a collection. Credential revocation preserves content and other valid same-owner tokens' access. Tokens never expose unpublished/future-scheduled content, editorial order snapshots or working drafts.

## Pictures and captions

`content` is Markdown. A picture in it is a Markdown image whose URL is `/media/{imageId}` on the CMS, and its caption is the image title:

```md
![Players line up for the anthem](/media/0f8c5e1a-2b7d-4c1e-9a3f-5d6e7f809a1b "The Warriors before the home opener")
```

Prefix `/media/` URLs with `CMS_URL` when you render. Most Markdown renderers show a title only as a hover tooltip. `rehypeImageCaptions` turns a titled image that stands alone in its paragraph (optionally inside a link) into a `<figure>` with a visible `<figcaption>`, adding the caption as text so it is escaped. Images inside running text keep their tooltip. It has no dependencies and works with react-markdown or any unified/rehype pipeline:

```tsx
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { rehypeImageCaptions } from "@nodak-tech/parallax-client";

<ReactMarkdown
  remarkPlugins={[remarkGfm]}
  rehypePlugins={[rehypeImageCaptions]}
  skipHtml
  urlTransform={url => (url.startsWith("/media/") ? `${process.env.CMS_URL}${url}` : url)}
>
  {article.content}
</ReactMarkdown>
```

With another renderer, read the image title and render it as plain text under the picture. `markdownImage({ url, alt, caption })` writes a captioned image with the title escaped, for tools that generate content.

## Image metadata

Read alt text, titles, credits and dimensions for images your site shows, instead of keeping copies in your code. Pass up to 100 image ids; results come back in the same order:

```ts
const photos = await cms.images([
  "0f8c5e1a-2b7d-4c1e-9a3f-5d6e7f809a1b",
  "6a1b2c3d-4e5f-4a7b-8c9d-0e1f2a3b4c5d",
]);
// photos[i]: { id, title, alt, description, credit, license, licenseUrl, takenAt, location,
//              width, height, mimeType, createdAt, updatedAt, url } | null
```

`credit`, `license`, `licenseUrl` and `location` are empty strings when not set, and `takenAt` is a UTC ISO 8601 date-time or `null`. Show the credit near the photo, for example `Photo: ${photo.credit}`, rendered as plain text like the other fields (an AI connection can write these, so never render them as HTML or Markdown). Link the license only when `licenseUrl` is set: it is always an `http` or `https` link; use `rel="noopener"` if it opens in a new tab.

An entry is `null` unless the image is public and belongs to the credential's content owner. Private, trashed, other owners' and unknown ids all return `null`, so keep a fallback for missing entries. Read this at build or revalidation time rather than on every request, and render the text as plain text.

`width` and `height` are the stored pixel size. Parallax keeps an upload at its original size up to 6,144 px on the long side (larger images are scaled to fit, never cropped), so a camera photo's `url` can be several MB. Pass `width`/`height` to your `<img>` or image component so the browser reserves space, and size it down with CSS or an image optimizer.

Custom queries are subject to the CMS GraphQL request limits: at most 10 root fields (aliases included) and 250 selected fields per operation, and 600 requests per credential per minute. An exhausted budget rejects with "Too many requests. Try again in N seconds."; wait that long before retrying. Application credentials cannot introspect the schema.

For custom fields use `query<T>` and the GraphQL `articles(collectionId, tag, limit, offset)` response. It includes `items`, `total`, `limit`, `offset`, and `hasMore`. [`schema/website.graphql`](schema/website.graphql) lists every type, field and argument that application credentials can read, so you can write your own queries without introspection.

## Photos in a shared folder

To show a gallery that the Editor keeps up to date without a code change, have them share an image folder with your application: in Parallax, open **Media**, open the folder and choose **Share with websites**. An AI assistant connected with the **Allow sharing image folders with websites** permission can also do this when asked. Then list its public images:

```ts
const archive = await cms.folderImages({ folder: "Mission Archive", pageSize: 100 });
// archive: { items: PublicImage[], total, limit, offset, hasMore, page, totalPages }

// Or keep the folder's id instead of its name, which saves one request:
const folders = await cms.sharedFolders(); // [{ id, name }]
const page2 = await cms.folderImages({ folderId: folders[0].id, page: 2, pageSize: 24 });
```

Images come newest first by `takenAt`; an image without one sorts by `createdAt`. Only public images appear. An image is public when the Editor made it public or a published article uses it, so an image that is public only through an article leaves the list when that article is unpublished. Other private images stay hidden. A `folderId` that is not shared with your application gives an empty page, while an unknown `folder` name throws an error that says how to share it.

When the folder changes (an upload into it, a move in or out, a deletion, a change to its sharing) Parallax calls your application's refresh URL, as it does when articles change, so revalidate the gallery in that route.

## Contributing

Issues and pull requests are welcome. You need Node 20 or later:

```sh
npm ci
npm run typecheck
npm test
npm run build   # writes dist/, exactly what would be published
```

Tests run against mocked `fetch`, so they need no CMS or credentials. Every query the client sends is checked against [`schema/website.graphql`](schema/website.graphql); if you add a method, add any fields it reads there too, copied from the CMS schema. The client must stay free of runtime dependencies.

Please report security problems privately, as [SECURITY.md](SECURITY.md) describes, not in a public issue.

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
