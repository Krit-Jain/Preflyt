import { z } from "zod";
import { ApiError } from "../http.js";

/** Solana's public mainnet RPC endpoint. It refuses requests from web pages (HTTP 403). */
export const SOLANA_PUBLIC_RPC_URL = "https://api.mainnet-beta.solana.com";
/** A keyless public endpoint (PublicNode) that answers web pages; checked 7 Dec 2026. */
export const SOLANA_BROWSER_RPC_URL = "https://solana-rpc.publicnode.com";

export type PostLike = (
  input: string,
  init: { method: "POST"; headers: Record<string, string>; body: string; signal?: AbortSignal },
) => Promise<Response>;

const PubkeySchema = z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/);

const AccountsAnswerSchema = z.object({
  result: z.object({
    context: z.object({ slot: z.number().int() }),
    value: z.array(
      z
        .object({
          owner: PubkeySchema,
          lamports: z.number().nonnegative(),
          space: z.number().int().nonnegative(),
          executable: z.boolean(),
        })
        .nullable(),
    ),
  }),
});

export interface AccountMeta {
  readonly owner: string;
  readonly space: number;
  readonly lamports: number;
  readonly executable: boolean;
}

export interface AccountsAt {
  readonly slot: number;
  /** In the order asked; null for an account that does not exist. */
  readonly accounts: readonly (AccountMeta | null)[];
}

export interface SolanaReader {
  /** The host that answers, shown so a reader knows which node they trusted. */
  readonly host: string;
  /** Who owns each account and how large it is, without its data. */
  getAccountsMeta(keys: readonly string[]): Promise<AccountsAt>;
}

/** Read-only: the reader sends `getMultipleAccounts` and nothing else. */
export function createSolanaReader(
  options: {
    readonly url?: string;
    readonly fetch?: PostLike;
    readonly timeoutMs?: number;
  } = {},
): SolanaReader {
  const url = options.url ?? SOLANA_PUBLIC_RPC_URL;
  const post: PostLike = options.fetch ?? ((input, init) => fetch(input, init));
  const timeoutMs = options.timeoutMs ?? 10_000;
  const path = "getMultipleAccounts";

  return {
    host: new URL(url).host,
    async getAccountsMeta(keys) {
      if (keys.length === 0 || keys.length > 100) throw new RangeError("ask for 1 to 100 accounts");
      for (const key of keys) PubkeySchema.parse(key);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      let response: Response;
      try {
        response = await post(url, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: path,
            // A zero-length slice: the owner and size are wanted, not the data.
            params: [keys, { encoding: "base64", dataSlice: { offset: 0, length: 0 } }],
          }),
          signal: controller.signal,
        });
      } catch (cause) {
        const reason = cause instanceof Error ? cause.message : "unknown error";
        throw new ApiError(`Request failed: ${reason}`, path, null, "network");
      } finally {
        clearTimeout(timer);
      }
      if (!response.ok)
        throw new ApiError(`HTTP ${response.status}`, path, response.status, "http");
      const parsed = AccountsAnswerSchema.safeParse(await response.json());
      if (!parsed.success) throw new ApiError("Unexpected RPC answer", path, null, "shape");
      const { context, value } = parsed.data.result;
      if (value.length !== keys.length)
        throw new ApiError("Wrong number of accounts", path, null, "shape");
      return { slot: context.slot, accounts: value };
    },
  };
}
