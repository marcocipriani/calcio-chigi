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

export const trackedFetch: typeof fetch = async (input, init) => {
  const response = await fetch(input, init)
  if (isOutageStatus(response.status)) reportOutage()
  return response
}
