import Link from "next/link";
import { notFound } from "next/navigation";

import { requireSession } from "@/lib/auth/session";
import { getProject } from "@/lib/data/queries";
import { money, pluralize, relativeTime } from "@/lib/format";
import { BackLink, Breadcrumbs, PageHeader } from "@/components/ui/page";
import { StatusBadge } from "@/components/ui/status";
import { ProjectTabs } from "@/components/project/project-tabs";
import { PlatformIcon } from "@/components/ui/platform-icon";
import { MembershipPill, VerdictPill } from "@/components/map/bits";
import { ExternalIcon } from "@/components/ui/icons";

/**
 * Project chrome.
 *
 * The header and section tabs live in the layout so they persist across the
 * project's sections — switching tabs re-renders only the section below,
 * and the identity of what you are looking at never flickers.
 */
export default async function ProjectLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;
  const session = await requireSession();
  const project = await getProject(session.workspaceId, projectId);
  if (!project) notFound();

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Breadcrumbs
          items={[{ label: "Projects", href: "/projects" }, { label: project.name }]}
        />
        <BackLink href="/projects" label="All projects" />
      </div>

      <PageHeader
        eyebrow={
          project.map
            ? [project.map.owner, project.map.cluster.label].filter(Boolean).join(" · ")
            : project.status === "archived"
              ? "Archived project"
              : "Project"
        }
        title={project.name}
        description={project.map?.summary || project.map?.description || project.description}
        actions={
          <>
            {project.map?.github ? (
              <a href={project.map.github} target="_blank" rel="noopener noreferrer" className="btn">
                <PlatformIcon name="github" size={15} />
                GitHub
              </a>
            ) : null}
            <Link href={`/resources?view=unassociated`} className="btn">
              <ExternalIcon size={15} />
              Assign resources
            </Link>
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <StatusBadge level={project.healthStatus} />
        {project.map ? (
          <>
            <VerdictPill verdict={project.map.verdict} />
            <MembershipPill map={project.map} />
            {project.map.visibility ? (
              <span className="pill pill--plain">{project.map.visibility}</span>
            ) : null}
          </>
        ) : null}
        {project.environments.map((environment) => (
          <span key={environment} className="pill pill--plain">
            {environment}
          </span>
        ))}
        <span className="text-sm text-muted">
          {pluralize(project.serviceCount, "service")} ·{" "}
          {pluralize(project.resourceCount, "resource")} ·{" "}
          {pluralize(project.providerCount, "platform")}
          {project.monthlyCost > 0 ? ` · ${money(project.monthlyCost)}/month` : ""}
        </span>
        <span className="text-sm text-faint">
          Last activity {relativeTime(project.lastActivityAt ?? project.map?.lastReal ?? undefined, "not recorded")}
        </span>
      </div>

      <ProjectTabs projectId={project.id} delivery={project.map?.kind === "repository"} />

      {children}
    </div>
  );
}
