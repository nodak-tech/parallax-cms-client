/**
 * Picture captions in Parallax article and event `content`.
 *
 * A caption is the Markdown image title: `![Alt text](/media/IMAGE_ID "Caption")`.
 * Every Markdown renderer keeps the title, but most show it only as a hover
 * tooltip. `rehypeImageCaptions` turns an image that stands alone in its
 * paragraph (optionally inside a link) into `<figure>` with a visible
 * `<figcaption>`. Images inside running text keep their title as a tooltip.
 *
 * It has no dependencies and works with any rehype-based renderer, such as
 * react-markdown (`rehypePlugins: [rehypeImageCaptions]`) or unified.
 * The caption is added as a text node, so it is escaped like any other text.
 */

type HastText = { type: "text"; value: string };
type HastElement = { type: "element"; tagName: string; properties?: Record<string, unknown>; children: HastNode[] };
type HastNode = HastText | HastElement | { type: string; children?: HastNode[] };
type HastParent = { children?: HastNode[] };

const isElement = (node: HastNode | undefined, tagName?: string): node is HastElement =>
  node?.type === "element" && (!tagName || (node as HastElement).tagName === tagName);
const isBlank = (node: HastNode) => node.type === "text" && !(node as HastText).value.trim();

/** The caption carried by a Markdown image title, trimmed; empty when there is none. */
export function imageCaption(title: unknown) {
  return typeof title === "string" ? title.replace(/\s+/g, " ").trim() : "";
}

/**
 * Escape a caption for the title of a Markdown image. Line breaks become
 * spaces (a title cannot span paragraphs) and `"` and `\` are escaped.
 */
export function markdownImageTitle(caption: string) {
  const text = imageCaption(caption);
  return text ? ` "${text.replace(/[\\"]/g, "\\$&")}"` : "";
}

/** Escape alt text for the brackets of a Markdown image. */
export function markdownImageAlt(alt: string) {
  return alt.replace(/\s+/g, " ").trim().replace(/[[\]\\]/g, "\\$&");
}

/** Markdown for a Parallax image with optional alt text and caption. */
export function markdownImage(options: { url: string; alt?: string; caption?: string }) {
  return `![${markdownImageAlt(options.alt ?? "")}](${options.url}${markdownImageTitle(options.caption ?? "")})`;
}

function figure(paragraph: HastElement): HastElement | null {
  const content = paragraph.children.filter(child => !isBlank(child));
  if (content.length !== 1) return null;
  const [only] = content;
  const link = isElement(only, "a") ? only : null;
  if (link && link.children.filter(child => !isBlank(child)).length !== 1) return null;
  const image = link ? link.children.find(child => !isBlank(child)) : only;
  if (!isElement(image, "img")) return null;
  const caption = imageCaption(image.properties?.title);
  if (!caption) return null;
  const { title: _title, ...properties } = image.properties ?? {};
  void _title;
  image.properties = properties;
  return {
    type: "element", tagName: "figure", properties: {},
    children: [only, { type: "element", tagName: "figcaption", properties: {}, children: [{ type: "text", value: caption }] }],
  };
}

function visit(parent: HastParent) {
  const children = parent.children;
  if (!children) return;
  for (let index = 0; index < children.length; index++) {
    const child = children[index];
    if (isElement(child, "p")) {
      const replacement = figure(child);
      if (replacement) { children[index] = replacement; continue; }
    }
    if ("children" in child) visit(child as HastParent);
  }
}

/** Rehype plugin: render captioned, stand-alone images as `<figure>` with `<figcaption>`. */
export function rehypeImageCaptions() {
  return (tree: HastParent) => { visit(tree); };
}
