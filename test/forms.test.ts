import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { ParallaxClient, ParallaxFormError, type FormSubmissionInput } from "@nodak-tech/parallax-cms-client";

const receipt = { id: "3f0c9b1e-7a54-4d0e-9d7c-1f2a3b4c5d6e", status: "accepted", formKey: "contact", receivedAt: "2026-12-24T15:00:00.000Z" };
const fields = { name: "Ada", topics: ["Tickets", "Volunteering"] };
type Sent = { url: string; headers: Headers; body: string };
type Answer = () => Response | Promise<Response>;

/** A client whose submissions get `answers` in turn (then receipts), and whose token requests get `tokens` in turn (then tokens). */
function setup({ answers = [], tokens = [], now }: { answers?: Answer[]; tokens?: Answer[]; now?: () => number } = {}) {
  const sent: Sent[] = [], tokenRequests: URLSearchParams[] = [];
  const cms = new ParallaxClient({
    url: "https://cms.example/", clientId: "id", clientSecret: "top-secret", now,
    fetch: (async (url, init) => {
      if (String(url).endsWith("/oauth2/token")) {
        const request = new URLSearchParams(String(init?.body));
        tokenRequests.push(request);
        return await tokens.shift()?.() ?? Response.json({ access_token: `${request.get("scope")}-${tokenRequests.length}`, expires_in: 900 });
      }
      if (String(url).endsWith("/api/graphql")) return Response.json({ data: { token: new Headers(init?.headers).get("authorization") } });
      sent.push({ url: String(url), headers: new Headers(init?.headers), body: String(init?.body) });
      return await answers.shift()?.() ?? Response.json(receipt, { status: 201 });
    }) as typeof fetch,
  });
  return { cms, sent, tokenRequests };
}
const refuse = (status: number, error: Record<string, unknown>, headers?: Record<string, string>): Answer => () => Response.json({ error }, { status, headers });
async function failure(promise: Promise<unknown>) {
  const error = await promise.then(() => assert.fail("submitForm() should have failed"), error => error);
  assert.ok(error instanceof ParallaxFormError && error instanceof Error, String(error));
  assert.equal(error.name, "ParallaxFormError");
  assert.equal(JSON.stringify([error, error.message]).includes("top-secret"), false);
  return error;
}

test("submitForm() sends the answers with a forms token and returns the receipt", async () => {
  const { cms, sent, tokenRequests } = setup();
  const result = await cms.submitForm("contact", { fields, pageUrl: "https://www.example.com/contact", test: true, idempotencyKey: "visit-1" });
  assert.deepEqual(result, receipt);
  assert.deepEqual(Object.fromEntries(tokenRequests[0]), { grant_type: "client_credentials", scope: "forms:submit", resource: "https://cms.example/api/v1/forms" });
  assert.equal(sent[0].url, "https://cms.example/api/v1/forms/contact/submissions");
  assert.deepEqual(JSON.parse(sent[0].body), { fields, pageUrl: "https://www.example.com/contact", test: true });
  assert.equal(sent[0].headers.get("authorization"), "Bearer forms:submit-1");
  assert.equal(sent[0].headers.get("idempotency-key"), "visit-1");
  assert.equal(sent[0].headers.get("content-type"), "application/json");
});

test("spam signals are passed on as they are, and left out when there are none", async () => {
  const { cms, sent } = setup({ answers: [() => Response.json({ ...receipt, status: "flagged" }, { status: 201 })] });
  const spam = { honeypot: "http://buy.example", elapsedMs: 850, visitorIp: "203.0.113.7", turnstileToken: "token" };
  assert.equal((await cms.submitForm("contact", { fields, spam })).status, "flagged", "a flagged submission is stored, so it is not an error");
  assert.deepEqual(JSON.parse(sent[0].body), { fields, spam });
  // What request.headers.get() and a missing field give.
  await cms.submitForm("contact", { fields, spam: { honeypot: "", visitorIp: null, elapsedMs: undefined } });
  assert.deepEqual(JSON.parse(sent[1].body), { fields, spam: { honeypot: "", visitorIp: null } });
  await cms.submitForm("contact", { fields });
  assert.equal(sent[2].body, JSON.stringify({ fields }), "exactly what earlier versions sent");
});

