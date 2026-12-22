/**
 * Projects-map records on projects.
 *
 * A map entry is an ordinary project whose `metadata.map` holds a ProjectMap.
 * Matching is by the map's key (owner/name), never by display name, so a
 * re-import updates the same project instead of creating a twin, and projects
 * a person created by hand are never touched.
 *
 * Workspace-scoped like everything else in lib/core/. Nothing here deletes a
 * project: an entry that disappears from a later import keeps its project.
 */

import { and, eq, inArray, isNull } from "drizzle-orm";

import { db } from "@/lib/db";
import { projects, resources } from "@/lib/db/schema";
import {
  isProjectMap,
  mapHealth,
  type MembershipState,
  type ProjectMap,
  type Verdict,
} from "@/lib/map/model";

export interface MapImportStats {
  created: number;
  updated: number;
  linkedRepositories: number;
}

function slugBase(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "project"
  );
}

function metadataOf(row: { metadata: unknown }): Record<string, unknown> {
  return row.metadata && typeof row.metadata === "object"
    ? (row.metadata as Record<string, unknown>)
    : {};
}

export function mapOf(row: { metadata: unknown }): ProjectMap | undefined {
  const map = metadataOf(row).map;
  return isProjectMap(map) ? map : undefined;
}

/** Historical work is kept for the record: Forge shows it as an archived project. */
const statusFor = (map: ProjectMap) => (map.verdict === "historical" ? "archived" : "active");

export async function importProjectMaps(
  workspaceId: string,
  maps: ProjectMap[],
): Promise<MapImportStats> {
  const existing = await db
    .select({ id: projects.id, slug: projects.slug, metadata: projects.metadata })
    .from(projects)
    .where(eq(projects.workspaceId, workspaceId));

  const byKey = new Map<string, (typeof existing)[number]>();
  for (const row of existing) {
    const map = mapOf(row);
    if (map) byKey.set(map.key, row);
  }
  const takenSlugs = new Set(existing.map((row) => row.slug));
  const uniqueSlug = (base: string) => {
    let slug = base;
    for (let n = 2; takenSlugs.has(slug); n += 1) slug = `${base}-${n}`;
    takenSlugs.add(slug);
    return slug;
  };

  let created = 0;
  let updated = 0;
  const now = new Date();
  const inserts: (typeof projects.$inferInsert)[] = [];

  for (const map of maps) {
    const row = byKey.get(map.key);
    if (row) {
      const previous = mapOf(row);
      // Forge is where classification is maintained: once edited here, it always
      // wins over the file. The file still refreshes every collected fact.
      const merged: ProjectMap =
        previous?.editedAt
          ? {
              ...map,
              verdict: previous.verdict,
              cluster: previous.cluster,
              summary: previous.summary,
              action: previous.action,
              membership: previous.membership,
              editedAt: previous.editedAt,
            }
          : map;
      await db
        .update(projects)
        .set({
          name: merged.name,
          description: merged.summary ?? merged.description ?? null,
          status: statusFor(merged),
          healthStatus: mapHealth(merged),
          healthComputedAt: now,
          metadata: { ...metadataOf(row), map: merged },
          updatedAt: now,
        })
        .where(and(eq(projects.workspaceId, workspaceId), eq(projects.id, row.id)));
      updated += 1;
    } else {
      inserts.push({
        workspaceId,
        name: map.name,
        slug: uniqueSlug(slugBase(map.kind === "local" ? `${map.name}-local` : map.name)),
        description: map.summary ?? map.description ?? null,
        status: statusFor(map),
        healthStatus: mapHealth(map),
        healthComputedAt: now,
        metadata: { map },
      });
      created += 1;
    }
  }

  // One statement for every new project: a fresh import is mostly inserts.
  for (let i = 0; i < inserts.length; i += 100) {
    await db.insert(projects).values(inserts.slice(i, i + 100));
  }

  const linkedRepositories = await linkRepositories(workspaceId);
  return { created, updated, linkedRepositories };
}

/**
 * Files each discovered GitHub repository under the map project of the same
 * name, if it is not already in a project. A repository someone assigned by
 * hand is left where they put it.
 */
