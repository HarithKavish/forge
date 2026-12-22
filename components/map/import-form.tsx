"use client";

import { useActionState } from "react";

import { importMapAction, type MapImportState } from "@/lib/data/map-actions";

export function MapImportForm() {
  const [state, action, pending] = useActionState<MapImportState, FormData>(importMapAction, {});
  return (
    <form action={action} className="flex flex-col gap-3">
      <label className="flex flex-col gap-1.5">
        <span className="label">Map file</span>
        <input
          type="file"
          name="file"
          accept="application/json,.json"
          required
          className="field file:mr-3 file:rounded-full file:border-0 file:bg-surface-strong file:px-3 file:py-1 file:text-sm"
        />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="btn btn--primary btn--sm" disabled={pending}>
          {pending ? "Importing…" : "Import"}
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
