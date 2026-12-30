import { checkFormKey, checkFormSubmission, checkUrl, formNetworkError, forSubmission, formReceipt, formResponseError, formSettingsError, formTokenError, ParallaxFormError, readRecord, readSettings, redirectError, waitSeconds, type FormSettings, type FormSubmissionInput, type FormSubmissionResult } from "./forms";
import type { ImageSize } from "./images";
export { imageCaption, markdownImage, markdownImageAlt, markdownImageTitle, rehypeImageCaptions } from "./captions";
export { sizedMediaUrl, sizedSource, sizedUrl } from "./images";
export type { ImageSize, SizedImage } from "./images";
export { ParallaxFormError } from "./forms";
export type { FormFieldValue, FormSettings, FormSpamSignals, FormSubmissionInput, FormSubmissionResult } from "./forms";
/**
 * The picture on an article or event. `url`, `width` and `height` are the
 * full-size image, which can be several megabytes. `sizes` lists its smaller
 * copies, narrowest first; show one of those with `sizedSource()` or
 * `sizedUrl()`. `sizes` is empty for an image no wider than 480 pixels.
 */
export type CoverImage = { url: string; alt: string; width: number; height: number; sizes: ImageSize[] };
export type CollectionArticle = {
  id: string; applicationId: string; collectionId: string | null;
  title: string; slug: string; description: string; excerpt: string; author: string; tags: string[];
  publishedAt: string | null; createdAt: string; updatedAt: string;
  coverImage: CoverImage | null;
};
/**
 * One published article with its Markdown `content`. Pictures in `content`
 * are Markdown images whose URL is `/media/{imageId}` on the CMS, and a
 * picture's caption is the image title: `![Alt](/media/ID "Caption")`. Render
 * captions with `rehypeImageCaptions` from `@nodak-tech/parallax-cms-client`.
 */
export type Article = CollectionArticle & {
  content: string; seoTitle: string; seoDescription: string; seoTags: string[];
  socialImage: CoverImage | null;
};
export type CollectionArticlePage = {
  items: CollectionArticle[]; total: number; limit: number; offset: number; hasMore: boolean;
  page: number; totalPages: number;
};
export type EventVenue = { name: string; address: string; city: string; region: string; postalCode: string };
/** `startsAt`/`endsAt` are UTC instants; present them in `timezone`. All-day events carry dates only. */
export type CmsEvent = {
  id: string; applicationId: string;
  title: string; slug: string; description: string; excerpt: string; author: string; tags: string[];
  startsAt: string; endsAt: string | null; timezone: string; allDay: boolean; venue: EventVenue; registrationUrl: string;
  publishedAt: string | null; createdAt: string; updatedAt: string;
  coverImage: CoverImage | null;
};
/**
 * One published event with its Markdown `content` and SEO fields, as returned
 * by `event()`. Pictures and captions in `content` work as in `Article`.
 */