export async function linkRepositories(workspaceId: string): Promise<number> {
  const rows = await db
    .select({ id: projects.id, metadata: projects.metadata })
    .from(projects)
    .where(eq(projects.workspaceId, workspaceId));
  const projectFor = new Map<string, string>();
  for (const row of rows) {
    const map = mapOf(row);
    if (map?.kind === "repository") projectFor.set(map.key.toLowerCase(), row.id);
  }
  if (projectFor.size === 0) return 0;

  const unassigned = await db
    .select({ id: resources.id, name: resources.name })
    .from(resources)
    .where(
      and(
        eq(resources.workspaceId, workspaceId),
        eq(resources.resourceType, "github.repository"),
        isNull(resources.projectId),
      ),
    );

  let linked = 0;
  for (const resource of unassigned) {
    const projectId = projectFor.get(resource.name.toLowerCase());
    if (!projectId) continue;
    await db
      .update(resources)
      .set({ projectId, updatedAt: new Date() })
      .where(and(eq(resources.workspaceId, workspaceId), eq(resources.id, resource.id)));
    linked += 1;
  }
  return linked;
}

export interface ClassificationPatch {
  verdict: Verdict;
  clusterId: string;
  summary: string;
  action: string;
  membership?: MembershipState;
}

/** The parts of a record a person maintains by hand. Facts collected from GitHub are not editable. */
export async function updateProjectClassification(
  workspaceId: string,
  projectId: string,
  patch: ClassificationPatch,
): Promise<boolean> {
  const all = await db
    .select({ id: projects.id, metadata: projects.metadata })
    .from(projects)
    .where(eq(projects.workspaceId, workspaceId));
  const row = all.find((r) => r.id === projectId);
  const map = row ? mapOf(row) : undefined;
  if (!row || !map) return false;

  // Cluster labels come from the workspace's own map, so a person picks from
  // the groups they already have rather than inventing a new spelling.
  const clusters = new Map<string, ProjectMap["cluster"]>();
  for (const other of all) {
    const m = mapOf(other);
    if (m) clusters.set(m.cluster.id, m.cluster);
  }
  const cluster = clusters.get(patch.clusterId);
  if (!cluster) return false;

  const now = new Date();
  const next: ProjectMap = {
    ...map,
    verdict: patch.verdict,
    cluster,
    summary: patch.summary || undefined,
    action: patch.action || undefined,
    membership:
      patch.membership && patch.membership !== map.membership.state
        ? { state: patch.membership, source: "owner", lastChecked: now.toISOString().slice(0, 10) }
        : map.membership,
    editedAt: now.toISOString(),
  };

  await db
    .update(projects)
    .set({
      description: next.summary ?? next.description ?? null,
      status: statusFor(next),
      healthStatus: mapHealth(next),
      metadata: { ...metadataOf(row), map: next },
      updatedAt: now,
    })
    .where(and(eq(projects.workspaceId, workspaceId), eq(projects.id, projectId)));
  return true;
}

/** GitHub repositories Forge has discovered that no map project covers yet. */
export async function listUnmappedRepositories(workspaceId: string) {
  const [projectRows, repoRows] = await Promise.all([
    db
      .select({ metadata: projects.metadata })
      .from(projects)
      .where(eq(projects.workspaceId, workspaceId)),
    db
      .select()
      .from(resources)
      .where(
        and(
          eq(resources.workspaceId, workspaceId),
          eq(resources.resourceType, "github.repository"),
          inArray(resources.presence, ["live"]),
        ),
      ),
  ]);
  const keys = new Set<string>();
  for (const row of projectRows) {
    const map = mapOf(row);
    if (map) keys.add(map.key.toLowerCase());
  }
  if (keys.size === 0) return [];
  return repoRows.filter((r) => !keys.has(r.name.toLowerCase()));
}

export async function addRepositoryProject(
  workspaceId: string,
  map: ProjectMap,
): Promise<string | null> {
  const stats = await importProjectMaps(workspaceId, [map]);
  if (stats.created + stats.updated === 0) return null;
  const rows = await db
    .select({ id: projects.id, metadata: projects.metadata })
    .from(projects)
    .where(eq(projects.workspaceId, workspaceId));
  return rows.find((r) => mapOf(r)?.key === map.key)?.id ?? null;
}
