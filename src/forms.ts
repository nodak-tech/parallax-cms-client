/** One answer on a form: text, or a list of texts such as the ticked checkboxes. Send numbers and true or false as text. */
export type FormFieldValue = string | string[];
/**
 * What your website noticed about the visitor. Everything is optional, and a
 * missing value is skipped. These can only make Parallax stricter: they never
 * get a submission past a limit. The README shows how to get each one.
 */
export type FormSpamSignals = {
  /** The value of a hidden field that people leave empty and bots fill in. Any text marks the submission as spam. */
  honeypot?: string | null;
  /** Milliseconds between showing the form and sending it. Under 2,000 marks the submission as spam. */
  elapsedMs?: number | null;
  /**
   * The visitor's IP address, to limit how often one visitor can submit. Parallax never stores it.
   * Take it from a header that your host sets and visitors cannot, never from the form. The README lists them.
   */
  visitorIp?: string | null;
  /** The token from a Cloudflare Turnstile widget, for a form that has Turnstile turned on. */
  turnstileToken?: string | null;
};
/** What `submitForm()` sends. */
export type FormSubmissionInput = {
  /** The visitor's answers by field name, such as `{ name: "Ada", topics: ["Tickets", "Volunteering"] }`. */
  fields: Record<string, FormFieldValue>;
  /** The full address of the page the form is on. */
  pageUrl?: string;
  /** `true` checks and stores the submission as a test. Tests are deleted after 24 hours. */
  test?: boolean;
  /** Helps Parallax recognize spam. See "Stop spam" in the README. */
  spam?: FormSpamSignals;
  /**
   * Parallax stores a submission once per key, however often it is sent within 24
   * hours. Left out, each call gets its own key, which covers the automatic retry.
   * Pass one made for each visitor's form to also catch a double click.
   */
  idempotencyKey?: string;
};
/**
 * The receipt for a stored submission. Show visitors the same success message
 * whatever `status` says: `"flagged"` means it looks like spam, and telling the
 * sender helps spammers.
 */
export type FormSubmissionResult = {
  id: string; status: "accepted" | "flagged" | "test"; formKey: string;
  /** When Parallax received it, as a UTC ISO 8601 date-time. */
  receivedAt: string;
};
/** What `formSettings()` returns. All of it may be shown to visitors. */
export type FormSettings = {
  formKey: string;
  turnstile: {
    /** Whether Parallax refuses submissions to this form without a Turnstile token. */
    enabled: boolean;
    /** The key to show the widget with. Null when Turnstile is off, or when nobody entered the site key in Parallax yet. */
    siteKey: string | null;
  };
};
type FormErrorDetails = { status: number; fix?: string; fields?: Record<string, string>; retryAfter?: number; limit?: string; cause?: string };

/**
 * Why `submitForm()` or `formSettings()` failed. Decide what to do by `code`, which never changes
 * meaning. `message` is for you and your logs, not for visitors.
 */
export class ParallaxFormError extends Error {
  /** A stable code, such as `"validation_failed"` or `"rate_limited"`. The README lists them all. */
  readonly code: string;
  /** The HTTP status, or 0 when Parallax could not be reached. */
  readonly status: number;
  /** How to fix it. Also at the end of `message`. */
  readonly fix?: string;
  /** What is wrong with each field, by the name you sent. Show both as plain text. */
  readonly fields?: Record<string, string>;
  /** Seconds to wait before trying again. */
  readonly retryAfter?: number;
  /** Which limit was reached, such as `"visitor_per_10_minutes"`. The README lists them. */
  readonly limit?: string;
  /** The key this submission was sent with. Pass it again to retry the same submission without storing it twice. */
  readonly idempotencyKey?: string;
  constructor(code: string, message: string, { status, fix, fields, retryAfter, limit, cause }: FormErrorDetails) {
    super(fix ? `${message} ${fix}` : message, cause === undefined ? undefined : { cause });
    this.name = "ParallaxFormError";
    this.code = code;
    this.status = status;
    this.fix = fix;
    this.fields = fields;
    this.retryAfter = retryAfter;
    this.limit = limit;
  }
}

