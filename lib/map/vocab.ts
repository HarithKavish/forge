/**
 * Words and orderings for the projects map. Generic on purpose: what a verdict
 * means, what a delivery step is, what each platform is called. The owner's
 * own groupings (clusters) travel with the data instead.
 */

import type { MapRunInfo, MembershipState, StepKind, Verdict } from "./model";

export const VERDICT_ORDER: Verdict[] = ["keep", "decide", "redundant", "historical"];

export const VERDICT_META: Record<
  Verdict,
  { label: string; blurb: string; pill: string; tone: string; icon: string }
> = {
  keep: { label: "Keep", blurb: "Unique and in use.", pill: "pill--healthy", tone: "text-healthy", icon: "keep" },
  decide: {
    label: "Decide",
    blurb: "Needs a decision: an overlap, a transition, or nothing uses it.",
    pill: "pill--warning",
    tone: "text-warning",
    icon: "decide",
  },
  redundant: {
    label: "Redundant",
    blurb: "Superseded, duplicated or disposable. Retire it.",
    pill: "pill--error",
    tone: "text-error",
    icon: "redundant",
  },
  historical: {
    label: "Historical",
    blurb: "Finished work kept for the record. Archive it.",
    pill: "pill--neutral",
    tone: "text-faint",
    icon: "historical",
  },
};

export const MEMBERSHIP_ORDER: MembershipState[] = ["covered", "undecided", "excluded"];

export const MEMBERSHIP_META: Record<MembershipState, { label: string; blurb: string }> = {
  covered: {
    label: "In the ecosystem",
    blurb: "Governed by harithkavish-governance: the repository rules apply.",
  },
  undecided: {
    label: "Undecided",
    blurb: "In neither registry list. Each needs a decision; its record carries a recommendation.",
  },
  excluded: {
    label: "Outside the ecosystem",
    blurb: "Not part of the ecosystem, by the registry or by your own decision.",
  },
};

export const KIND_LABEL: Record<StepKind, string> = {
  source: "Source",
  build: "Build & deploy",
  artifact: "Artifact",
  host: "Runs on",
  address: "Address",
};

export const WHERE_LABEL: Record<string, string> = {
  github: "GitHub",
  cloud: "Cloud",
  local: "This PC",
  vm: "Oracle VM",
  device: "Device",
  none: "Nowhere",
};

export const REDUNDANCY_LABEL: Record<string, string> = {
  superseded: "Superseded",
  duplicate: "Duplicated",
  overlap: "Overlaps",
  disposable: "Disposable",
  fragmented: "Fragmented",
  orphaned: "Nothing uses it",
};

/** Where things end up, in the order the Delivery view groups them. */
export const PLATFORMS: { key: string; label: string; icon: string; where: string }[] = [
  { key: "pages", label: "GitHub Pages", icon: "github-pages", where: "github" },
  { key: "workers", label: "Cloudflare Workers", icon: "cf-workers", where: "cloud" },
  { key: "cfpages", label: "Cloudflare Pages", icon: "cf-pages", where: "cloud" },
  { key: "vercel", label: "Vercel", icon: "vercel", where: "cloud" },
  { key: "render", label: "Render", icon: "render", where: "cloud" },
  { key: "huggingface", label: "Hugging Face", icon: "huggingface", where: "cloud" },
  { key: "vm", label: "Oracle VM", icon: "server", where: "vm" },
  { key: "android", label: "Android phones", icon: "android", where: "device" },
  { key: "pc", label: "Your PC", icon: "laptop", where: "local" },
  { key: "github", label: "GitHub only", icon: "github", where: "github" },
  { key: "none", label: "Source only", icon: "none", where: "none" },
];

/** Which platform a host step's icon means. */
export const HOST_PLATFORM: Record<string, string> = {
  "github-pages": "pages",
  "cf-workers": "workers",
  "cf-pages": "cfpages",
  vercel: "vercel",
  render: "render",
  huggingface: "huggingface",
  server: "vm",
  android: "android",
  laptop: "pc",
  extension: "pc",
  github: "github",
  none: "none",
};

export const ICON_LEGEND: [string, [string, string][]][] = [
  [
    "Source and build",
    [
      ["github", "GitHub repository (with its branch)"],
      ["github-actions", "GitHub Actions workflow"],
      ["vercel", "Vercel git integration"],
      ["hand", "Deployed by hand"],
      ["bolt", "Push webhook"],
      ["pin", "Pinned commit"],
      ["git", "git clone"],
    ],
  ],
  [
    "Artifacts and registries",
    [
      ["release", "GitHub Release"],
      ["artifact", "Workflow artifact"],
      ["docker", "Docker Hub image"],
      ["store", "Store catalogue pull request"],
      ["secret", "Secret a step needs"],
    ],
  ],
  [
    "Where it runs",
    [
      ["github-pages", "GitHub Pages"],
      ["cf-workers", "Cloudflare Workers"],
      ["cf-pages", "Cloudflare Pages"],
      ["vercel", "Vercel"],
      ["render", "Render"],
      ["huggingface", "Hugging Face"],
      ["server", "Oracle VM"],
      ["android", "Android phones"],
      ["laptop", "Your PC"],
      ["extension", "Browser or VS Code"],
    ],
  ],
  [
    "Addresses and status",
    [
      ["cloudflare", "Domain on Cloudflare DNS"],
      ["globe", "Other address"],
      ["keep", "Answers as expected"],
      ["redundant", "Not answering"],
      ["attention", "Known problem"],
    ],
  ],
];

export function triggerText(run: Pick<MapRunInfo, "triggers" | "branches" | "cron"> | undefined): string[] {
  if (!run) return [];
  return run.triggers.map((t) => {
    if (t === "push") return `on push${run.branches.length ? ` to ${run.branches.join(", ")}` : ""}`;
    if (t === "workflow_dispatch") return "started by hand";
    if (t === "schedule") return `schedule ${run.cron.join(", ")}`;
    if (t === "pull_request") return "pull requests";
    return t.replace(/_/g, " ");
  });
}

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

export function mapDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const t = Date.parse(iso);
  return Number.isNaN(t) ? iso : dateFormat.format(t);
}

export function agoText(days: number | null): string {
  if (days === null) return "";
  if (days === 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 45) return `${days} days ago`;
  if (days < 548) return `${Math.round(days / 30.4)} months ago`;
  return `${(days / 365).toFixed(1)} years ago`;
}
