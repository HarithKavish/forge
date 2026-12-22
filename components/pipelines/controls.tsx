"use client";

/** The three things a person can do to a pipeline from Forge. Each is one explicit click. */

import { useActionState } from "react";

import {
  rerunFailedAction,
  runWorkflowAction,
  setRunnerAction,
  type PipelineActionState,
} from "@/lib/data/pipeline-actions";

function Outcome({ state }: { state: PipelineActionState }) {
  if (!state.message) return null;
  return (
    <p role="status" className={`text-[0.78rem] ${state.ok ? "text-healthy" : "text-error"}`}>
      {state.message}
    </p>
  );
}

export function RunWorkflow({
  projectId,
  workflow,
  branches,
}: {
  projectId: string;
  workflow: string;
  branches: string[];
}) {
  const [state, action, pending] = useActionState<PipelineActionState, FormData>(runWorkflowAction, {});
  return (
    <form action={action} className="flex flex-wrap items-center justify-end gap-2">
      <input type="hidden" name="projectId" value={projectId} />
      <input type="hidden" name="workflow" value={workflow} />
      <select name="ref" aria-label={`Branch for ${workflow}`} className="field w-auto py-1 text-[0.82rem]">
        {branches.map((b) => (
          <option key={b}>{b}</option>
        ))}
      </select>
      <button type="submit" className="btn btn--sm" disabled={pending}>
        {pending ? "Starting…" : "Run"}
      </button>
      <Outcome state={state} />
    </form>
  );
}

export function RerunFailed({ projectId, runId }: { projectId: string; runId: number }) {
  const [state, action, pending] = useActionState<PipelineActionState, FormData>(rerunFailedAction, {});
  return (
    <form action={action} className="flex flex-wrap items-center justify-end gap-2">
      <input type="hidden" name="projectId" value={projectId} />
      <input type="hidden" name="runId" value={runId} />
      <button type="submit" className="btn btn--sm" disabled={pending}>
        {pending ? "Starting…" : "Re-run failed"}
      </button>
      <Outcome state={state} />
    </form>
  );
}

export function RunnerSwitch({ projectId, onFleet }: { projectId: string; onFleet: boolean }) {
  const [state, action, pending] = useActionState<PipelineActionState, FormData>(setRunnerAction, {});
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="projectId" value={projectId} />
      <input type="hidden" name="target" value={onFleet ? "github" : "fleet"} />
      <button type="submit" className="btn btn--sm" disabled={pending}>
        {pending ? "Switching…" : onFleet ? "Use GitHub's runners" : "Use the fleet"}
      </button>
      <Outcome state={state} />
    </form>
  );
}
