import type { Metadata } from "next";
import Link from "next/link";

import { requireSession } from "@/lib/auth/session";
import { listProjects } from "@/lib/data/queries";
import { listUnmappedRepositories } from "@/lib/core/map";
import { addRepositoryToMapAction } from "@/lib/data/map-actions";
import { mapHaystack, type Verdict } from "@/lib/map/model";
import { VERDICT_META, VERDICT_ORDER } from "@/lib/map/vocab";
import { money, pluralize } from "@/lib/format";
import type { ProjectSummary } from "@/lib/data/types";
import { PageHeader, EmptyState, SectionCard } from "@/components/ui/page";
import { ViewTabs } from "@/components/ui/tabs";
import { SearchField, SelectFilter } from "@/components/ui/filters";
import { ProjectCard } from "@/components/project/project-card";
import { PlusIcon } from "@/components/ui/icons";
import { PlatformIcon } from "@/components/ui/platform-icon";
import { MapSummary } from "@/components/map/summary";
import {
  DeliveryView,
  FindingsView,
  OverviewView,
  SystemsView,
  TABLE_SORTS,
  TableView,
  mapIndex,
  type MappedProject,
  type TableSort,
} from "@/components/map/views";

export const metadata: Metadata = {
  title: "Projects",
};

type StatusFilter = "all" | "active" | "archived";
const STATUSES: StatusFilter[] = ["all", "active", "archived"];
const VIEWS = ["all", "delivery", "systems", "findings", "table", "cards"] as const;
type View = (typeof VIEWS)[number];

type Params = {
  status?: string;
  q?: string;
  view?: string;
  account?: string;
  verdict?: string;
  vis?: string;
  sort?: string;
  dir?: string;
};

function hrefWith(params: Record<string, string | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value && value !== "all") search.set(key, value);
  }
  const query = search.toString();
  return query ? `/projects?${query}` : "/projects";
}

