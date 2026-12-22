"use server";

/**
 * Pipeline actions: start a workflow, re-run a failed run, switch a
 * repository between GitHub's runners and the CI fleet.
 *
 * These are the only actions in Forge that change something at a provider, and
 * each one is a single, explicit, reversible request a person made. Every one
 * checks that the repository belongs to a project in the caller's workspace and
 * that the workflow is one the map knows, before any token is used.
 */

import { revalidatePath, revalidateTag } from "next/cache";

import { requireSession } from "@/lib/auth/session";
import { getProjectRow } from "@/lib/core/projects";
import { mapOf } from "@/lib/core/map";
import { canDispatch, mapWorkflows, type ProjectMap } from "@/lib/map/model";
import { ProviderError, ProviderPermissionError } from "@/lib/providers/errors";
import {
  FLEET_RUNS_ON,
  dispatchWorkflow,
  getRepositoryFacts,
  rerunFailedJobs,
  setRunsOn,
} from "@/lib/providers/github/actions";
import { fleetConfig, fleetServes } from "@/lib/pipelines/fleet";
import { connectionsFor, githubConnections } from "@/lib/pipelines/github";
import { repoTag } from "@/lib/pipelines/live";

export interface PipelineActionState {
  ok?: boolean;
  message?: string;
}

async function repositoryFor(
  workspaceId: string,
  projectId: string,
): Promise<ProjectMap | { error: string }> {
  const row = await getProjectRow(workspaceId, projectId);
  const map = row ? mapOf(row) : undefined;
  if (!map || map.kind !== "repository") return { error: "That project has no repository." };
  return map;
}

/** Runs `fn` with the first connection that can write to the repository. */
async function withWriteToken(
  workspaceId: string,
  repo: string,
  fn: (token: string) => Promise<void>,
): Promise<PipelineActionState | null> {
  const connections = connectionsFor(await githubConnections(workspaceId), repo).filter(
    (c) => c.canWrite,
  );
  if (connections.length === 0) {
    return {
      ok: false,
      message: "No GitHub connection with the repo permission. Reconnect GitHub under Integrations.",
    };
  }
  let message = "GitHub refused the request.";
  for (const connection of connections) {
    try {
      await fn(await connection.token());
      return null;
    } catch (cause) {
      message = cause instanceof ProviderError ? cause.toPublicMessage() : message;
    }
  }
  return { ok: false, message };
}

function refresh(workspaceId: string, projectId: string, repo: string): void {
  revalidateTag(repoTag(workspaceId, repo));
  revalidatePath("/pipelines");
  revalidatePath(`/projects/${projectId}/delivery`);
}

export async function runWorkflowAction(
  _previous: PipelineActionState,
  formData: FormData,
): Promise<PipelineActionState> {
  const session = await requireSession();
  const projectId = String(formData.get("projectId") ?? "");
  const file = String(formData.get("workflow") ?? "");
  const ref = String(formData.get("ref") ?? "");

  const map = await repositoryFor(session.workspaceId, projectId);
  if ("error" in map) return { ok: false, message: map.error };

  const entry = mapWorkflows(map).find((w) => w.file === file);
  if (!entry || !canDispatch(entry)) {
    return { ok: false, message: "That workflow cannot be started by hand." };
  }
  const branches = new Set([
    map.defaultBranch ?? "main",
    ...Object.entries(map.flow ?? {})
      .filter(([, exists]) => exists)
      .map(([branch]) => branch),
  ]);
  if (!branches.has(ref)) return { ok: false, message: "Pick one of the repository's branches." };

  const failed = await withWriteToken(session.workspaceId, map.key, (token) =>
    dispatchWorkflow(token, map.key, file, ref),
  );
  if (failed) return failed;
  refresh(session.workspaceId, projectId, map.key);
  return { ok: true, message: `Started ${file} on ${ref}. It appears below within a few seconds.` };
}

export async function rerunFailedAction(
  _previous: PipelineActionState,
  formData: FormData,
): Promise<PipelineActionState> {
  const session = await requireSession();
  const projectId = String(formData.get("projectId") ?? "");
  const runId = Number(formData.get("runId"));
  if (!Number.isSafeInteger(runId) || runId <= 0) return { ok: false, message: "No run to re-run." };

  const map = await repositoryFor(session.workspaceId, projectId);
  if ("error" in map) return { ok: false, message: map.error };

  const failed = await withWriteToken(session.workspaceId, map.key, (token) =>
    rerunFailedJobs(token, map.key, runId),
  );
  if (failed) return failed;
  refresh(session.workspaceId, projectId, map.key);
  return { ok: true, message: "Re-running the failed jobs." };
}

export async function setRunnerAction(
  _previous: PipelineActionState,
  formData: FormData,
): Promise<PipelineActionState> {
  const session = await requireSession();
  const projectId = String(formData.get("projectId") ?? "");
  const target = String(formData.get("target") ?? "");
  if (target !== "fleet" && target !== "github") return { ok: false, message: "Pick a runner." };

  const map = await repositoryFor(session.workspaceId, projectId);
  if ("error" in map) return { ok: false, message: map.error };

  const failed = await withWriteToken(session.workspaceId, map.key, async (token) => {
    // Asked of GitHub now, not of the map: a repository made public since the
    // import would otherwise let fork code onto the fleet's runners.
    if (target === "fleet" && !fleetServes(fleetConfig(), await getRepositoryFacts(token, map.key))) {
      throw new ProviderPermissionError(
        "The fleet runs only its owner's private repositories, and GitHub says this is not one.",
        "github",
      );
    }
    await setRunsOn(token, map.key, target === "fleet" ? FLEET_RUNS_ON : null);
  });
  if (failed) return failed;
  refresh(session.workspaceId, projectId, map.key);
  return {
    ok: true,
    message:
      target === "fleet"
        ? "Jobs now run on the fleet, in workflows that read RUNS_ON."
        : "Jobs now run on GitHub's runners.",
  };
}
