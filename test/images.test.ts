import test from "node:test";
import assert from "node:assert/strict";
import { ParallaxClient, sizedMediaUrl, sizedSource, sizedUrl, type CoverImage, type PublicImage } from "@nodak-tech/parallax-cms-client";

const id = "0f8c5e1a-2b7d-4c1e-9a3f-5d6e7f809a1b";
const url = `https://cms.example/media/${id}`;
const copy = (width: number, of = 1.5) => ({ width, height: Math.round(width / of), url: `${url}/${width}` });
// A full-size camera photo, a mid-size picture, and one too small to have copies.
const photo = { url, width: 5568, height: 3712, sizes: [copy(480), copy(1024), copy(2048)] };
const medium = { url, width: 1600, height: 900, sizes: [copy(480, 16 / 9), copy(1024, 16 / 9)] };
const small = { url, width: 400, height: 300, sizes: [] };

test("sizedUrl() gives the narrowest size that is sharp at twice the shown width", () => {
  assert.equal(sizedUrl(photo, 160), `${url}/480`);
  assert.equal(sizedUrl(photo, 240), `${url}/480`);
  assert.equal(sizedUrl(photo, 241), `${url}/1024`);
  assert.equal(sizedUrl(photo, 512), `${url}/1024`);
  assert.equal(sizedUrl(photo, 900), `${url}/2048`);
  assert.equal(sizedUrl(photo, 4000), `${url}/2048`, "a multi-megabyte original is never chosen for a page");
  assert.equal(sizedUrl(medium, 600), url, "an image no wider than the widest copy is itself a choice");
  assert.equal(sizedUrl(medium, 300), `${url}/1024`);
  assert.equal(sizedUrl(small, 320), url);
  // An image from a CMS answer without sizes, or one whose copies are not made yet, still shows.
  assert.equal(sizedUrl({ url, width: 5568 }, 320), url);
  assert.equal(sizedUrl({ url, width: 5568, sizes: null }, 320), url);
  // The order the copies arrive in does not matter.
  assert.equal(sizedUrl({ ...photo, sizes: [...photo.sizes].reverse() }, 160), `${url}/480`);
  for (const width of [0, -1, Number.NaN]) assert.throws(() => sizedUrl(photo, width), /needs the width the picture is shown at/);
});

test("sizedSource() gives an img its src, srcSet and sizes, or only src when there is one choice", () => {
  assert.deepEqual(sizedSource(photo, "(min-width: 900px) 33vw, 100vw"), {
    src: `${url}/480`,
    srcSet: `${url}/480 480w, ${url}/1024 1024w, ${url}/2048 2048w`,
    sizes: "(min-width: 900px) 33vw, 100vw",
  });
  assert.deepEqual(sizedSource(medium, "320px"), { src: `${url}/480`, srcSet: `${url}/480 480w, ${url}/1024 1024w, ${url} 1600w`, sizes: "320px" });
  assert.deepEqual(sizedSource(small, "100vw"), { src: url });
  assert.deepEqual(sizedSource({ url, width: 5568 }, "100vw"), { src: url });
  for (const shown of ["", "  "]) assert.throws(() => sizedSource(photo, shown), /needs how wide the picture is shown/);
});

test("an address or width that would change what srcSet says is left out", () => {
  const good = { width: 1024, url: `${url}/1024` };
  const untyped = (sizes: unknown) => ({ url, width: 5568, sizes }) as Parameters<typeof sizedSource>[0];
  // A space ends an address in srcSet and a comma at either end starts a new entry, so each of these could add an address of its own.
  for (const bad of [
    { width: 480, url: `${url}/480 1w, https://elsewhere.example/x` },
    { width: 480, url: `${url}/480\thttps://elsewhere.example/x` },
    { width: 480, url: `,https://elsewhere.example/x` },
    { width: 480, url: `${url}/480,` },
    { width: "480w, https://elsewhere.example/x 9999", url: `${url}/480` },
    { width: 480.5, url: `${url}/480` }, { width: 0, url: `${url}/480` }, { width: 480, url: "" }, { width: 480 }, null, "text",
  ]) {
    assert.deepEqual(sizedSource(untyped([bad, good, { width: 2048, url: `${url}/2048` }]), "100vw"),
      { src: `${url}/1024`, srcSet: `${url}/1024 1024w, ${url}/2048 2048w`, sizes: "100vw" }, JSON.stringify(bad));
    assert.equal(sizedUrl(untyped([bad, good]), 100), `${url}/1024`, JSON.stringify(bad));
  }
  // Something that is not a list of sizes counts as no sizes: the image's own address is the answer.
  for (const sizes of ["text", 7, {}, null]) {
    assert.deepEqual(sizedSource(untyped(sizes), "100vw"), { src: url });
    assert.equal(sizedUrl(untyped(sizes), 100), url);
  }
  // A comma inside an address is ordinary and stays.
  assert.equal(sizedSource(untyped([{ width: 480, url: `${url}/480?a=1,2` }, good]), "100vw").srcSet, `${url}/480?a=1,2 480w, ${url}/1024 1024w`);
});

