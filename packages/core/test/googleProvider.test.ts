import { test } from "node:test";
import assert from "node:assert/strict";
import { GoogleProvider } from "../src/providers/GoogleProvider";

function fakeResponse(opts: { ok: boolean; status: number; statusText?: string; body: unknown }) {
  return {
    ok: opts.ok,
    status: opts.status,
    statusText: opts.statusText ?? "",
    json: async () => opts.body,
    text: async () => JSON.stringify(opts.body),
  } as Response;
}

/** Installs a fake global.fetch for the duration of `fn`, then restores the real one. */
async function withFakeFetch(impl: (...args: unknown[]) => Promise<Response>, fn: () => Promise<void>) {
  const original = globalThis.fetch;
  globalThis.fetch = impl as typeof fetch;
  try {
    await fn();
  } finally {
    globalThis.fetch = original;
  }
}

function noopSleep() {
  const delays: number[] = [];
  const sleep = async (ms: number) => {
    delays.push(ms);
  };
  return { sleep, delays };
}

test("GoogleProvider.chat returns a successful text response on the first try (no retry)", async () => {
  let calls = 0;
  await withFakeFetch(
    async () => {
      calls++;
      return fakeResponse({
        ok: true,
        status: 200,
        body: { candidates: [{ content: { parts: [{ text: "pong" }] }, finishReason: "STOP" }] },
      });
    },
    async () => {
      const { sleep } = noopSleep();
      const provider = new GoogleProvider({ apiKey: "k", model: "gemini-3.8-flash", sleep });
      const res = await provider.chat({ messages: [{ role: "user", content: "ping" }] });
      assert.deepEqual(res.content, [{ type: "text", text: "pong" }]);
      assert.equal(calls, 1);
    }
  );
});

test("GoogleProvider.chat retries on 503 and succeeds once the service recovers", async () => {
  let calls = 0;
  await withFakeFetch(
    async () => {
      calls++;
      if (calls < 3) {
        return fakeResponse({
          ok: false,
          status: 503,
          statusText: "Service Unavailable",
          body: { error: { message: "This model is currently experiencing high demand." } },
        });
      }
      return fakeResponse({
        ok: true,
        status: 200,
        body: { candidates: [{ content: { parts: [{ text: "recovered" }] }, finishReason: "STOP" }] },
      });
    },
    async () => {
      const { sleep, delays } = noopSleep();
      const provider = new GoogleProvider({ apiKey: "k", model: "gemini-3.8-flash", sleep, retryBaseDelayMs: 10 });
      const res = await provider.chat({ messages: [{ role: "user", content: "ping" }] });
      assert.deepEqual(res.content, [{ type: "text", text: "recovered" }]);
      assert.equal(calls, 3);
      assert.equal(delays.length, 2); // slept before retry 2 and retry 3, not before the final success
    }
  );
});

test("GoogleProvider.chat retries on 429 the same way as 503", async () => {
  let calls = 0;
  await withFakeFetch(
    async () => {
      calls++;
      if (calls === 1) {
        return fakeResponse({ ok: false, status: 429, statusText: "Too Many Requests", body: { error: { message: "rate limited" } } });
      }
      return fakeResponse({ ok: true, status: 200, body: { candidates: [{ content: { parts: [{ text: "ok" }] } }] } });
    },
    async () => {
      const { sleep } = noopSleep();
      const provider = new GoogleProvider({ apiKey: "k", model: "gemini-3.8-flash", sleep, retryBaseDelayMs: 10 });
      const res = await provider.chat({ messages: [{ role: "user", content: "ping" }] });
      assert.deepEqual(res.content, [{ type: "text", text: "ok" }]);
      assert.equal(calls, 2);
    }
  );
});

test("GoogleProvider.chat gives up after exhausting retries and throws a clear error naming the attempt count", async () => {
  let calls = 0;
  await withFakeFetch(
    async () => {
      calls++;
      return fakeResponse({
        ok: false,
        status: 503,
        statusText: "Service Unavailable",
        body: { error: { message: "high demand" } },
      });
    },
    async () => {
      const { sleep } = noopSleep();
      const provider = new GoogleProvider({
        apiKey: "k",
        model: "gemini-3.8-flash",
        sleep,
        retryBaseDelayMs: 10,
        maxRetries: 2,
      });
      await assert.rejects(
        () => provider.chat({ messages: [{ role: "user", content: "ping" }] }),
        /503.*gave up after 3 attempts.*high demand/s
      );
      assert.equal(calls, 3); // the initial attempt + 2 retries
    }
  );
});

test("GoogleProvider.chat does not retry a non-retryable status (e.g. 404 retired model) and fails on the first attempt", async () => {
  let calls = 0;
  await withFakeFetch(
    async () => {
      calls++;
      return fakeResponse({
        ok: false,
        status: 404,
        statusText: "Not Found",
        body: { error: { message: "model is no longer available" } },
      });
    },
    async () => {
      const { sleep } = noopSleep();
      const provider = new GoogleProvider({ apiKey: "k", model: "gemini-retired", sleep, retryBaseDelayMs: 10 });
      await assert.rejects(
        () => provider.chat({ messages: [{ role: "user", content: "ping" }] }),
        /404.*model is no longer available/s
      );
      assert.equal(calls, 1);
    }
  );
});

test("GoogleProvider.chat with maxRetries: 0 fails immediately on a retryable status with no retry", async () => {
  let calls = 0;
  await withFakeFetch(
    async () => {
      calls++;
      return fakeResponse({ ok: false, status: 503, statusText: "Service Unavailable", body: { error: { message: "busy" } } });
    },
    async () => {
      const { sleep } = noopSleep();
      const provider = new GoogleProvider({ apiKey: "k", model: "gemini-3.8-flash", sleep, maxRetries: 0 });
      await assert.rejects(() => provider.chat({ messages: [{ role: "user", content: "ping" }] }));
      assert.equal(calls, 1);
    }
  );
});
