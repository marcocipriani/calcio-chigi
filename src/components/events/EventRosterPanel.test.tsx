import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

const { deleteIn, supabase, toastErrorMock, upsert } = vi.hoisted(() => {
  type Write = (...args: unknown[]) => Promise<{ error: unknown }>
  const upsert = vi.fn<Write>(async () => ({ error: null }))
  const deleteIn = vi.fn<Write>(async () => ({ error: null }))
  return {
    deleteIn,
    toastErrorMock: vi.fn(),
    upsert,
    supabase: {
      from: vi.fn(() => ({
        select: () => ({
          eq: () =>
            Object.assign(Promise.resolve({ data: [], error: null }), {
              maybeSingle: async () => ({ data: null, error: null }),
            }),
        }),
        upsert,
        delete: () => ({ eq: () => ({ in: deleteIn }) }),
      })),
      rpc: vi.fn(async () => ({ error: null })),
    },
  }
})

vi.mock("@/lib/supabaseBrowser", () => ({ supabaseBrowser: supabase }))
vi.mock("@/lib/errors", () => ({ toastError: toastErrorMock }))
vi.mock("sonner", () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}))

import {
  EventRosterPanel,
  type EventRosterEntry,
} from "@/components/events/EventRosterPanel"

const roster = [
  {
    id: "player-1",
    nome: "Piero",
    cognome: "Player",
    ruolo: "ATTACCANTE",
    avatar_url: null,
    data_nascita: "1995-01-01",
    is_staff: false,
    training_only: false,
    status: "PRESENTE",
    vote_time: "2026-08-30T18:00:00.000Z",
    modified_by: "player-1",
  },
  {
    id: "player-2",
    nome: "Marco",
    cognome: "Secondo",
    ruolo: "DIFENSORE",
    avatar_url: null,
    data_nascita: "1995-01-01",
    is_staff: false,
    training_only: false,
    status: null,
    vote_time: null,
    modified_by: null,
  },
  {
    id: "staff-1",
    nome: "Sara",
    cognome: "Staff",
    ruolo: null,
    avatar_url: null,
    data_nascita: null,
    is_staff: true,
    training_only: false,
    status: "PRESENTE",
    vote_time: null,
    modified_by: null,
  },
]

function renderPanel(
  isManager = true,
  isMatch = false,
  players: EventRosterEntry[] = roster,
  options: { votingOpen?: boolean; onVotesChanged?: () => void } = {},
) {
  return render(
    <EventRosterPanel
      eventDate={new Date("2026-08-31T18:00:00.000Z")}
      eventId="event-1"
      isManager={isManager}
      isMatch={isMatch}
      managerProfileId="manager-1"
      namesByProfileId={{}}
      roster={players}
      {...options}
    />,
  )
}

