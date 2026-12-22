import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";

import { requireSession } from "@/lib/auth/session";
import { listProjects } from "@/lib/data/queries";
import { pluralize, relativeTime } from "@/lib/format";
import { hasDeliveryProblem, mapHaystack } from "@/lib/map/model";
import { fleetConfig, fleetStatus } from "@/lib/pipelines/fleet";
import { latestByWorkflow, liveFailures, liveRepoState } from "@/lib/pipelines/live";
import { EmptyState, MetricTile, PageHeader, SectionCard } from "@/components/ui/page";
import { SearchField, SelectFilter } from "@/components/ui/filters";
import { ViewTabs } from "@/components/ui/tabs";
import { PlatformIcon } from "@/components/ui/platform-icon";
import { VerdictIcon } from "@/components/map/bits";
import { FleetPipelineLine, PipelinesLoading, RunPill } from "@/components/pipelines/runs";
import type { MappedProject } from "@/components/map/views";

export const metadata: Metadata = { title: "Pipelines" };

type Params = { q?: string; account?: string; show?: string; problems?: string };

export default async function PipelinesPage({ searchParams }: { searchParams: Promise<Params> }) {
  const session = await requireSession();
  const params = await searchParams;
  const all = (await listProjects(session.workspaceId)).filter(
    (p): p is MappedProject => p.map?.kind === "repository",
  );
  const shipping = all.filter((p) => p.map.workflows.length > 0 || p.map.delivery.some((d) => d.steps.some((s) => s.kind === "build")));
  const current = shipping.filter((p) => p.map.verdict !== "historical");
  const problems = shipping.filter((p) => hasDeliveryProblem(p.map));
  const show = params.show === "historical" ? "historical" : params.show === "problems" || params.problems ? "problems" : "all";
  const pool = show === "problems" ? problems : show === "historical" ? shipping.filter((p) => p.map.verdict === "historical") : current;

  const accounts = [...new Set(shipping.map((p) => p.map.owner ?? ""))].sort();
  const account = accounts.includes(params.account ?? "") ? params.account! : "all";
  const words = (params.q ?? "").trim().toLowerCase().split(/\s+/).filter(Boolean);
  const rows = pool
    .filter((p) => (account === "all" || p.map.owner === account) && words.every((w) => mapHaystack(p.map).includes(w)))
    .sort((a, b) => a.map.name.localeCompare(b.map.name, "en", { sensitivity: "base" }));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Workspace"
        title="Pipelines"
        description="Every repository that builds or deploys, and what its pipelines are doing now. Open one to run a workflow, re-run a failure or choose where its jobs run."
      />
      <Suspense fallback={<PipelinesLoading label="the fleet's status" />}>
        <FleetTiles />
      </Suspense>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ViewTabs
          ariaLabel="Which pipelines"
          basePath="/pipelines"
          paramName="show"
          active={show}
          preserve={{ q: params.q, account }}
          tabs={[
            { label: "Current", value: "all", count: current.length },
            { label: "Mapped problems", value: "problems", count: problems.length },
            { label: "Historical", value: "historical", count: shipping.length - current.length },
          ]}
        />
        <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
          <SearchField basePath="/pipelines" value={params.q ?? ""} preserve={{ show, account }} placeholder="Name, service, workflow…" label="Filter pipelines" />
          <SelectFilter
            basePath="/pipelines"
            paramName="account"
            label="Account"
            value={account}
            preserve={{ q: params.q, show }}
            options={[{ value: "all", label: "All accounts" }, ...accounts.map((a) => ({ value: a, label: a }))]}
          />
        </div>
      </div>
      {rows.length === 0 ? (
        <div className="surface-card">
          <EmptyState
            title={shipping.length ? "Nothing matches" : "No pipelines yet"}
            description={shipping.length ? "Try another filter." : "Import your projects map, and every repository with a workflow appears here."}
            action={shipping.length ? null : <Link href="/settings/workspace#projects-map" className="btn btn--sm">Import the map</Link>}
          />
        </div>
      ) : (
        <SectionCard title={pluralize(rows.length, "repository", "repositories")} bodyClassName="divide-y divide-(--border)">
          {rows.map((p) => (
            <div key={p.id} className="grid gap-2 px-5 py-3.5 md:grid-cols-[15rem_minmax(0,1fr)] md:gap-4">
              <div className="flex min-w-0 items-center gap-1.5 self-start">
                <VerdictIcon verdict={p.map.verdict} />
                <Link href={`/projects/${p.id}/delivery`} className="truncate font-[650] hover:underline">
                  {p.map.name}
                </Link>
                {p.map.visibility === "private" ? (
                  <span className="text-faint" title="Private"><PlatformIcon name="lock" size={12} /></span>
                ) : null}
              </div>
              <Suspense fallback={<span className="text-sm text-faint">Reading GitHub…</span>}>
                <LiveRow workspaceId={session.workspaceId} project={p} />
              </Suspense>
            </div>
          ))}
        </SectionCard>
      )}
    </div>
  );
}

async function LiveRow({ workspaceId, project }: { workspaceId: string; project: MappedProject }) {
  const state = await liveRepoState(workspaceId, project.map);
  if (state.error) return <span className="text-sm text-muted">{state.error}</span>;
  const latest = [...latestByWorkflow(state.runs).values()].slice(0, 6);
  const failures = liveFailures(state);
  return (
    <div className="flex min-w-0 flex-col gap-2">
      {state.fleet.map((f) => <FleetPipelineLine key={f.branch} repo={project.map.key} pipeline={f} />)}
      {latest.length > 0 ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          {latest.map((run) => (
            <span key={run.id} className="inline-flex items-center gap-1.5 text-[0.82rem]">
              <RunPill run={run} />
              <span className="text-muted">{run.workflowFile}</span>
              <span className="text-xs text-faint">{relativeTime(run.createdAt)}</span>
            </span>
          ))}
        </div>
      ) : state.fleet.length === 0 ? (
        <span className="text-sm text-faint">No recent runs.</span>
      ) : null}
      {state.runner === "fleet" || failures > 0 ? (
        <p className="text-xs text-faint">
          {[failures > 0 ? `${failures} failing now` : "", state.runner === "fleet" ? "Actions jobs run on your fleet" : ""].filter(Boolean).join(" · ")}
        </p>
      ) : null}
    </div>
  );
}

async function FleetTiles() {
  const config = fleetConfig();
  if (!config) return null;
  const status = await fleetStatus(config);
  if ("error" in status) {
    return <div className="surface-card px-5 py-4 text-sm text-warning">CI fleet: {status.error}</div>;
  }
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <MetricTile label="CI fleet" value={status.app ? "Ready" : "Not set up"} tone={status.app ? "healthy" : "warning"} hint="Your own runners, on Vercel and Cloudflare" />
      <MetricTile label="Running now" value={`${status.busy} of ${status.slots}`} hint="Job slots in use" />
      <MetricTile label="Waiting" value={status.waiting} tone={status.waiting > 0 ? "warning" : "default"} hint="Jobs queued for a slot" />
      <MetricTile label="Jobs started" value={status.stats.launched ?? 0} hint="Since the fleet was built" />
    </div>
  );
}
