import type { Metadata } from "next"
import { WifiOff } from "lucide-react"

import { PageContainer } from "@/components/layout/PageContainer"

export const metadata: Metadata = { title: "Offline" }

// Servita dal service worker quando una pagina mai aperta con la rete non è
// in cache. Niente dati e niente JS necessario: i link sono semplici <a>.
export default function OfflinePage() {
  return (
    <PageContainer>
      <div className="mx-auto flex max-w-md flex-col items-center gap-4 py-16 text-center">
        <WifiOff aria-hidden="true" className="size-12 text-muted-foreground" />
        <h1 className="text-2xl font-black">Sei offline</h1>
        <p className="text-muted-foreground">
          Questa pagina non è ancora stata aperta con la rete. Calendario, eventi e
          formazioni già visti restano consultabili.
        </p>
        <div className="flex gap-2">
          {/* href vuoto: ricarica l'indirizzo richiesto, non /offline. */}
          <a className="rounded-md border px-4 py-2 font-semibold" href="">
            Riprova
          </a>
          {/* <a> e non <Link>: offline serve una navigazione piena, che passa dal service worker. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a className="rounded-md bg-primary px-4 py-2 font-semibold text-primary-foreground" href="/">
            Calendario
          </a>
        </div>
      </div>
    </PageContainer>
  )
}