describe("EventRosterPanel", () => {
  beforeEach(() => {
    upsert.mockClear()
    deleteIn.mockClear()
    toastErrorMock.mockClear()
  })

  it("checks in a single player from the availability row", async () => {
    supabase.rpc.mockClear()
    renderPanel()

    fireEvent.click(await screen.findByLabelText("Check-in Piero Player"))

    await waitFor(() =>
      expect(supabase.rpc).toHaveBeenCalledWith("set_event_checkin", {
        p_event_id: "event-1",
        p_profile_id: "player-1",
        p_status: "PRESENT",
      }),
    )
  })

  it("applies the bulk action to the selected rows only", async () => {
    supabase.rpc.mockClear()
    renderPanel()

    fireEvent.click(await screen.findByLabelText("Seleziona Marco Secondo"))
    fireEvent.click(screen.getByRole("button", { name: "Segna presenti" }))

    await waitFor(() => expect(supabase.rpc).toHaveBeenCalledTimes(1))
    expect(supabase.rpc).toHaveBeenCalledWith("set_event_checkin", {
      p_event_id: "event-1",
      p_profile_id: "player-2",
      p_status: "PRESENT",
    })
  })

  it("keeps staff and non managers out of the check-in controls", async () => {
    const { unmount } = renderPanel()
    expect(await screen.findByText(/Staff Sara/)).toBeVisible()
    expect(
      screen.queryByLabelText("Check-in Sara Staff"),
    ).not.toBeInTheDocument()

    unmount()
    renderPanel(false)
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "Segna presenti" }),
      ).not.toBeInTheDocument(),
    )
  })

  it("keeps staff and non managers out of the vote controls", async () => {
    const { unmount } = renderPanel(true, false, roster, { votingOpen: true })
    expect(await screen.findByLabelText("Voto di Marco Secondo")).toBeVisible()
    expect(screen.queryByLabelText("Voto di Sara Staff")).not.toBeInTheDocument()

    unmount()
    renderPanel(false, false, roster, { votingOpen: true })
    expect(await screen.findByText(/Player Piero/)).toBeVisible()
    expect(screen.queryByLabelText("Voto di Marco Secondo")).not.toBeInTheDocument()
    expect(screen.queryByRole("group", { name: "Modalità" })).not.toBeInTheDocument()
  })

  it("starts in check-in after the event and in availability before it", async () => {
    const { unmount } = renderPanel()
    expect(
      await screen.findByRole("button", { name: "Check-in" }),
    ).toHaveAttribute("aria-pressed", "true")

    unmount()
    renderPanel(true, false, roster, { votingOpen: true })
    expect(
      await screen.findByRole("button", { name: "Disponibilità" }),
    ).toHaveAttribute("aria-pressed", "true")
    expect(screen.getByLabelText("Voto di Marco Secondo")).toBeVisible()
    expect(
      screen.queryByLabelText("Check-in Marco Secondo"),
    ).not.toBeInTheDocument()
  })

  it("sets a single vote from the row select as the manager", async () => {
    const onVotesChanged = vi.fn()
    renderPanel(true, false, roster, { votingOpen: true, onVotesChanged })

    fireEvent.change(await screen.findByLabelText("Voto di Marco Secondo"), {
      target: { value: "ASSENTE" },
    })

    await waitFor(() =>
      expect(upsert).toHaveBeenCalledWith(
        [
          {
            event_id: "event-1",
            profile_id: "player-2",
            status: "ASSENTE",
            modified_by: "manager-1",
          },
        ],
        { onConflict: "event_id,profile_id" },
      ),
    )
    await waitFor(() => expect(onVotesChanged).toHaveBeenCalled())
  })

  it("applies a bulk vote and clears votes for the selection only", async () => {
    renderPanel(true, false, roster, { votingOpen: true })

    fireEvent.click(await screen.findByLabelText("Seleziona Piero Player"))
    fireEvent.click(screen.getByLabelText("Seleziona Marco Secondo"))
    fireEvent.click(screen.getByRole("button", { name: "Assenti" }))

    await waitFor(() =>
      expect(upsert).toHaveBeenCalledWith(
        [
          { event_id: "event-1", profile_id: "player-1", status: "ASSENTE", modified_by: "manager-1" },
          { event_id: "event-1", profile_id: "player-2", status: "ASSENTE", modified_by: "manager-1" },
        ],
        { onConflict: "event_id,profile_id" },
      ),
    )

    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Togli" })).toBeEnabled(),
    )
    fireEvent.click(screen.getByRole("button", { name: "Togli" }))
    await waitFor(() =>
      // Marco non ha voto: niente da togliere.
      expect(deleteIn).toHaveBeenCalledWith("profile_id", ["player-1"]),
    )
  })

  it("labels the injured option Spettatore in matches", async () => {
    renderPanel(true, true, roster, { votingOpen: true })

    expect(
      await screen.findByRole("button", { name: "Spettatori" }),
    ).toBeVisible()
    expect(
      within(screen.getByLabelText("Voto di Marco Secondo")).getByRole(
        "option",
        { name: "Spettatore" },
      ),
    ).toBeInTheDocument()
  })

  it("clears the selection when switching mode", async () => {
    renderPanel(true, false, roster, { votingOpen: true })

    fireEvent.click(await screen.findByLabelText("Seleziona Marco Secondo"))
    fireEvent.click(screen.getByRole("button", { name: "Check-in" }))

    expect(screen.getByLabelText("Seleziona Marco Secondo")).not.toBeChecked()
    expect(screen.getByRole("button", { name: "Segna presenti" })).toBeDisabled()
  })

  it("keeps rows in surname order while voting, whatever the vote", async () => {
    renderPanel(true, false, [
      { ...roster[0], id: "z-1", nome: "Zoe", cognome: "Zeta", status: "PRESENTE" },
      { ...roster[1], id: "a-1", nome: "Ada", cognome: "Alfa", status: null },
    ], { votingOpen: true })

    const selects = await screen.findAllByLabelText(/^Voto di /)
    expect(selects.map((select) => select.getAttribute("aria-label"))).toEqual([
      "Voto di Ada Alfa",
      "Voto di Zoe Zeta",
    ])
  })

  it("skips players whose vote already matches in a bulk vote", async () => {
    renderPanel(true, false, roster, { votingOpen: true })

    fireEvent.click(await screen.findByLabelText("Seleziona Piero Player"))
    fireEvent.click(screen.getByLabelText("Seleziona Marco Secondo"))
    fireEvent.click(screen.getByRole("button", { name: "Disponibili" }))

    await waitFor(() =>
      expect(upsert).toHaveBeenCalledWith(
        [{ event_id: "event-1", profile_id: "player-2", status: "PRESENTE", modified_by: "manager-1" }],
        { onConflict: "event_id,profile_id" },
      ),
    )
  })

  it("shows the training counters in the header, not in matches", async () => {
    const { unmount } = renderPanel(false, false, [
      ...roster,
      { ...roster[1], id: "p-3", nome: "Kappa", cognome: "Ko", status: "INFORTUNATO_PRESENTE" },
      { ...roster[1], id: "p-4", nome: "Assa", cognome: "Assente", status: "ASSENTE" },
    ])
    expect(
      await screen.findByText("Presenti 1 · KO 1 · Assenti 1 · Senza voto 1"),
    ).toBeVisible()

    unmount()
    renderPanel(false, true)
    expect(await screen.findByText(/Player Piero/)).toBeVisible()
    expect(screen.queryByText(/Senza voto \d/)).not.toBeInTheDocument()
  })

  it("shows an error toast and keeps the row unchanged when the vote write fails", async () => {
    upsert.mockResolvedValueOnce({ error: { message: "boom" } })
    renderPanel(true, false, roster, { votingOpen: true })

    const select = await screen.findByLabelText("Voto di Marco Secondo")
    fireEvent.change(select, { target: { value: "ASSENTE" } })

    await waitFor(() => expect(toastErrorMock).toHaveBeenCalled())
    expect(select).toHaveValue("")
  })

  it("lets training-only members check in when the server lists them (friendlies)", async () => {
    supabase.rpc.mockClear()
    renderPanel(true, true, [
      { ...roster[1], id: "trainee-1", nome: "Tito", cognome: "Allenamenti", training_only: true },
    ])

    fireEvent.click(await screen.findByLabelText("Check-in Tito Allenamenti"))

    await waitFor(() =>
      expect(supabase.rpc).toHaveBeenCalledWith("set_event_checkin", {
        p_event_id: "event-1",
        p_profile_id: "trainee-1",
        p_status: "PRESENT",
      }),
    )
  })
})
