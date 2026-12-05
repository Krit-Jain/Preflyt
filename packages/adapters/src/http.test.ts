import { describe, expect, it } from "vitest";
import { z } from "zod";
import { ApiError, createJsonGetter, type FetchLike } from "./http.js";

const Schema = z.object({ ok: z.literal(true) });
const noSleep = async () => undefined;

function scripted(responses: Array<Response | Error>) {
  let calls = 0;
  const fetchImpl: FetchLike = async () => {
    const next = responses[Math.min(calls, responses.length - 1)];
    calls += 1;
    if (next instanceof Error) throw next;
    return next as Response;
  };
  return { fetchImpl, calls: () => calls };
}

describe("createJsonGetter", () => {
  it("retries 5xx and network errors, then succeeds", async () => {
    const { fetchImpl, calls } = scripted([
      new Error("socket hang up"),
      new Response("busy", { status: 503 }),
      new Response('{"ok":true}', { status: 200 }),
    ]);
    const getJson = createJsonGetter({
      baseUrl: "https://api.test",
      fetch: fetchImpl,
      sleep: noSleep,
    });

    await expect(getJson("/x", Schema)).resolves.toEqual({ ok: true });
    expect(calls()).toBe(3);
  });

  it("does not retry a 404", async () => {
    const { fetchImpl, calls } = scripted([new Response("missing", { status: 404 })]);
    const getJson = createJsonGetter({
      baseUrl: "https://api.test",
      fetch: fetchImpl,
      sleep: noSleep,
    });

    await expect(getJson("/x", Schema)).rejects.toMatchObject({ status: 404, kind: "http" });
    expect(calls()).toBe(1);
  });

  it("gives up after the retry budget", async () => {
    const { fetchImpl, calls } = scripted([new Response("limited", { status: 429 })]);
    const getJson = createJsonGetter({
      baseUrl: "https://api.test",
      fetch: fetchImpl,
      sleep: noSleep,
      retries: 2,
    });

    await expect(getJson("/x", Schema)).rejects.toBeInstanceOf(ApiError);
    expect(calls()).toBe(3);
  });

  it("reports a shape mismatch with the failing field path and without the host", async () => {
    const { fetchImpl } = scripted([new Response('{"ok":false}', { status: 200 })]);
    const getJson = createJsonGetter({ baseUrl: "https://secret-host.test", fetch: fetchImpl });

    const error = await getJson("/x", Schema).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).message).toContain("ok");
    expect((error as ApiError).message).not.toContain("secret-host");
  });
});