/** A copy for one submission. Submissions made at the same time can share one failed token request, but never a key. */
export function forSubmission({ code, message, status, fix, fields, retryAfter, limit, cause }: ParallaxFormError, idempotencyKey: string) {
  return Object.assign(new ParallaxFormError(code, message, { status, fields, retryAfter, limit, cause: cause as string | undefined }), { fix, idempotencyKey });
}
const invalid = (field: string, problem: string) =>
  new ParallaxFormError("validation_failed", "1 value is not valid.", { status: 422, fix: `${field}: ${problem}`, fields: { [field]: problem } });
const isAnswer = (value: unknown) => typeof value === "string" || (Array.isArray(value) && Array.from(value).every(item => typeof item === "string"));

export function checkFormKey(method: string, formKey: string) {
  if (typeof formKey !== "string" || !/^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/.test(formKey)) {
    throw new ParallaxFormError("form_not_found", `${method}() needs the form's key.`, { status: 404, fix: 'A key is lowercase letters, numbers and hyphens, such as "contact". Copy it from the form in Parallax.' });
  }
}
/** Mistakes in the call itself, found before anything is sent. Parallax checks everything else. */
export function checkFormSubmission(formKey: string, input: FormSubmissionInput) {
  checkFormKey("submitForm", formKey);
  const fields: unknown = input?.fields;
  // FormData, URLSearchParams, Map and arrays all become {} or a list in JSON, so the answers would be lost.
  if (typeof fields !== "object" || fields === null || Symbol.iterator in fields) {
    throw invalid("fields", 'Pass a plain object with the form\'s answers, such as { name: "Ada" }. From FormData, read each field with formData.get("name").');
  }
  // JSON leaves out undefined and turns a File into {}, so a misspelled field would be lost while the visitor is thanked.
  const wrong = Object.entries(fields).find(([, value]) => !isAnswer(value));
  if (wrong) throw invalid(wrong[0], `Pass text or a list of texts. This is ${Array.isArray(wrong[1]) ? "a list with something else in it" : wrong[1] === null ? "null" : typeof wrong[1]}.`);
  const key: unknown = input.idempotencyKey;
  if (key !== undefined && (typeof key !== "string" || !/^[\x21-\x7e]{1,255}$/.test(key))) {
    throw invalid("Idempotency-Key", "Pass 1 to 255 visible ASCII characters without spaces as idempotencyKey, such as crypto.randomUUID(), or leave it out.");
  }
}

const record = (value: unknown) => (typeof value === "object" && value !== null ? value : {}) as Record<string, unknown>;
/** The JSON object in an answer, or an empty one when it holds something else. A connection lost halfway still throws, so it can be retried. */
export async function readRecord(response: Response) {
  const body = await response.text();
  try { return record(JSON.parse(body)); } catch { return {}; }
}
export const checkUrl = "Check that the client's url is the address of your Parallax CMS.";
const text = (value: unknown) => (typeof value === "string" && value ? value : undefined);
/** A code or the name of a limit. Websites log these, so nothing else gets through. */
const name = (value: unknown) => (typeof value === "string" && /^[a-z][a-z0-9_]{0,63}$/.test(value) ? value : undefined);
export function waitSeconds(response: Response, sent?: unknown) {
  const seconds = Number(sent ?? response.headers.get("retry-after") ?? undefined);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : undefined;
}

/** Redirects are not followed. In some runtimes one arrives without its status, as 0. */
export function redirectError({ status, type }: Response) {
  if (type !== "opaqueredirect" && (status < 300 || status > 399)) return;
  return new ParallaxFormError("unexpected_response", "The client's url answered with a redirect, so nothing was sent on.", { status: status || 302, fix: "Set the client's url to the final address of your Parallax CMS, starting with https://." });
}

