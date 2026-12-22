/**
 * The map's headline: five counts and the verdict bar, for the projects in the
 * chosen account (before the verdict and search filters, so the numbers do not
 * jump as you filter).
 */

import { MetricTile } from "@/components/ui/page";
import { PlatformIcon } from "@/components/ui/platform-icon";
import { daysSince, hasDeliveryProblem, isDeployed } from "@/lib/map/model";
import { VERDICT_META, VERDICT_ORDER } from "@/lib/map/vocab";
import type { MappedProject } from "./views";

export function MapSummary({ scoped, accountsHint }: { scoped: MappedProject[]; accountsHint: string }) {
  const repos = scoped.filter((p) => p.map.kind === "repository");
  const zone = (z: string) => repos.filter((p) => p.map.membership.state === z).length;
  const deployed = repos.filter((p) => isDeployed(p.map)).length;
  const problems = repos.filter((p) => hasDeliveryProblem(p.map)).length;
  // Live push dates from GitHub discovery when Forge has them; the imported date otherwise.
  const age = (p: MappedProject) => daysSince(p.lastActivityAt ?? p.map.lastReal ?? p.map.pushed);
  const active = repos.filter((p) => (age(p) ?? Infinity) <= 30).length;
  const stale = repos.filter((p) => (age(p) ?? 0) > 365).length;

  const total = scoped.length || 1;
  const parts = VERDICT_ORDER.map((v) => ({ v, n: scoped.filter((p) => p.map.verdict === v).length })).filter(
    (p) => p.n > 0,
  );
  const share = (n: number) => `${Math.round((n / total) * 100)}%`;
  const fill: Record<string, string> = {
    keep: "bg-(--status-healthy-bg) text-healthy border-(--status-healthy-border)",
    decide: "bg-(--status-warning-bg) text-warning border-(--status-warning-border)",
    redundant: "bg-(--status-error-bg) text-error border-(--status-error-border)",
    historical: "bg-(--status-unknown-bg) text-muted border-(--status-unknown-border)",
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <MetricTile label="Repositories" value={repos.length} hint={accountsHint} />
        <MetricTile
          label="In the ecosystem"
          value={zone("covered")}
          hint={`${zone("undecided")} undecided · ${zone("excluded")} outside`}
        />
        <MetricTile label="Deployed somewhere" value={deployed} hint={`${repos.length - deployed} source only`} />
        <MetricTile
          label="Delivery problems"
          value={problems}
          tone={problems > 0 ? "error" : "healthy"}
          hint="A failing deploy run or an address not answering"
          href={problems > 0 ? "/pipelines?problems=1" : undefined}
        />
        <MetricTile label="Active, 30 days" value={active} hint={`${stale} untouched for over a year`} />
      </div>

      {parts.length > 0 ? (
        <figure className="flex flex-col gap-2">
          <figcaption className="text-sm text-muted">Verdict across {scoped.length} projects</figcaption>
          <div
            className="flex h-7 w-full gap-[3px]"
            role="img"
            aria-label={parts.map((p) => `${VERDICT_META[p.v].label} ${p.n} (${share(p.n)})`).join(", ")}
          >
            {parts.map((p) => (
              <div
                key={p.v}
                className={`flex min-w-[2.6rem] items-center gap-1 overflow-hidden rounded-md border px-2 text-[0.72rem] font-[650] ${fill[p.v]}`}
                style={{ flexGrow: p.n, flexBasis: 0 }}
                title={`${VERDICT_META[p.v].label}: ${p.n} (${share(p.n)})`}
              >
                <PlatformIcon name={VERDICT_META[p.v].icon} size={11} />
                {share(p.n)}
              </div>
            ))}
          </div>
          <ul className="flex flex-wrap gap-x-5 gap-y-1 text-[0.8rem] text-muted">
            {parts.map((p) => (
              <li key={p.v} className="flex items-center gap-1.5">
                <span className={VERDICT_META[p.v].tone}>
                  <PlatformIcon name={VERDICT_META[p.v].icon} size={12} />
                </span>
                <span className="text-text">{VERDICT_META[p.v].label}</span>
                <span>
                  {p.n} · {VERDICT_META[p.v].blurb}
                </span>
              </li>
            ))}
          </ul>
        </figure>
      ) : null}
    </div>
  );
}
