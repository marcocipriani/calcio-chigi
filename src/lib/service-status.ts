// Disservizio di Supabase (quota superata, 5xx): un solo avviso per tutta l'app
// invece di un errore a ogni operazione. Resta finché l'utente non lo chiude
// o ricarica: con la quota Storage esaurita il DB risponde ancora, quindi
// "ok alla richiesta dopo" non vuol dire servizio tornato.
let outage = false
const listeners = new Set<() => void>()

function emit() {
  listeners.forEach((listener) => listener())
}

export function reportOutage() {
  if (outage) return
  outage = true
  emit()
}

export function dismissOutage() {
  outage = false
  emit()
}

/** Avvisi di stato (disservizio e offline): un solo canale per il banner. */
export function subscribeOutage(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function hasOutage() {
  return outage
}

export function isOutageStatus(status: number) {
  return status === 402 || status >= 500
}

// Offline in campo: le letture riuscite restano sul telefono (Cache API) e,
// quando la rete cade, si mostrano quelle con l'avviso "sei offline".
// Solo GET su /rest/v1 e RPC di sola lettura: una risposta salvata non deve
// mai fingere un salvataggio riuscito.
export const OFFLINE_DATA_CACHE = "supabase-data-v1"
const OFFLINE_DATA_MAX = 200
const READ_RPCS = new Set(["get_app_context", "get_event_roster", "get_event_callups", "get_player_profile"])

let offline = false

function setOffline(value: boolean) {
  if (offline === value) return
  offline = value
  emit()
}

export function isOffline() {
  return offline
}

/** Chiave della lettura in cache, o null se la richiesta non va salvata. */
export function offlineKey(input: RequestInfo | URL, init?: RequestInit): string | null {
  if (input instanceof Request) return null
  const url = new URL(String(input))
  const method = (init?.method ?? "GET").toUpperCase()
  if (url.pathname.startsWith("/rest/v1/rpc/")) {
    if (method !== "POST" || !READ_RPCS.has(url.pathname.slice("/rest/v1/rpc/".length))) return null
    url.searchParams.set("__body", typeof init?.body === "string" ? init.body : "")
  } else if (method !== "GET" || !url.pathname.startsWith("/rest/v1/")) {
    return null
  }
  // Stesso URL, forma diversa: .single() chiede un oggetto invece di un array.
  url.searchParams.set("__accept", new Headers(init?.headers).get("accept") ?? "")
  return url.toString()
}

async function openDataCache() {
  return typeof caches === "undefined" ? null : caches.open(OFFLINE_DATA_CACHE)
}

async function storeOffline(key: string, response: Response) {
  try {
    const cache = await openDataCache()
    if (!cache) return
    await cache.put(key, response)
    // keys() è in ordine di inserimento: si tolgono le letture più vecchie.
    const keys = await cache.keys()
    await Promise.all(keys.slice(0, Math.max(0, keys.length - OFFLINE_DATA_MAX)).map((k) => cache.delete(k)))
  } catch {
    // Cache piena o non disponibile: offline non ci sarà questa lettura.
  }
}

async function readOffline(key: string) {
  try {
    return (await (await openDataCache())?.match(key)) ?? null
  } catch {
    return null
  }
}

/** All'uscita: i dati di un utente non devono restare a chi entra dopo. */
export async function clearOfflineData() {
  try {
    if (typeof caches !== "undefined") await caches.delete(OFFLINE_DATA_CACHE)
  } catch {
    // Niente da pulire.
  }
}

export const trackedFetch: typeof fetch = async (input, init) => {
  const key = offlineKey(input, init)
  let response: Response
  try {
    response = await fetch(input, init)
  } catch (error) {
    // Senza rete fetch rifiuta; una richiesta annullata invece resta annullata.
    const cached = key && (error as Error)?.name !== "AbortError" ? await readOffline(key) : null
    if (!cached) throw error
    setOffline(true)
    return cached
  }
  setOffline(false)
  if (isOutageStatus(response.status)) reportOutage()
  else if (key && response.ok) void storeOffline(key, response.clone())
  return response
}
