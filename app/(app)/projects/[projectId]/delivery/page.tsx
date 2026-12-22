import { Suspense } from "react";
import { notFound } from "next/navigation";

import { requireSession } from "@/lib/auth/session";
import { getProject } from "@/lib/data/queries";
import { mapDate } from "@/lib/map/vocab";
import { SectionCard } from "@/components/ui/page";
import { DeliveryChain } from "@/components/map/chains";
import { LivePipelines, PipelinesLoading } from "@/components/pipelines/runs";

/** How a project ships: the mapped chain, and what its pipelines are doing now. */
export default async function ProjectDeliveryPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const session = await requireSession();
  const project = await getProject(session.workspaceId, projectId);
  const map = project?.map;
  if (!map || map.kind !== "repository") notFound();

  return (
    <div className="flex flex-col gap-5">
      <Suspense fallback={<PipelinesLoading label={map.name} />}>
        <LivePipelines workspaceId={session.workspaceId} projectId={projectId} map={map} />
      </Suspense>
      <SectionCard title="Delivery chain" description={`From source to address, as mapped on ${mapDate(map.asOf)}.`}>
        {map.delivery.length > 0 ? (
          <div className="flex flex-col gap-6">
            {map.delivery.map((p, i) => (
              <DeliveryChain key={`${p.label}-${i}`} pipeline={p} />
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted">Not mapped: source only, as far as the map knows.</p>
        )}
      </SectionCard>
    </div>
  );
}