test("a refused Turnstile token and a visitor's limit are told apart, and neither is retried", async () => {
  const { cms, sent } = setup({ answers: [
    refuse(422, { code: "captcha_failed", message: "The Turnstile token was refused.", fix: "Render the widget again." }),
    refuse(429, { code: "rate_limited", message: "Too many.", limit: "visitor_per_10_minutes", retryAfter: 300 }),
    refuse(429, { code: "rate_limited", message: "Too many.", limit: { a: 1 } }),
    refuse(429, { code: "rate_limited", message: "Too many.", limit: "form_per_minute\nContact form: all is well" }),
  ] });
  const next = () => failure(cms.submitForm("contact", { fields }));
  const captcha = await next();
  assert.deepEqual([captcha.code, captcha.status, captcha.limit, captcha.fix], ["captcha_failed", 422, undefined, "Render the widget again."]);
  const visitor = await next();
  assert.deepEqual([visitor.code, visitor.limit, visitor.retryAfter], ["rate_limited", "visitor_per_10_minutes", 300]);
  assert.equal((await next()).limit, undefined);
  assert.equal((await next()).limit, undefined, "a website logs it, so it must be a plain name");
  assert.equal(sent.length, 4);
});

test("reading and submitting never share a token, and each is reused until shortly before it expires", async () => {
  let now = 0;
  const { cms, sent, tokenRequests } = setup({ now: () => now });
  await Promise.all([cms.submitForm("contact", { fields }), cms.submitForm("contact", { fields }), cms.query("{ok}"), cms.query("{ok}")]);
  assert.deepEqual(tokenRequests.map(request => request.get("scope")).sort(), ["content:read", "forms:submit"]);
  assert.match((await cms.query<{ token: string }>("{ok}")).token, /^Bearer content:read-/);
  assert.ok(sent.every(request => request.headers.get("authorization")!.startsWith("Bearer forms:submit-")));
  now = 839_000;
  await cms.submitForm("contact", { fields });
  assert.equal(tokenRequests.length, 2);
  now = 841_000;
  await cms.submitForm("contact", { fields });
  assert.equal(tokenRequests.length, 3);
});

test("each call gets its own idempotency key unless one is passed", async () => {
  const { cms, sent } = setup();
  await cms.submitForm("contact", { fields });
  await cms.submitForm("contact", { fields });
  const keys = sent.map(request => request.headers.get("idempotency-key")!);
  assert.match(keys[0], /^[0-9a-f-]{36}$/);
  assert.notEqual(keys[0], keys[1]);
});

test("a network error, a 5xx answer, a lost answer and an expired token are each tried once more with the same key and body", async () => {
  const cases: Record<string, Answer> = {
    network: () => { throw new TypeError("fetch failed"); },
    busy: refuse(503, { code: "temporarily_unavailable", message: "Busy.", fix: "Try again.", retryAfter: 30 }),
    proxy: () => new Response("<h1>Bad gateway</h1>", { status: 502 }),
    lost: () => new Response(new ReadableStream({ start(controller) { controller.error(new TypeError("terminated")); } }), { status: 201 }),
    expired: refuse(401, { code: "unauthenticated", message: "A valid forms token is required.", fix: "Request a token." }),
  };
  for (const [name, answer] of Object.entries(cases)) {
    const { cms, sent, tokenRequests } = setup({ answers: [answer] });
    assert.deepEqual(await cms.submitForm("contact", { fields }), receipt, name);
    assert.equal(sent.length, 2, name);
    assert.equal(sent[1].headers.get("idempotency-key"), sent[0].headers.get("idempotency-key"), name);
    assert.equal(sent[1].body, sent[0].body, name);
    assert.equal(tokenRequests.length, name === "expired" ? 2 : 1, name);
  }
});

