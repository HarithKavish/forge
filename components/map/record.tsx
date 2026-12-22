/** A project's map record: what it is, what to do with it, and what it touches. */

import { DetailRow, SectionCard } from "@/components/ui/page";
import { PlatformIcon } from "@/components/ui/platform-icon";
import type { ProjectMap } from "@/lib/map/model";
import {
  MEMBERSHIP_META,
  MEMBERSHIP_ORDER,
  REDUNDANCY_LABEL,
  VERDICT_META,
  VERDICT_ORDER,
  mapDate,
} from "@/lib/map/vocab";
import { ProjectChip } from "./bits";
import { FlowStrip } from "./chains";
import { ClassificationForm } from "./classification-form";
import { mapIndex, type MappedProject } from "./views";

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="eyebrow mb-2">{title}</h3>
      {children}
    </div>
  );
}

export function MapRecord({
  projectId,
  map,
  all,
}: {
  projectId: string;
  map: ProjectMap;
  all: MappedProject[];
}) {
  const { byKey } = mapIndex(all);
  const chip = (key: string, relation?: string) => {
    const hit = byKey.get(key);
    return hit ? <ProjectChip key={`${key}-${relation}`} id={hit.id} map={hit.map} relation={relation} showOwner={hit.map.owner !== map.owner} /> : null;
  };
  const inbound = all.flatMap((p) =>
    p.map.relations.filter((r) => r.to === map.key).map((r) => ({ from: p.map.key, label: r.label })),
  );
  const clusters = [...new Map(all.map((p) => [p.map.cluster.id, p.map.cluster])).values()]
    .sort((a, b) => a.order - b.order)
    .map((c) => ({ value: c.id, label: c.label }));
  const facts: [string, React.ReactNode][] = [
    ["Default branch", map.defaultBranch],
    ["Languages", map.languages.join(", ") || map.language],
    ["Created", map.created ? mapDate(map.created) : null],
    ["Last commit", map.lastReal ? `${mapDate(map.lastReal)}${map.lastRealMessage ? ` · ${map.lastRealMessage}` : ""}` : null],
    ["Commits", map.commits],
    ["Latest release", map.latestRelease],
    ["Ecosystem role", map.membership.role],
    ["Why", map.membership.reason],
    ["Folder", map.local?.path],
    ["Size", map.local?.size],
    ["Facts as of", mapDate(map.asOf)],
  ];
  const shown = facts.filter(([, v]) => v !== null && v !== undefined && v !== "");

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <SectionCard title="About">
        <div className="flex flex-col gap-5">
          <p className="max-w-[72ch] text-pretty leading-relaxed">
            {map.summary || map.description || "No summary yet."}
          </p>
          {map.action ? (
            <div className="surface-inset px-4 py-3 text-sm">
              <span className="font-[650]">Next: </span>
              {map.action}
            </div>
          ) : null}
          {map.recommend ? <p className="text-sm text-muted">{map.recommend}</p> : null}
          {map.redundancy.kind !== "none" ? (
            <Block title={REDUNDANCY_LABEL[map.redundancy.kind] ?? map.redundancy.kind}>
              {map.redundancy.why ? <p className="mb-2 text-sm text-muted">{map.redundancy.why}</p> : null}
              <div className="flex flex-wrap gap-1.5">{map.redundancy.with.map((k) => chip(k))}</div>
            </Block>
          ) : null}
          {map.delivery.length > 0 ? (
            <Block title="How it ships">
              <div className="flex flex-col gap-2">
                {map.delivery.map((p, i) => (
                  <FlowStrip key={`${p.label}-${i}`} pipeline={p} />
                ))}
              </div>
            </Block>
          ) : null}
          {map.findings.length > 0 ? (
            <Block title="Findings">
              <ul className="flex flex-col gap-3">
                {map.findings.map((f) => (
                  <li key={f.title} className="text-sm">
                    <p className={`flex items-center gap-1.5 font-[650] ${f.level === "attention" ? "text-warning" : ""}`}>
                      <PlatformIcon name="attention" size={13} />
                      {f.title.replace("{n}", String(f.keys.length))}
                    </p>
                    <p className="mt-0.5 text-muted">{f.body}</p>
                  </li>
                ))}
              </ul>
            </Block>
          ) : null}
          {map.notes.length > 0 ? (
            <Block title="Notes">
              <ul className="flex list-disc flex-col gap-1 pl-5 text-sm text-muted">
                {map.notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            </Block>
          ) : null}
          {map.relations.length + inbound.length > 0 ? (
            <Block title="Connected projects">
              <div className="flex flex-wrap gap-1.5">
                {map.relations.map((r) => chip(r.to, r.label))}
                {inbound.map((r) => chip(r.from, `${r.label} this`))}
              </div>
            </Block>
          ) : null}
          <details className="border-t border-border pt-4">
            <summary className="cursor-pointer text-sm font-[650]">Edit classification</summary>
            <ClassificationForm
              projectId={projectId}
              verdict={map.verdict}
              membership={map.membership.state}
              cluster={map.cluster.id}
              summary={map.summary ?? ""}
              action={map.action ?? ""}
              verdicts={VERDICT_ORDER.map((v) => ({ value: v, label: VERDICT_META[v].label }))}
              memberships={MEMBERSHIP_ORDER.map((m) => ({ value: m, label: MEMBERSHIP_META[m].label }))}
              clusters={clusters}
            />
          </details>
        </div>
      </SectionCard>

      <SectionCard title="Facts">
        <dl>
          {shown.map(([label, value]) => (
            <DetailRow key={label} label={label}>
              <span className="break-words">{value}</span>
            </DetailRow>
          ))}
        </dl>
        {map.urls.length + map.uses.length + map.cloud.length > 0 ? (
          <div className="mt-5 flex flex-col gap-5">
            {map.urls.length > 0 ? (
              <Block title="Links">
                <ul className="flex flex-col gap-1 text-sm">
                  {map.urls.map((u) => (
                    <li key={u.url} className="truncate">
                      <a href={u.url} target="_blank" rel="noopener noreferrer" className="hover:underline">
                        {u.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </Block>
            ) : null}
            {map.uses.length > 0 ? (
              <Block title="Uses">
                <ul className="flex flex-col gap-1.5 text-sm">
                  {map.uses.map((u) => (
                    <li key={u.name} className="flex items-start gap-2">
                      <PlatformIcon name={u.icon} size={14} className="mt-0.5 flex-none" />
                      <span>
                        {u.name}
                        {u.detail ? <span className="text-muted"> · {u.detail}</span> : null}
                      </span>
                    </li>
                  ))}
                </ul>
              </Block>
            ) : null}
            {map.cloud.length > 0 ? (
              <Block title="Cloud resources">
                <ul className="flex flex-col gap-1.5 text-sm">
                  {map.cloud.map((c, i) => (
                    <li key={`${c.name}-${i}`}>
                      <span className="font-[600]">{c.name}</span>
                      <span className="text-muted">
                        {" "}
                        · {[c.provider, c.kind, c.account, c.note].filter(Boolean).join(" · ")}
                      </span>
                    </li>
                  ))}
                </ul>
              </Block>
            ) : null}
          </div>
        ) : null}
      </SectionCard>
    </div>
  );
}
