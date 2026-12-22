/**
 * The projects map's views, as server components. Each takes the projects in
 * scope (already filtered) plus the full set, so links and connections to a
 * project outside the current filter still resolve.
 */

import Link from "next/link";

import type { ProjectSummary } from "@/lib/data/types";
import { daysSince, type MapCloudItem, type ProjectMap } from "@/lib/map/model";
import {
  HOST_PLATFORM,
  ICON_LEGEND,
  MEMBERSHIP_META,
  MEMBERSHIP_ORDER,
  PLATFORMS,
  VERDICT_META,
  VERDICT_ORDER,
  agoText,
  mapDate,
} from "@/lib/map/vocab";
import { PlatformIcon } from "@/components/ui/platform-icon";
import { Avatar, OwnerLabel, ProjectChip, VerdictIcon } from "./bits";
import { DeliveryChain, FlowStrip } from "./chains";

export type MappedProject = ProjectSummary & { map: ProjectMap };

export interface MapIndex {
  byKey: Map<string, MappedProject>;
}

export function mapIndex(all: MappedProject[]): MapIndex {
  return { byKey: new Map(all.map((p) => [p.map.key, p])) };
}

export const sortProjects = (list: MappedProject[]) =>
  [...list].sort(
    (a, b) =>
      VERDICT_ORDER.indexOf(a.map.verdict) - VERDICT_ORDER.indexOf(b.map.verdict) ||
      a.map.name.localeCompare(b.map.name, "en", { sensitivity: "base" }),
  );

function ViewLead({ children }: { children: React.ReactNode }) {
  return <p className="max-w-[72ch] text-pretty text-sm leading-relaxed text-muted">{children}</p>;
}

function Count({ n }: { n: number }) {
  return <span className="tabular rounded-full bg-surface-soft px-2 py-0.5 text-xs text-muted">{n}</span>;
}

/** Last real change: GitHub's push date when Forge has it, else the map's. */
function lastTouched(project: MappedProject): number | null {
  return daysSince(project.lastActivityAt ?? project.map.lastReal ?? project.map.pushed);
}

