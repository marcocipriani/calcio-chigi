"use client"

import { useSyncExternalStore } from "react"
import { TriangleAlert, X } from "lucide-react"

import { SERVICE_UNAVAILABLE } from "@/lib/errors"
import { dismissOutage, hasOutage, subscribeOutage } from "@/lib/service-status"

export function ServiceStatusBanner() {
  const outage = useSyncExternalStore(subscribeOutage, hasOutage, () => false)
  if (!outage) return null

  return (
    <div
      className="fixed inset-x-0 top-16 z-40 flex items-start gap-2 border-b border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-50"
      role="alert"
    >
      <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <p className="flex-1">
        {SERVICE_UNAVAILABLE}. Alcune funzioni (foto, documenti, salvataggi) potrebbero non funzionare.
      </p>
      <button
        aria-label="Chiudi avviso"
        className="grid size-6 shrink-0 place-items-center rounded hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:hover:bg-amber-900"
        onClick={dismissOutage}
        type="button"
      >
        <X aria-hidden="true" className="size-4" />
      </button>
    </div>
  )
}
