/**
 * Which stored GitHub connection speaks for a repository.
 *
 * A workspace can connect more than one GitHub identity. A repository is read
 * and driven with the connection whose login owns it when there is one, then
 * any other: a personal token also reaches organisations the person belongs
 * to. This is the only place pipelines touch credentials, and a token never
 * leaves the server.
 */

import { listAccountsForProvider } from "@/lib/core/connected-accounts";
import { loadCredential } from "@/lib/core/credentials";
import { requireAdapter } from "@/lib/providers/registry";
import { ensureFreshCredential } from "@/lib/sync/discover";

export interface GitHubConnection {
  accountId: string;
  login: string;
  /** Whether the grant includes `repo`, which starting runs and switching runners need. */
  canWrite: boolean;
  token: () => Promise<string>;
}

export async function githubConnections(workspaceId: string): Promise<GitHubConnection[]> {
  const accounts = await listAccountsForProvider(workspaceId, "github");
  const adapter = requireAdapter("github");
  return accounts
    .filter((a) => a.status === "connected")
    .map((account) => {
      const settings = (account.settings ?? {}) as Record<string, unknown>;
      const scope = typeof settings.grantedScope === "string" ? settings.grantedScope : "";
      let cached: Promise<string> | undefined;
      return {
        accountId: account.id,
        login: typeof settings.login === "string" ? settings.login : "",
        canWrite: scope.split(/[\s,]+/).includes("repo"),
        token: () => {
          cached ??= (async () => {
            const stored = await loadCredential<{ accessToken: string }>(account.id);
            if (!stored) throw new Error("No stored GitHub credential. Reconnect GitHub.");
            const fresh = (await ensureFreshCredential(account.id, adapter, stored)) as {
              accessToken: string;
            };
            return fresh.accessToken;
          })();
          return cached;
        },
      };
    });
}

/** Connections to try for a repository, its owner's first. */
export function connectionsFor(
  connections: GitHubConnection[],
  repo: string,
): GitHubConnection[] {
  const owner = repo.split("/")[0]?.toLowerCase();
  return [...connections].sort(
    (a, b) => Number(b.login.toLowerCase() === owner) - Number(a.login.toLowerCase() === owner),
  );
}
