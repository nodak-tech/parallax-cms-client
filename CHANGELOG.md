# Changelog

`@nodak-tech/parallax-cms-client` follows [semantic versioning](https://semver.org/). Before 1.0.0, a minor version (0.x.0) may contain breaking changes; patch versions never do.

## 0.9.0 (2026-12-30)

- `formSettings(formKey)` tells your website whether a form has Turnstile turned on, and which site key to show the widget with. The site key now lives in Parallax next to the secret key, so you can change both without deploying your website.
- It keeps the answer for 5 minutes, gives up after 3 seconds, and throws a `ParallaxFormError`, so your page can still load and say that the form cannot be sent right now. After `submitForm()` fails with `captcha_failed`, the next call asks Parallax again.
- New type: `FormSettings`.
- "Stop spam" in the README shows how to use it.
- `formSettings()` needs a Parallax CMS that knows it. An older one makes it throw `unexpected_response`. Everything else works as before.

## 0.8.1 (2026-12-27)

Only the README changes. The code is the same as in 0.8.0.

- "Forms" starts with the steps to your first submission.
- New example: a contact form with a Next.js server action.
- It now says that Parallax does not check required fields: an empty answer is stored as you sent it, so check them on your server.

## 0.8.0 (2026-12-27)

- `submitForm()` takes `spam`: a hidden field (`honeypot`), how long the visitor took (`elapsedMs`), their address (`visitorIp`, to limit each visitor) and a Cloudflare Turnstile token (`turnstileToken`). Each is optional. Parallax saves what looks like spam apart, and emails it to nobody.
- The README has a "Stop spam" section with the HTML and code to copy. The example now limits each visitor with `visitorIp`, so it no longer needs a rate limiter of your own.
- `ParallaxFormError` has `limit`, the name of the limit that was reached. A form with Turnstile can answer with the new code `captcha_failed`.
- New type: `FormSpamSignals`.
- `spam` needs a Parallax CMS that knows it. An older one refuses the submission with `validation_failed`. Leave `spam` out and everything works as before.

## 0.7.0 (2026-12-24)

- `submitForm(formKey, { fields })` sends a filled-in form, such as a contact form, from your website's server to Parallax. It returns a typed receipt once the submission is stored.
- After a network error, a 5xx answer or an expired token it tries once more with the same idempotency key, so one call never stores a submission twice. Each request gives up after 10 seconds, and never follows a redirect, so what a visitor wrote goes only to your CMS.
- `ParallaxFormError` says why a submission was refused: a stable `code`, the `fix`, the problem with each field in `fields`, `retryAfter`, and the `idempotencyKey` to use when you try again. It never holds the raw answer or a token.
- Forms use their own short-lived token. The token for reading content cannot submit, and the forms token cannot read.
- New types: `FormFieldValue`, `FormSubmissionInput` and `FormSubmissionResult`.
- The README has a "Forms" section with a copy-paste example, every error code, the limits, and the same request without the client.
- Needs a Parallax CMS that has website forms. If you run your own, update it before you use `submitForm()`; everything else works as before.

## 0.6.0 (2026-12-23)

- `folderImages()` can filter a shared folder: `tags` (up to 10, every tag by default or `match: "any"`), `year`, `location` and `timeZone`. Paging and `total` follow the filter.
- `folderImages({ includeFilters: true })` also returns `filters`: the tags, years and locations a filter panel can offer, each with the number of photos a visitor would see after choosing it. The README has a copy-paste example under "Filter a gallery".
- `PublicImage` now includes `tags`, so `images()` and `folderImages()` return each photo's tags.
- New types: `FolderImageFilter`, `FolderImagesOptions`, `FilterChoice` and `FolderImageFilters`.
- Filter values usually come from the page address, which a visitor writes, so the client checks their type and size before any request and says what to pass instead.
- Filters need a Parallax CMS that has them. The hosted CMS does. If you run your own, update it before you use the new options; calls without them work as before.

## 0.5.0 (2026-12-22)

- Images now come with smaller sizes. Parallax stores WebP copies 480, 1024 and 2048 pixels wide beside every photo, and `PublicImage`, `coverImage` and `socialImage` list them as `sizes: { width, height, url }[]`, narrowest first. `url` is still the full-size image.
- New helpers pick the right size for you: `sizedSource(image, shown)` gives an `<img>` its `src`, `srcSet` and `sizes`; `sizedUrl(image, width)` gives one address for a picture drawn that wide; `sizedMediaUrl(url, width)` adds a width to a `/media/{id}` address, for pictures inside `content`. They are also exported from `@nodak-tech/parallax-cms-client/images`, which is safe to import in browser code.
- `coverImage` on `collectionArticles()` items now has `width`, `height` and `sizes` as well as `url` and `alt`. The new `CoverImage` type names that shape.
- README: the article example now passes other addresses through react-markdown's `defaultUrlTransform`. The earlier example replaced that check, so a `javascript:` link written in an article could reach the page as a working link on React 18. If you copied the earlier example, add `defaultUrlTransform(url)` as shown under "Pictures and captions" in the README.
- Needs a Parallax CMS that has image sizes. If you run your own, update it before you upgrade, or queries that read an image fail with "Cannot query field".

## 0.4.0 (2026-12-22)

- `PublicImage` now includes `camera`, `lens`, `latitude` and `longitude`, so `images()` and `folderImages()` return them. Parallax now keeps these from an uploaded photo when the Editor chooses to save them. `camera` and `lens` are empty strings when not set; `latitude` and `longitude` are degrees, or both `null`.
- A GPS position can be a private place, so the Editor decides per image whether websites can read it. `latitude` and `longitude` are `null` unless they ticked "Let websites read this GPS position" for that image.
- Needs a Parallax CMS that has these fields. The hosted CMS does. If you run your own, update it before you upgrade, or image queries fail with "Cannot query field".

## 0.3.0 (2026-12-21)

- **Breaking:** `new ParallaxClient()` now refuses an `http://` address, so your client secret and tokens are never sent unencrypted. `http://localhost`, `http://127.0.0.1` and `http://[::1]` still work for local development. If you use `http://` for any other host, including one on a private network, serve it over `https://` before you upgrade.
- A missing or malformed `url` now gives an error that says so, instead of a `TypeError`.

## 0.2.2 (2026-12-21)

The package is now named `@nodak-tech/parallax-cms-client`, the same as its repository. No changes to the client itself.

Versions up to 0.2.1 were published as `@nodak-tech/parallax-client`, which has been removed from npm. To move, run `npm uninstall @nodak-tech/parallax-client && npm install @nodak-tech/parallax-cms-client` and change the package name in your imports.

## 0.2.1 (2026-12-20)

No changes to the client. It now lives in its own repository, [nodak-tech/parallax-cms-client](https://github.com/nodak-tech/parallax-cms-client), and the package's `repository`, `homepage` and `bugs` links point there. [`schema/website.graphql`](https://github.com/nodak-tech/parallax-cms-client/blob/main/schema/website.graphql) documents what application credentials can query.

## 0.2.0 (2026-12-20)

- `folderImages({ folderId | folder, page, pageSize })` lists the public images in an image folder the Editor has shared with your application, newest first by `takenAt`, as a `FolderImagePage`. Pass the folder's name as `folder` to look it up first.
- `sharedFolders()` lists the folders shared with your application (`SharedFolder`).
- `PublicImage` now includes `createdAt`, so `images()` returns it too.

## 0.1.1 (2026-12-20)

No changes to the client. The first version released by GitHub Actions through npm trusted publishing, with no stored npm token.

## 0.1.0 (2026-12-18)

First published version, on the public npm registry under the MIT license. The same code was briefly published privately to GitHub Packages under the same name; that package is retired.

- `ParallaxClient`: `collectionArticles`, `article`, `events`, `images` and `query`, with token renewal and one retry on an expired token.
- `event({ applicationId, slug })` reads one published event with its Markdown `content` and SEO fields (`CmsEventDetail`), and `collection({ applicationId, slug })` finds a collection's ID from its slug (`Collection`). Both return `null` when nothing is published under that slug.
- `article()`, `event()` and `collection()` say which argument is missing before making a request.
- `rehypeImageCaptions`, `markdownImage`, `markdownImageAlt`, `markdownImageTitle` and `imageCaption`, also importable from `./captions` alone.
