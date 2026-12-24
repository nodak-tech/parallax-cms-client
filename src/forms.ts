/** One answer on a form: text, or a list of texts such as the ticked checkboxes. Send numbers and true or false as text. */
export type FormFieldValue = string | string[];
/** What `submitForm()` sends. */
export type FormSubmissionInput = {
  /** The visitor's answers by field name, such as `{ name: "Ada", topics: ["Tickets", "Volunteering"] }`. */
  fields: Record<string, FormFieldValue>;
  /** The full address of the page the form is on. */
  pageUrl?: string;
  /** `true` checks and stores the submission as a test. Tests are deleted after 24 hours. */
  test?: boolean;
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
type FormErrorDetails = { status: number; fix?: string; fields?: Record<string, string>; retryAfter?: number; cause?: unknown };

/**
 * Why `submitForm()` failed. Decide what to do by `code`, which never changes
 * meaning. `message` is for you and your logs, not for visitors.
 */
export class ParallaxFormError extends Error {
  /** A stable code, such as `"validation_failed"` or `"rate_limited"`. The README lists them all. */
  readonly code: string;
  /** The HTTP status, or 0 when Parallax could not be reached. */
  readonly status: number;
  /** How to fix it. Also at the end of `message`. */
  readonly fix?: string;
  /** What is wrong with each field, by field name. Never contains what the visitor wrote. */
  readonly fields?: Record<string, string>;
  /** Seconds to wait before trying again. */
  readonly retryAfter?: number;
  constructor(code: string, message: string, { status, fix, fields, retryAfter, cause }: FormErrorDetails) {
    super(fix ? `${message} ${fix}` : message, cause === undefined ? undefined : { cause });
    this.name = "ParallaxFormError";
    this.code = code;
    this.status = status;
    this.fix = fix;
    this.fields = fields;
    this.retryAfter = retryAfter;
  }
}

const invalid = (field: string, problem: string) =>
  new ParallaxFormError("validation_failed", "1 value is not valid.", { status: 422, fix: `${field}: ${problem}`, fields: { [field]: problem } });

/** Mistakes in the call itself, found before anything is sent. Parallax checks everything else. */
export function checkFormSubmission(formKey: string, input: FormSubmissionInput) {
  if (typeof formKey !== "string" || !/^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/.test(formKey)) {
    throw new ParallaxFormError("form_not_found", "submitForm() needs the form's key.", { status: 404, fix: 'A key is lowercase letters, numbers and hyphens, such as "contact". Copy it from the form in Parallax.' });
  }
  const fields: unknown = input?.fields;
  // FormData, URLSearchParams, Map and arrays all become {} or a list in JSON, so the answers would be lost.
  if (typeof fields !== "object" || fields === null || Symbol.iterator in fields) {
    throw invalid("fields", 'Pass a plain object with the form\'s answers, such as { name: "Ada" }. From FormData, read each field with formData.get("name").');
  }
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
function waitSeconds(response: Response, sent?: unknown) {
  const seconds = Number(sent ?? response.headers.get("retry-after") ?? undefined);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : undefined;
}

/** Redirects are not followed. In some runtimes one arrives without its status, as 0. */
function redirectError({ status, type }: Response) {
  if (type !== "opaqueredirect" && (status < 300 || status > 399)) return;
  return new ParallaxFormError("unexpected_response", "The client's url answered with a redirect, so the form was not sent on.", { status: status || 302, fix: "Set the client's url to the final address of your Parallax CMS, starting with https://." });
}

/** The error in Parallax's answer. Something in between, such as a proxy, may have answered instead, without one. */
export async function formResponseError(response: Response) {
  const redirect = redirectError(response);
  if (redirect) return redirect;
  const error = record((await readRecord(response)).error);
  const code = text(error.code), message = text(error.message);
  if (!code || !message) {
    return new ParallaxFormError(response.status === 429 ? "rate_limited" : response.status >= 500 ? "temporarily_unavailable" : "unexpected_response",
      `Form request failed (${response.status}).`, { status: response.status, retryAfter: waitSeconds(response) });
  }
  return new ParallaxFormError(code, message, {
    status: response.status, fix: text(error.fix), retryAfter: waitSeconds(response, error.retryAfter),
    fields: error.fields === undefined ? undefined : record(error.fields) as Record<string, string>,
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

/** A refused request for a forms token. The answer is OAuth's, not the forms API's. */
export function formTokenError(response: Response) {
  const redirect = redirectError(response);
  if (redirect) return redirect;
  const { status } = response, message = `Unable to obtain a forms token (${status}).`;
  if (status === 429) return new ParallaxFormError("rate_limited", message, { status, retryAfter: waitSeconds(response), fix: "Create one ParallaxClient and reuse it, so its token is shared." });
  if (status >= 500) return new ParallaxFormError("temporarily_unavailable", message, { status, retryAfter: waitSeconds(response) });
  return new ParallaxFormError("unauthenticated", message, { status, fix: "Check application credentials. If reading content works, your Parallax CMS does not have website forms yet: update it." });
}

/** No usable answer: the connection failed, or nothing came back in time. */
export function formNetworkError(cause: unknown) {
  return new ParallaxFormError("network_error", "Parallax could not be reached.", { status: 0, cause, fix: "The submission may or may not be stored. Try again with the same idempotencyKey, so it is stored once." });
}