export default async function ProjectsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const session = await requireSession();
  const params = await searchParams;
  const everything = await listProjects(session.workspaceId);
  const mapped = everything.filter((p): p is MappedProject => Boolean(p.map));

  if (mapped.length === 0 || params.view === "cards") {
    return <CardsPage everything={everything} params={params} hasMap={mapped.length > 0} />;
  }

  /* --- The projects map ------------------------------------------------ */
  const view: View = VIEWS.includes(params.view as View) ? (params.view as View) : "all";
  const accounts = [...new Map(mapped.map((p) => [p.map.owner ?? "", p.map.ownerType])).entries()]
    .map(([login, type]) => ({ login, type, total: mapped.filter((p) => (p.map.owner ?? "") === login).length }))
    .sort((a, b) => b.total - a.total);
  const account = accounts.some((a) => a.login === params.account) ? params.account! : "all";
  const scoped = account === "all" ? mapped : mapped.filter((p) => (p.map.owner ?? "") === account);

  const verdicts = new Set(
    (params.verdict ?? "").split(",").filter((v): v is Verdict => VERDICT_ORDER.includes(v as Verdict)),
  );
  const visibility = params.vis === "public" || params.vis === "private" ? params.vis : "all";
  const words = (params.q ?? "").trim().toLowerCase().split(/\s+/).filter(Boolean);
  const inScope = scoped.filter(
    (p) =>
      (verdicts.size === 0 || verdicts.has(p.map.verdict)) &&
      (visibility === "all" || p.map.visibility === visibility) &&
      words.every((w) => `${p.name} ${mapHaystack(p.map)}`.toLowerCase().includes(w)),
  );

  const keep = {
    view,
    account,
    verdict: params.verdict,
    vis: visibility,
    q: params.q,
  };
  const index = mapIndex(mapped);
  const asOf = mapped.map((p) => p.map.asOf).sort().at(-1);
  const unmapped = view === "all" ? await listUnmappedRepositories(session.workspaceId) : [];
  const others = everything.filter((p) => !p.map);
  const accountsHint =
    account === "all"
      ? accounts.filter((a) => a.login).map((a) => `${a.total} ${a.login}`).join(" · ")
      : `${scoped.filter((p) => p.map.visibility === "public").length} public · ${scoped.filter((p) => p.map.visibility === "private").length} private`;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Workspace"
        title="Projects"
        description="Every project you own: where it runs, how it ships, whether the ecosystem governs it, and whether it still earns its place."
        actions={
          <>
            <Link href="/pipelines" className="btn">
              <PlatformIcon name="github-actions" size={15} />
              Pipelines
            </Link>
            <Link href="/projects/new" className="btn btn--primary">
              <PlusIcon size={16} />
              New project
            </Link>
          </>
        }
      />

      <div className="flex flex-wrap items-end justify-between gap-3">
        <p className="max-w-[80ch] text-[0.8rem] text-faint">
          Map facts as of {asOf ?? "—"}, imported under Settings → Workspace. Live runs, pushes and
          resources come from your connected platforms.
        </p>
        <SelectFilter
          basePath="/projects"
          paramName="account"
          value={account}
          label="Account"
          preserve={{ ...keep, account: undefined }}
          options={[
            { value: "all", label: `All accounts · ${mapped.length}` },
            ...accounts.map((a) => ({
              value: a.login,
              label: `${a.login || "Only on your PC"} · ${a.total}`,
            })),
          ]}
        />
      </div>

      <MapSummary scoped={scoped} accountsHint={accountsHint} />

      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-[16rem] flex-1">
          <SearchField
            basePath="/projects"
            value={params.q ?? ""}
            preserve={{ ...keep, q: undefined }}
            placeholder="Name, service, workflow, secret…"
            label="Filter projects"
          />
        </div>
        {VERDICT_ORDER.map((v) => {
          const on = verdicts.has(v);
          const next = new Set(verdicts);
          if (on) next.delete(v);
          else next.add(v);
          const count = scoped.filter((p) => p.map.verdict === v).length;
          return (
            <Link
              key={v}
              href={hrefWith({ ...keep, verdict: [...next].join(",") || undefined })}
              aria-pressed={on}
              className={`pill ${on ? VERDICT_META[v].pill : "pill--plain"} gap-1.5 px-3 py-1.5`}
            >
              <PlatformIcon name={VERDICT_META[v].icon} size={12} />
              {VERDICT_META[v].label}
              <span className="tabular text-faint">{count}</span>
            </Link>
          );
        })}
        <SelectFilter
          basePath="/projects"
          paramName="vis"
          value={visibility}
          label="Visibility"
          preserve={{ ...keep, vis: undefined }}
          options={[
            { value: "all", label: "Public and private" },
            { value: "public", label: "Public" },
            { value: "private", label: "Private" },
          ]}
        />
        <span className="text-sm text-muted">
          Showing {inScope.length} of {scoped.length}
        </span>
      </div>

      <ViewTabs
        ariaLabel="Projects view"
        basePath="/projects"
        active={view}
        preserve={{ ...keep, view: undefined }}
        tabs={[
          { label: "Overview", value: "all" },
          { label: "Delivery", value: "delivery" },
          { label: "Systems", value: "systems" },
          { label: "Findings", value: "findings" },
          { label: "Table", value: "table" },
          { label: "Cards", value: "cards", count: everything.length },
        ]}
      />

      {view === "all" ? (
        <OverviewView inScope={inScope} accounts={account === "all" ? accounts : accounts.filter((a) => a.login === account)} />
      ) : null}
      {view === "delivery" ? <DeliveryView inScope={inScope} index={index} /> : null}
      {view === "systems" ? <SystemsView inScope={inScope} index={index} /> : null}
      {view === "findings" ? <FindingsView inScope={inScope} index={index} /> : null}
      {view === "table" ? (
        <TableView
          inScope={inScope}
          sort={TABLE_SORTS.includes(params.sort as TableSort) ? (params.sort as TableSort) : "verdict"}
          dir={params.dir === "desc" ? "desc" : "asc"}
          hrefFor={(sort, dir) => hrefWith({ ...keep, sort, dir })}
        />
      ) : null}

      {view === "all" && unmapped.length > 0 ? (
        <SectionCard
          title="On GitHub, not in your map yet"
          description="Repositories Forge discovered through your GitHub connection that no project covers. Add one to classify it."
          bodyClassName="divide-y divide-(--border)"
        >
          {unmapped.map((repo) => (
            <form key={repo.id} action={addRepositoryToMapAction} className="flex items-center gap-3 px-5 py-3">
              <input type="hidden" name="resourceId" value={repo.id} />
              <PlatformIcon name="github" size={16} />
              <span className="min-w-0 flex-1 truncate font-[600]">{repo.name}</span>
              <button type="submit" className="btn btn--sm">
                <PlusIcon size={14} />
                Add to map
              </button>
            </form>
          ))}
        </SectionCard>
      ) : null}

      {view === "all" && others.length > 0 ? (
        <section className="flex flex-col gap-3">
          <h2 className="title-lg">Other projects</h2>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {others.map((project) => (
              <ProjectCard key={project.id} project={project} />
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}

/** Forge's own card grid: every project, map or not. */
function CardsPage({
  everything,
  params,
  hasMap,
}: {
  everything: ProjectSummary[];
  params: Params;
  hasMap: boolean;
}) {
  const status: StatusFilter = STATUSES.includes(params.status as StatusFilter)
    ? (params.status as StatusFilter)
    : "all";
  const search = (params.q ?? "").trim().toLowerCase();
  const projects = everything.filter((p) => {
    if (status !== "all" && p.status !== status) return false;
    if (!search) return true;
    const haystack = `${p.name} ${p.description} ${p.slug} ${p.map ? mapHaystack(p.map) : ""}`.toLowerCase();
    return search.split(/\s+/).every((w) => haystack.includes(w));
  });
  const totalResources = projects.reduce((sum, p) => sum + p.resourceCount, 0);
  const totalCost = projects.reduce((sum, p) => sum + p.monthlyCost, 0);
  const view = hasMap ? "cards" : undefined;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Workspace"
        title="Projects"
        actions={
          <Link href="/projects/new" className="btn btn--primary">
            <PlusIcon size={16} />
            New project
          </Link>
        }
      />

      {hasMap ? (
        <Link href="/projects" className="btn btn--ghost btn--sm -ml-2 self-start">
          ← Back to the projects map
        </Link>
      ) : (
        <div className="surface-card flex flex-wrap items-center gap-4 p-4">
          <span className="flex h-10 w-10 items-center justify-center rounded-[0.8rem] border border-border bg-surface-strong">
            <PlatformIcon name="repo" size={18} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-[650]">Bring in your projects map</p>
            <p className="text-sm text-muted">
              Import every project you own, with how each one ships and whether it earns its place,
              and see them all here with live pipelines.
            </p>
          </div>
          <Link href="/settings/workspace#projects-map" className="btn btn--sm">
            Import the map
          </Link>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <ViewTabs
          tabs={[
            { label: "All", value: "all", count: everything.length },
            { label: "Active", value: "active", count: everything.filter((p) => p.status === "active").length },
            { label: "Archived", value: "archived", count: everything.filter((p) => p.status === "archived").length },
          ]}
          active={status}
          basePath="/projects"
          paramName="status"
          preserve={{ q: params.q, view }}
          ariaLabel="Project status"
        />
        <SearchField
          basePath="/projects"
          value={params.q ?? ""}
          preserve={{ status, view }}
          placeholder="Search projects"
          label="Search projects"
        />
      </div>

      {projects.length > 0 ? (
        <p className="text-sm text-muted">
          {pluralize(projects.length, "project")} · {pluralize(totalResources, "resource")}
          {totalCost > 0 ? ` · ${money(totalCost)} per month reported` : ""}
        </p>
      ) : null}

      {projects.length === 0 ? (
        <div className="surface-card">
          <EmptyState
            title={search ? "No projects match that search" : "No projects yet"}
            description={
              search
                ? "Try a different term, or clear the search to see everything."
                : "A project gathers the repositories, servers, databases and domains that make up one thing you have built."
            }
            action={
              search ? (
                <Link href="/projects" className="btn btn--sm">
                  Clear search
                </Link>
              ) : (
                <Link href="/projects/new" className="btn btn--primary">
                  <PlusIcon size={16} />
                  Create your first project
                </Link>
              )
            }
          />
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {projects.map((project) => (
            <ProjectCard key={project.id} project={project} />
          ))}
        </div>
      )}
    </div>
  );
}