function NameCell({ project, owner = true }: { project: MappedProject; owner?: boolean }) {
  const { map } = project;
  const age = lastTouched(project);
  return (
    <div className="min-w-0">
      <div className="flex min-w-0 items-center gap-1.5">
        <VerdictIcon verdict={map.verdict} />
        <Link href={`/projects/${project.id}`} className="truncate font-[650] hover:underline">
          {map.name}
        </Link>
        {map.visibility === "private" ? (
          <span className="text-faint" title="Private">
            <PlatformIcon name="lock" size={12} />
          </span>
        ) : null}
      </div>
      <div className="mt-0.5">
        {owner ? (
          <OwnerLabel map={map} />
        ) : (
          <span className={`text-xs ${age !== null && age > 365 ? "text-faint" : "text-muted"}`}>
            {age === null ? "No activity recorded" : `Changed ${agoText(age)}`}
          </span>
        )}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Overview                                                                    */
/* -------------------------------------------------------------------------- */

function ProjectRow({ project }: { project: MappedProject }) {
  const { map } = project;
  return (
    <li className="grid gap-3 px-5 py-3.5 md:grid-cols-[13rem_minmax(0,1fr)] xl:grid-cols-[13rem_minmax(0,0.9fr)_minmax(0,1.4fr)]">
      <NameCell project={project} owner={false} />
      <p className="line-clamp-3 text-[0.86rem] leading-snug text-muted" title={map.summary}>
        {map.summary || map.description || ""}
      </p>
      <div className="flex min-w-0 flex-col gap-1.5 md:col-span-2 xl:col-span-1">
        {map.delivery.length > 0 ? (
          map.delivery.map((pipeline, i) => <FlowStrip key={`${pipeline.label}-${i}`} pipeline={pipeline} />)
        ) : (
          <span className="text-xs text-faint">No delivery: source only.</span>
        )}
      </div>
    </li>
  );
}

export function OverviewView({
  inScope,
  accounts,
}: {
  inScope: MappedProject[];
  accounts: { login: string; type?: string; total: number }[];
}) {
  return (
    <div className="flex flex-col gap-8">
      <ViewLead>
        Each account on its own, then ecosystem membership, then what each project is part of.
        Every row shows how it ships, left to right: source, build, artifact, where it runs,
        address. Hover a step for detail; open a name for the full record.
      </ViewLead>
      {accounts.map((account) => {
        const mine = inScope.filter((p) => (p.map.owner ?? "") === account.login);
        if (mine.length === 0) return null;
        const counts = MEMBERSHIP_ORDER.map(
          (z) => `${mine.filter((p) => p.map.membership.state === z).length} ${MEMBERSHIP_META[z].label.toLowerCase()}`,
        ).join(" · ");
        return (
          <section key={account.login || "local"} className="flex flex-col gap-5">
            <header className="flex items-center gap-3 border-b border-border pb-3">
              {account.login ? <Avatar login={account.login} size={36} /> : (
                <span className="flex h-9 w-9 items-center justify-center rounded-full border border-border text-muted">
                  <PlatformIcon name="laptop" size={16} />
                </span>
              )}
              <div className="min-w-0">
                <h2 className="title-lg">{account.login || "Only on your PC"}</h2>
                <p className="text-sm text-muted">
                  {account.login
                    ? `${account.type === "Organization" ? "Organisation" : "Personal account"} · ${mine.length} shown · ${counts}`
                    : "Projects with no repository"}
                </p>
              </div>
            </header>
            {MEMBERSHIP_ORDER.map((zone) => {
              const inZone = mine.filter((p) => p.map.membership.state === zone);
              if (inZone.length === 0) return null;
              const clusters = [...new Map(inZone.map((p) => [p.map.cluster.id, p.map.cluster])).values()].sort(
                (a, b) => a.order - b.order,
              );
              return (
                <div key={zone} className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <h3 className="text-[1.02rem] font-[700]">{MEMBERSHIP_META[zone].label}</h3>
                    <Count n={inZone.length} />
                    <p className="text-sm text-muted">{MEMBERSHIP_META[zone].blurb}</p>
                  </div>
                  {clusters.map((cluster) => {
                    const list = sortProjects(inZone.filter((p) => p.map.cluster.id === cluster.id));
                    return (
                      <article key={cluster.id} className="surface-card overflow-hidden">
                        <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-border px-5 py-3">
                          <h4 className="eyebrow">{cluster.label}</h4>
                          <Count n={list.length} />
                          {cluster.blurb ? <span className="text-xs text-muted">{cluster.blurb}</span> : null}
                        </header>
                        <ul className="divide-y divide-(--border)">
                          {list.map((project) => (
                            <ProjectRow key={project.id} project={project} />
                          ))}
                        </ul>
                      </article>
                    );
                  })}
                </div>
              );
            })}
          </section>
        );
      })}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Delivery                                                                    */
/* -------------------------------------------------------------------------- */

function CloudResources({ inScope, index }: { inScope: MappedProject[]; index: MapIndex }) {
  const groups = new Map<string, { title: string; icon: string; items: { item: MapCloudItem; project: MappedProject }[] }>();
  for (const project of inScope) {
    for (const item of project.map.cloud) {
      const title = item.account ? `${item.kind} · ${item.account}` : item.provider;
      const icon =
        item.kind === "D1"
          ? "database"
          : item.kind === "Pages"
            ? "cf-pages"
            : item.kind === "Workers"
              ? "cf-workers"
              : item.provider.startsWith("Vercel")
                ? "vercel"
                : item.provider.startsWith("Render")
                  ? "render"
                  : "server";
      const group = groups.get(title) ?? { title, icon, items: [] };
      group.items.push({ item, project });
      groups.set(title, group);
    }
  }
  if (groups.size === 0) return null;
  const checked = inScope[0]?.map.asOf;
  return (
    <section className="flex flex-col gap-3">
      <h2 className="title-lg">Cloud resources{checked ? `, as of ${mapDate(checked)}` : ""}</h2>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {[...groups.values()].map((group) => (
          <article key={group.title} className="surface-card p-4">
            <h3 className="flex items-center gap-2 text-[0.92rem] font-[650]">
              <PlatformIcon name={group.icon} size={16} />
              <span className="flex-1">{group.title}</span>
              <Count n={group.items.length} />
            </h3>
            <ul className="mt-3 flex flex-col gap-2">
              {group.items.map(({ item, project }) => (
                <li key={`${item.name}-${project.id}`} className="flex flex-col gap-1 text-sm">
                  <span className="flex flex-wrap items-center gap-1.5">
                    <code className="font-mono text-[0.8rem]">{item.name}</code>
                    <ProjectChip id={index.byKey.get(project.map.key)?.id} map={project.map} />
                  </span>
                  {item.note ? <span className="text-xs text-muted">{item.note}</span> : null}
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>
    </section>
  );
}

export function DeliveryView({ inScope, index }: { inScope: MappedProject[]; index: MapIndex }) {
  const local = inScope.filter((p) => p.map.kind === "local");
  return (
    <div className="flex flex-col gap-6">
      <ViewLead>
        Grouped by where each thing ends up. Every chain reads left to right in delivery order: the
        repository and branch, what builds and deploys it (with the secrets it needs and its last
        run), any artifact or registry, where it runs, and the address people reach. A project that
        ships two things appears under each.
      </ViewLead>
      <details className="surface-card px-5 py-3">
        <summary className="flex cursor-pointer items-center gap-2 text-sm text-muted">
          <PlatformIcon name="info" size={14} />
          What the icons mean
        </summary>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {ICON_LEGEND.map(([title, items]) => (
            <div key={title}>
              <h3 className="eyebrow mb-2">{title}</h3>
              <ul className="flex flex-col gap-1.5 text-sm">
                {items.map(([icon, text]) => (
                  <li key={`${title}-${icon}`} className="flex items-center gap-2">
                    <PlatformIcon name={icon} size={14} />
                    {text}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </details>

      {PLATFORMS.map((platform) => {
        const rows = sortProjects(
          inScope.filter((p) => p.map.kind === "repository" && p.map.platforms.includes(platform.key)),
        );
        if (rows.length === 0) return null;
        return (
          <article key={platform.key} className="surface-card overflow-hidden">
            <header className="flex items-center gap-3 border-b border-border px-5 py-3.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-[0.7rem] border border-border bg-surface-strong">
                <PlatformIcon name={platform.icon} size={17} />
              </span>
              <h3 className="title-lg flex-1">{platform.label}</h3>
              <Count n={rows.length} />
            </header>
            <ul className="divide-y divide-(--border)">
              {rows.map((project) => {
                const pipelines = project.map.delivery.filter((pipeline) =>
                  pipeline.steps.some((s) => s.kind === "host" && HOST_PLATFORM[s.icon] === platform.key),
                );
                return (
                  <li key={project.id} className="grid gap-4 px-5 py-4 lg:grid-cols-[13rem_minmax(0,1fr)]">
                    <div className="flex flex-col gap-1">
                      <NameCell project={project} />
                      <span className="text-xs text-faint">
                        {MEMBERSHIP_META[project.map.membership.state].label}
                      </span>
                    </div>
                    <div className="flex min-w-0 flex-col gap-4">
                      {(pipelines.length ? pipelines : project.map.delivery).map((pipeline, i) => (
                        <DeliveryChain key={`${pipeline.label}-${i}`} pipeline={pipeline} />
                      ))}
                      {project.map.delivery.length === 0 ? (
                        <span className="text-sm text-faint">No delivery recorded.</span>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          </article>
        );
      })}

      <CloudResources inScope={inScope} index={index} />

      {local.length > 0 ? (
        <section className="flex flex-col gap-3">
          <h2 className="title-lg">Only on your PC: {local.length} with no repository</h2>
          <div className="grid gap-3 md:grid-cols-2">
            {local.map((project) => (
              <article key={project.id} className="surface-card flex flex-col gap-1.5 p-4 text-sm">
                <Link href={`/projects/${project.id}`} className="flex items-center gap-2 font-[650] hover:underline">
                  <PlatformIcon name="laptop" size={15} />
                  {project.map.name}
                </Link>
                <span className="text-muted">{project.map.summary}</span>
                {project.map.local ? (
                  <span className="font-mono text-[0.76rem] text-faint">
                    {project.map.local.path}
                    {project.map.local.modified ? ` · modified ${mapDate(project.map.local.modified)}` : ""}
                    {project.map.local.size ? ` · ${project.map.local.size}` : ""}
                  </span>
                ) : null}
                {project.map.local?.risk ? <span className="text-warning">{project.map.local.risk}</span> : null}
              </article>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Systems                                                                     */
/* -------------------------------------------------------------------------- */

export function SystemsView({
  inScope,
  index,
}: {
  inScope: MappedProject[];
  index: MapIndex;
}) {
  const visible = new Set(inScope.map((p) => p.map.key));
  const hubs = [...index.byKey.values()].filter((p) => p.map.system);
  return (
    <div className="flex flex-col gap-4">
      <ViewLead>
        The few places where projects depend on each other. Each hub is on the left; beside it are
        the projects that depend on it and how. Projects outside the chosen account or filters are
        dimmed, not removed, so the shape stays true.
      </ViewLead>
      {hubs.length === 0 ? <p className="text-sm text-muted">No systems in this map.</p> : null}
      <div className="grid items-start gap-4 xl:grid-cols-2">
        {hubs.map((hub) => {
          const system = hub.map.system!;
          const members = system.members
            .map((m) => ({ ...m, project: index.byKey.get(m.to) }))
            .filter((m) => m.project);
          return (
            <article key={system.id} className="surface-card p-5">
              <h3 className="title-lg">{system.label}</h3>
              <p className="mt-1 text-sm text-muted">{system.blurb}</p>
              <div className="mt-4 grid gap-4 sm:grid-cols-[minmax(0,0.75fr)_minmax(0,1.25fr)] sm:items-start">
                <div className={visible.has(hub.map.key) ? "" : "opacity-45"}>
                  <p className="eyebrow mb-2">Hub</p>
                  <ProjectChip id={hub.id} map={hub.map} showOwner={false} />
                </div>
                <ul className="flex flex-col gap-1.5 border-l border-border pl-4">
                  {members.map((m) => (
                    <li key={m.to} className={visible.has(m.to) ? "" : "opacity-45"}>
                      <ProjectChip
                        id={m.project!.id}
                        map={m.project!.map}
                        relation={m.label}
                        showOwner={m.project!.map.owner !== hub.map.owner}
                      />
                    </li>
                  ))}
                </ul>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Findings                                                                    */
/* -------------------------------------------------------------------------- */

export function FindingsView({ inScope, index }: { inScope: MappedProject[]; index: MapIndex }) {
  const visible = new Set(inScope.map((p) => p.map.key));
  const seen = new Map<string, { level: string; title: string; body: string; keys: string[] }>();
  for (const project of inScope) {
    for (const finding of project.map.findings) {
      if (!seen.has(finding.title)) seen.set(finding.title, finding);
    }
  }
  const findings = [...seen.values()].sort((a, b) => Number(b.level === "attention") - Number(a.level === "attention"));
  return (
    <div className="flex flex-col gap-4">
      <ViewLead>
        What the research turned up that is worth acting on, for the chosen account. Each item names
        the projects involved.
      </ViewLead>
      {findings.length === 0 ? <p className="text-sm text-muted">Nothing for this selection.</p> : null}
      <ol className="grid gap-3 xl:grid-cols-2">
        {findings.map((finding) => {
          const projects = finding.keys
            .filter((k) => visible.has(k))
            .map((k) => index.byKey.get(k))
            .filter((p): p is MappedProject => Boolean(p));
          const attention = finding.level === "attention";
          return (
            <li key={finding.title} className="surface-card flex flex-col gap-2 p-5">
              <span className={`flex items-center gap-1.5 text-xs font-[650] ${attention ? "text-warning" : "text-muted"}`}>
                <PlatformIcon name={attention ? "attention" : "info"} size={13} />
                {attention ? "Needs attention" : "Worth knowing"}
              </span>
              <h3 className="text-[0.98rem] font-[650] text-pretty">
                {finding.title.replace("{n}", String(projects.length))}
              </h3>
              <p className="text-sm leading-relaxed text-muted">{finding.body}</p>
              {projects.length ? (
                <ul className="mt-1 flex flex-wrap gap-1.5">
                  {sortProjects(projects).map((p) => (
                    <li key={p.id}>
                      <ProjectChip id={p.id} map={p.map} />
                    </li>
                  ))}
                </ul>
              ) : null}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Table                                                                       */
/* -------------------------------------------------------------------------- */

export const TABLE_SORTS = ["name", "account", "verdict", "membership", "cluster", "visibility", "commit"] as const;
export type TableSort = (typeof TABLE_SORTS)[number];

export function TableView({
  inScope,
  sort,
  dir,
  hrefFor,
}: {
  inScope: MappedProject[];
  sort: TableSort;
  dir: "asc" | "desc";
  hrefFor: (sort: TableSort, dir: "asc" | "desc") => string;
}) {
  const factor = dir === "asc" ? 1 : -1;
  const key = (p: MappedProject): string | number => {
    switch (sort) {
      case "account":
        return p.map.owner ?? "";
      case "verdict":
        return VERDICT_ORDER.indexOf(p.map.verdict);
      case "membership":
        return MEMBERSHIP_ORDER.indexOf(p.map.membership.state);
      case "cluster":
        return p.map.cluster.label;
      case "visibility":
        return p.map.visibility ?? "";
      case "commit":
        return -(daysSince(p.lastActivityAt ?? p.map.lastReal) ?? 99999);
      default:
        return p.map.name.toLowerCase();
    }
  };
  const rows = [...inScope].sort((a, b) => {
    const x = key(a);
    const y = key(b);
    return factor * (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "en", { numeric: true }));
  });
  const head = (label: string, column: TableSort) => {
    const active = sort === column;
    const next = active && dir === "asc" ? "desc" : "asc";
    return (
      <th scope="col" aria-sort={active ? (dir === "asc" ? "ascending" : "descending") : undefined}>
        <Link href={hrefFor(column, next)} className="inline-flex items-center gap-1 hover:text-text">
          {label}
          {active ? <span aria-hidden="true">{dir === "asc" ? "↑" : "↓"}</span> : null}
        </Link>
      </th>
    );
  };
  return (
    <div className="surface-card table-scroll">
      <table className="data-table">
        <caption className="sr-only">{rows.length} projects. Sort with the column headings.</caption>
        <thead>
          <tr>
            {head("Project", "name")}
            {head("Account", "account")}
            {head("Verdict", "verdict")}
            {head("Membership", "membership")}
            {head("Part of", "cluster")}
            {head("Visibility", "visibility")}
            <th scope="col">Delivers to</th>
            {head("Last commit", "commit")}
            <th scope="col">Recommended action</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => {
            const last = p.lastActivityAt ?? p.map.lastReal ?? undefined;
            return (
              <tr key={p.id}>
                <td>
                  <Link
                    href={`/projects/${p.id}`}
                    title={p.map.name}
                    className="block max-w-[13rem] truncate font-[650] hover:underline"
                  >
                    {p.map.name}
                  </Link>
                </td>
                <td>{p.map.owner ?? "—"}</td>
                <td>
                  <span className={`inline-flex items-center gap-1 ${VERDICT_META[p.map.verdict].tone}`}>
                    <PlatformIcon name={VERDICT_META[p.map.verdict].icon} size={12} />
                    {VERDICT_META[p.map.verdict].label}
                  </span>
                </td>
                <td className="min-w-[10rem]">
                  {MEMBERSHIP_META[p.map.membership.state].label}
                  {p.map.membership.role ? ` · ${p.map.membership.role}` : ""}
                </td>
                <td className="min-w-[9rem]">{p.map.cluster.label}</td>
                <td>{p.map.visibility ?? "—"}</td>
                <td>
                  <span className="flex flex-col gap-1">
                    {p.map.platforms.map((key) => {
                      const platform = PLATFORMS.find((x) => x.key === key);
                      return (
                        <span key={key} className="inline-flex items-center gap-1 whitespace-nowrap text-xs" title={platform?.label ?? key}>
                          <PlatformIcon name={platform?.icon ?? "none"} size={12} />
                          {platform?.label ?? key}
                        </span>
                      );
                    })}
                  </span>
                </td>
                <td className="whitespace-nowrap">
                  {last ? mapDate(last) : "—"}
                  {last ? <div className="text-xs text-faint">{agoText(daysSince(last))}</div> : null}
                </td>
                <td className="min-w-[18rem] text-[0.82rem] text-muted">{p.map.action ?? ""}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
