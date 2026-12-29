import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { aiProvider, poeticLine, poeticWelcome } from "./ai.server.ts";

const ENV_KEYS = ["XAI_API_KEY", "GEMINI_API_KEY", "XAI_MODEL", "GEMINI_MODEL"] as const;

type FetchCall = { url: string; body: Record<string, unknown> };

const originalEnv = new Map<string, string | undefined>();
const originalFetch = globalThis.fetch;
const originalInfo = console.info;
const originalError = console.error;

let fetchCalls: FetchCall[] = [];
let infoLogs: string[] = [];
let errorLogs: string[] = [];

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function grokOk(text: string): Response {
  return jsonResponse(200, { choices: [{ message: { content: text } }] });
}

function geminiOk(text: string): Response {
  return jsonResponse(200, {
    candidates: [{ content: { parts: [{ text }] }, finishReason: "STOP" }],
  });
}

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.href;
  return input.url;
}

function installFetch(
  handler: (url: string, init?: RequestInit) => Promise<Response> | Response,
): void {
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = requestUrl(input);
    const raw = typeof init?.body === "string" ? init.body : "{}";
    fetchCalls.push({ url, body: JSON.parse(raw) as Record<string, unknown> });
    return handler(url, init);
  }) as typeof fetch;
}

function calledHosts(): string[] {
  return fetchCalls.map((call) => new URL(call.url).host);
}

beforeEach(() => {
  for (const key of ENV_KEYS) {
    originalEnv.set(key, process.env[key]);
    delete process.env[key];
  }
  fetchCalls = [];
  infoLogs = [];
  errorLogs = [];
  console.info = (...args: unknown[]) => {
    infoLogs.push(args.map(String).join(" "));
  };
  console.error = (...args: unknown[]) => {
    errorLogs.push(args.map(String).join(" "));
  };
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    const previous = originalEnv.get(key);
    if (previous === undefined) delete process.env[key];
    else process.env[key] = previous;
  }
  globalThis.fetch = originalFetch;
  console.info = originalInfo;
  console.error = originalError;
});

describe("aiProvider", () => {
  it("prefers grok when both keys are set", () => {
    process.env.XAI_API_KEY = "xai-test";
    process.env.GEMINI_API_KEY = "gemini-test";
    assert.equal(aiProvider(), "grok");
  });

  it("uses gemini when only the Gemini key is set", () => {
    process.env.GEMINI_API_KEY = "gemini-test";
    assert.equal(aiProvider(), "gemini");
  });

  it("uses grok when only the xAI key is set", () => {
    process.env.XAI_API_KEY = "xai-test";
    assert.equal(aiProvider(), "grok");
  });

  it("returns none when neither key is set", () => {
    assert.equal(aiProvider(), "none");
  });
});

