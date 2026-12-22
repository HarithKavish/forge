/**
 * The CI fleet: one-job self-hosted GitHub Actions runners started by a
 * Cloudflare Worker on Vercel Sandboxes (HarithKavish/ci). Forge only reads its
 * public status, which names no repository, and offers the switch that sends a
 * repository's jobs to it.
 *
 * Configured by two optional variables:
 *   CI_FLEET_URL    the control Worker, e.g. https://ci-fleet.<account>.workers.dev
 *   CI_FLEET_OWNER  the GitHub account whose private repositories it serves
 * With either unset, Forge shows no fleet and offers no switch.
 */

export interface FleetStatus {
  app: string | null;
  busy: number;
  slots: number;
  waiting: number;
  runnerVersion?: string;
  stats: { launched?: number; succeeded?: number; finished?: number };
}

export interface FleetConfig {
  url: string;
  owner: string;
}

export function fleetConfig(): FleetConfig | null {
  const url = process.env.CI_FLEET_URL?.trim();
  const owner = process.env.CI_FLEET_OWNER?.trim();
  if (!url || !owner || !/^https:\/\//.test(url)) return null;
  return { url: url.replace(/\/+$/, ""), owner };
}

/**
 * The fleet serves its owner's private, non-fork repositories only: untrusted
 * code must never run on it. Pass facts read from GitHub at the time of the
 * request; a stored map record can be stale or wrong and is not a boundary.
 */
export function fleetServes(
  config: FleetConfig | null,
  repo: { owner: string; private: boolean; fork: boolean } | null,
): boolean {
  return Boolean(
    config && repo && repo.private && !repo.fork && repo.owner.toLowerCase() === config.owner.toLowerCase(),
  );
}

/** Whether to show the switch at all. A hint from the map; the action asks GitHub again. */
export function fleetMayServe(config: FleetConfig | null, map: { key: string; visibility?: string }): boolean {
  return Boolean(
    config &&
      map.visibility === "private" &&
      map.key.split("/")[0]?.toLowerCase() === config.owner.toLowerCase(),
  );
}

export async function fleetStatus(config: FleetConfig): Promise<FleetStatus | { error: string }> {
  try {
    const response = await fetch(`${config.url}/`, {
      headers: { Accept: "application/json", "User-Agent": "Forge (forge.harithkavish.com)" },
      next: { revalidate: 15 },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return { error: `The fleet answered ${response.status}.` };
    const data = (await response.json()) as Record<string, unknown>;
    const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
    const stats = (data.stats ?? {}) as Record<string, unknown>;
    return {
      app: typeof data.app === "string" ? data.app : null,
      busy: num(data.busy),
      slots: num(data.slots),
      waiting: num(data.waiting),
      runnerVersion: typeof data.runner === "string" ? data.runner : undefined,
      stats: {
        launched: num(stats.launched),
        succeeded: num(stats.succeeded),
        finished: num(stats.finished),
      },
    };
  } catch {
    return { error: "The fleet did not answer." };
  }
}
