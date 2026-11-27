import { afterEach, describe, expect, it, vi } from "vitest"
import { dismissOutage, hasOutage, trackedFetch } from "./service-status"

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
