import { describe, expect, it } from "vitest"
import { errorDetails, friendlyError, SERVICE_UNAVAILABLE } from "./errors"

describe("friendlyError", () => {
  it("riconosce la quota superata di Supabase", () => {
    expect(
      friendlyError({
        status: 402,
        message: "Service for this project is restricted due to the following violations: exceed_cached_egress_quota.",
      }),
    ).toBe(SERVICE_UNAVAILABLE)
  })

  it("traduce rete, sessione, permessi e duplicati", () => {
    expect(friendlyError(new TypeError("Failed to fetch"))).toBe("Connessione assente, riprova")
    expect(friendlyError({ code: "PGRST301", message: "JWT expired" })).toBe("Sessione scaduta, accedi di nuovo")
    expect(friendlyError({ code: "42501", message: "permission denied for table x" })).toBe(
      "Non hai i permessi per questa operazione",
    )
    expect(friendlyError({ code: "23505", message: "duplicate key" })).toBe("Esiste già un elemento con questi dati")
    expect(friendlyError({ status: 400, message: "Unable to validate email address: invalid format" })).toBe(
      "Indirizzo email non valido",
    )
  })

  it("mostra i messaggi delle funzioni SQL ma non i codici interni", () => {
    expect(friendlyError({ code: "P0001", message: "Votazione chiusa" })).toBe("Votazione chiusa")
    expect(friendlyError({ code: "P0001", message: "MATCH_FINISHED" })).toBeNull()
  })

  it("legge codice e stato dalla causa degli errori rilanciati", () => {
    const wrapped = new Error("restricted", { cause: { status: 402 } })
    expect(friendlyError(wrapped)).toBe(SERVICE_UNAVAILABLE)
  })

  it("mostra i messaggi scritti da noi, non quelli crudi rilanciati", () => {
    expect(friendlyError(new Error("Ha già un infortunio aperto"))).toBe("Ha già un infortunio aperto")
    expect(friendlyError(new Error("relation x does not exist", { cause: { code: "42P01" } }))).toBeNull()
    expect(friendlyError(new TypeError("x is undefined"))).toBeNull()
  })

  it("non inventa un motivo per errori sconosciuti", () => {
    expect(friendlyError({ code: "XX000", message: "boom" })).toBeNull()
    expect(friendlyError(null)).toBeNull()
  })
})

describe("errorDetails", () => {
  it("riassume codice, stato e messaggio", () => {
    expect(errorDetails({ code: "42501", status: 403, message: "denied" })).toBe("codice 42501 · stato 403 · denied")
  })
})
