import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { unified } from "unified";
import remarkParse from "remark-parse";
import { visit } from "unist-util-visit";
import { ParallaxClient, markdownImage, rehypeImageCaptions } from "@nodak-tech/parallax-cms-client";

const id = "0f8c5e1a-2b7d-4c1e-9a3f-5d6e7f809a1b";
const render = (markdown: string) => renderToStaticMarkup(createElement(ReactMarkdown, { remarkPlugins: [remarkGfm], rehypePlugins: [rehypeImageCaptions], skipHtml: true, children: markdown })).replace(/<link rel="preload"[^>]*\/>/g, "");
function parsedImage(markdown: string) {
  let found: { url: string; alt?: string | null; title?: string | null } | undefined;
  visit(unified().use(remarkParse).use(remarkGfm).parse(markdown), "image", node => { found = node; });
  return found;
}

test("markdownImage round-trips awkward alt text and captions through a Markdown parser", () => {
  for (const [alt, caption] of [
    ["Team [A] \\ B", 'Coach said "go" \\ then (left)'],
    ["Line\nbreak", "First line\n\nsecond paragraph"],
    ["", "Only a caption"],
  ]) {
    const markdown = markdownImage({ url: `/media/${id}`, alt, caption });
    const image = parsedImage(markdown);
    assert.equal(image?.url, `/media/${id}`, markdown);
    assert.equal(image?.alt ?? "", alt.replace(/\s+/g, " ").trim(), markdown);
    assert.equal(image?.title, caption.replace(/\s+/g, " ").trim(), markdown);
  }
  assert.equal(markdownImage({ url: `/media/${id}`, alt: "No caption", caption: "  " }), `![No caption](/media/${id})`);
});

test("rehypeImageCaptions makes stand-alone titled images figures and leaves the rest alone", () => {
  assert.equal(render(`![Alt](/media/${id} "A <i>caption</i>")`), `<figure><img src="/media/${id}" alt="Alt"/><figcaption>A &lt;i&gt;caption&lt;/i&gt;</figcaption></figure>`);
  assert.equal(render(`[![Alt](/media/${id} "Linked")](https://example.com)`), `<figure><a href="https://example.com"><img src="/media/${id}" alt="Alt"/></a><figcaption>Linked</figcaption></figure>`);
  assert.equal(render(`![Alt](/media/${id})`), `<p><img src="/media/${id}" alt="Alt"/></p>`);
  assert.equal(render(`Text ![Alt](/media/${id} "Tip")`), `<p>Text <img src="/media/${id}" alt="Alt" title="Tip"/></p>`);
  assert.equal(render(`> ![Alt](/media/${id} "Quoted")`), `<blockquote>\n<figure><img src="/media/${id}" alt="Alt"/><figcaption>Quoted</figcaption></figure>\n</blockquote>`);
  assert.equal(render(`![A](/media/${id} "One")\n![B](/media/${id} "Two")`).includes("<figure>"), false, "two images in one paragraph stay inline");
});

test("client article() reads one article by application and slug with its content", async () => {
  const requests: { query: string; variables: Record<string, unknown> }[] = [];
  const mock = async (url: string | URL | Request, init?: RequestInit) => {
    if (String(url).endsWith("/token")) return Response.json({ access_token: "fixture-token", expires_in: 3600 });
    requests.push(JSON.parse(String(init?.body)));
    return Response.json({ data: { article: { title: "Story", content: `![A](/media/${id} "Cap")` } } });
  };
  const client = new ParallaxClient({ url: "http://localhost:3000", clientId: "test", clientSecret: "secret", fetch: mock as typeof fetch });
  const article = await client.article({ applicationId: "app-1", slug: "story" });
  assert.equal(article?.content, `![A](/media/${id} "Cap")`);
  assert.deepEqual(requests[0].variables, { applicationId: "app-1", slug: "story" });
  assert.match(requests[0].query, /article\(applicationId:\$applicationId,slug:\$slug\)\{[^}]*content/);
  await assert.rejects(client.article({ applicationId: "", slug: "story" }), /needs applicationId/);
  await assert.rejects(client.article({ applicationId: "app-1", slug: "" }), /needs the article's slug/);
  assert.equal(requests.length, 1);
});