export type CmsEventDetail = CmsEvent & {
  content: string; seoTitle: string; seoDescription: string; seoTags: string[];
  socialImage: CoverImage | null;
};
/** A collection's stable ID and name. Pass `id` to `collectionArticles()`. */
export type Collection = { id: string; applicationId: string; name: string; slug: string };
export type EventPage = {
  items: CmsEvent[]; total: number; limit: number; offset: number; hasMore: boolean;
  page: number; totalPages: number;
};
export type PublicImage = {
  id: string; title: string; alt: string; description: string;
  /** The Editor's tags for the image, as plain text. Use `folderImages()` filters to list photos by tag. */
  tags: string[];
  /** Attribution to show with the photo; empty when not set. Render as plain text. */
  credit: string; license: string;
  /** An http or https link to the license terms, or empty. */
  licenseUrl: string;
  /** When the photo was taken, as a UTC ISO 8601 date-time, or null. */
  takenAt: string | null; location: string;
  /** The camera and lens that took the photo, as the Editor saved them; empty when not set. */
  camera: string; lens: string;
  /**
   * The photo's GPS position in degrees. North and east are positive.
   * Both are null unless the Editor ticked "Let websites read this GPS
   * position" for the image.
   */
  latitude: number | null; longitude: number | null;
  width: number; height: number; mimeType: string;
  /** When the image was uploaded to Parallax, as a UTC ISO 8601 date-time. */
  createdAt: string; updatedAt: string; url: string;
  /**
   * Smaller WebP copies of the image, narrowest first: 480, 1024 and 2048
   * pixels wide, whichever are narrower than the image. `url`, `width` and
   * `height` above are the full-size image and are not repeated here. Pick
   * one with `sizedSource()` or `sizedUrl()`.
   */
  sizes: ImageSize[];
};
/** An image folder the Editor has shared with this application. Pass `id` to `folderImages()`. */
export type SharedFolder = { id: string; name: string };
export type FolderImagePage = {
  items: PublicImage[]; total: number; limit: number; offset: number; hasMore: boolean;
  page: number; totalPages: number;
};
/** Narrows `folderImages()`. Every part is optional and the parts combine with AND. */
export type FolderImageFilter = {
  /** Up to 10 tags, as images have them. Capital letters are ignored. */
  tags?: string[];
  /** `"all"` (default): photos that have every tag. `"any"`: photos that have at least one. */
  match?: "all" | "any";
  /** A calendar year of the photo's date (`takenAt`, or `createdAt` without one) in `timeZone`. */
  year?: number;
  /** A location, as an image has it. Capital letters are ignored. */
  location?: string;
  /** IANA time zone used for `year` and for `filters.years`, such as `"America/Chicago"`. Default UTC. */
  timeZone?: string;
};
/** One choice in a filter panel: a value to filter by, and how many photos a visitor would see after choosing it. */
export type FilterChoice<T = string> = { value: T; count: number };
/**
 * What a filter panel can offer for a folder as filtered, most used first
 * (years newest first), at most 100 tags and 100 locations. Pass a `value`
 * back to `folderImages()` exactly as listed.
 */
export type FolderImageFilters = { tags: FilterChoice[]; years: FilterChoice<number>[]; locations: FilterChoice[] };
export type FolderImagesOptions = FolderImageFilter & {
  folderId?: string; folder?: string; page?: number; pageSize?: number;
  /** `true` adds `filters` to the page: the choices for a filter panel, with counts. */
  includeFilters?: boolean;
};
const imageFields = "id title alt description tags credit license licenseUrl takenAt location camera lens latitude longitude width height mimeType createdAt updatedAt url sizes{width height url}";
const coverFields = "url alt width height sizes{width height url}";

/**
 * The GraphQL `filter` for the filter parts of the options, or null when none is set.
 * A website usually fills these from its page address, which a visitor writes, so
 * every part is checked for type and size here and nothing unexpected reaches the CMS.
 */
function folderFilter(options: FolderImagesOptions) {
  const { tags, match, year, location, timeZone } = options;
  if (tags !== undefined && (!Array.isArray(tags) || tags.some(tag => typeof tag !== "string"))) throw new Error('tags must be an array of tag names, such as ["game day"]. For one tag, pass an array with one name.');
  if (tags && tags.length > 10) throw new Error(`folderImages() takes at most 10 tags, and ${tags.length} were passed.`);
  if (tags?.some(tag => !tag.trim() || tag.trim().length > 80)) throw new Error("Each tag must be 1 to 80 characters, the same as an image tag. Use values from filters.tags.");
  if (match !== undefined && match !== "all" && match !== "any") throw new Error('match must be "all" (photos with every tag) or "any" (photos with at least one).');
  if (year !== undefined && (!Number.isInteger(year) || year < 1800 || year > 2200)) throw new Error("year must be a whole year from 1800 to 2200, such as 2026. Use a value from filters.years.");
  if (location !== undefined && typeof location !== "string") throw new Error('location must be one location as text, such as "Ralph Engelstad Arena". Use a value from filters.locations.');
  if (location && location.trim().length > 300) throw new Error("location is longer than 300 characters, the longest an image location can be. Use a value from filters.locations.");
  if (timeZone !== undefined && (typeof timeZone !== "string" || timeZone.length > 100)) throw new Error('timeZone must be an IANA time zone name, such as "America/Chicago". Leave it out for UTC.');
  const filter = {
    ...(tags?.length ? { tags } : {}),
    ...(match === "any" ? { match: "ANY" } : {}),
    ...(year !== undefined ? { year } : {}),
    ...(location?.trim() ? { location } : {}),
  };
  // A time zone alone narrows nothing, but it decides which year each photo counts in for filters.years.
  if (timeZone && (Object.keys(filter).length || options.includeFilters)) return { ...filter, timeZone };
  return Object.keys(filter).length ? filter : null;
}

const localHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);
/** Every request carries the client secret or a token, so plain http is allowed only to this machine. */
function requireSecureUrl(url: string) {
  let parsed: URL;
  try { parsed = new URL(url); } catch { throw new Error("The Parallax url is missing or not a valid address. Use the full address of your CMS, such as https://your-parallax-site.example."); }
  if (parsed.protocol === "https:" || (parsed.protocol === "http:" && localHosts.has(parsed.hostname))) return;
  throw new Error("The Parallax url must start with https:// so your credentials are never sent unencrypted. http:// works only for localhost, 127.0.0.1 and [::1].");
}

/** Reading content and submitting forms need separate tokens. Neither works in place of the other. */
const tokenUses = {
  content: { scope: "content:read", path: "/api/graphql" },
  forms: { scope: "forms:submit", path: "/api/v1/forms" },
};
type TokenUse = keyof typeof tokenUses;
const FORM_TIMEOUT_MS = 10_000, FORM_RETRY_DELAY_MS = 500, FORM_REFUSAL_SECONDS = 60;
/** Parallax and the README name the five minutes: real visitors can be refused for so long after a key changes. */
const SETTINGS_KEPT_MS = 300_000, SETTINGS_TIMEOUT_MS = 3_000;
/** So that a failure, or bots with bad tokens, cannot make every page view ask Parallax. */
const SETTINGS_AGAIN_MS = 10_000;
/**
 * A visitor is waiting for the answer, so a form request gives up instead of
 * hanging. It never follows a redirect: that would send what the visitor wrote
 * on to wherever it points, even to another host or without encryption.
 */
const formRequest = (timeout = FORM_TIMEOUT_MS) => ({ signal: AbortSignal.timeout(timeout), redirect: "manual" as const });

/**
 * Server-side client. Never bundle application credentials into browser JavaScript.
 * `url` must be an https address, or http on localhost for development.
 */
