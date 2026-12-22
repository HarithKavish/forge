/**
 * A delivery chain, read left to right in delivery order: the repository and
 * branch, what builds and deploys it, any artifact or registry, where it runs,
 * and the address people reach.
 *
 * Two densities: FlowStrip for a row in a long list, DeliveryChain for the
 * full record with every fact a step carries.
 */

import { stepWarns, type MapPipeline, type MapStep } from "@/lib/map/model";
import { KIND_LABEL, WHERE_LABEL, mapDate, triggerText } from "@/lib/map/vocab";
import { PlatformIcon } from "@/components/ui/platform-icon";
import { Fact, StepMark } from "./bits";

function stepTitle(step: MapStep): string {
  const bits = [`${KIND_LABEL[step.kind]}: ${step.name}`];
  if (step.detail) bits.push(step.detail);
  if (step.where) bits.push(`(${WHERE_LABEL[step.where] ?? step.where})`);
  if (step.statusNote) bits.push(`Problem: ${step.statusNote}`);
  if (step.probe) {
    bits.push(
      step.probe.ok !== false
        ? `answers ${step.probe.status ?? ""}${step.api ? " (an API: nothing at its root)" : ""}`
        : `answers ${step.probe.status ?? "nothing"}`,
    );
  }
  if (step.run?.last) bits.push(`last run ${step.run.last.conclusion ?? "unknown"} on ${mapDate(step.run.last.at)}`);
  return bits.join(" · ");
}

function Arrow() {
  return (
    <span className="flex-none text-faint" aria-hidden="true">
      <PlatformIcon name="arrow" size={12} />
    </span>
  );
}

export function FlowStrip({ pipeline }: { pipeline: MapPipeline }) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
      <span className="mr-1 text-[0.68rem] font-[650] uppercase tracking-[0.12em] text-faint">
        {pipeline.label}
      </span>
      {pipeline.steps.map((step, index) => {
        const warn = stepWarns(step);
        return (
          <span key={`${step.kind}-${index}`} className="inline-flex items-center gap-1.5">
            {index > 0 ? <Arrow /> : null}
            <span
              className={`inline-flex max-w-[15rem] items-center gap-1.5 rounded-full border px-2 py-0.5 text-[0.74rem] ${
                warn ? "border-(--status-warning-border) bg-(--status-warning-bg)" : "border-border bg-surface"
              }`}
              title={stepTitle(step)}
            >
              <PlatformIcon name={step.icon} size={13} />
              <span className="sr-only">
                {KIND_LABEL[step.kind]}: {step.name}
                {warn ? ", has a problem" : ""}.
              </span>
              <span className="truncate" aria-hidden="true">
                {step.short || step.name}
              </span>
              <StepMark step={step} />
            </span>
          </span>
        );
      })}
    </div>
  );
}

function StepFacts({ step }: { step: MapStep }) {
  const facts: React.ReactNode[] = [];
  if (step.workflow) facts.push(<Fact key="wf" icon="github-actions">{step.workflow}</Fact>);
  for (const text of triggerText(step.run)) {
    facts.push(
      <Fact key={`t-${text}`} icon={text.startsWith("schedule") ? "clock" : undefined}>
        {text}
      </Fact>,
    );
  }
  for (const secret of step.run?.secrets ?? []) {
    facts.push(<Fact key={`s-${secret}`} icon="secret">{secret}</Fact>);
  }
  if (step.run?.last) {
    const c = step.run.last.conclusion;
    facts.push(
      <Fact
        key="last"
        tone={c === "success" ? "ok" : c === "failure" ? "bad" : "warn"}
        icon={c === "success" ? "keep" : c === "failure" ? "redundant" : "clock"}
      >
        last run {c ?? "unknown"} · {mapDate(step.run.last.at)}
      </Fact>,
    );
  }
  if (step.probe) {
    const ok = step.probe.ok !== false;
    facts.push(
      <Fact key="probe" tone={ok ? "ok" : "bad"} icon={ok ? "keep" : "redundant"}>
        {ok
          ? step.api && step.probe.status === 404
            ? "API: nothing at its root"
            : `answers ${step.probe.status ?? ""}`
          : `answers ${step.probe.status ?? "nothing"}`}
      </Fact>,
    );
  }
  if (step.statusNote) facts.push(<Fact key="note" tone="warn" icon="attention">{step.statusNote}</Fact>);
  return facts.length ? <div className="mt-2 flex flex-wrap gap-1">{facts}</div> : null;
}

export function DeliveryChain({ pipeline }: { pipeline: MapPipeline }) {
  return (
    <div className="min-w-0">
      <p className="mb-2 text-[0.82rem] font-[650]">{pipeline.label}</p>
      <ol
        className="flex flex-wrap items-start gap-2"
        aria-label={`${pipeline.label}: ${pipeline.steps.map((s) => s.name).join(", then ")}`}
      >
        {pipeline.steps.map((step, index) => {
          const warn = stepWarns(step);
          const name =
            step.kind === "source" && step.branch ? `${step.name} · ${step.branch}` : step.name;
          return (
            <li key={`${step.kind}-${index}`} className="flex items-center gap-1.5">
              {index > 0 ? (
                <span className="flex items-center text-faint" aria-hidden="true">
                  <PlatformIcon name="arrow" size={13} />
                </span>
              ) : null}
              <div
                className={`surface-inset flex w-[12rem] min-w-0 flex-col px-3 py-2.5 ${
                  warn ? "ring-1 ring-(--status-warning-border)" : ""
                }`}
              >
                <div className="flex items-center gap-2">
                  <PlatformIcon name={step.icon} size={16} />
                  <span className="truncate text-[0.66rem] font-[650] uppercase tracking-[0.12em] text-faint">
                    {KIND_LABEL[step.kind]}
                    {step.where ? ` · ${WHERE_LABEL[step.where] ?? step.where}` : ""}
                  </span>
                </div>
                {step.url ? (
                  <a
                    href={step.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-1.5 truncate text-[0.88rem] font-[650] hover:underline"
                  >
                    {name}
                  </a>
                ) : (
                  <span className="mt-1.5 truncate text-[0.88rem] font-[650]">{name}</span>
                )}
                {step.detail ? (
                  <span className="mt-0.5 text-[0.78rem] leading-snug text-muted">{step.detail}</span>
                ) : null}
                <StepFacts step={step} />
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