describe("complete provider order", () => {
  it("calls grok-4.5 first and does not call Gemini when Grok answers", async () => {
    process.env.XAI_API_KEY = "xai-test";
    process.env.GEMINI_API_KEY = "gemini-test";
    installFetch((url) => {
      if (url.includes("api.x.ai")) return grokOk("門為這個名字留了一條縫。");
      throw new Error(`unexpected fetch ${url}`);
    });

    const line = await poeticWelcome("安安");
    assert.equal(line, "門為這個名字留了一條縫。");
    assert.deepEqual(calledHosts(), ["api.x.ai"]);
    assert.equal(fetchCalls[0]?.body.model, "grok-4.5");
    assert.equal(
      infoLogs.some((entry) => entry.includes("[sound-ai] answered grok grok-4.5")),
      true,
    );
    assert.equal(
      [...infoLogs, ...errorLogs].some(
        (entry) => entry.includes("xai-test") || entry.includes("gemini-test"),
      ),
      false,
    );
  });

  it("falls back to Gemini when Grok returns an HTTP error", async () => {
    process.env.XAI_API_KEY = "xai-test";
    process.env.GEMINI_API_KEY = "gemini-test";
    installFetch((url) => {
      if (url.includes("api.x.ai")) return jsonResponse(503, { error: "unavailable" });
      if (url.includes("generativelanguage.googleapis.com")) {
        return geminiOk("夜色先在門口停了一下。");
      }
      throw new Error(`unexpected fetch ${url}`);
    });

    const line = await poeticWelcome("安安");
    assert.equal(line, "夜色先在門口停了一下。");
    assert.deepEqual(calledHosts(), ["api.x.ai", "generativelanguage.googleapis.com"]);
    assert.equal(
      infoLogs.some((entry) => entry.includes("[sound-ai] grok failed, falling back to gemini")),
      true,
    );
    assert.equal(
      infoLogs.some((entry) => entry.includes("[sound-ai] answered gemini gemini-3.5-flash-lite")),
      true,
    );
  });

  it("falls back to Gemini when Grok times out", async () => {
    process.env.XAI_API_KEY = "xai-test";
    process.env.GEMINI_API_KEY = "gemini-test";
    installFetch((url) => {
      if (url.includes("api.x.ai")) {
        const err = new Error("The operation was aborted due to timeout");
        err.name = "TimeoutError";
        throw err;
      }
      if (url.includes("generativelanguage.googleapis.com")) {
        return geminiOk("風把名字輕輕放下。");
      }
      throw new Error(`unexpected fetch ${url}`);
    });

    const line = await poeticWelcome("安安");
    assert.equal(line, "風把名字輕輕放下。");
    assert.deepEqual(calledHosts(), ["api.x.ai", "generativelanguage.googleapis.com"]);
  });

  it("uses Gemini when the xAI key is missing", async () => {
    process.env.GEMINI_API_KEY = "gemini-test";
    installFetch((url) => {
      if (url.includes("generativelanguage.googleapis.com")) {
        return geminiOk("房間裡還留著一點光。");
      }
      throw new Error(`unexpected fetch ${url}`);
    });

    const line = await poeticLine("此刻的顏色", "傍晚的窗是橘色的。");
    assert.equal(line, "房間裡還留著一點光。");
    assert.deepEqual(calledHosts(), ["generativelanguage.googleapis.com"]);
    assert.equal(
      infoLogs.some((entry) => entry.includes("[sound-ai] answered gemini gemini-3.5-flash-lite")),
      true,
    );
  });

  it("keeps the welcome fallback when both providers fail", async () => {
    process.env.XAI_API_KEY = "xai-test";
    process.env.GEMINI_API_KEY = "gemini-test";
    installFetch((url) => {
      if (url.includes("api.x.ai")) return jsonResponse(500, { error: "nope" });
      if (url.includes("generativelanguage.googleapis.com")) {
        return jsonResponse(500, "gemini down");
      }
      throw new Error(`unexpected fetch ${url}`);
    });

    const line = await poeticWelcome("安安");
    assert.equal(line, "安安，門先為這個名字留了一條縫。");
    assert.deepEqual(calledHosts(), ["api.x.ai", "generativelanguage.googleapis.com"]);
  });

  it("returns null from poeticLine when both providers fail", async () => {
    process.env.XAI_API_KEY = "xai-test";
    process.env.GEMINI_API_KEY = "gemini-test";
    installFetch(() => jsonResponse(500, { error: "nope" }));

    const line = await poeticLine("此刻的顏色", "傍晚的窗是橘色的。");
    assert.equal(line, null);
  });

  it("keeps an XAI_MODEL override without changing the default path", async () => {
    process.env.XAI_API_KEY = "xai-test";
    process.env.XAI_MODEL = "grok-4.5";
    installFetch((url) => {
      if (url.includes("api.x.ai")) return grokOk("燈還亮著。");
      throw new Error(`unexpected fetch ${url}`);
    });

    const line = await poeticWelcome("安安");
    assert.equal(line, "燈還亮著。");
    assert.equal(fetchCalls[0]?.body.model, "grok-4.5");
  });
});
