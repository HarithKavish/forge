/** Live pipeline state, drawn the same way on a project and on the Pipelines page. */

import { SectionCard } from "@/components/ui/page";
import { PlatformIcon } from "@/components/ui/platform-icon";
import { relativeTime } from "@/lib/format";
import { canDispatch, mapWorkflows, type ProjectMap } from "@/lib/map/model";
import { triggerText } from "@/lib/map/vocab";
import { fleetConfig, fleetMayServe } from "@/lib/pipelines/fleet";
import { latestByWorkflow, liveRepoState, type LiveRepoState } from "@/lib/pipelines/live";
import type { FleetPipelineState, FleetStep, WorkflowRun } from "@/lib/providers/github/actions";
import { RerunFailed, RunWorkflow, RunnerSwitch } from "./controls";

type Tone = "healthy" | "error" | "syncing" | "neutral";

function runTone(run: WorkflowRun): [Tone, string] {
  if (run.status !== "completed") return ["syncing", run.status.replace(/_/g, " ")];
  if (run.conclusion === "success") return ["healthy", "passed"];
  if (run.conclusion === "failure" || run.conclusion === "timed_out" || run.conclusion === "startup_failure")
    return ["error", "failed"];
  return ["neutral", (run.conclusion ?? "unknown").replace(/_/g, " ")];
}

export function RunPill({ run }: { run: WorkflowRun }) {
  const [tone, label] = runTone(run);
  return (
    <a href={run.url} target="_blank" rel="noopener noreferrer" title={`${run.name} #${run.runNumber} on ${run.branch ?? "?"}`}>
      <span className={`pill pill--${tone}`}>{label}</span>
    </a>
  );
}

const TONE_MARK: Record<Tone, [string, string]> = {
  healthy: ["text-healthy", "keep"],
  error: ["text-error", "redundant"],
  syncing: ["text-warning", "clock"],
  neutral: ["text-faint", "none"],
};

/** One workflow in a dense list: a mark and its file, spelled out only when it failed. */
export function RunMark({ run }: { run: WorkflowRun }) {
  const [tone, label] = runTone(run);
  const [colour, icon] = TONE_MARK[tone];
  return (
    <a
      href={run.url}
      target="_blank"
      rel="noopener noreferrer"
      title={`${run.name}: ${label} on ${run.branch ?? "?"}, ${relativeTime(run.createdAt)}`}
      className="inline-flex items-center gap-1 text-[0.82rem] hover:underline"
    >
      <span className={colour}>
        <PlatformIcon name={icon} size={12} />
      </span>
      <span className={tone === "error" ? "text-error" : "text-muted"}>{run.workflowFile.replace(/\.ya?ml$/, "")}</span>
      <span className="sr-only">{label}</span>
      {tone === "error" || tone === "syncing" ? (
        <span className="text-xs text-faint">
          {label} {relativeTime(run.createdAt)}
        </span>
      ) : null}
    </a>
  );
}

function FleetStepPill({ name, step }: { name: string; step: FleetStep }) {
  const tone: Tone = step.state === "success" ? "healthy" : step.state === "pending" ? "syncing" : "error";
  return (
    <span className={`pill pill--${tone}`} title={`${step.description} · ${relativeTime(step.at)}`}>
      {name} {step.state === "success" ? "passed" : step.state === "pending" ? "running" : "failed"}
    </span>
  );
}

export function FleetPipelineLine({ repo, pipeline }: { repo: string; pipeline: FleetPipelineState }) {
  const last = pipeline.deploy ?? pipeline.checks;
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <PlatformIcon name="bolt" size={14} />
      <span className="font-[650]">Fleet pipeline</span>
      <a
        href={`https://github.com/${repo}/commit/${pipeline.sha}`}
        target="_blank"
        rel="noopener noreferrer"
        className="text-muted hover:underline"
      >
        {pipeline.branch} · <span className="font-mono text-[0.8rem]">{pipeline.sha.slice(0, 7)}</span>
      </a>
      {pipeline.checks ? <FleetStepPill name="Checks" step={pipeline.checks} /> : null}
      {pipeline.deploy ? <FleetStepPill name="Deploy" step={pipeline.deploy} /> : null}
      {last ? <span className="text-xs text-faint">{relativeTime(last.at)}</span> : null}
    </div>
  );
}

