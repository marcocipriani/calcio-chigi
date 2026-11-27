import { toast } from "sonner"

// Errori di Supabase per l'utente: mai il testo crudo. Il dettaglio tecnico
// resta in console e, per i manager, in un "Dettagli" espandibile nel toast.

type ErrorLike = {
  message?: unknown
  code?: unknown
  status?: unknown
  statusCode?: unknown
  cause?: unknown
}

function parts(error: unknown) {
  const own = (error ?? {}) as ErrorLike
  // Gli helper che rilanciano `new Error(msg, { cause })` tengono codice e stato nella causa.
  const cause = (own.cause ?? {}) as ErrorLike
  const message = typeof own.message === "string" ? own.message : ""
  const code = String(own.code ?? cause.code ?? "")
  const status = Number(own.status ?? own.statusCode ?? cause.status ?? cause.statusCode ?? 0)
  return { message, code, status }
}

function isOwnError(error: unknown) {
  if (!(error instanceof Error) || error.constructor !== Error) return false
  const own = error as ErrorLike
  return own.cause === undefined && own.code === undefined && own.status === undefined
}

export const SERVICE_UNAVAILABLE = "Servizio momentaneamente non disponibile, riprova più tardi"

// Motivo comprensibile, o null se l'errore non è riconosciuto (basta il titolo del toast).
export function friendlyError(error: unknown): string | null {
  const { message, code, status } = parts(error)
  if (status === 402 || /exceed_\w*quota|restricted due to/i.test(message)) return SERVICE_UNAVAILABLE
  if (/failed to fetch|networkerror|load failed|network request failed/i.test(message)) {
    return "Connessione assente, riprova"
  }
  if (status === 429 || /rate limit|you can only request this after/i.test(message)) {
    return "Troppe richieste: riprova tra un minuto"
  }
  if (status === 401 || code === "PGRST301" || /jwt expired|invalid jwt|refresh token/i.test(message)) {
    return "Sessione scaduta, accedi di nuovo"
  }
  if (/validate email address|invalid format/i.test(message)) return "Indirizzo email non valido"
  if (status === 413 || /exceeded the maximum allowed size/i.test(message)) return "File troppo grande"
  if (/mime type .* is not supported/i.test(message)) return "Formato del file non supportato"
  if (
    status === 403 ||
    code === "42501" ||
    /row-level security|permission denied/i.test(message)
  ) {
    return "Non hai i permessi per questa operazione"
  }
  if (code === "23505") return "Esiste già un elemento con questi dati"
  if (status >= 500) return SERVICE_UNAVAILABLE
  // Le nostre funzioni SQL (raise exception → P0001) scrivono già per l'utente, in italiano.
  // I codici MATCH_* li traduce match-api.
  // 40001: dati cambiati da un altro manager, il messaggio dice di ricaricare.
  if ((code === "P0001" || code === "40001") && message && !/^[A-Z_]+$/.test(message)) return message
  // Un Error semplice, senza codice né causa, l'abbiamo scritto noi (es. lib/injuries).
  if (isOwnError(error) && message) return message
  return null
}

export function errorDetails(error: unknown): string {
  const { message, code, status } = parts(error)
  return [code && `codice ${code}`, status && `stato ${status}`, message].filter(Boolean).join(" · ")
}

let detailsVisible = false
// Lo imposta AppSessionProvider: i dettagli tecnici li vedono solo i manager.
export function setErrorDetailsVisible(visible: boolean) {
  detailsVisible = visible
}

export function toastError(title: string, error: unknown) {
  console.error(title, error)
  const reason = friendlyError(error)
  const details = detailsVisible ? errorDetails(error) : ""
  toast.error(title, {
    description:
      reason || details ? (
        <>
          {reason}
          {details && (
            <details className="mt-1 text-xs">
              <summary className="cursor-pointer">Dettagli</summary>
              <span className="break-words font-mono">{details}</span>
            </details>
          )}
        </>
      ) : undefined,
  })
}
