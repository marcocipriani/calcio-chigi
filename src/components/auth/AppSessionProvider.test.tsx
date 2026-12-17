import { act, render, screen, waitFor } from "@testing-library/react"
import type { ReactNode } from "react"
import { AuthRetryableFetchError } from "@supabase/supabase-js"
import { describe, expect, it, vi } from "vitest"

import {
  AppSessionProvider,
  ProtectedFeature,
  useAppSession,
} from "@/components/auth/AppSessionProvider"

function Probe() {
  const session = useAppSession()
  return (
    <div>
      <span data-testid="loading">{String(session.loading)}</span>
      <span data-testid="status">{session.associationStatus}</span>
      <span data-testid="manager">{String(session.isManager)}</span>
    </div>
  )
}

function fakeClient({
  user = null,
  context = null,
}: {
  user?: { id: string } | null
  context?: unknown
}) {
  return {
    auth: {
      getUser: vi.fn().mockResolvedValue({ data: { user }, error: null }),
      onAuthStateChange: vi.fn().mockReturnValue({
        data: { subscription: { unsubscribe: vi.fn() } },
      }),
    },
    rpc: vi.fn().mockResolvedValue({ data: context, error: null }),
  }
}

function wrapper(client: ReturnType<typeof fakeClient>, children: ReactNode) {
  return (
    <AppSessionProvider client={client as never}>
      {children}
    </AppSessionProvider>
  )
}

describe("AppSessionProvider", () => {
  it("offline restores the last hydrated session instead of going public", async () => {
    window.localStorage.clear()
    const online = fakeClient({
      user: { id: "user-1" },
      context: {
        profile: { id: "profile-1", nome: "Marco", cognome: "Manager", is_manager: true },
        associationStatus: "ACTIVE",
        membership: { id: "membership-1", status: "YES" },
      },
    })
    const first = render(wrapper(online, <Probe />))
    await waitFor(() => expect(screen.getByTestId("manager")).toHaveTextContent("true"))
    first.unmount()

    const offline = fakeClient({})
    offline.auth.getUser.mockResolvedValue({
      data: { user: null },
      error: new AuthRetryableFetchError("Failed to fetch", 0),
    })
    render(wrapper(offline, <Probe />))

    await waitFor(() => expect(screen.getByTestId("manager")).toHaveTextContent("true"))
    expect(screen.getByTestId("status")).toHaveTextContent("ACTIVE")
    expect(offline.rpc).not.toHaveBeenCalled()
    window.localStorage.clear()
  })

  it("resolves anonymous users without an RPC", async () => {
    const client = fakeClient({})
    render(wrapper(client, <Probe />))

    await waitFor(() => {
      expect(screen.getByTestId("loading")).toHaveTextContent("false")
    })
    expect(screen.getByTestId("status")).toHaveTextContent("NONE")
    expect(client.rpc).not.toHaveBeenCalled()
  })

  it("exposes an approved manager context", async () => {
    const client = fakeClient({
      user: { id: "user-1" },
      context: {
        profile: {
          id: "profile-1",
          nome: "Marco",
          cognome: "Manager",
          is_manager: true,
        },
        associationStatus: "ACTIVE",
        membership: { id: "membership-1", status: "YES" },
        unreadNotifications: 3,
      },
    })
    render(wrapper(client, <Probe />))

    await waitFor(() => {
      expect(screen.getByTestId("manager")).toHaveTextContent("true")
    })
    expect(screen.getByTestId("status")).toHaveTextContent("ACTIVE")
  })

  it("keeps the same user's context when a refresh fails", async () => {
    const client = fakeClient({
      user: { id: "user-1" },
      context: {
        profile: { id: "profile-1", nome: "Marco", cognome: "Manager", is_manager: true },
        associationStatus: "ACTIVE",
        membership: { id: "membership-1", status: "YES" },
      },
    })
    render(wrapper(client, <Probe />))
    await waitFor(() => {
      expect(screen.getByTestId("manager")).toHaveTextContent("true")
    })

    const [[onAuthChange]] = client.auth.onAuthStateChange.mock.calls
    await act(async () => {
      onAuthChange("INITIAL_SESSION", { user: { id: "user-1" } })
    })
    expect(client.rpc).toHaveBeenCalledTimes(1)

    client.rpc.mockResolvedValueOnce({ data: null, error: { message: "offline" } })
    await act(async () => {
      onAuthChange("TOKEN_REFRESHED", { user: { id: "user-1" } })
    })

    expect(client.rpc).toHaveBeenCalledTimes(2)
    expect(screen.getByTestId("manager")).toHaveTextContent("true")
    expect(screen.getByTestId("status")).toHaveTextContent("ACTIVE")
  })

  it("ignores a slow context that lands after the user signed out", async () => {
    const client = fakeClient({ user: { id: "user-1" } })
    let resolveContext: (value: unknown) => void = () => {}
    client.rpc.mockReturnValueOnce(new Promise((resolve) => (resolveContext = resolve)))
    render(wrapper(client, <Probe />))
    await waitFor(() => expect(client.rpc).toHaveBeenCalledTimes(1))

    const [[onAuthChange]] = client.auth.onAuthStateChange.mock.calls
    await act(async () => {
      onAuthChange("SIGNED_OUT", null)
    })
    await act(async () => {
      resolveContext({
        data: { profile: { id: "profile-1", nome: "M", cognome: "M", is_manager: true }, associationStatus: "ACTIVE" },
        error: null,
      })
    })

    expect(screen.getByTestId("loading")).toHaveTextContent("false")
    expect(screen.getByTestId("manager")).toHaveTextContent("false")
    expect(screen.getByTestId("status")).toHaveTextContent("NONE")
  })
})

describe("ProtectedFeature", () => {
  it("shows a login CTA to anonymous users", async () => {
    render(
      wrapper(
        fakeClient({}),
        <ProtectedFeature fallback={<span>Accedi per continuare</span>}>
          <span>Area privata</span>
        </ProtectedFeature>,
      ),
    )

    expect(await screen.findByText("Accedi per continuare")).toBeVisible()
    expect(screen.queryByText("Area privata")).not.toBeInTheDocument()
  })
})