/** The error in Parallax's answer. Something in between, such as a proxy, may have answered instead, without one. */
export async function formResponseError(response: Response) {
  const redirect = redirectError(response);
  if (redirect) return redirect;
  const error = record((await readRecord(response)).error);
  const code = name(error.code), message = text(error.message)?.slice(0, 500);
  if (!code || !message) {
    return new ParallaxFormError(response.status === 429 ? "rate_limited" : response.status >= 500 ? "temporarily_unavailable" : "unexpected_response",
      `Form request failed (${response.status}).`, { status: response.status, retryAfter: waitSeconds(response) });
  }
  return new ParallaxFormError(code, message, {
    status: response.status, fix: text(error.fix)?.slice(0, 2_000), retryAfter: waitSeconds(response, error.retryAfter), limit: name(error.limit),
    fields: error.fields === undefined ? undefined : Object.fromEntries(Object.entries(record(error.fields)).filter((entry): entry is [string, string] => typeof entry[1] === "string")),
  });
}

/** The receipt in a successful answer. */
export async function formReceipt(response: Response) {
  const { id, status, formKey, receivedAt } = await readRecord(response);
  if (!text(id) || !text(status)) {
    throw new ParallaxFormError("unexpected_response", "The answer was not a form receipt.", { status: response.status, fix: checkUrl });
  }
  return { id, status, formKey, receivedAt } as FormSubmissionResult;
}

/** The settings of the form that was asked for. A website puts them in its HTML, so only plain keys get through. */
export async function readSettings(response: Response, asked: string): Promise<FormSettings> {
  const { formKey, turnstile } = await readRecord(response), { enabled, siteKey = null } = record(turnstile);
  if (formKey !== asked || typeof enabled !== "boolean" || !(siteKey === null || (typeof siteKey === "string" && /^[A-Za-z0-9_-]{1,100}$/.test(siteKey)))) {
    throw new ParallaxFormError("unexpected_response", "The answer was not this form's settings.", { status: response.status, fix: checkUrl });
  }
  return { formKey: asked, turnstile: { enabled, siteKey } };
}
/** Why the settings could not be read. A CMS from before `formSettings()` has no such address. */
export async function formSettingsError(response: Response) {
  const error = await formResponseError(response);
  if (error.code !== "unexpected_response" || response.status !== 404) return error;
  return new ParallaxFormError(error.code, "Your Parallax CMS cannot tell a form's settings yet.", { status: 404, fix: `Update it to use formSettings(). ${checkUrl}` });
}

/** A refused request for a forms token. The answer is OAuth's, not the forms API's. */
export function formTokenError(status: number, retryAfter?: number) {
  const message = `Unable to obtain a forms token (${status}).`;
  if (status === 429) return new ParallaxFormError("rate_limited", message, { status, retryAfter, fix: "Create one ParallaxClient and reuse it, so its token is shared." });
  if (status >= 500) return new ParallaxFormError("temporarily_unavailable", message, { status, retryAfter });
  return new ParallaxFormError("unauthenticated", message, { status, fix: "Check application credentials. If reading content works, your Parallax CMS does not have website forms yet: update it." });
}

/**
 * No usable answer: the connection failed, or nothing came back in time. Only
 * the kind of failure is kept, such as "TypeError, ECONNREFUSED". The original
 * error can hold the raw answer, and with it what the visitor wrote or a token.
 */
export function formNetworkError(error: unknown, fix = "The submission may or may not be stored. To try again, pass this error's idempotencyKey, so it is stored once.") {
  const kinds: string[] = [];
  for (let at: unknown = error, depth = 0; typeof at === "object" && at !== null && depth < 4; at = (at as { cause?: unknown }).cause, depth++) {
    const { name, code } = at as { name?: unknown; code?: unknown };
    for (const kind of [name, code]) if (typeof kind === "string" && /^\w{1,64}$/.test(kind) && kind !== "Error" && !kinds.includes(kind)) kinds.push(kind);
  }
  return new ParallaxFormError("network_error", "Parallax could not be reached.", { status: 0, cause: kinds.join(", ") || undefined, fix });
}
