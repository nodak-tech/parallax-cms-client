/**
 * Smaller sizes of Parallax images.
 *
 * Parallax keeps every photo at full size, which can be several megabytes,
 * and stores smaller WebP copies beside it: 480, 1024 and 2048 pixels wide,
 * whichever are narrower than the photo. An image lists its copies as
 * `sizes`, and `/media/{id}/{width}` is the address of one of them.
 *
 * These helpers pick the right address for a place on your page. They have no
 * dependencies and no client or credentials in them, so they are safe to
 * import anywhere, including browser code.
 */

/** One smaller copy of an image: its real pixel size and its address. */
export type ImageSize = { width: number; height: number; url: string };

/** Anything with an address, a width and, when the CMS returned them, its smaller sizes. */
export type SizedImage = { url: string; width: number; sizes?: readonly { width: number; url: string }[] | null };

/** The widest copy Parallax makes. A wider original is the archive copy and is not meant for a page. */
const WIDEST_COPY = 2048;

// A choice is written into `srcSet` as "address width", separated by commas,
// so only a whole width and an address with no space in it and no comma at
// either end can go there. Parallax addresses always pass. Anything else is
// left out rather than allowed to change what the list says.
function usable(size: unknown): size is { width: number; url: string } {
  if (typeof size !== "object" || size === null) return false;
  const { width, url } = size as { width?: unknown; url?: unknown };
  return Number.isInteger(width) && (width as number) > 0
    && typeof url === "string" && url !== "" && !/\s/.test(url) && !url.startsWith(",") && !url.endsWith(",");
}

// What a page chooses between: the smaller sizes, and the image itself only
// when it is no wider than the widest copy.
function candidates(image: SizedImage): { width: number; url: string }[] {
  const listed: readonly unknown[] = Array.isArray(image.sizes) ? image.sizes : [];
  const sizes = listed.filter(usable).map(({ width, url }) => ({ width, url })).sort((a, b) => a.width - b.width);
  const whole = { width: image.width, url: image.url };
  return image.width <= WIDEST_COPY && usable(whole) ? [...sizes, whole] : sizes;
}

/**
 * The address to load when a picture is drawn `width` CSS pixels wide: the
 * narrowest size that still looks sharp on a double-density screen (twice
 * `width` real pixels). Gives the image's own `url` when it has no smaller
 * sizes, so it always returns something you can show.
 *
 * ```ts
 * <img src={sizedUrl(photo, 320)} alt={photo.alt} />
 * ```
 */
export function sizedUrl(image: SizedImage, width: number): string {
  if (!(width > 0)) throw new Error("sizedUrl() needs the width the picture is shown at, in CSS pixels, such as 320.");
  const choices = candidates(image);
  return (choices.find(size => size.width >= width * 2) ?? choices.at(-1))?.url ?? image.url;
}

/**
 * `src`, `srcSet` and `sizes` for an `<img>`, so the browser picks the size
 * that fits each screen. `shown` says how wide the picture is drawn, written
 * as the HTML `sizes` attribute: for example `"(min-width: 900px) 33vw, 100vw"`
 * or `"320px"`. With nothing to choose between, only `src` is returned.
 *
 * ```tsx
 * <img {...sizedSource(photo, "(min-width: 900px) 33vw, 100vw")} alt={photo.alt} />
 * ```
 */
export function sizedSource(image: SizedImage, shown: string): { src: string; srcSet?: string; sizes?: string } {
  if (typeof shown !== "string" || !shown.trim()) throw new Error('sizedSource() needs how wide the picture is shown, as an HTML sizes value such as "(min-width: 900px) 33vw, 100vw" or "320px".');
  const choices = candidates(image);
  if (choices.length < 2) return { src: choices[0]?.url ?? image.url };
  // Browsers that do not read srcSet are old and small: give them the 480 px copy, or the nearest above it.
  const src = (choices.find(size => size.width >= 480) ?? choices[choices.length - 1]).url;
  return { src, srcSet: choices.map(size => `${size.url} ${size.width}w`).join(", "), sizes: shown };
}

const MEDIA_ADDRESS = /^((?:https?:\/\/[^/?#]+)?\/media\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:\/[1-9][0-9]{0,4})?$/i;

/**
 * Adds a width to a Parallax image address: `/media/{id}` becomes
 * `/media/{id}/{width}`. Parallax answers with the narrowest copy at least
 * that wide, or the image itself when it has none, so any width is safe to
 * ask for. Use it for the pictures in article `content`, which are written
 * as `/media/{id}`, and as the source you hand to an image optimizer.
 *
 * An address that is not a Parallax image is returned unchanged, and an
 * address that already has a width gets the new one.
 */
export function sizedMediaUrl(url: string, width: number): string {
  if (!Number.isInteger(width) || width < 1 || width > 99_999) throw new Error("sizedMediaUrl() needs a whole number of pixels from 1 to 99999, such as 1024.");
  const match = MEDIA_ADDRESS.exec(url);
  return match ? `${match[1]}/${width}` : url;
}