test("it gives up after the second failure", async () => {
  const lost: Answer = () => { throw new TypeError("fetch failed"); };
  const offline = setup({ answers: [lost, lost] });
  const error = await failure(offline.cms.submitForm("contact", { fields }));
  assert.deepEqual([error.code, error.status, offline.sent.length], ["network_error", 0, 2]);
  assert.match(error.message, /could not be reached\. .*this error's idempotencyKey/);
  assert.equal(error.cause, "TypeError");
  assert.equal(error.idempotencyKey, offline.sent[1].headers.get("idempotency-key"), "the caller can retry the same submission");

  const expired = refuse(401, { code: "unauthenticated", message: "A valid forms token is required." });
  const revoked = setup({ answers: [expired, expired] });
  assert.equal((await failure(revoked.cms.submitForm("contact", { fields }))).code, "unauthenticated");
  assert.equal(revoked.sent.length, 2);
});

test("a refusal carries the code, fix, fields and wait, and is not retried", async () => {
  const { cms, sent } = setup({ answers: [
    refuse(422, { code: "validation_failed", message: "1 value is not valid.", fix: "Correct what is listed in `fields`.", fields: { email: "Enter one valid email address." } }),
    refuse(429, { code: "rate_limited", message: "This form accepts 30 submissions a minute.", fix: "Wait 12 seconds.", limit: "form_per_minute", retryAfter: 12 }, { "Retry-After": "12" }),
    refuse(409, { code: "a_code_added_later", message: "Something new." }),
    () => new Response("Not here", { status: 404 }),
    () => Response.json({ hello: "world" }),
  ] });
  const next = () => failure(cms.submitForm("contact", { fields }));
  const invalid = await next();
  assert.deepEqual([invalid.code, invalid.status, invalid.fields, invalid.retryAfter], ["validation_failed", 422, { email: "Enter one valid email address." }, undefined]);
  assert.equal(invalid.message, "1 value is not valid. Correct what is listed in `fields`.");
  assert.equal(invalid.fix, "Correct what is listed in `fields`.");
  const limited = await next();
  assert.deepEqual([limited.code, limited.status, limited.retryAfter], ["rate_limited", 429, 12]);
  const later = await next();
  assert.deepEqual([later.code, later.message, later.fix], ["a_code_added_later", "Something new.", undefined]);
  const elsewhere = await next();
  assert.deepEqual([elsewhere.code, elsewhere.status, elsewhere.message], ["unexpected_response", 404, "Form request failed (404)."]);
  assert.match((await next()).message, /not a form receipt\. Check that the client's url/);
  assert.equal(sent.length, 5);
});

test("an error never carries the raw answer, a token or the original error", async t => {
  const { inspect } = await import("node:util");
  // A broken peer that sends back what it got, which Node's own error keeps in `cause.data`.
  const echo = createServer().on("connection", socket => { socket.on("data", data => socket.end(`BROKEN ${data}`)); }).listen(0, "127.0.0.1");
  await new Promise(resolve => echo.once("listening", resolve));
  t.after(() => echo.close());
  const url = `http://127.0.0.1:${(echo.address() as AddressInfo).port}`;
  const secret = Buffer.from("id:top-secret").toString("base64");
  const broken = await failure(new ParallaxClient({ url, clientId: "id", clientSecret: "top-secret" }).submitForm("contact", { fields }));
  assert.equal(broken.code, "network_error");
  assert.match(String(broken.cause), /^TypeError, HTTPParserError/);
  assert.doesNotMatch(inspect(broken, { depth: 9, showHidden: true }), new RegExp(`${secret}|Basic|top-secret`));

  const { cms } = setup({ answers: [refuse(400, { code: "Bad Request", message: "Invalid body: Ada" }), refuse(422, { code: "validation_failed", message: "x".repeat(5_000), fields: { a: "text", b: { c: 1 } } })] });
  const elsewhere = await failure(cms.submitForm("contact", { fields }));
  assert.deepEqual([elsewhere.code, elsewhere.message], ["unexpected_response", "Form request failed (400)."]);
  const odd = await failure(cms.submitForm("contact", { fields }));
  assert.deepEqual([odd.message.length, odd.fields], [500, { a: "text" }]);
});

test("a refused token request says what to check, and nothing is submitted", async () => {
  let now = 0;
  const { cms, sent, tokenRequests } = setup({ now: () => now, tokens: [
    () => Response.json({ error: "invalid_client" }, { status: 401 }),
    () => new Response(null, { status: 429, headers: { "Retry-After": "40" } }),
    () => new Response("<html>"),
  ] });
  const next = () => failure(cms.submitForm("contact", { fields }));
  const refused = await next();
  assert.deepEqual([refused.code, refused.status], ["unauthenticated", 401]);
  assert.match(refused.message, /^Unable to obtain a forms token \(401\)\. Check application credentials\./);
  // Remembered for a minute, so visitors' posts do not use up the token requests that reading content needs.
  now = 59_000;
  assert.equal((await next()).message, refused.message);
  assert.equal(tokenRequests.length, 1);
  now = 61_000;
  const limited = await next();
  assert.deepEqual([limited.code, limited.retryAfter], ["rate_limited", 40]);
  now += 30_000;
  assert.deepEqual([(await next()).retryAfter, tokenRequests.length], [10, 2]);
  now += 10_000;
  assert.equal((await next()).code, "unexpected_response");
  assert.deepEqual([sent.length, tokenRequests.length], [0, 3]);
  // Reading content goes on while forms are refused.
  const readable = setup({ tokens: [() => new Response(null, { status: 400 })] });
  assert.equal((await failure(readable.cms.submitForm("contact", { fields }))).status, 400);
  assert.match((await readable.cms.query<{ token: string }>("{ok}")).token, /content:read/);
  // Submissions that share a failed token request each get their own error.
  const shared = setup({ tokens: [() => new Response(null, { status: 401 })] });
  const errors = await Promise.all(["a", "b"].map(idempotencyKey => failure(shared.cms.submitForm("contact", { fields, idempotencyKey }))));
  assert.deepEqual([errors.map(error => error.idempotencyKey), shared.tokenRequests.length], [["a", "b"], 1]);
  assert.match(errors[0].fix!, /Check application credentials/);
  // A token request that fails on Parallax's side is tried once more, like a submission.
  const busy = setup({ tokens: [() => new Response(null, { status: 503 })] });
  assert.deepEqual(await busy.cms.submitForm("contact", { fields }), receipt);
  assert.deepEqual([busy.sent.length, busy.tokenRequests.length], [1, 2]);
});

test("a redirect is refused, so a visitor's answers never go to another address", async t => {
  const reached: string[] = [];
  const listen = async (handler: Parameters<typeof createServer>[1]) => {
    const server = createServer(handler).listen(0, "127.0.0.1");
    await new Promise(resolve => server.once("listening", resolve));
    t.after(() => { server.closeAllConnections(); server.close(); });
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  };
  const elsewhere = await listen((request, response) => { reached.push(request.url!); response.end("{}"); });
  for (const redirected of ["/api/auth/oauth2/token", "/api/v1/forms/contact/submissions"]) for (const status of [301, 307, 308]) {
    const url = await listen((request, response) => {
      request.resume();
      if (request.url === redirected) response.writeHead(status, { location: `${elsewhere}${request.url}` }).end();
      else response.setHeader("content-type", "application/json").end(JSON.stringify({ access_token: "token", expires_in: 900 }));
    });
    const error = await failure(new ParallaxClient({ url, clientId: "id", clientSecret: "top-secret" }).submitForm("contact", { fields }));
    assert.deepEqual([error.code, error.status], ["unexpected_response", status]);
    assert.match(error.message, /redirect.*final address/);
  }
  assert.deepEqual(reached, []);
});

test("mistakes in the call fail with the API's codes before anything is sent", async () => {
  const { cms, sent, tokenRequests } = setup();
  for (const key of ["", "Contact", "contact form", "../contact", "-contact", "x".repeat(65), undefined as never]) {
    assert.deepEqual([(await failure(cms.submitForm(key, { fields }))).code], ["form_not_found"], String(key));
  }
  const form = new FormData();
  form.set("name", "Ada");
  for (const input of [undefined, {}, { fields: null }, { fields: "Ada" }, { fields: ["Ada"] }, { fields: form }, { fields: new Map([["name", "Ada"]]) }]) {
    const error = await failure(cms.submitForm("contact", input as unknown as FormSubmissionInput));
    assert.deepEqual([error.code, error.status, Object.keys(error.fields!)], ["validation_failed", 422, ["fields"]]);
    assert.match(error.message, /plain object with the form's answers/);
  }
  // Each of these would be dropped or emptied on the way, and the visitor thanked.
  for (const [value, kind] of [[undefined, "undefined"], [null, "null"], [7, "number"], [new File(["x"], "cv.pdf"), "object"], [["a", 1], "a list with something else in it"]]) {
    const error = await failure(cms.submitForm("contact", { fields: { name: "Ada", message: value } as never }));
    assert.deepEqual([error.code, error.fields], ["validation_failed", { message: `Pass text or a list of texts. This is ${kind}.` }]);
  }
  for (const idempotencyKey of ["", "two words", "line\nbreak", "é", "x".repeat(256)]) {
    const error = await failure(cms.submitForm("contact", { fields, idempotencyKey }));
    assert.deepEqual([error.code, Object.keys(error.fields!)], ["validation_failed", ["Idempotency-Key"]]);
  }
  assert.deepEqual([sent.length, tokenRequests.length], [0, 0]);
});

const KEY = "0x4AAAAAAAsite-key_1";
/** A client whose requests for settings get `answers` in turn. The last one repeats. */
function withSettings(answers: Answer[], tokens?: Answer[]) {
  let now = 1_000_000, count = 0;
  const made = setup({ tokens, now: () => now, answers: Array.from({ length: 200 }, () => () => answers[Math.min(count++, answers.length - 1)]()) });
  return { ...made, wait: (ms: number) => { now += ms; } };
}
const settings = (enabled: boolean, siteKey: unknown, formKey = "contact"): Answer => () => Response.json({ formKey, turnstile: { enabled, siteKey }, later: "ignored" });

test("formSettings() reads whether Turnstile is on and its site key, with the forms token", async () => {
  const { cms, sent, tokenRequests } = withSettings([settings(true, KEY)]);
  const result = await cms.formSettings("contact");
  assert.deepEqual(result, { formKey: "contact", turnstile: { enabled: true, siteKey: KEY } });
  assert.deepEqual([sent[0].url, sent[0].headers.get("authorization")], ["https://cms.example/api/v1/forms/contact", "Bearer forms:submit-1"]);
  assert.equal(tokenRequests[0].get("scope"), "forms:submit");
  assert.deepEqual((await withSettings([settings(false, null)]).cms.formSettings("contact")).turnstile, { enabled: false, siteKey: null });
  for (const key of ["", "../applications", "Contact", undefined as unknown as string]) {
    const error = await failure(cms.formSettings(key));
    assert.deepEqual([error.code, sent.length], ["form_not_found", 1]);
    assert.match(error.message, /^formSettings\(\) needs/);
  }
});

test("formSettings() asks Parallax once in 5 minutes for each form, and nobody can change the kept answer", async () => {
  const { cms, sent, wait } = withSettings([settings(true, KEY), settings(true, "0x-new"), settings(true, KEY, "join")]);
  const [first] = await Promise.all([cms.formSettings("contact"), cms.formSettings("contact")]);
  first.turnstile.siteKey = "changed";
  wait(299_000);
  assert.equal((await cms.formSettings("contact")).turnstile.siteKey, KEY);
  assert.equal(sent.length, 1);
  wait(1_000);
  assert.equal((await cms.formSettings("contact")).turnstile.siteKey, "0x-new");
  await cms.formSettings("join");
  assert.deepEqual(sent.map(({ url }) => url.split("/").at(-1)), ["contact", "contact", "join"]);
});

test("a refused Turnstile token makes the next formSettings() ask again, at most every 10 seconds", async () => {
  const captcha = refuse(422, { code: "captcha_failed", message: "Refused." });
  const { cms, sent, wait } = withSettings([settings(true, "0x-old"), captcha, captcha, settings(true, "0x-new"), refuse(422, { code: "validation_failed", message: "No." })]);
  await cms.formSettings("contact");
  wait(9_000);
  await failure(cms.submitForm("contact", { fields }));
  assert.equal((await cms.formSettings("contact")).turnstile.siteKey, "0x-old", "bots with bad tokens cannot make every page view ask");
  wait(1_000);
  await failure(cms.submitForm("contact", { fields }));
  assert.equal((await cms.formSettings("contact")).turnstile.siteKey, "0x-new");
  wait(60_000);
  await failure(cms.submitForm("contact", { fields }));
  await cms.formSettings("contact");
  assert.equal(sent.length, 5, "another refusal says nothing about the keys");
});

test("when Parallax cannot be reached, formSettings() fails soon, says what to show, and asks again after 10 seconds", async () => {
  const offline = () => { throw new TypeError("fetch failed", { cause: Object.assign(new Error("top-secret"), { code: "ECONNREFUSED" }) }); };
  const { cms, sent, wait } = withSettings([offline, settings(true, KEY)]);
  const error = await failure(cms.formSettings("contact"));
  assert.deepEqual([error.code, error.status, error.cause], ["network_error", 0, "TypeError, ECONNREFUSED"]);
  assert.match(error.message, /say that the form cannot be sent right now/);
  assert.equal((await failure(cms.formSettings("contact"))).code, "network_error");
  assert.equal(sent.length, 1);
  wait(10_000);
  assert.equal((await cms.formSettings("contact")).turnstile.siteKey, KEY);
});

test("formSettings() gives up after 3 seconds, also while it waits for a token", async () => {
  const never = () => new Promise<Response>(() => {});
  const started = Date.now();
  const errors = await Promise.all([withSettings([never]), withSettings([settings(true, KEY)], [never])].map(({ cms }) => failure(cms.formSettings("contact"))));
  assert.deepEqual(errors.map(({ code, cause }) => [code, cause]), [["network_error", "TimeoutError"], ["network_error", "TimeoutError"]]);
  assert.ok(Date.now() - started < 5_000);
});

test("formSettings() renews an expired token once, and explains refusals and answers that are not settings", async () => {
  const expired = refuse(401, { code: "unauthenticated", message: "Expired." });
  const renewed = withSettings([expired, settings(true, KEY)]);
  assert.equal((await renewed.cms.formSettings("contact")).turnstile.siteKey, KEY);
  assert.equal(renewed.tokenRequests.length, 2);
  const cases: [Answer, string, RegExp][] = [
    [expired, "unauthenticated", /Expired/],
    [refuse(404, { code: "form_not_found", message: "No form.", fix: "This application's forms: join." }), "form_not_found", /forms: join/],
    [refuse(429, { code: "rate_limited", message: "Too many.", limit: "settings_per_minute" }), "rate_limited", /Too many/],
    [() => new Response("<html>Not found</html>", { status: 404 }), "unexpected_response", /Update it to use formSettings/],
    [() => new Response(null, { status: 307, headers: { location: "https://evil.example" } }), "unexpected_response", /redirect/],
    [() => new Response("<html>"), "unexpected_response", /not this form's settings/],
    [settings(true, '"><script>'), "unexpected_response", /not this form's settings/],
    [settings(true, KEY, "join"), "unexpected_response", /not this form's settings/],
    [settings(true, KEY, "<script>"), "unexpected_response", /not this form's settings/],
    [settings(true, 7), "unexpected_response", /not this form's settings/],
    [() => Response.json({ formKey: "contact", turnstile: { enabled: "yes" } }), "unexpected_response", /not this form's settings/],
  ];
  for (const [answer, code, message] of cases) {
    const error = await failure(withSettings([answer]).cms.formSettings("contact"));
    assert.equal(error.code, code);
    assert.match(error.message, message);
  }
});
