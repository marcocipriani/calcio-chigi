"use client"

import { useEffect, useSyncExternalStore } from "react"
import { TriangleAlert, WifiOff, X } from "lucide-react"

import { SERVICE_UNAVAILABLE } from "@/lib/errors"
import { dismissOutage, hasOutage, isOffline, subscribeOutage } from "@/lib/service-status"

export function ServiceStatusBanner() {
  const outage = useSyncExternalStore(subscribeOutage, hasOutage, () => false)
  const offline = useSyncExternalStore(subscribeOutage, isOffline, () => false)

  // Il service worker salva le pagine per l'offline: registrato a ogni avvio,
  // non solo quando si attivano le push. Stesso file, nessun doppione.
  useEffect(() => {
    void navigator.serviceWorker?.register("/sw.js").catch(() => {})
  }, [])

  // Offline: si vedono le ultime letture salvate; sparisce da solo col ritorno della rete.
  if (offline) {
    return (
      <div
        className="fixed inset-x-0 top-16 z-40 flex items-start gap-2 border-b border-sky-300 bg-sky-50 px-4 py-2 text-sm text-sky-950 dark:border-sky-800 dark:bg-sky-950 dark:text-sky-50"
        role="status"
      >
        <WifiOff aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        <p className="flex-1">Sei offline: vedi i dati dell’ultimo collegamento.</p>
      </div>
    )
  }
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