export class ParallaxClient {
  private tokens: { [use in TokenUse]?: { value: string; expiresAt: number } } = {};
  private renewing: { [use in TokenUse]?: Promise<string> } = {};
  private formSettingsKept = new Map<string, { answer: Promise<FormSettings>; readAt: number; until: number }>();
  private formsRefused?: { status: number; until: number };
  constructor(private options: { url: string; clientId: string; clientSecret: string; fetch?: typeof fetch; now?: () => number }) {
    if (typeof window !== "undefined") throw new Error("ParallaxClient must run on your server.");
    requireSecureUrl(options.url);
    // A copy, so changing the caller's object later cannot swap in an unchecked address.
    this.options = { ...options, url: options.url.replace(/\/$/, "") };
  }
  private async accessToken(use: TokenUse = "content") {
    const now = this.options.now || Date.now;
    const token = this.tokens[use];
    if (token && token.expiresAt > now() + 60_000) return token.value;
    // Parallax limits token requests, and both kinds count. Asking again for every
    // visitor's post while forms are refused would stop content from being read.
    const refused = use === "forms" ? this.formsRefused : undefined;
    if (refused && refused.until > now()) throw formTokenError(refused.status, refused.status === 429 ? Math.ceil((refused.until - now()) / 1000) : undefined);
    const { scope, path } = tokenUses[use];
    return this.renewing[use] ??= (async () => {
      const response = await (this.options.fetch || fetch)(`${this.options.url}/api/auth/oauth2/token`, {
        method: "POST", cache: "no-store", headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Authorization: `Basic ${Buffer.from(`${encodeURIComponent(this.options.clientId)}:${encodeURIComponent(this.options.clientSecret)}`).toString("base64")}`,
        },
        body: new URLSearchParams({ grant_type: "client_credentials", scope, resource: `${this.options.url}${path}` }),
        ...(use === "forms" ? formRequest() : {}),
      });
      if (use === "forms" && !response.ok) {
        const redirect = redirectError(response);
        if (redirect) throw redirect;
        const { status } = response, wait = waitSeconds(response);
        if (status < 500) this.formsRefused = { status, until: now() + Math.min(status === 429 && wait ? wait : FORM_REFUSAL_SECONDS, FORM_REFUSAL_SECONDS) * 1000 };
        throw formTokenError(status, wait);
      }
      if (!response.ok) throw new Error(`Unable to obtain an access token (${response.status}). Check application credentials.`);
      const { access_token: value, expires_in: seconds } = await readRecord(response);
      if (typeof value !== "string" || !(Number(seconds) > 0)) {
        throw use === "forms" ? new ParallaxFormError("unexpected_response", "Invalid token response.", { status: response.status, fix: checkUrl }) : new Error("Invalid token response.");
      }
      this.tokens[use] = { value, expiresAt: now() + Number(seconds) * 1000 };
      return value;
    })().finally(() => { this.renewing[use] = undefined; });
  }
  /** Fresh reads use the collection's saved order; consumer caches remain caller-owned. */
  async collectionArticles(options: { collectionId: string; tag?: string; page?: number; pageSize?: number }): Promise<CollectionArticlePage> {
    const page = options.page ?? 1, limit = options.pageSize ?? 24;
    if (!Number.isSafeInteger(page) || page < 1) throw new Error("Page must be a positive integer.");
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error("Page size must be an integer from 1 to 100.");
    const offset = (page - 1) * limit;
    if (offset > 1_000_000) throw new Error("Offset exceeds the server limit of 1,000,000.");
    const { articles } = await this.query<{ articles: Omit<CollectionArticlePage, "page" | "totalPages"> }>(
      `query($collectionId:ID!,$tag:String,$limit:Int!,$offset:Int!){articles(collectionId:$collectionId,tag:$tag,limit:$limit,offset:$offset){total limit offset hasMore items{id applicationId collectionId title slug description excerpt author tags publishedAt createdAt updatedAt coverImage{${coverFields}}}}}`,
      { collectionId: options.collectionId, tag: options.tag ?? "", limit, offset },
    );
    return { ...articles, page, totalPages: Math.ceil(articles.total / articles.limit) };
  }
  /**
   * One published article by its slug within an application, or null when it
   * does not exist or is not published. `content` is Markdown; see `Article`
   * for how pictures and their captions are written.
   */
  async article(options: { applicationId: string; slug: string }): Promise<Article | null> {
    if (!options?.applicationId) throw new Error("article() needs applicationId: the application's ID from Applications in the CMS, not its client ID.");
    if (!options.slug) throw new Error("article() needs the article's slug.");
    const { article } = await this.query<{ article: Article | null }>(
      `query($applicationId:ID!,$slug:String!){article(applicationId:$applicationId,slug:$slug){id applicationId collectionId title slug description excerpt author tags content seoTitle seoDescription seoTags publishedAt createdAt updatedAt coverImage{${coverFields}} socialImage{${coverFields}}}}`,
      { applicationId: options.applicationId, slug: options.slug },
    );
    return article;
  }
  /**
   * Published events ordered by event time, not publication time. `upcoming`
   * (soonest first) includes events still under way; `past` and `all` list the
   * latest first. Pass `direction` to override that order.
   */
  async events(options: { applicationId?: string; when?: "upcoming" | "past" | "all"; direction?: "asc" | "desc"; tag?: string; page?: number; pageSize?: number } = {}): Promise<EventPage> {
    const page = options.page ?? 1, limit = options.pageSize ?? 24;
    if (!Number.isSafeInteger(page) || page < 1) throw new Error("Page must be a positive integer.");
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error("Page size must be an integer from 1 to 100.");
    const offset = (page - 1) * limit;
    if (offset > 1_000_000) throw new Error("Offset exceeds the server limit of 1,000,000.");
    const { events } = await this.query<{ events: Omit<EventPage, "page" | "totalPages"> }>(
      `query($applicationId:ID,$when:EventWindow,$direction:SortDirection,$tag:String,$limit:Int!,$offset:Int!){events(applicationId:$applicationId,when:$when,direction:$direction,tag:$tag,limit:$limit,offset:$offset){total limit offset hasMore items{id applicationId title slug description excerpt author tags startsAt endsAt timezone allDay registrationUrl venue{name address city region postalCode} publishedAt createdAt updatedAt coverImage{${coverFields}}}}}`,
      { applicationId: options.applicationId ?? null, when: (options.when ?? "all").toUpperCase(), direction: options.direction?.toUpperCase() ?? null, tag: options.tag ?? "", limit, offset },
    );
    return { ...events, page, totalPages: Math.ceil(events.total / events.limit) };
  }
  /**
   * One published event by its slug within an application, or null when it
   * does not exist or is not published. `content` is Markdown, as in `article()`.
   */
  async event(options: { applicationId: string; slug: string }): Promise<CmsEventDetail | null> {
    if (!options?.applicationId) throw new Error("event() needs applicationId: the application's ID from Applications in the CMS, not its client ID.");
    if (!options.slug) throw new Error("event() needs the event's slug.");
    const { event } = await this.query<{ event: CmsEventDetail | null }>(
      `query($applicationId:ID!,$slug:String!){event(applicationId:$applicationId,slug:$slug){id applicationId title slug description excerpt author tags content seoTitle seoDescription seoTags startsAt endsAt timezone allDay registrationUrl venue{name address city region postalCode} publishedAt createdAt updatedAt coverImage{${coverFields}} socialImage{${coverFields}}}}`,
      { applicationId: options.applicationId, slug: options.slug },
    );
    return event;
  }
  /**
   * A collection by its slug within an application, or null when there is
   * none. Use the returned `id` with `collectionArticles()`, so your site can
   * keep a readable slug in its config instead of an ID.
   */
  async collection(options: { applicationId: string; slug: string }): Promise<Collection | null> {
    if (!options?.applicationId) throw new Error("collection() needs applicationId: the application's ID from Applications in the CMS, not its client ID.");
    if (!options.slug) throw new Error("collection() needs the collection's slug.");
    const { collection } = await this.query<{ collection: Collection | null }>(
      `query($applicationId:ID!,$slug:String!){collection(applicationId:$applicationId,slug:$slug){id applicationId name slug}}`,
      { applicationId: options.applicationId, slug: options.slug },
    );
    return collection;
  }
  /**
   * Metadata for up to 100 images by id, in request order. Each entry is null
   * unless the image is a public image of this credential's content owner, so
   * private, trashed, other owners' and unknown ids are indistinguishable.
   */
  async images(ids: string[]): Promise<(PublicImage | null)[]> {
    if (!Array.isArray(ids) || ids.length > 100) throw new Error("Request at most 100 images at a time.");
    if (!ids.length) return [];
    const { imagesByIds } = await this.query<{ imagesByIds: (PublicImage | null)[] }>(
      `query($ids:[ID!]!){imagesByIds(ids:$ids){${imageFields}}}`,
      { ids },
    );
    return imagesByIds;
  }
  /**
   * The image folders the Editor has shared with this application, by name.
   * In the CMS, an Editor shares a folder from Media: open the folder and
   * choose "Share with websites".
   */
  async sharedFolders(): Promise<SharedFolder[]> {
    const { sharedImageFolders } = await this.query<{ sharedImageFolders: SharedFolder[] }>(`{sharedImageFolders{id name}}`);
    return sharedImageFolders;
  }
  /**
   * The public images in a folder shared with this application, newest first
   * by `takenAt` (images without one sort by `createdAt`). Pass the folder's
   * `folderId`, or its `folder` name (matched ignoring case, one extra
   * request). Private and trashed images never appear. A `folderId` that is
   * not shared with this application gives an empty page.
   *
   * Narrow the list with `tags`, `match`, `year`, `location` and `timeZone`.
   * Pass `includeFilters: true` to also get `filters`: the tags, years and
   * locations a filter panel can offer, each with the number of photos a
   * visitor would see after choosing it. Paging follows the filter.
   */
  async folderImages(options: FolderImagesOptions & { includeFilters: true }): Promise<FolderImagePage & { filters: FolderImageFilters }>;
  async folderImages(options: FolderImagesOptions): Promise<FolderImagePage>;
  async folderImages(options: FolderImagesOptions): Promise<FolderImagePage & { filters?: FolderImageFilters }> {
    if (!options?.folderId && !options?.folder) throw new Error("folderImages() needs folderId, or the folder's name as folder. sharedFolders() lists the folders shared with this application.");
    const page = options.page ?? 1, limit = options.pageSize ?? 24;
    if (!Number.isSafeInteger(page) || page < 1) throw new Error("Page must be a positive integer.");
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error("Page size must be an integer from 1 to 100.");
    const offset = (page - 1) * limit;
    if (offset > 1_000_000) throw new Error("Offset exceeds the server limit of 1,000,000.");
    const filter = folderFilter(options);
    let folderId = options.folderId;
    if (!folderId) {
      const name = options.folder!.trim().toLowerCase();
      const found = (await this.sharedFolders()).find(folder => folder.name.toLowerCase() === name);
      if (!found) throw new Error(`No folder named "${options.folder}" is shared with this application. In the CMS, open the folder in Media and choose "Share with websites", or check the name.`);
      folderId = found.id;
    }
    // The filter argument and the filters field are named only when used, so a
    // plain listing keeps working against a CMS from before they existed.
    const choices = options.includeFilters ? " filters{tags{value count} years{value count} locations{value count}}" : "";
    const { folderImages } = await this.query<{ folderImages: Omit<FolderImagePage, "page" | "totalPages"> & { filters?: FolderImageFilters } }>(
      `query($folderId:ID!,$limit:Int!,$offset:Int!${filter ? ",$filter:FolderImageFilter" : ""}){folderImages(folderId:$folderId,limit:$limit,offset:$offset${filter ? ",filter:$filter" : ""}){total limit offset hasMore items{${imageFields}}${choices}}}`,
      { folderId, limit, offset, ...(filter ? { filter } : {}) },
    );
    return { ...folderImages, page, totalPages: Math.ceil(folderImages.total / folderImages.limit) };
  }
  /**
   * Sends one filled-in form to Parallax, from your website's server. `formKey`
   * is the form's key in Parallax, such as `"contact"`. Resolves once the
   * submission is stored, and throws a `ParallaxFormError` when it is not.
   *
   * After a network error, a 5xx answer or an expired token it tries once more
   * with the same idempotency key, so one call never stores a submission twice.
   */
  async submitForm(formKey: string, input: FormSubmissionInput): Promise<FormSubmissionResult> {
    checkFormSubmission(formKey, input);
    const { fields, pageUrl, test, spam, idempotencyKey = crypto.randomUUID() } = input;
    // Written once: Parallax recognizes a repeated request by its key and what it says.
    const body = JSON.stringify({ fields, pageUrl, test, spam });
    for (let attempt = 0; ; attempt++) {
      let expired = false;
      try {
        const token = await this.accessToken("forms");
        const response = await (this.options.fetch || fetch)(`${this.options.url}/api/v1/forms/${formKey}/submissions`, {
          method: "POST", cache: "no-store", body, ...formRequest(),
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, "Idempotency-Key": idempotencyKey },
        });
        if (response.ok) return await formReceipt(response);
        expired = response.status === 401;
        // Another submission may already have renewed it.
        if (expired && this.tokens.forms?.value === token) this.tokens.forms = undefined;
        const refused = await formResponseError(response);
        // Perhaps the Turnstile keys changed. The next formSettings() asks again, so the visitor's next try can work.
        const kept = refused.code === "captcha_failed" && this.formSettingsKept.get(formKey);
        if (kept) kept.until = Math.min(kept.until, kept.readAt + SETTINGS_AGAIN_MS);
        throw refused;
      } catch (cause) {
        const error = cause instanceof ParallaxFormError ? cause : formNetworkError(cause);
        if (attempt > 0 || !(expired || error.status === 0 || error.status >= 500)) throw forSubmission(error, idempotencyKey);
        if (!expired) await new Promise(resolve => setTimeout(resolve, FORM_RETRY_DELAY_MS));
      }
    }
  }
  /**
   * What your page needs to show one of your application's forms: whether
   * Turnstile is on, and the site key for its widget. Call it each time the
   * page is rendered: the answer is kept for 5 minutes, so few calls ask
   * Parallax. It throws a `ParallaxFormError` after 3 seconds without an
   * answer. Then show your page anyway, and say that the form cannot be sent
   * right now.
   */
  async formSettings(formKey: string): Promise<FormSettings> {
    checkFormKey("formSettings", formKey);
    const now = this.options.now || Date.now;
    let kept = this.formSettingsKept.get(formKey);
    if (!kept || kept.until <= now()) {
      const read = { answer: this.readFormSettings(formKey), readAt: now(), until: now() + SETTINGS_KEPT_MS };
      read.answer.catch(() => { read.until = now() + SETTINGS_AGAIN_MS; });
      // A website has a few forms. More means that the key comes from a visitor.
      if (this.formSettingsKept.size >= 100) this.formSettingsKept.clear();
      this.formSettingsKept.set(formKey, kept = read);
    }
    const settings = await kept.answer;
    return { ...settings, turnstile: { ...settings.turnstile } };
  }
  private async readFormSettings(formKey: string) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Around everything, because the token may have to be renewed first, and submissions share that request.
    const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new DOMException("", "TimeoutError")), SETTINGS_TIMEOUT_MS); });
    try {
      return await Promise.race([late, this.requestFormSettings(formKey)]);
    } catch (error) {
      throw error instanceof ParallaxFormError ? error : formNetworkError(error, "Show your page anyway, and say that the form cannot be sent right now.");
    } finally { clearTimeout(timer); }
  }
  private async requestFormSettings(formKey: string) {
    for (let attempt = 0; ; attempt++) {
      const token = await this.accessToken("forms");
      const response = await (this.options.fetch || fetch)(`${this.options.url}/api/v1/forms/${formKey}`, {
        cache: "no-store", ...formRequest(SETTINGS_TIMEOUT_MS), headers: { Authorization: `Bearer ${token}` },
      });
      if (response.ok) return readSettings(response, formKey);
      if (response.status === 401 && this.tokens.forms?.value === token) this.tokens.forms = undefined;
      if (response.status !== 401 || attempt > 0) throw await formSettingsError(response);
    }
  }
  async query<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
    for (let attempt = 0; attempt < 2; attempt++) {
      const token = await this.accessToken();
      const response = await (this.options.fetch || fetch)(`${this.options.url}/api/graphql`, {
        method: "POST", cache: "no-store", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ query, variables }),
      });
      const body = await response.json();
      if (attempt === 0 && (response.status === 401 || body.errors?.some((e: { extensions?: {code?: string} }) => e.extensions?.code === "UNAUTHENTICATED"))) { this.tokens.content = undefined; continue; }
      if (body.errors?.length) throw new Error(body.errors.map((e: {message: string}) => e.message).join("; "));
      if (!response.ok) throw new Error(`Content request failed (${response.status}).`);
      return body.data as T;
    }
    throw new Error("Authentication failed.");
  }
}
