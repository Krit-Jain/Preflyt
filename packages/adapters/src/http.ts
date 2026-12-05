import type { z } from "zod";

export type FetchLike = (input: string, init?: { signal?: AbortSignal }) => Promise<Response>;

export interface HttpOptions {
  readonly baseUrl: string;
  readonly fetch?: FetchLike;
  readonly timeoutMs?: number;
  /** Extra attempts after the first, for network errors, 429 and 5xx only. */
  readonly retries?: number;
  readonly backoffMs?: number;
  readonly sleep?: (ms: number) => Promise<void>;
}

/**
 * Error for a failed or malformed API response. Carries the request path
 * but never the base URL, so a keyed RPC or API host never reaches logs.
 */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly path: string,
    readonly status: number | null,
    readonly kind: "network" | "http" | "shape",
  ) {
    super(`${message} (${path})`);
    this.name = "ApiError";
  }
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function isRetryable(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false;
  if (error.kind === "network") return true;
  return error.status === 429 || (error.status !== null && error.status >= 500);
}

export function createJsonGetter(options: HttpOptions) {
  const fetchImpl = options.fetch ?? ((input, init) => fetch(input, init));
  const timeoutMs = options.timeoutMs ?? 15_000;
  const retries = options.retries ?? 2;
  const backoffMs = options.backoffMs ?? 500;
  const sleep = options.sleep ?? defaultSleep;
  const baseUrl = options.baseUrl.replace(/\/+$/, "");

  async function attempt(path: string): Promise<unknown> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response: Response;
    try {
      response = await fetchImpl(`${baseUrl}${path}`, { signal: controller.signal });
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : "unknown error";
      throw new ApiError(`Request failed: ${reason}`, path, null, "network");
    } finally {
      clearTimeout(timer);
    }
    if (!response.ok) {
      throw new ApiError(`HTTP ${response.status}`, path, response.status, "http");
    }
    try {
      return await response.json();
    } catch {
      throw new ApiError("Response is not valid JSON", path, response.status, "shape");
    }
  }

  return async function getJson<T>(path: string, schema: z.ZodType<T>): Promise<T> {
    let lastError: unknown;
    for (let tryIndex = 0; tryIndex <= retries; tryIndex += 1) {
      try {
        const body = await attempt(path);
        const parsed = schema.safeParse(body);
        if (!parsed.success) {
          const issue = parsed.error.issues[0];
          const where = issue ? issue.path.join(".") || "(root)" : "(root)";
          throw new ApiError(`Unexpected response shape at ${where}`, path, 200, "shape");
        }
        return parsed.data;
      } catch (error) {
        lastError = error;
        if (!isRetryable(error) || tryIndex === retries) break;
        await sleep(backoffMs * 2 ** tryIndex);
      }
    }
    throw lastError;
  };
}

export type JsonGetter = ReturnType<typeof createJsonGetter>;
