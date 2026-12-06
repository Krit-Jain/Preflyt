import { describe, expect, it } from "vitest";
import { ApiError } from "../http.js";
import { createSolanaReader, type PostLike } from "./rpc.js";

const PROGRAM = "EtrnLzgbS7nMMy5fbD42kXiUzGg8XQzJ972Xtk1cjWih";
const INDEX = "HCrPXLByGqRh2szQi3gj7oRdRVBNi1gccAyn4CQCT3HK";

// The shape of Solana's answer on 6 Dec 2026 for Phoenix's trader index, with a missing account.
function answer(body: unknown, status = 200) {
  const sent: string[] = [];
  const post: PostLike = async (_url, init) => {
    sent.push(init.body);
    return new Response(JSON.stringify(body), { status });
  };
  return { post, sent };
}

describe("createSolanaReader", () => {
  it("returns each account's owner and size, and asks for no data", async () => {
    const { post, sent } = answer({
      jsonrpc: "2.0",
      id: 1,
      result: {
        context: { slot: 478325474 },
        value: [
          {
            data: ["", "base64"],
            executable: false,
            lamports: 3339463680,
            owner: PROGRAM,
            space: 28704,
          },
          null,
        ],
      },
    });
    const at = await createSolanaReader({ fetch: post }).getAccountsMeta([INDEX, PROGRAM]);
    expect(at.slot).toBe(478325474);
    expect(at.accounts[0]).toEqual({
      owner: PROGRAM,
      lamports: 3339463680,
      space: 28704,
      executable: false,
    });
    expect(at.accounts[1]).toBeNull();
    const request = JSON.parse(sent[0] ?? "{}") as { method: string; params: unknown[] };
    expect(request.method).toBe("getMultipleAccounts");
    expect(request.params[1]).toEqual({ encoding: "base64", dataSlice: { offset: 0, length: 0 } });
  });

  it("rejects a malformed answer or a bad key before trusting anything", async () => {
    const { post } = answer({ result: { context: { slot: 1 }, value: [{ owner: "nope" }] } });
    await expect(
      createSolanaReader({ fetch: post }).getAccountsMeta([INDEX]),
    ).rejects.toBeInstanceOf(ApiError);
    await expect(
      createSolanaReader({ fetch: post }).getAccountsMeta(["not a key"]),
    ).rejects.toThrow();
  });

  it("names the host it asks, never the full URL", () => {
    const reader = createSolanaReader({ url: "https://rpc.example.com/?api-key=secret" });
    expect(reader.host).toBe("rpc.example.com");
  });

  it("reports an HTTP failure", async () => {
    const { post } = answer({}, 429);
    await expect(
      createSolanaReader({ fetch: post }).getAccountsMeta([INDEX]),
    ).rejects.toMatchObject({
      status: 429,
    });
  });
});
