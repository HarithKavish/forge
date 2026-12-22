/**
 * Small pieces every projects-map view shares: the verdict mark, the owner
 * label, a link chip for a project, and the step markers.
 */

import Link from "next/link";

import type { ProjectMap, Verdict } from "@/lib/map/model";
import { stepWarns, type MapStep } from "@/lib/map/model";
import { MEMBERSHIP_META, VERDICT_META } from "@/lib/map/vocab";
import { PlatformIcon } from "@/components/ui/platform-icon";

export function VerdictIcon({ verdict, size = 14 }: { verdict: Verdict; size?: number }) {
  const meta = VERDICT_META[verdict];
  return (
    <span className={meta.tone} title={meta.label}>
      <PlatformIcon name={meta.icon} size={size} />
    </span>
  );
}

export function VerdictPill({ verdict }: { verdict: Verdict }) {
  const meta = VERDICT_META[verdict];
  return (
    <span className={`pill ${meta.pill}`}>
      <PlatformIcon name={meta.icon} size={12} />
      {meta.label}
    </span>
  );
}

export function MembershipPill({ map }: { map: ProjectMap }) {
  const meta = MEMBERSHIP_META[map.membership.state];
  return <span className="pill pill--plain">{meta.label}</span>;
}

export function Avatar({ login, size = 28 }: { login: string; size?: number }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a 28px avatar; next/image adds nothing here.
    <img
      src={`https://github.com/${encodeURIComponent(login)}.png?size=${size * 2}`}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      className="flex-none rounded-full border border-border bg-surface-strong"
    />
  );
}

export function OwnerLabel({ map }: { map: ProjectMap }) {
  if (!map.owner) {
    return (
      <span className="inline-flex items-center gap-1 text-xs text-faint">
        <PlatformIcon name="laptop" size={12} />
        Only on your PC
      </span>
    );
  }
  return (
    <span className="inline-flex min-w-0 items-center gap-1 text-xs text-faint">
      <PlatformIcon name={map.ownerType === "Organization" ? "organisation" : "person"} size={12} />
      <span className="truncate">{map.owner}</span>
    </span>
  );
}

export function ProjectChip({
  id,
  map,
  relation,
  showOwner = true,
}: {
  id?: string;
  map: ProjectMap;
  relation?: string;
  /** Off where the surroundings already name the account. */
  showOwner?: boolean;
}) {
  const body = (
    <>
      <VerdictIcon verdict={map.verdict} size={12} />
      <span className="shrink-0 whitespace-nowrap font-[600] text-text">{map.name}</span>
      {showOwner && map.owner ? <span className="min-w-0 truncate text-faint">{map.owner}</span> : null}
      {map.visibility === "private" ? (
        <span className="shrink-0 text-faint" title="Private">
          <PlatformIcon name="lock" size={11} />
        </span>
      ) : null}
      {relation ? <span className="min-w-0 truncate text-muted">· {relation}</span> : null}
    </>
  );
  const className =
    "inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 py-1 text-xs";
  return id ? (
    <Link href={`/projects/${id}`} className={`${className} hover:border-border-strong hover:bg-surface-soft`} title={map.summary}>
      {body}
    </Link>
  ) : (
    <span className={className}>{body}</span>
  );
}

export function StepMark({ step }: { step: MapStep }) {
  if (stepWarns(step)) {
    return (
      <span className="text-warning" title="Has a problem">
        <PlatformIcon name="attention" size={11} />
      </span>
    );
  }
  if (step.probe) {
    const ok = step.probe.ok !== false;
    return (
      <span className={ok ? "text-healthy" : "text-error"} title={ok ? "Answers" : "Not answering"}>
        <PlatformIcon name={ok ? "keep" : "redundant"} size={11} />
      </span>
    );
  }
  return null;
}

export function Fact({
  children,
  tone,
  icon,
}: {
  children: React.ReactNode;
  tone?: "ok" | "bad" | "warn";
  icon?: string;
}) {
  const toneClass =
    tone === "ok"
      ? "border-(--status-healthy-border) bg-(--status-healthy-bg) text-healthy"
      : tone === "bad"
        ? "border-(--status-error-border) bg-(--status-error-bg) text-error"
        : tone === "warn"
          ? "border-(--status-warning-border) bg-(--status-warning-bg) text-warning"
          : "border-border bg-surface-sunken text-muted";
  return (
    <span className={`inline-flex max-w-full items-center gap-1 rounded-md border px-1.5 py-0.5 text-[0.72rem] leading-tight ${toneClass}`}>
      {icon ? <PlatformIcon name={icon} size={11} /> : null}
      <span className="truncate">{children}</span>
    </span>
  );
}