test("sizedMediaUrl() adds a width to Parallax image addresses and leaves every other address alone", () => {
  assert.equal(sizedMediaUrl(`/media/${id}`, 1024), `/media/${id}/1024`);
  assert.equal(sizedMediaUrl(url, 2048), `${url}/2048`);
  assert.equal(sizedMediaUrl(`http://localhost:3000/media/${id}`, 480), `http://localhost:3000/media/${id}/480`);
  assert.equal(sizedMediaUrl(`${url}/480`, 1024), `${url}/1024`, "an address that already has a width gets the new one");
  assert.equal(sizedMediaUrl(`/media/${id.toUpperCase()}`, 640), `/media/${id.toUpperCase()}/640`);
  for (const other of ["https://example.com/photo.jpg", "/media/not-an-image", `/media/${id}?w=1`, `/media/${id}/`, `/media/${id}/0480`, `/other/${id}`, `javascript:alert(1)//media/${id}`, "", `${url}#top`]) {
    assert.equal(sizedMediaUrl(other, 1024), other, other);
  }
  for (const width of [0, -480, 1.5, 100_000, Number.NaN]) assert.throws(() => sizedMediaUrl(url, width), /whole number of pixels from 1 to 99999/);
});

test("articles, events and images ask the CMS for their smaller sizes", async () => {
  const queries: string[] = [];
  const sizes = photo.sizes;
  const cover: CoverImage = { url, alt: "Anthem", width: 5568, height: 3712, sizes };
  const client = new ParallaxClient({ url: "http://localhost:3000", clientId: "test", clientSecret: "secret", fetch: (async (address, init) => {
    if (String(address).endsWith("/token")) return Response.json({ access_token: "fixture-token", expires_in: 3600 });
    queries.push(JSON.parse(String(init?.body)).query);
    return Response.json({ data: {
      articles: { items: [{ id: "a", coverImage: cover }], total: 1, limit: 24, offset: 0, hasMore: false },
      article: { id: "a", coverImage: cover, socialImage: null },
      events: { items: [{ id: "e", coverImage: cover }], total: 1, limit: 24, offset: 0, hasMore: false },
      event: { id: "e", coverImage: null, socialImage: cover },
      imagesByIds: [{ id, url, width: 5568, height: 3712, sizes }],
    } });
  }) as typeof fetch });
  const list = await client.collectionArticles({ collectionId: "c" });
  const article = await client.article({ applicationId: "a", slug: "s" });
  const events = await client.events();
  const event = await client.event({ applicationId: "a", slug: "s" });
  const [image]: (PublicImage | null)[] = await client.images([id]);
  assert.equal(queries.length, 5);
  for (const query of queries.slice(0, 4)) assert.match(query, /coverImage\{url alt width height sizes\{width height url\}\}/, query);
  for (const query of [queries[1], queries[3]]) assert.match(query, /socialImage\{url alt width height sizes\{width height url\}\}/, query);
  assert.match(queries[4], /url sizes\{width height url\}\}/);
  // What comes back goes straight into the helpers.
  assert.equal(sizedUrl(list.items[0].coverImage!, 200), `${url}/480`);
  assert.equal(sizedSource(article!.coverImage!, "100vw").srcSet, `${url}/480 480w, ${url}/1024 1024w, ${url}/2048 2048w`);
  assert.equal(sizedUrl(events.items[0].coverImage!, 600), `${url}/2048`);
  assert.equal(sizedUrl(event!.socialImage!, 600), `${url}/2048`);
  assert.deepEqual(image!.sizes.map(size => size.width), [480, 1024, 2048]);
});
