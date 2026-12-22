"use server";

/**
 * Projects-map actions: import the map, keep a record's classification up to
 * date, and bring a newly discovered repository into the map.
 *
 * All of it is organisational. Nothing here changes anything at a provider.
 */

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireSession } from "@/lib/auth/session";
import {
  addRepositoryProject,
  importProjectMaps,
  listUnmappedRepositories,
  updateProjectClassification,
} from "@/lib/core/map";
import {
  MEMBERSHIPS,
  VERDICTS,
  mapFileSchema,
  newRepositoryMap,
  projectMapsFromFile,
  type MembershipState,
  type Verdict,
} from "@/lib/map/model";

export interface MapImportState {
  ok?: boolean;
  message?: string;
}

/** The exported map is about 350 KB; anything far past that is not one. */
const MAX_BYTES = 4 * 1024 * 1024;

function revalidateMap(): void {
  revalidatePath("/home");
  revalidatePath("/projects");
  revalidatePath("/pipelines");
  revalidatePath("/settings/workspace");
}

export async function importMapAction(
  _previous: MapImportState,
  formData: FormData,
): Promise<MapImportState> {
  const session = await requireSession();
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, message: "Choose the map file (data.json) first." };
  }
  if (file.size > MAX_BYTES) {
    return { ok: false, message: "That file is too large to be a projects map." };
  }

  let raw: unknown;
  try {
    raw = JSON.parse(await file.text());
  } catch {
    return { ok: false, message: "That file is not JSON." };
  }

  const parsed = mapFileSchema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return {
      ok: false,
      message: `That is not a projects map: ${issue?.path.join(".") || "file"} ${issue?.message ?? "is invalid"}.`,
    };
  }

  const maps = projectMapsFromFile(parsed.data, new Date().toISOString());
  const stats = await importProjectMaps(session.workspaceId, maps);
  revalidateMap();
  const linked = stats.linkedRepositories
    ? ` ${stats.linkedRepositories} discovered GitHub repositories were filed under their projects.`
    : "";
  return {
    ok: true,
    message: `Imported ${maps.length} entries: ${stats.created} new projects, ${stats.updated} updated.${linked}`,
  };
}

export interface ClassificationState {
  ok?: boolean;
  message?: string;
}

export async function updateClassificationAction(
  _previous: ClassificationState,
  formData: FormData,
): Promise<ClassificationState> {
  const session = await requireSession();
  const projectId = String(formData.get("projectId") ?? "");
  const verdict = String(formData.get("verdict") ?? "") as Verdict;
  const membership = String(formData.get("membership") ?? "") as MembershipState;
  const clusterId = String(formData.get("cluster") ?? "");
  const summary = String(formData.get("summary") ?? "").trim().slice(0, 2000);
  const action = String(formData.get("action") ?? "").trim().slice(0, 2000);

  if (!VERDICTS.includes(verdict)) return { ok: false, message: "Pick a verdict." };
  if (!MEMBERSHIPS.includes(membership)) return { ok: false, message: "Pick a membership." };

  const saved = await updateProjectClassification(session.workspaceId, projectId, {
    verdict,
    clusterId,
    summary,
    action,
    membership,
  });
  if (!saved) return { ok: false, message: "That project is not in your map." };

  revalidateMap();
  revalidatePath(`/projects/${projectId}`);
  return { ok: true, message: "Saved." };
}

export async function addRepositoryToMapAction(formData: FormData): Promise<void> {
  const session = await requireSession();
  const resourceId = String(formData.get("resourceId") ?? "");
  const unmapped = await listUnmappedRepositories(session.workspaceId);
  const resource = unmapped.find((r) => r.id === resourceId);
  if (!resource) redirect("/projects");

  const metadata = (resource.metadata ?? {}) as Record<string, unknown>;
  const projectId = await addRepositoryProject(
    session.workspaceId,
    newRepositoryMap({
      fullName: resource.name,
      description: typeof metadata.description === "string" ? metadata.description : undefined,
      private: metadata.visibility === "private" || metadata.private === true,
      defaultBranch: typeof metadata.defaultBranch === "string" ? metadata.defaultBranch : undefined,
      ownerType: typeof metadata.ownerType === "string" ? metadata.ownerType : undefined,
      managementUrl: resource.managementUrl ?? undefined,
      now: new Date().toISOString(),
    }),
  );
  revalidateMap();
  redirect(projectId ? `/projects/${projectId}` : "/projects");
}
