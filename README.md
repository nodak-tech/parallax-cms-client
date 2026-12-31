# Parallax CMS client

Read your published Parallax CMS content from your website's server: articles, collections, events and images. Send your website's forms to Parallax with the same client. It signs in, renews its token and gives you typed results.

- Runs on your server only. It needs Node 20 or later.
- Fully typed, with no runtime dependencies.
- MIT licensed.

Using an AI coding assistant? Point it at this README. The [rules for agents](#for-ai-coding-agents) are near the end.

## Quick start

```sh
npm install @nodak-tech/parallax-cms-client
```

In Parallax, open **Applications** and connect an application. Save the client secret when it is shown, because it is shown only once. **Copy .env** on the application's card gives you the other three values.

```sh
# .env on your server. Never commit it and never expose it to the browser.
CMS_URL=https://your-parallax-site.example
CMS_APPLICATION_ID=...
CMS_CLIENT_ID=...
CMS_CLIENT_SECRET=...
```

```ts
import { ParallaxClient } from "@nodak-tech/parallax-cms-client";

const cms = new ParallaxClient({
  url: process.env.CMS_URL!,
  clientId: process.env.CMS_CLIENT_ID!,
  clientSecret: process.env.CMS_CLIENT_SECRET!,
});

const article = await cms.article({
  applicationId: process.env.CMS_APPLICATION_ID!,
  slug: "first-story",
});

console.log(article?.title ?? "Not published yet");
```

Create one client and reuse it. It keeps its token between calls. `CMS_URL` must be an `https://` address, except on localhost, so your credentials are never sent unencrypted.

## What you can read

| Method | Returns |
| --- | --- |
| `article({ applicationId, slug })` | One published article with its Markdown `content`, or `null` |
| `collection({ applicationId, slug })` | A collection's `id` and name, or `null` |
| `collectionArticles({ collectionId, tag?, page?, pageSize? })` | A page of articles in the editor's saved order |
| `events({ applicationId?, when?, direction?, tag?, page?, pageSize? })` | A page of events, ordered by when they happen |
| `event({ applicationId, slug })` | One published event with its Markdown `content`, or `null` |
| `images(ids)` | Details for up to 100 images, in the order asked |
| `sharedFolders()` | The image folders shared with your application |
| `folderImages({ folderId \| folder, tags?, match?, year?, location?, timeZone?, includeFilters?, page?, pageSize? })` | A page of public images in a shared folder, optionally filtered, with the choices for a filter panel |
| `query<T>(graphql, variables?)` | Anything else the [website schema](schema/website.graphql) allows |

Every list is paged the same way. `page` starts at 1 and `pageSize` is 1 to 100 (default 24). A page comes back as `{ items, total, limit, offset, hasMore, page, totalPages }`.

Only published content is ever returned. Drafts, scheduled articles and private images do not appear.

## Articles and collections

A collection is an ordered list of articles, such as "News". Look it up by its slug, then page through it:

```ts
const collection = await cms.collection({
  applicationId: process.env.CMS_APPLICATION_ID!,
  slug: "news",
});

if (collection) {
  const news = await cms.collectionArticles({
    collectionId: collection.id,
    page: 1,
    pageSize: 12,
    tag: "IPA", // optional, exact match
  });

  for (const item of news.items) console.log(item.title, item.slug);

  // "Load more" is the next page. Append its items on your site.
  if (news.hasMore) {
    await cms.collectionArticles({ collectionId: collection.id, page: news.page + 1, pageSize: news.limit });
  }
}
```

Then read one article by its slug:

```ts
const article = await cms.article({
  applicationId: process.env.CMS_APPLICATION_ID!,
  slug: "first-story",
});
// { title, slug, content, author, tags, coverImage, socialImage, seoTitle, seoDescription, ... } | null
```

Things to know:

- `applicationId` is the application's ID, not its client ID. Slugs are unique within one application, so reads by slug need both.
- Articles come in the order the editor saved for the collection. You cannot override it.
- An article does not need a collection. `article()` reads it either way.
- Editors can publish or reorder between two requests, so a "Load more" list can repeat or skip an item. Remove duplicates by `id`.
- The highest offset is 1,000,000. An empty list has `totalPages: 0`.

## Events

Events are listed by when they happen, not when they were published. They never appear in article or collection lists.

```ts
const upcoming = await cms.events({
  applicationId: process.env.CMS_APPLICATION_ID!,
  when: "upcoming", // "upcoming" | "past" | "all" (default)
  pageSize: 12,
});

const event = await cms.event({
  applicationId: process.env.CMS_APPLICATION_ID!,
  slug: "fall-classic",
});
// { title, content, startsAt, endsAt, timezone, allDay, venue, registrationUrl, ... } | null
```

Show times in the event's own time zone, not the server's or the visitor's:

```ts
if (event) {
  const when = new Intl.DateTimeFormat("en-US", {
    timeZone: event.timezone, // an IANA name such as "America/Chicago"
    dateStyle: "long",
    timeStyle: event.allDay ? undefined : "short",
  }).format(new Date(event.startsAt));
  console.log(when);
}
```

Things to know:

- `startsAt` and `endsAt` are UTC. `endsAt` and every venue field can be empty.
- When `allDay` is true, show the date without a time.
- An event is upcoming until it ends. `upcoming` lists the soonest first. `past` and `all` list the latest first. `direction: "asc" | "desc"` overrides that.
- "Upcoming" is decided when Parallax answers. A cached page keeps showing an event as upcoming until you refresh it.
- Events and articles share one set of slugs in an application.

## Pictures and captions

`content` is Markdown. A picture is a Markdown image whose address starts with `/media/`, and its caption is the image title:

```md
![Players line up for the anthem](/media/0f8c5e1a-2b7d-4c1e-9a3f-5d6e7f809a1b "The Warriors before the home opener")
```

Put `CMS_URL` in front of `/media/` addresses when you render, and ask for a width with `sizedMediaUrl()` so readers do not download the full-size photo (see [Image sizes](#image-sizes)). Most Markdown renderers show a title only as a tooltip. `rehypeImageCaptions` turns a captioned picture that stands alone in its paragraph into a `<figure>` with a visible `<figcaption>`:

```tsx
import ReactMarkdown, { defaultUrlTransform } from "react-markdown";
import remarkGfm from "remark-gfm";
import { rehypeImageCaptions } from "@nodak-tech/parallax-cms-client/captions";
import { sizedMediaUrl } from "@nodak-tech/parallax-cms-client/images";

export function Body({ content }: { content: string }) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      rehypePlugins={[rehypeImageCaptions]}
      skipHtml
      urlTransform={url => (url.startsWith("/media/") ? `${process.env.CMS_URL}${sizedMediaUrl(url, 1024)}` : defaultUrlTransform(url))}
    >
      {content}
    </ReactMarkdown>
  );
}
```

Keep `defaultUrlTransform` for every other address. Your own `urlTransform` replaces react-markdown's built-in check, and without it a `javascript:` link written in an article would reach the page as a working link.

It works with react-markdown or any unified/rehype pipeline, and it has no dependencies. The caption is added as text, so it is escaped. Pictures inside a sentence keep their tooltip. The `/captions` entry has no client or credentials in it, so it is safe to import anywhere.

With another renderer, read the image title and show it as plain text under the picture. To write a captioned image yourself, use `markdownImage({ url, alt, caption })`. It escapes the caption for you.

## Image details

Read alt text, credits and dimensions from Parallax instead of copying them into your code:

```ts
const [photo] = await cms.images(["0f8c5e1a-2b7d-4c1e-9a3f-5d6e7f809a1b"]);

if (photo) {
  console.log(photo.alt, photo.width, photo.height, photo.url);
  if (photo.credit) console.log(`Photo: ${photo.credit}`);
}
```

Each result has `id`, `title`, `alt`, `description`, `tags`, `credit`, `license`, `licenseUrl`, `takenAt`, `location`, `camera`, `lens`, `latitude`, `longitude`, `width`, `height`, `mimeType`, `createdAt`, `updatedAt`, `url` and `sizes`.

Things to know:

- An entry is `null` when the image is private, in the trash, someone else's, or unknown. You cannot tell which, so always keep a fallback.
- `credit`, `license`, `licenseUrl`, `location`, `camera` and `lens` are empty strings when not set. `takenAt` is a UTC date-time or `null`.
- `latitude` and `longitude` are the photo's GPS position in degrees. North and east are positive. Both are `null` unless the Editor ticked "Let websites read this GPS position" for the image.
- Show every field as plain text, never as HTML or Markdown. An AI assistant connected to Parallax can write these fields.
- Link the license only when `licenseUrl` is set. It is always an `http` or `https` link.
- `url`, `width` and `height` are the full-size image. Parallax keeps photos up to 6,144 px on the long side, so a `url` can be several MB. Show one of the smaller `sizes` instead, as [Image sizes](#image-sizes) explains.
- Read image details when you build or refresh a page, not on every request.

## Image sizes

Parallax keeps each photo at full size and stores smaller WebP copies beside it: 480, 1024 and 2048 pixels wide, whichever are narrower than the photo. Copies are never cropped and never enlarged. Every image and every `coverImage` and `socialImage` lists its copies as `sizes`, narrowest first:

```ts
const [photo] = await cms.images(["0f8c5e1a-2b7d-4c1e-9a3f-5d6e7f809a1b"]);
// photo.url    https://cms.example/media/0f8c5e1a-...          5568 x 3712, about 3 MB
// photo.sizes  [{ width: 480,  height: 320,  url: "https://cms.example/media/0f8c5e1a-.../480" },
//               { width: 1024, height: 683,  url: "https://cms.example/media/0f8c5e1a-.../1024" },
//               { width: 2048, height: 1365, url: "https://cms.example/media/0f8c5e1a-.../2048" }]
```

Let the browser choose with `sizedSource()`. Tell it how wide the picture is drawn, written as the HTML `sizes` attribute, and spread the result into your `<img>`:

```tsx
import { sizedSource, sizedUrl, type CollectionArticle } from "@nodak-tech/parallax-cms-client";

export function ArticleCard({ article }: { article: CollectionArticle }) {
  const cover = article.coverImage;
  return (
    <a href={`/news/${article.slug}`}>
      {cover && (
        <img
          {...sizedSource(cover, "(min-width: 900px) 33vw, 100vw")}
          alt={cover.alt}
          width={cover.width}
          height={cover.height}
          loading="lazy"
        />
      )}
      <h3>{article.title}</h3>
    </a>
  );
}

// One fixed size, for example a 96 px avatar or an email:
export const thumbnail = (cover: NonNullable<CollectionArticle["coverImage"]>) => sizedUrl(cover, 96);
```

| Helper | Use it for |
| --- | --- |
| `sizedSource(image, shown)` | `src`, `srcSet` and `sizes` for an `<img>`. `shown` is how wide the picture is drawn, such as `"100vw"` or `"320px"`. |
| `sizedUrl(image, width)` | One address for a picture drawn `width` CSS pixels wide. It picks a copy twice that wide, so it stays sharp on phones and laptops. |
| `sizedMediaUrl(url, width)` | Adds a width to a `/media/{id}` address when you have no image object: pictures inside `content`, or the source for an image optimizer. |

Things to know:

- A size address is the image's address with a width on the end: `/media/{id}/1024`. You can ask for any width from 1 to 99999. Parallax answers with the narrowest copy at least that wide, or the full image when there is none, so a link never breaks.
- `sizes` holds only the copies. An image 480 px wide or narrower has none, and `sizes` is empty. The helpers then give you `url`.
- The helpers never choose a full-size image wider than 2048 px. If you need it, for a download link for example, use `url`.
- A copy keeps the shape of the photo. Crop with CSS, such as `object-fit: cover`.
- A size address follows the same rules as `url`: it works only while the image is public.
- If you use an image optimizer such as `next/image`, give it the 2048 copy, `sizedMediaUrl(image.url, 2048)`, not `url`. The optimizer then downloads a few hundred KB from Parallax instead of several MB each time it makes a size.
- An optimizer or CDN keeps its own copies. When an image is made private, Parallax's addresses stop at once, but a copy your site already made can stay visible until your cache lets it go (`minimumCacheTTL` in Next.js). Keep that time short if pictures on your site may be taken down. The refresh route in [Caching and refresh](#caching-and-refresh) updates pages, not an optimizer's stored pictures.
- The helpers are also at `@nodak-tech/parallax-cms-client/images`, which has no client or credentials in it and is safe to import in browser code.

## Photo galleries from a shared folder

An editor can share an image folder with your application, and your site lists whatever is in it. Nobody has to change code when photos are added. In Parallax, open **Media**, open the folder and choose **Share with websites**.

```ts
const archive = await cms.folderImages({ folder: "Mission Archive", pageSize: 100 });

for (const photo of archive.items) console.log(photo.sizes[0]?.url ?? photo.url, photo.alt);

// Or keep the folder's id, which saves one request:
const folders = await cms.sharedFolders(); // [{ id, name }]
if (folders.length) await cms.folderImages({ folderId: folders[0].id, page: 2, pageSize: 24 });
```

Things to know:

- Photos come newest first by `takenAt`. A photo without one sorts by `createdAt`.
- Only public images appear. An image is public when the editor made it public or a published article uses it.
- A folder name that is not shared throws an error that says how to share it. A `folderId` that is not shared gives an empty page.

### Filter a gallery

Editors tag their photos in Parallax. Your site can list a folder by tag, year and location, and get the choices for a filter panel with a count beside each one, all in one call:

```ts
const result = await cms.folderImages({
  folder: "Mission Archive",
  tags: ["game day"],            // optional, up to 10
  year: 2026,                    // optional
  // location: "Ralph Engelstad Arena",   // optional
  timeZone: "America/Chicago",   // which year a New Year's Eve photo counts in; default UTC
  includeFilters: true,          // adds result.filters
});

result.items;              // the matching photos; each has its own tags: string[]
result.total;              // how many match, across all pages
result.filters.tags;       // [{ value: "game day", count: 12 }, { value: "veterans", count: 5 }, ...]
result.filters.years;      // [{ value: 2026, count: 12 }, { value: 2025, count: 20 }]
result.filters.locations;  // [{ value: "Ralph Engelstad Arena", count: 5 }, ...]
```

Things to know:

- **Let Parallax filter.** Do not filter the page you fetched: the matching photos may be on other pages. `total`, `hasMore` and paging follow the filter.
- **Each count is what the visitor would see after clicking that choice.** With several `tags`, photos must have every tag, so every tag listed leads to at least one photo. Pass `match: "any"` for photos with at least one of the tags.
- **Years and locations stay switchable.** They are counted without their own part of the filter, so a visitor looking at 2026 still sees 2025 with its count.
- **Choices come most used first**, years newest first, at most 100 tags and 100 locations. If your editors use many one-off tags, show only tags with a `count` of 2 or more.
- **Send a `value` back exactly as listed.** Matching ignores capital letters.
- **Keep the visitor's choices in the page address**, such as `?tag=game+day&year=2026`, so a filtered view can be shared and works without JavaScript. Check values from the address before you use them: `year` must be a whole number.
- **Treat every value as text from outside.** Tags and locations are written by Editors and by AI assistants, and the page address is written by the visitor. Show them as plain text, and build links with `URLSearchParams` or `encodeURIComponent`, never by joining strings into HTML. The client refuses a tag over 80 characters, a location over 300, and a value of the wrong type before any request.
- **Tags are shown to your visitors.** Every tag on a public photo in the folder can appear in the panel, so tell your editors. They tidy tags in Parallax under Media, Manage tags.
- **Visitors choose the filter, so cache by address.** Each new combination is a request to Parallax, and all requests share your credentials' 600 a minute. Cache every filtered page under its own address, as you do for other pages.
- **Leave `includeFilters` out on pages with no panel.** The choices are only worked out when asked for.
- A photo's year comes from `takenAt`, or `createdAt` when it has none, the same date the order uses.
- A filter that matches nothing gives an empty page, not an error.
- Filters need a Parallax CMS from 2026-12-23 or later. The hosted CMS has them.

## Forms

Send a contact or registration form to Parallax. The page and its design stay yours: the visitor posts to your server, and your server passes the answers on with `submitForm()`.

Your first submission takes about five minutes:

1. Follow [Quick start](#quick-start) up to the `.env` file, if you have not yet.
2. In Parallax, open **Forms**, choose **New form** and name it "Contact". Its key is then `contact`.
3. Add the route below to your website, and a page whose `<form method="post">` sends `name`, `email` and `message` to it.
4. Fill in the form on your website. The message shows under **Forms** in Parallax within a second.

This is a Next.js route, and any server framework works the same way. For React, see also [the server action](#with-a-nextjs-server-action).

```ts
import { ParallaxClient, ParallaxFormError } from "@nodak-tech/parallax-cms-client";

const cms = new ParallaxClient({
  url: process.env.CMS_URL!,
  clientId: process.env.CMS_CLIENT_ID!,
  clientSecret: process.env.CMS_CLIENT_SECRET!,
});

// app/contact/submit/route.ts
export async function POST(request: Request) {
  const form = await request.formData();
  const text = (name: string) => String(form.get(name) ?? "");
  // To limit each visitor. This header is for Vercel only. On other hosts a visitor could make it up: see "Stop spam".
  const visitorIp = request.headers.get("x-real-ip");
  if (!visitorIp) console.warn("Contact form: no visitor address, so visitors are not limited.");
  try {
    await cms.submitForm("contact", {
      fields: { name: text("name"), email: text("email"), message: text("message") },
      pageUrl: "https://www.example.com/contact", // optional: the page the form is on
      spam: {
        honeypot: text("website"), // A hidden field that only bots fill in. "Stop spam" has its HTML.
        visitorIp,
      },
    });
  } catch (error) {
    if (!(error instanceof ParallaxFormError)) throw error;
    // error.fields is { email: "Enter one valid email address." }: show each one beside its field.
    if (error.code === "validation_failed") return Response.json({ fields: error.fields }, { status: 422 });
    if (error.code === "rate_limited") return Response.json({ message: "Please wait a few minutes and try again." }, { status: 429 });
    console.error("Contact form:", error.code, error.status, error.fix); // Never log the answers.
    return Response.json({ message: "We could not send your message. Please try again in a few minutes." }, { status: 503 });
  }
  return Response.json({ message: "Thanks, we got your message." });
}
```

A stored submission comes back as `{ id, status, formKey, receivedAt }`.

Things to know:

- **Show the same thank-you for every `status`.** `accepted` is a normal submission, `flagged` looks like spam and `test` is a test. All three are stored. Telling a spammer that they were flagged helps them.
- **Name each field you send.** Do not pass on everything in the request, because frameworks add hidden fields of their own. A field name starts with a letter and has letters, numbers, `-` and `_`.
- **Check required fields yourself.** Parallax does not know which fields your form has, so an empty or misspelled one is stored as you sent it. It checks sizes, and that the form's reply field (`email`, unless you changed it in Parallax) is empty or one valid address.
- **A value is text or a list of texts.** Use a list for checkboxes: `form.getAll("topics").map(String)`. Send numbers and true or false as text. Files cannot be sent.
- **Limit each visitor.** Your form's address is public. Pass `visitorIp`, and one visitor can submit a form 5 times in 10 minutes. Without it, one visitor can use up the limits below in about half an hour, and then nobody can submit until midnight UTC. Also refuse a post whose `Origin` header names another site.
- **Try it with `test: true`.** Parallax checks and stores the submission as a test, and deletes it after 24 hours.
- **`submitForm()` retries for you, once**, after a network error, a 5xx answer or an expired token. It sends the same idempotency key, so the submission is stored once. Each request gives up after 10 seconds.
- **To catch double clicks too**, disable the button while sending, or pass your own `idempotencyKey`. Put a new `crypto.randomUUID()` in a hidden input each time you render the form, and pass it on. Do this only on a page that is rendered for each visitor. On a cached page every visitor would send the same key, and only the first would get through.
- **With your own key, handle `idempotency_conflict`.** It means the visitor went back, changed the text and sent it again with the same key. Show the form again with their text and a new key, and tell them the first version may already have been sent.
- **To try again after a failure**, pass the `idempotencyKey` from the error. The first try may have been stored even though the answer got lost.

### With a Next.js server action

The same form with React and no route. It works before the page's JavaScript has loaded, and Next.js itself refuses a post from another website. Keep Next.js up to date: versions before 16.5.2 and 15.5.31 have known security holes in server actions. `@/lib/parallax` is your own file that exports the client from [Quick start](#quick-start), as `export const cms = new ParallaxClient({ ... })`.

```ts
// app/contact/actions.ts
"use server";

import { headers } from "next/headers";
import { ParallaxFormError } from "@nodak-tech/parallax-cms-client";
import { cms } from "@/lib/parallax";

type Answers = { name: string; email: string; message: string };
export type ContactState = { sent?: boolean; notice?: string; errors?: Record<string, string>; answers?: Answers };

export async function sendContact(_previous: ContactState, form: FormData): Promise<ContactState> {
  const text = (name: string) => String(form.get(name) ?? "");
  const answers = { name: text("name"), email: text("email"), message: text("message") };
  const empty = Object.entries(answers).filter(([, value]) => !value.trim());
  if (empty.length) return { answers, errors: Object.fromEntries(empty.map(([name]) => [name, "Please fill this in."])) };
  // To limit each visitor. This header is for Vercel only. On other hosts a visitor could make it up: see "Stop spam".
  const visitorIp = (await headers()).get("x-real-ip");
  if (!visitorIp) console.warn("Contact form: no visitor address, so visitors are not limited.");
  try {
    await cms.submitForm("contact", {
      fields: answers,
      spam: { honeypot: text("website"), visitorIp },
    });
    return { sent: true };
  } catch (error) {
    if (!(error instanceof ParallaxFormError)) throw error;
    if (error.code === "validation_failed") return { answers, errors: error.fields };
    if (error.code === "rate_limited") return { answers, notice: "Please wait a few minutes and try again." };
    console.error("Contact form:", error.code, error.status, error.fix); // Never log the answers.
    return { answers, notice: "We could not send your message. Please try again in a few minutes." };
  }
}
```

```tsx
// app/contact/contact-form.tsx
"use client";

import { useActionState } from "react";
import { sendContact } from "@/app/contact/actions";

export function ContactForm() {
  const [{ sent, notice, errors, answers }, action, sending] = useActionState(sendContact, {});
  if (sent) return <p role="status">Thanks, we got your message.</p>;
  // React empties the form after each try, so the visitor's answers come back as default values.
  return (
    <form action={action}>
      {notice && <p role="alert">{notice}</p>}
      <label>Name <input name="name" required defaultValue={answers?.name} /></label>
      {errors?.name && <p role="alert">{errors.name}</p>}
      <label>Email <input name="email" type="email" required defaultValue={answers?.email} /></label>
      {errors?.email && <p role="alert">{errors.email}</p>}
      <label>Message <textarea name="message" required defaultValue={answers?.message} /></label>
      {errors?.message && <p role="alert">{errors.message}</p>}
      {/* Only bots fill this in. */}
      <div aria-hidden="true" style={{ position: "absolute", left: -10000 }}>
        <label>Leave this empty <input name="website" tabIndex={-1} autoComplete="off" /></label>
      </div>
      <button disabled={sending}>Send</button>
    </form>
  );
}
```

### Stop spam

Public forms attract bots. Parallax checks what you pass in `spam`, and every part is optional. What looks like spam is saved under **Spam** in Parallax and emailed to nobody, so a wrong guess is never lost. `submitForm()` still succeeds, with the status `flagged`.

If you run your own Parallax CMS, update it before you send `spam`. An older one refuses every submission that has it.

**1. A hidden field.** People never see it, and simple bots fill in everything. Add this inside your `<form>`, and pass it as `honeypot`:

```html
<div aria-hidden="true" style="position: absolute; left: -10000px">
  <label>Leave this empty <input type="text" name="website" tabindex="-1" autocomplete="off"></label>
</div>
```

Screen readers, the Tab key and autofill skip it. Do not use `display: none`, because many bots look for that. If your site does not allow inline styles, move the style to your stylesheet.

**2. The visitor's address.** With `visitorIp`, one visitor can submit a form 5 times in 10 minutes. Parallax turns the address into a code that changes every day, and never stores or logs the address itself. Take it from your host, never from the form:

| Your website runs on | `visitorIp` |
| --- | --- |
| Vercel, with no other proxy in front | `request.headers.get("x-real-ip")` |
| Your own server that can be reached only through your Cloudflare zone | `request.headers.get("cf-connecting-ip")` |
| A server behind your own proxy | The header your proxy sets itself, such as `X-Real-IP` in nginx: `proxy_set_header X-Real-IP $remote_addr;` |
| Node, with nothing in front | `request.socket.remoteAddress` |

Two mistakes to avoid:

- **A header the visitor can send.** They can then choose a new address every time. With Cloudflare, letting only its IP addresses through is not enough, because its other customers send from them too. Use Cloudflare Tunnel, or Authenticated Origin Pulls with your own certificate, as [Cloudflare describes](https://developers.cloudflare.com/fundamentals/reference/http-headers/).
- **The address of a proxy.** All your visitors then share one limit, and real people are refused. This happens when Cloudflare or another proxy stands in front of Vercel, because `x-real-ip` is then the proxy's address. Leave `visitorIp` out in that case.

To check your live site, submit the form six times. The sixth is refused with `rate_limited`, and `error.limit` is `visitor_per_10_minutes`. Then submit it from another network, such as your phone without Wi-Fi: that one must get through. A value that is not a public address is ignored, such as `127.0.0.1` while you develop.

People on one connection, such as an office or a school, share the limit. Leave `visitorIp` out if many of them will use the form at the same moment, and use Turnstile instead.

**3. The time it took.** Nobody fills in a form in under 2 seconds. If your server renders the page for each visitor, sign the time in a hidden field. This works without JavaScript:

```ts
import { createHmac, timingSafeEqual } from "node:crypto";

const sign = (time: string) => createHmac("sha256", process.env.CMS_CLIENT_SECRET!).update(`form shown at ${time}`).digest("hex");

/** For the page: <input type="hidden" name="shown" value={shownNow()} /> */
export function shownNow() {
  const time = String(Date.now());
  return `${time}.${sign(time)}`;
}

/** For the route: elapsedMs: elapsedSince(text("shown")) */
export function elapsedSince(shown: string) {
  const [time = "", signature = ""] = shown.split(".");
  const expected = Buffer.from(sign(time)), given = Buffer.from(signature);
  // A browser always sends it back unchanged, so a missing or changed one counts as too fast.
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return 0;
  return Date.now() - Number(time);
}
```

This stops simple bots only. One written for your site can wait 2 seconds, or send the same time again.

On a page that is the same for everyone, let the browser measure it. Without JavaScript the field stays empty, so then pass nothing: `elapsedMs: text("elapsed") ? Number(text("elapsed")) : null`.

```html
<input type="hidden" name="elapsed">
<script>
  const elapsed = document.querySelector("[name=elapsed]");
  elapsed.form.addEventListener("submit", () => { elapsed.value = Math.round(performance.now()); });
</script>
```

**4. Turnstile, if spam still gets through.** [Turnstile](https://developers.cloudflare.com/turnstile/) is Cloudflare's free check that a visitor is a person, usually without a puzzle. It works on any website, not only those that use Cloudflare.

1. Create a widget in the Cloudflare dashboard. It gives you a site key, which is public, and a secret key. You enter both in Parallax later, so neither goes into your code.
2. Ask Parallax with `formSettings()` whether to show the widget, and with which site key. This is a Next.js page, and any server framework works the same way:

   ```tsx
   // app/contact/page.tsx
   import { connection } from "next/server";
   import type { ParallaxFormError } from "@nodak-tech/parallax-cms-client";
   import { cms } from "@/lib/parallax";

   export default async function ContactPage() {
     await connection(); // Render the page for each visit. A prerendered one would keep an old site key.
     const settings = await cms.formSettings("contact").catch((error: ParallaxFormError) => {
       console.error("Contact form:", error.code, error.status, error.fix);
       return null;
     });
     if (!settings) return <p role="alert">This form cannot be sent right now. Please try again in a few minutes.</p>;
     const { enabled, siteKey } = settings.turnstile;
     return (
       <form method="post" action="/contact/submit">
         {/* Your fields, and the hidden field from step 1. */}
         {enabled && siteKey && <>
           <script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer />
           <div className="cf-turnstile" data-sitekey={siteKey} />
         </>}
         <button>Send</button>
       </form>
     );
   }
   ```

3. In your route, pass the widget's token: `turnstileToken: text("cf-turnstile-response")`.
4. Publish this. Nothing changes for visitors yet.
5. In Parallax, open **Forms**, choose your application, and set up Turnstile under **Spam protection** with your website's host names and both keys. All forms of the application share this. Then make sure that **Turnstile** is on in the **Settings** of each form that should use it. From then on, a submission without a token is refused. The widget appears on your website within 5 minutes.

A token works once and for 5 minutes. When `error.code` is `captcha_failed`, call `formSettings()` again and show the form with the visitor's text and a new widget. Do not only call `turnstile.reset()` in the browser: if the keys changed while the page was open, the widget needs the new site key. If Cloudflare cannot be reached, the submission is saved under Spam instead of being lost.

About `formSettings()`:

- **It keeps the answer for 5 minutes** in your server's memory, so most page views do not wait for Parallax. After you change the keys, visitors can be refused for up to 5 minutes. A page that you cache yourself adds its own time, so do not cache a page with a form for long.
- **It gives up after 3 seconds** and throws a [`ParallaxFormError`](#form-errors). It then asks Parallax again after 10 seconds at the earliest. Show the page anyway, as above.
- **`enabled` is true and `siteKey` is null** when nobody entered the site key in Parallax. The form then needs a token all the same, so enter the key there, or use the one in your own code: `siteKey ?? process.env.TURNSTILE_SITE_KEY`.
- **It never returns the secret key**, the host names or who gets the emails.
- If you run your own Parallax CMS, update it first. An older one does not know `formSettings()`.

To try it with [Cloudflare's test keys](https://developers.cloudflare.com/turnstile/troubleshooting/testing/), add `example.com` to the form's host names, because their answers always name that host.

These signals protect your own inbox. Parallax never trusts them for anything else, and the limits below apply whatever you send.

### Form errors

`submitForm()` and `formSettings()` throw a `ParallaxFormError` with `code`, `status`, `message`, and sometimes `fix`, `fields`, `retryAfter` (seconds), `limit` and `idempotencyKey`. Decide by `code`: codes never change meaning, and new ones can be added. `message` is written for you, not for visitors.

| `code` | `status` | What to do |
| --- | --- | --- |
| `validation_failed` | 422 | Show each entry in `fields` beside its field. At most 20 are listed. |
| `rate_limited` | 429 | Wait `retryAfter` seconds. `message` says which limit was reached, and `limit` has its name. |
| `captcha_failed` | 422 | The Turnstile token is missing, used or refused. Read `formSettings()` again, and show a new widget. |
| `form_paused` | 409 | Tell visitors the form is closed, or resume it in Parallax. |
| `form_not_found` | 404 | Check the form's key. `fix` lists the keys your application has. |
| `idempotency_conflict` | 409 | The key was used for a different submission. Use a new one. |
| `storage_limit_reached` | 429 | The submission looks like spam, and no more spam can be stored. Delete some under Spam in Parallax. |
| `payload_too_large` | 413 | Shorten the answers. |
| `unauthenticated` | 401, or 4xx for a token | Check `CMS_URL`, `CMS_CLIENT_ID` and `CMS_CLIENT_SECRET`. |
| `temporarily_unavailable` | 5xx | Ask the visitor to try again later. `submitForm()` already tried twice. |
| `network_error` | 0 | Parallax could not be reached, or did not answer in time. `submitForm()` already tried twice. |
| `unexpected_response` | any | Something other than Parallax answered, or `CMS_URL` redirects. Set it to the final address of your CMS. A form never follows a redirect, so what a visitor wrote goes nowhere else. |

### Form limits

| Limit | Value |
| --- | --- |
| One submission | 32 KiB and 50 fields |
| One text | 5,000 characters |
| One list | 20 texts of 500 characters |
| Submissions to a form by one visitor, when you pass `visitorIp` | 5 in 10 minutes |
| Submissions to a form | 30 a minute |
| Submissions to all forms of an application | 1,000 a day (UTC) |
| Submissions that look like spam, counted apart | 1,000 a day (UTC) for each application |
| Test submissions of an application | 100 a day (UTC) |
| Requests to a form, counting refused ones | 300 a minute |
| Reading a form's settings, counted apart | 300 a minute |
| Stored submissions | No limit |
| Stored submissions that look like spam | 10,000 for an application and 25,000 for all of yours, each for 90 days at most |

### Without this client

Any language can submit with two requests. Ask for a forms token, then send the answers. Keep the token and use it for 15 minutes, because Parallax answers only 20 token requests a minute from one server. Use `https://` only, do not follow redirects, set a timeout, and never log what the visitor wrote.

```sh
TOKEN=$(curl -s -u "$CMS_CLIENT_ID:$CMS_CLIENT_SECRET" "$CMS_URL/api/auth/oauth2/token" \
  -d grant_type=client_credentials -d scope=forms:submit \
  --data-urlencode "resource=$CMS_URL/api/v1/forms" | jq -r .access_token)

curl -s "$CMS_URL/api/v1/forms/contact/submissions" \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -H "Idempotency-Key: $(uuidgen)" \
  -d '{"fields":{"name":"Ada","email":"ada@example.com","message":"Hello!"},"test":true}'
```

A stored submission answers 201, or 200 when the same key and body were sent before. To read what `formSettings()` returns, send the same token with `GET $CMS_URL/api/v1/forms/contact`. The answer is `{ "formKey": "contact", "turnstile": { "enabled": true, "siteKey": "0x4AAA…" } }`. Keep it for at most 5 minutes.

Anything else is `{ "error": { "code", "message", "fix", "fields", "retryAfter" } }`, with the codes above.

## Your own queries

When the methods above do not cover a field you need, write the GraphQL yourself:

```ts
type Titles = { articles: { items: { title: string; publishedAt: string | null }[]; total: number } };

const { articles } = await cms.query<Titles>(
  `query($applicationId: ID!, $tag: String) {
    articles(applicationId: $applicationId, tag: $tag, limit: 5) {
      total
      items { title publishedAt }
    }
  }`,
  { applicationId: process.env.CMS_APPLICATION_ID!, tag: "IPA" },
);
```

[`schema/website.graphql`](schema/website.graphql) lists every type, field and argument your credentials can read. Use it as the reference, because application credentials cannot introspect the schema.

Limits on each request: at most 10 root fields (aliases count) and 250 selected fields. Each credential gets 600 requests a minute.

## Caching and refresh

The client never caches content. Every call asks Parallax, so your website decides what to cache and for how long. The one exception is [`formSettings()`](#stop-spam), which keeps its answer for 5 minutes.

To update pages when an editor publishes, without polling, add a refresh URL to the application in **Applications**. After content changes, Parallax sends:

```http
POST <your refresh URL>
Authorization: Bearer <refresh secret>
```

Check the secret, then revalidate your pages. The request has no body and is sent on a best effort basis, so also keep a long fallback interval. That fallback is what picks up articles scheduled for a future time. A folder change calls the same URL.

Parallax shows the refresh secret once, when you add the URL. If it is lost, use **Regenerate refresh secret** on the application. **Connect your website** on the Applications page has an example route to copy.

## Errors

Every method throws an `Error` whose message says what went wrong:

| Message | What to do |
| --- | --- |
| `ParallaxClient must run on your server.` | It was imported in browser code. Move the call to the server. |
| `The Parallax url must start with https:// ...` | Use the `https://` address of your CMS. `http://` works only on localhost, because every request carries your credentials. |
| `The Parallax url is missing or not a valid address. ...` | Set `CMS_URL` to the full address, including `https://`. |
| `Unable to obtain an access token (<status>). Check application credentials.` | Check `CMS_URL`, `CMS_CLIENT_ID` and `CMS_CLIENT_SECRET`. A revoked or regenerated secret also causes this. |
| `article() needs applicationId: ...` | Pass the application's ID, not its client ID. |
| `Page size must be an integer from 1 to 100.` | Fix `pageSize`. Nothing was sent. |
| `No folder named "..." is shared with this application. ...` | Share the folder in Media, or check the name. |
| `Too many requests. Try again in N seconds.` | Wait that long, then retry. Cache more. |
| `Content request failed (<status>).` | Parallax could not answer. Retry later. |
| `Unable to obtain a forms token (<status>). ...` | Check the credentials, as above. If reading content works, your Parallax CMS does not have website forms yet. |

`submitForm()` and `formSettings()` throw a `ParallaxFormError` with a `code`. See [Form errors](#form-errors).

A missing or unpublished article, event or collection is not an error. Those return `null`.

An expired token is renewed and the request is retried once for you.

## For AI coding agents

If you are an assistant adding Parallax to a website, follow these rules:

1. **Server only.** Import `ParallaxClient` only in server code: route handlers, server components, loaders, build scripts. It throws in a browser. Only `@nodak-tech/parallax-cms-client/captions` and `@nodak-tech/parallax-cms-client/images` are safe in client code.
2. **Never write a secret into a file.** Read all four values from the environment. Do not ask the user to paste `CMS_CLIENT_SECRET` into the chat. Tell them to add it to their own `.env` or hosting settings, and check that `.env` is in `.gitignore`.
3. **Do not expose the values to the browser.** No `NEXT_PUBLIC_`, `VITE_` or `PUBLIC_` prefix on any of them.
4. **Create one client per server process** and reuse it, so the token is shared.
5. **Handle `null`.** `article()`, `event()` and `collection()` return `null` for anything not published. Show a 404 page. Entries from `images()` can be `null` too.
6. **Treat content as untrusted.** Render `content` with a Markdown renderer that skips raw HTML (`skipHtml` in react-markdown) or sanitizes its output. If you give react-markdown your own `urlTransform`, pass every address that is not `/media/` through `defaultUrlTransform`, or unsafe links such as `javascript:` get through. Render every other field as plain text.
7. **Show smaller image sizes.** Never put an image's `url` straight into an `<img>`: it is the full-size photo. Use `sizedSource()` or `sizedUrl()` for images and covers, and `sizedMediaUrl()` for pictures in `content`. See [Image sizes](#image-sizes).
8. **Add caching.** The client has none for content. Use the framework's own, such as `revalidate` in Next.js, and offer to add the refresh route from [Caching and refresh](#caching-and-refresh).
9. **Use the typed methods first.** Reach for `query<T>()` only for fields they lack, and check each field against [`schema/website.graphql`](schema/website.graphql). Do not guess field names. Introspection is turned off.
10. **Do not pin an old version.** Install without a version, then keep the `^` range npm writes.
11. **Submit forms from the server**, never from browser code. Add the hidden field and pass `visitorIp` from the header that the user's host sets. Ask the user whether a proxy such as Cloudflare stands in front, and leave `visitorIp` out if you cannot tell which header is safe. See [Stop spam](#stop-spam). Name each field, check the required ones yourself because Parallax stores empty answers, show `error.fields` beside the fields, and show the same thank-you for every `status`. Never log what a visitor wrote, and never show `error.message` to visitors. Use `test: true` when you try it. For Turnstile, read the site key with `formSettings()` each time the page is rendered, never from a file or a variable, and show the page also when that call fails. See [Forms](#forms).
12. **Verify with one real call.** After setup, run a small server script that calls `cms.collection()` or `cms.events()`. If it fails, compare the message with [Errors](#errors).

The package ships its types and this README, so `node_modules/@nodak-tech/parallax-cms-client/README.md` and `index.d.ts` are available offline.

## Versions

The package follows semver. Before 1.0.0 a minor version can include breaking changes, so `^0.9.0` takes patches only. Versions up to 0.2.1 were published as `@nodak-tech/parallax-client`, which has been removed from npm. See [CHANGELOG.md](CHANGELOG.md).

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](https://github.com/nodak-tech/parallax-cms-client/blob/main/CONTRIBUTING.md). Report security problems privately, as [SECURITY.md](https://github.com/nodak-tech/parallax-cms-client/blob/main/SECURITY.md) describes.

## License

[MIT](LICENSE)
