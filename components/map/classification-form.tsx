"use client";

import { useActionState } from "react";

import { updateClassificationAction, type ClassificationState } from "@/lib/data/map-actions";

interface Option {
  value: string;
  label: string;
}

export function ClassificationForm({
  projectId,
  verdict,
  membership,
  cluster,
  summary,
  action: recommended,
  verdicts,
  memberships,
  clusters,
}: {
  projectId: string;
  verdict: string;
  membership: string;
  cluster: string;
  summary: string;
  action: string;
  verdicts: Option[];
  memberships: Option[];
  clusters: Option[];
}) {
  const [state, submit, pending] = useActionState<ClassificationState, FormData>(
    updateClassificationAction,
    {},
  );
  const select = (label: string, name: string, value: string, options: Option[]) => (
    <label className="flex flex-col gap-1.5">
      <span className="label">{label}</span>
      <select name={name} defaultValue={value} className="field">
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <form action={submit} className="mt-4 flex flex-col gap-4">
      <input type="hidden" name="projectId" value={projectId} />
      <div className="grid gap-3 sm:grid-cols-3">
        {select("Verdict", "verdict", verdict, verdicts)}
        {select("Ecosystem", "membership", membership, memberships)}
        {select("Part of", "cluster", cluster, clusters)}
      </div>
      <label className="flex flex-col gap-1.5">
        <span className="label">Summary</span>
        <textarea name="summary" defaultValue={summary} rows={3} maxLength={2000} className="field" />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="label">What to do next</span>
        <textarea name="action" defaultValue={recommended} rows={2} maxLength={2000} className="field" />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="btn btn--primary btn--sm" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </button>
        {state.message ? (
          <p role="status" className={`text-sm ${state.ok ? "text-healthy" : "text-error"}`}>
            {state.message}
          </p>
        ) : null}
      </div>
    </form>
  );
}
