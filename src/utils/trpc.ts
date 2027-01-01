import { sessionRetryLink } from "../lib/sessionRetryLink.js";
import { createTRPCProxyClient, httpBatchLink, splitLink } from "@trpc/client";
import { rejectRateLimitedResponse } from "../lib/buildPolling.js";
import type { AppRouter } from "../routers/index.js";
import {
  browserSessionHeaders,
  ensureFreshSession,
  getAccessToken,
  refreshSession,
} from "../lib/auth.js";
import { clearCsrfToken, withCsrfHeaders } from "../lib/csrf.js";

function authHeaders(): Record<string, string> {
  const token = getAccessToken();
  return {
    ...browserSessionHeaders(),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

// Both reads and writes use POST. Split by operation before batching so that
// a transport retry can never resend a mutation such as projects.create.
function batchLink(kind: "query" | "write") {
  return httpBatchLink<AppRouter>({
    url: "/api/trpc",
    methodOverride: "POST",
    headers: authHeaders,
    async fetch(url, options) {
      await ensureFreshSession();
      const send = async () => {
        const headers = new Headers(options?.headers);
        headers.delete("Authorization");
        headers.delete("x-appforge-browser-session");
        for (const [name, value] of Object.entries(authHeaders())) {
          headers.set(name, value);
        }
        const response = await fetch(url, {
          ...options,
          headers: await withCsrfHeaders(headers),
          credentials: "same-origin",
        });
        rejectRateLimitedResponse(response);
        // Discard a stale token even when only a new user action may retry.
        if (response.status === 403) clearCsrfToken();
        return response;
      };
      const response = await send();
      if (kind !== "query" || options?.signal?.aborted) return response;
      if (response.status === 403) return send();
      if (response.status === 401 && (await refreshSession())) {
        if (!options?.signal?.aborted) return send();
      }
      return response;
    },
  });
}

export const trpc = createTRPCProxyClient<AppRouter>({
  links: [
    sessionRetryLink<AppRouter>(),
    splitLink({
      condition: (op) => op.type === "query",
      true: batchLink("query"),
      false: batchLink("write"),
    }),
  ],
});
