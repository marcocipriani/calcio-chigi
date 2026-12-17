import { afterEach, describe, expect, it, vi } from "vitest"
import { dismissOutage, hasOutage, isOffline, offlineKey, trackedFetch } from "./service-status"

afterEach(() => {
  vi.unstubAllGlobals()
  dismissOutage()
})

describe("trackedFetch", () => {
  it("accende l'avviso con la quota superata (402) o un 5xx, non con un 4xx", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 400 })))
    await trackedFetch("https://x.supabase.co/rest/v1/a")
    expect(hasOutage()).toBe(false)

    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 402 })))
    await trackedFetch("https://x.supabase.co/storage/v1/object/a")
    expect(hasOutage()).toBe(true)

    dismissOutage()
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 503 })))
    await trackedFetch("https://x.supabase.co/rest/v1/a")
    expect(hasOutage()).toBe(true)
  })
})

// Cache API minima: jsdom non la implementa.
function fakeCaches() {
  const store = new Map<string, Response>()
  const cache = {
    put: async (key: string, response: Response) => void store.set(String(key), response),
    match: async (key: string) => store.get(String(key))?.clone(),
    keys: async () => [...store.keys()],
    delete: async (key: string) => store.delete(String(key)),
  }
  vi.stubGlobal("caches", { open: async () => cache, delete: async () => (store.clear(), true) })
  return store
}

const offlineFetch = () =>
  vi.fn(async () => {
    throw new TypeError("Failed to fetch")
  })

describe("offline", () => {
  it("salva le letture e le restituisce senza rete, con l'avviso", async () => {
    const store = fakeCaches()
    vi.stubGlobal("fetch", vi.fn(async () => Response.json([{ id: 1 }])))
    await trackedFetch("https://x.supabase.co/rest/v1/events?select=*")
    await vi.waitFor(() => expect(store.size).toBe(1))

    vi.stubGlobal("fetch", offlineFetch())
    const cached = await trackedFetch("https://x.supabase.co/rest/v1/events?select=*")
    expect(await cached.json()).toEqual([{ id: 1 }])
    expect(isOffline()).toBe(true)

    vi.stubGlobal("fetch", vi.fn(async () => Response.json([])))
    await trackedFetch("https://x.supabase.co/rest/v1/events?select=*")
    expect(isOffline()).toBe(false)
  })

  it("non salva né finge le scritture", async () => {
    const store = fakeCaches()
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({})))
    await trackedFetch("https://x.supabase.co/rest/v1/attendance", { method: "POST", body: "{}" })
    await trackedFetch("https://x.supabase.co/rest/v1/rpc/match_record", { method: "POST", body: "{}" })
    await trackedFetch("https://x.supabase.co/rest/v1/rpc/get_event_roster", { method: "POST", body: '{"p_event_id":"e1"}' })
    await vi.waitFor(() => expect(store.size).toBe(1))

    vi.stubGlobal("fetch", offlineFetch())
    await expect(
      trackedFetch("https://x.supabase.co/rest/v1/rpc/match_record", { method: "POST", body: "{}" }),
    ).rejects.toThrow("Failed to fetch")
    // Stessa RPC di lettura, altro evento: niente risposta sbagliata.
    await expect(
      trackedFetch("https://x.supabase.co/rest/v1/rpc/get_event_roster", { method: "POST", body: '{"p_event_id":"e2"}' }),
    ).rejects.toThrow("Failed to fetch")
  })

  it("distingue .single() dalla lista sullo stesso URL", () => {
    const url = "https://x.supabase.co/rest/v1/events?id=eq.1"
    expect(offlineKey(url, { headers: { accept: "application/vnd.pgrst.object+json" } })).not.toBe(
      offlineKey(url, { headers: { accept: "application/json" } }),
    )
    expect(offlineKey("https://x.supabase.co/auth/v1/user")).toBeNull()
  })
})