/** Branches a run may start on; the action re-checks the same list. */
export function runBranches(map: ProjectMap): string[] {
  const flow = Object.entries(map.flow ?? {})
    .filter(([, exists]) => exists)
    .map(([branch]) => branch);
  const all = [...new Set([map.defaultBranch ?? "main", ...flow])];
  // The branch that ships comes first, so a deploy is not started from unreleased work by default.
  return all.sort((a, b) => Number(b === "main") - Number(a === "main"));
}

export function runnerText(state: LiveRepoState): string {
  if (state.runner === "fleet") return "GitHub Actions jobs run on your fleet";
  if (state.runner === "github") return "GitHub Actions jobs run on GitHub's runners";
  if (state.runner === "custom") return "GitHub Actions jobs run on custom runners";
  return "Forge can't read which runners this repository uses";
}

export async function LivePipelines({
  workspaceId,
  projectId,
  map,
}: {
  workspaceId: string;
  projectId: string;
  map: ProjectMap;
}) {
  const state = await liveRepoState(workspaceId, map);
  const latest = latestByWorkflow(state.runs);
  const known = mapWorkflows(map);
  // A workflow added since the map was collected still shows up through its runs.
  const files: typeof known = [
    ...known,
    ...[...latest.keys()]
      .filter((file) => !known.some((k) => k.file === file))
      .map((file) => ({ file, pipeline: "New since the map" })),
  ];
  const branches = runBranches(map);
  const canSwitch = state.canWrite && fleetMayServe(fleetConfig(), map) && state.runner !== "unknown";

  return (
    <SectionCard
      title="Pipelines"
      description={
        state.error ??
        `${runnerText(state)}.${state.deploysOnFleet ? " The fleet deploys; Actions is the backup." : ""} Checked ${relativeTime(state.checkedAt)}.`
      }
      actions={canSwitch ? <RunnerSwitch projectId={projectId} onFleet={state.runner === "fleet"} /> : null}
      bodyClassName="divide-y divide-(--border)"
    >
      {state.fleet.length > 0 ? (
        <div className="flex flex-col gap-2 px-5 py-4">
          {state.fleet.map((p) => (
            <FleetPipelineLine key={p.branch} repo={map.key} pipeline={p} />
          ))}
        </div>
      ) : null}
      {files.length === 0 ? (
        <p className="px-5 py-8 text-center text-sm text-muted">This repository has no workflows.</p>
      ) : (
        files.map((entry) => {
          const run = latest.get(entry.file);
          const { step, workflow } = entry;
          const triggers = triggerText(workflow ?? step?.run);
          return (
            <div key={entry.file} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3">
              <div className="min-w-[14rem] flex-1">
                <p className="truncate font-[650]">{entry.file}</p>
                <p className="text-[0.8rem] text-muted">{[entry.pipeline, ...triggers].join(" · ")}</p>
              </div>
              <div className="flex items-center gap-2 text-xs text-faint">
                {run ? (
                  <>
                    <RunPill run={run} />
                    <span>
                      {run.branch} · {relativeTime(run.createdAt)}
                    </span>
                  </>
                ) : (
                  "No recent run"
                )}
              </div>
              {state.canWrite && run?.conclusion === "failure" ? (
                <RerunFailed projectId={projectId} runId={run.id} />
              ) : null}
              {state.canWrite && canDispatch({ step, workflow }) ? (
                <RunWorkflow projectId={projectId} workflow={entry.file} branches={branches} />
              ) : null}
            </div>
          );
        })
      )}
    </SectionCard>
  );
}

export function PipelinesLoading({ label }: { label: string }) {
  return <div className="surface-card px-5 py-8 text-center text-sm text-muted">Reading {label} from GitHub…</div>;
}
