import type { Metadata } from "next";
import Link from "next/link";

import { requireSession } from "@/lib/auth/session";
import {
  getMemberColor,
  getOverview,
  listConnectedAccounts,
  listProjects,
} from "@/lib/data/queries";
import { pluralize } from "@/lib/format";
import { personColor, personColorStyle } from "@/lib/color";
import { DetailRow, SectionCard } from "@/components/ui/page";
import { ProviderMark } from "@/components/ui/provider-mark";
import { ColorPicker } from "@/components/settings/color-picker";
import { MapImportForm } from "@/components/map/import-form";

export const metadata: Metadata = {
  title: "Workspace settings",
};

/**
 * Workspace settings.
 *
 * The workspace is the tenant — every query in Forge is scoped to it. In this
 * build each user gets exactly one, which is why there is no switcher; the
 * model is already built to hold members and roles when teams arrive.
 */
export default async function WorkspaceSettingsPage() {
  const session = await requireSession();

  const [overview, projects, accounts, storedColor] = await Promise.all([
    getOverview(session.workspaceId),
    listProjects(session.workspaceId),
    listConnectedAccounts(session.workspaceId),
    getMemberColor(session.workspaceId, session.userId),
  ]);

  const color = personColor(session.userId, storedColor);
  const mapped = projects.filter((p) => p.map);
  const asOf = mapped.map((p) => p.map!.asOf).sort().at(-1);
  const importedAt = mapped.map((p) => p.map!.importedAt).sort().at(-1);


  return (
    <div className="flex flex-col gap-4">
      <SectionCard title="Workspace">
        <dl>
          <DetailRow label="Name">{session.workspaceName}</DetailRow>
          <DetailRow label="Workspace id">
            <span className="font-mono text-[0.8rem]">{session.workspaceId}</span>
          </DetailRow>
          <DetailRow label="Type">Personal</DetailRow>
          <DetailRow label="Projects">{projects.length}</DetailRow>
          <DetailRow label="Resources">{overview.resources}</DetailRow>
        </dl>
      </SectionCard>

      <SectionCard
        title="Members"
      >
        <div className="surface-inset flex items-center gap-3 px-3.5 py-3">
          <span
            className="person-color-bg flex h-9 w-9 flex-none items-center justify-center rounded-full text-[0.78rem] font-[650] text-white"
            style={personColorStyle(color)}
            aria-hidden="true"
          >
            {session.name.slice(0, 1).toUpperCase()}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[0.92rem] font-[650]">{session.name}</p>
            {session.username ? (
              <p className="truncate text-[0.82rem] text-muted">@{session.username}</p>
            ) : null}
          </div>
          <span className="pill pill--neutral">Owner</span>
        </div>
        <p className="mt-3 text-sm leading-relaxed text-muted">
          Every record in Forge already carries a workspace id, and membership is
          a separate table — so inviting people later is a matter of adding
          member rows and a role check, not reshaping the data.
        </p>

        <div className="mt-4 border-t border-border pt-4">
          <p className="label mb-2">Worldview color</p>
          <ColorPicker current={storedColor} />
          <p className="mt-2 text-[0.8rem] text-muted">
            Tells your agents apart from everyone else&rsquo;s on{" "}
            <Link href="/worldview" className="underline hover:no-underline">
              Worldview
            </Link>
            . &ldquo;Auto&rdquo; picks a stable color from your account id.
          </p>
        </div>
      </SectionCard>

      <SectionCard
        title="Connected accounts"
        description={`${pluralize(accounts.length, "account")} across ${pluralize(overview.connectedProviders, "platform")}.`}
        actions={
          <Link href="/integrations" className="btn btn--sm">
            Manage
          </Link>
        }
        bodyClassName="divide-y divide-(--border)"
      >
        {accounts.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-muted">
            No platforms connected.
          </p>
        ) : (
          accounts.map((account) => (
            <Link
              key={account.id}
              href={`/integrations/${account.provider}`}
              className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-(--surface-sunken)"
            >
              <ProviderMark provider={account.provider} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[0.9rem] font-[650]">
                  {account.displayName}
                </span>
                <span className="block truncate font-mono text-[0.78rem] text-muted">
                  {account.externalAccountId}
                </span>
              </span>
            </Link>
          ))
        )}
      </SectionCard>

      <div id="projects-map" className="scroll-mt-6">
        <SectionCard
          title="Projects map"
          description={
            mapped.length
              ? `${pluralize(mapped.length, "project")} from the map · facts as of ${asOf} · imported ${importedAt?.slice(0, 10)}.`
              : "Not imported yet."
          }
          actions={
            mapped.length ? (
              <Link href="/projects" className="btn btn--sm">
                Open
              </Link>
            ) : null
          }
        >
          <div className="flex flex-col gap-4">
            <p className="max-w-[72ch] text-sm leading-relaxed text-muted">
              The map file (<span className="font-mono text-[0.8rem]">data.json</span>) lists every
              repository and local project with its delivery chain, verdict and ecosystem
              membership. Each entry becomes a project here. Importing again updates those projects
              in place; a verdict or summary you changed in Forge since the last import is kept, and
              no project is ever deleted. The file stays private: it goes into this workspace and
              nowhere else.
            </p>
            <MapImportForm />
          </div>
        </SectionCard>
      </div>
    </div>
  );
}
