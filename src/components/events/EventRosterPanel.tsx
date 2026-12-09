"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { format } from "date-fns"
import { CheckCircle2, Pencil, Save, ShieldCheck } from "lucide-react"
import { toast } from "sonner"

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { supabaseBrowser } from "@/lib/supabaseBrowser"
import { isU35At } from "@/lib/utils"
import { toastError } from "@/lib/errors"

export type EventRosterEntry = {
  id: string
  nome: string
  cognome: string
  ruolo?: string | null
  avatar_url?: string | null
  data_nascita?: string | null
  is_staff?: boolean
  training_only?: boolean
  status: string | null
  vote_time: string | null
  modified_by: string | null
}

type CheckinStatus = "PRESENT" | "ABSENT"
type RosterMode = "vote" | "checkin"
type VoteStatus = "PRESENTE" | "ASSENTE" | "INFORTUNATO_PRESENTE"

type MatchStatDraft = {
  goals: number
  assists: number
  yellow_cards: number
  red_cards: number
}

const emptyStats: MatchStatDraft = {
  goals: 0,
  assists: 0,
  yellow_cards: 0,
  red_cards: 0,
}

function nonNegativeInteger(value: unknown) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? Math.max(0, Math.trunc(parsed)) : 0
}

function availabilityTone(status: string | null, isMatch: boolean) {
  if (status === "PRESENTE") {
    return {
      row: "",
      dot: "bg-green-500",
      text: "PRESENTE",
      color: "text-green-700 dark:text-green-400",
    }
  }
  if (status === "ASSENTE") {
    return {
      row: "",
      dot: "bg-red-500",
      text: "ASSENTE",
      color: "text-red-700 dark:text-red-400",
    }
  }
  if (status === "INFORTUNATO_PRESENTE") {
    return isMatch
      ? {
          row: "bg-slate-50 dark:bg-slate-900/50",
          dot: "bg-slate-400",
          text: "SPETTATORE",
          color: "text-slate-600 dark:text-slate-400",
        }
      : {
          row: "bg-amber-50/60 dark:bg-amber-950/20",
          dot: "bg-amber-500",
          text: "KO",
          color: "text-amber-700 dark:text-amber-400",
        }
  }
  return {
    row: "",
    dot: "bg-slate-300 dark:bg-slate-600",
    text: "Non ha votato",
    color: "text-muted-foreground",
  }
}

/**
 * Lista unica dell'evento: disponibilità dichiarata dal giocatore e check-in
 * ufficiale del manager sulla stessa riga. Nessuna seconda lista.
 */
export function EventRosterPanel({
  eventDate,
  eventId,
  isManager,
  isMatch,
  managerProfileId,
  namesByProfileId,
  onVotesChanged,
  roster,
  votingOpen = false,
}: {
  eventDate: Date
  eventId: string
  isManager: boolean
  isMatch: boolean
  managerProfileId: string | null
  /** Cognome per profile_id, per "Modificato da". */
  namesByProfileId: Record<string, string>
  /** Dopo un voto scritto dal manager: la pagina rilegge voti e infermeria. */
  onVotesChanged?: () => void | Promise<void>
  roster: EventRosterEntry[]
  /** Evento non ancora iniziato: il manager parte dalle disponibilità. */
  votingOpen?: boolean
}) {
  const [checkins, setCheckins] = useState<Record<string, CheckinStatus>>({})
  const [selected, setSelected] = useState<Set<string>>(() => new Set())
  const [pending, setPending] = useState<Set<string>>(() => new Set())
  const [stats, setStats] = useState<Record<string, MatchStatDraft>>({})
  const [playerOfMatch, setPlayerOfMatch] = useState("")
  const [saving, setSaving] = useState(false)
  const [mode, setMode] = useState<RosterMode>(votingOpen ? "vote" : "checkin")
  // Voti appena scritti, finché la pagina non ha riletto la rosa: niente rimbalzo.
  const [voteOverrides, setVoteOverrides] = useState<Record<string, string | null>>({})
  const generationRef = useRef(0)

  useEffect(() => {
    const generation = ++generationRef.current
    setCheckins({})
    setSelected(new Set())
    setVoteOverrides({})
    setStats({})
    setPlayerOfMatch("")

    void Promise.all([
      supabaseBrowser
        .from("event_checkins")
        .select("profile_id, status")
        .eq("event_id", eventId),
      isMatch && isManager
        ? supabaseBrowser
            .from("match_player_stats")
            .select("profile_id, goals, assists, yellow_cards, red_cards")
            .eq("event_id", eventId)
        : Promise.resolve({ data: [], error: null }),
      isMatch && isManager
        ? supabaseBrowser
            .from("match_awards")
            .select("profile_id")
            .eq("event_id", eventId)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ]).then(([checkinResult, statsResult, awardResult]) => {
      if (generationRef.current !== generation) return
      if (checkinResult.error) {
        toast.error("Check-in non caricati")
        return
      }
      setCheckins(
        Object.fromEntries(
          (checkinResult.data ?? []).map((row) => [
            row.profile_id,
            row.status as CheckinStatus,
          ]),
        ),
      )
      setStats(
        Object.fromEntries(
          (statsResult.data ?? []).map((row) => [
            row.profile_id,
            {
              goals: row.goals,
              assists: row.assists,
              yellow_cards: row.yellow_cards,
              red_cards: row.red_cards,
            },
          ]),
        ),
      )
      setPlayerOfMatch(awardResult.data?.profile_id ?? "")
    })
  }, [eventId, isManager, isMatch])

  const checkable = useMemo(
    () =>
      // get_event_roster esclude già i TRAINING_ONLY dalle partite; in amichevole giocano.
      roster.filter((player) => !player.is_staff),
    [roster],
  )
  const present = useMemo(
    () => checkable.filter(({ id }) => checkins[id] === "PRESENT"),
    [checkable, checkins],
  )
  const available = useMemo(
    () => checkable.filter(({ status }) => status === "PRESENTE"),
    [checkable],
  )
  const statusOf = (player: EventRosterEntry) =>
    player.id in voteOverrides ? voteOverrides[player.id] : player.status
  // La pagina ordina per voto: mentre il manager vota le righe non devono saltare.
  const rows = useMemo(
    () =>
      isManager && mode === "vote"
        ? [...roster].sort(
            (a, b) =>
              Number(Boolean(a.is_staff)) - Number(Boolean(b.is_staff)) ||
              `${a.cognome} ${a.nome}`.localeCompare(`${b.cognome} ${b.nome}`, "it"),
          )
        : roster,
    [isManager, mode, roster],
  )

  async function applyCheckin(profileIds: string[], status: CheckinStatus) {
    if (!profileIds.length) return
    const generation = generationRef.current
    const previous = checkins
    setPending((current) => new Set([...current, ...profileIds]))
    setCheckins((current) => ({
      ...current,
      ...Object.fromEntries(profileIds.map((id) => [id, status])),
    }))
    if (status === "ABSENT" && profileIds.includes(playerOfMatch)) {
      setPlayerOfMatch("")
    }

    const results = await Promise.all(
      profileIds.map((profileId) =>
        supabaseBrowser.rpc("set_event_checkin", {
          p_event_id: eventId,
          p_profile_id: profileId,
          p_status: status,
        }),
      ),
    )
    if (generationRef.current !== generation) return

    setPending((current) => {
      const next = new Set(current)
      for (const id of profileIds) next.delete(id)
      return next
    })

    const failed = profileIds.filter((_, index) => results[index].error)
    if (failed.length) {
      // Solo i falliti: altri toggle in volo nel frattempo restano validi.
      setCheckins((current) => ({
        ...current,
        ...Object.fromEntries(failed.map((id) => [id, previous[id]])),
      }))
      toastError("Check-in non salvato", results.find(({ error }) => error)?.error)
      return
    }
    toast.success(
      profileIds.length === 1
        ? status === "PRESENT"
          ? "Check-in registrato"
          : "Segnato assente"
        : `${profileIds.length} aggiornati`,
    )
  }

  async function applyVote(selection: string[], status: VoteStatus | null) {
    if (!selection.length || !managerProfileId) return
    // Chi ha già quel voto resta com'è: ora e autore del voto non si perdono.
    const profileIds = selection.filter((id) => {
      const player = roster.find((entry) => entry.id === id)
      return !player || statusOf(player) !== status
    })
    if (!profileIds.length) {
      toast.success("Nessun voto da cambiare")
      return
    }
    const generation = generationRef.current
    setPending((current) => new Set([...current, ...profileIds]))
    setVoteOverrides((current) => ({
      ...current,
      ...Object.fromEntries(profileIds.map((id) => [id, status])),
    }))

    const { error } = status
      ? await supabaseBrowser.from("attendance").upsert(
          profileIds.map((profileId) => ({
            event_id: eventId,
            profile_id: profileId,
            status,
            modified_by: managerProfileId,
          })),
          { onConflict: "event_id,profile_id" },
        )
      : await supabaseBrowser
          .from("attendance")
          .delete()
          .eq("event_id", eventId)
          .in("profile_id", profileIds)
    if (generationRef.current !== generation) return

    if (error) {
      toastError("Voto non salvato", error)
    } else {
      toast.success(
        profileIds.length === 1
          ? "Voto aggiornato"
          : `${profileIds.length} voti aggiornati`,
      )
      await onVotesChanged?.()
      if (generationRef.current !== generation) return
    }

    // Errore: torna il voto di prima. Successo: la rosa riletta ha già il nuovo.
    setPending((current) => {
      const next = new Set(current)
      for (const id of profileIds) next.delete(id)
      return next
    })
    setVoteOverrides((current) => {
      const next = { ...current }
      for (const id of profileIds) delete next[id]
      return next
    })
  }

  function changeMode(next: RosterMode) {
    setMode(next)
    setSelected(new Set())
  }

  function toggleSelection(profileId: string) {
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(profileId)) next.delete(profileId)
      else next.add(profileId)
      return next
    })
  }

  function updateStat(
    profileId: string,
    field: keyof MatchStatDraft,
    value: string,
  ) {
    if (saving) return
    setStats((current) => ({
      ...current,
      [profileId]: {
        ...(current[profileId] ?? emptyStats),
        [field]: nonNegativeInteger(value),
      },
    }))
  }

  async function saveStats() {
    if (!managerProfileId || !isMatch || saving || pending.size > 0) return
    const generation = generationRef.current
    setSaving(true)
    try {
      const rows = present.map((player) => ({
        event_id: eventId,
        profile_id: player.id,
        goals: nonNegativeInteger(stats[player.id]?.goals),
        assists: nonNegativeInteger(stats[player.id]?.assists),
        yellow_cards: nonNegativeInteger(stats[player.id]?.yellow_cards),
        red_cards: nonNegativeInteger(stats[player.id]?.red_cards),
        updated_by: managerProfileId,
      }))
      const { error: statsError } = rows.length
        ? await supabaseBrowser
            .from("match_player_stats")
            .upsert(rows, { onConflict: "event_id,profile_id" })
        : { error: null }
      if (generationRef.current !== generation) return
      if (statsError) {
        toastError("Statistiche non salvate", statsError)
        return
      }

      const { error: awardError } = playerOfMatch
        ? await supabaseBrowser.from("match_awards").upsert(
            {
              event_id: eventId,
              profile_id: playerOfMatch,
              updated_by: managerProfileId,
            },
            { onConflict: "event_id" },
          )
        : await supabaseBrowser
            .from("match_awards")
            .delete()
            .eq("event_id", eventId)
      if (generationRef.current !== generation) return
      if (awardError) {
        toastError("Statistiche non salvate", awardError)
        return
      }
      toast.success("Statistiche salvate")
    } finally {
      if (generationRef.current === generation) setSaving(false)
    }
  }

  const selectedIds = checkable
    .filter(({ id }) => selected.has(id))
    .map(({ id }) => id)
  const bulkDisabled = !selectedIds.length || pending.size > 0
  const injuredLabel = isMatch ? "Spettatore" : "KO"
  const countVotes = (status: VoteStatus | null) =>
    checkable.filter((player) => statusOf(player) === status).length

  return (
    <div>
      <div className="mb-3 flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-baseline gap-2">
            <h3 className="font-bold text-lg">Rosa e check-in</h3>
            <span className="text-xs text-muted-foreground">
              {present.length} check-in
            </span>
          </div>
          {isManager && (
            <div
              aria-label="Modalità"
              className="inline-flex rounded-lg bg-muted p-0.5"
              role="group"
            >
              {(
                [
                  ["vote", "Disponibilità"],
                  ["checkin", "Check-in"],
                ] as const
              ).map(([value, label]) => (
                <Button
                  aria-pressed={mode === value}
                  className={`h-8 px-3 text-xs ${
                    mode === value
                      ? "bg-background text-foreground shadow-xs hover:bg-background"
                      : "text-muted-foreground"
                  }`}
                  key={value}
                  onClick={() => changeMode(value)}
                  size="sm"
                  variant="ghost"
                >
                  {label}
                </Button>
              ))}
            </div>
          )}
        </div>

        {/* Allenamenti: i conteggi stanno qui, al posto dei riquadri. Staff escluso. */}
        {!isMatch && (
          <p className="text-xs font-semibold tabular-nums text-muted-foreground">
            {`Presenti ${countVotes("PRESENTE")} · KO ${countVotes("INFORTUNATO_PRESENTE")} · Assenti ${countVotes("ASSENTE")} · Senza voto ${countVotes(null)}`}
          </p>
        )}

        {isManager && (
          <div className="flex flex-wrap items-center gap-1 rounded-lg border bg-muted/30 p-1.5">
            <span className="px-1 text-xs font-bold tabular-nums">
              {selectedIds.length} sel.
            </span>
            {mode === "vote" ? (
              <>
                {(
                  [
                    ["PRESENTE", "Disponibili"],
                    ["ASSENTE", "Assenti"],
                    ["INFORTUNATO_PRESENTE", isMatch ? "Spettatori" : "KO"],
                  ] as const
                ).map(([status, label]) => (
                  <Button
                    disabled={bulkDisabled}
                    key={status}
                    onClick={() => void applyVote(selectedIds, status)}
                    size="sm"
                    variant="outline"
                  >
                    {label}
                  </Button>
                ))}
                <Button
                  disabled={bulkDisabled}
                  onClick={() => void applyVote(selectedIds, null)}
                  size="sm"
                  variant="ghost"
                >
                  Togli
                </Button>
              </>
            ) : (
              <>
                <Button
                  disabled={bulkDisabled}
                  onClick={() => void applyCheckin(selectedIds, "PRESENT")}
                  size="sm"
                  variant="outline"
                >
                  Segna presenti
                </Button>
                <Button
                  disabled={bulkDisabled}
                  onClick={() => void applyCheckin(selectedIds, "ABSENT")}
                  size="sm"
                  variant="outline"
                >
                  Segna assenti
                </Button>
              </>
            )}
            <div className="ml-auto flex flex-wrap gap-1">
              <Button
                className="px-2 text-xs"
                onClick={() =>
                  setSelected(
                    new Set(
                      (mode === "vote"
                        ? checkable.filter((player) => statusOf(player) === null)
                        : available
                      ).map(({ id }) => id),
                    ),
                  )
                }
                size="sm"
                variant="ghost"
              >
                {mode === "vote" ? "Senza voto" : "Seleziona disponibili"}
              </Button>
              <Button
                className="px-2 text-xs"
                onClick={() =>
                  setSelected(new Set(checkable.map(({ id }) => id)))
                }
                size="sm"
                variant="ghost"
              >
                Tutti
              </Button>
              {selectedIds.length > 0 && (
                <Button
                  className="px-2 text-xs"
                  onClick={() => setSelected(new Set())}
                  size="sm"
                  variant="ghost"
                >
                  Deseleziona
                </Button>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="divide-y overflow-hidden rounded-lg border bg-card shadow-xs">
        {rows.map((player) => {
          const status = statusOf(player)
          const tone = availabilityTone(status, isMatch)
          const checkin = checkins[player.id]
          const canEdit = isManager && !player.is_staff
          const voteTime = player.vote_time
            ? format(new Date(player.vote_time), "dd/MM HH:mm")
            : ""
          const managerName =
            player.modified_by && player.modified_by !== player.id
              ? (namesByProfileId[player.modified_by] ?? "manager")
              : null

          return (
            <div className={`transition-colors ${tone.row}`} key={player.id}>
              <div className="flex items-center gap-2 px-2 py-1.5">
                {canEdit && (
                  <label className="-m-2.5 grid size-11 shrink-0 cursor-pointer place-items-center">
                    <input
                      aria-label={`Seleziona ${player.nome} ${player.cognome}`}
                      checked={selected.has(player.id)}
                      className="size-5 accent-operative"
                      onChange={() => toggleSelection(player.id)}
                      type="checkbox"
                    />
                  </label>
                )}
                <Avatar className="size-8 border">
                  <AvatarImage
                    alt={`${player.nome} ${player.cognome}`}
                    src={player.avatar_url ?? undefined}
                  />
                  <AvatarFallback className="text-xs">
                    {player.nome[0]}
                    {player.cognome[0]}
                  </AvatarFallback>
                </Avatar>
                {/* w-0: la riga meta nowrap non deve allargare la griglia della pagina. */}
                <div className="w-0 min-w-0 flex-1">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <p className="truncate text-sm font-bold leading-tight">
                      {player.cognome} {player.nome}
                    </p>
                    {player.is_staff && (
                      <ShieldCheck aria-label="Staff" className="size-3 shrink-0 text-muted-foreground" />
                    )}
                    {isU35At(player.data_nascita, eventDate) && (
                      <Badge className="h-4 shrink-0 border-0 bg-sky-100 px-1 text-[10px] text-sky-700 hover:bg-sky-100 dark:bg-sky-950 dark:text-sky-200">
                        U35
                      </Badge>
                    )}
                    {player.ruolo === "PORTIERE" && (
                      <Badge className="h-4 shrink-0 border-0 bg-amber-100 px-1 text-[10px] text-amber-800 hover:bg-amber-100 dark:bg-amber-950 dark:text-amber-200">
                        POR
                      </Badge>
                    )}
                  </div>
                  <div className="mt-0.5 flex min-w-0 items-center gap-1.5 overflow-hidden whitespace-nowrap text-[11px] text-muted-foreground">
                    {player.ruolo && (
                      <span className="shrink-0 font-bold uppercase">
                        {player.ruolo.substring(0, 3)}
                      </span>
                    )}
                    {/* In modalità voto lo stato è già nella tendina. */}
                    {!(canEdit && mode === "vote") && (
                      <span className={`flex shrink-0 items-center gap-1 font-bold ${tone.color}`}>
                        <span aria-hidden="true" className={`size-1.5 rounded-full ${tone.dot}`} />
                        {tone.text}
                      </span>
                    )}
                    {voteTime && (
                      <span className="flex min-w-0 items-center gap-0.5 truncate">
                        {managerName && (
                          <>
                            <Pencil aria-hidden="true" className="size-3 shrink-0" />
                            <span className="sr-only">Modificato da</span>
                            {managerName}
                          </>
                        )}{" "}
                        {voteTime}
                      </span>
                    )}
                  </div>
                </div>

                {canEdit && mode === "vote" ? (
                  <select
                    aria-label={`Voto di ${player.nome} ${player.cognome}`}
                    className={`h-9 shrink-0 rounded-md border bg-background px-1.5 text-xs font-bold pointer-coarse:h-11 ${tone.color}`}
                    disabled={pending.has(player.id)}
                    onChange={(event) =>
                      void applyVote(
                        [player.id],
                        (event.target.value || null) as VoteStatus | null,
                      )
                    }
                    value={status ?? ""}
                  >
                    <option value="">—</option>
                    <option value="PRESENTE">Presente</option>
                    <option value="ASSENTE">Assente</option>
                    <option value="INFORTUNATO_PRESENTE">{injuredLabel}</option>
                  </select>
                ) : canEdit ? (
                  <label className="flex min-h-9 shrink-0 cursor-pointer items-center gap-1.5 pl-1 pointer-coarse:min-h-11">
                    <span className="text-[10px] font-bold uppercase text-muted-foreground">
                      {checkin === "PRESENT"
                        ? "Presente"
                        : checkin === "ABSENT"
                          ? "Assente"
                          : "Da fare"}
                    </span>
                    <Switch
                      aria-label={`Check-in ${player.nome} ${player.cognome}`}
                      checked={checkin === "PRESENT"}
                      disabled={pending.has(player.id)}
                      onCheckedChange={(next) =>
                        void applyCheckin(
                          [player.id],
                          next ? "PRESENT" : "ABSENT",
                        )
                      }
                    />
                  </label>
                ) : (
                  checkin === "PRESENT" && (
                    <CheckCircle2
                      aria-label="Check-in registrato"
                      className="size-5 shrink-0 text-green-600 dark:text-green-400"
                    />
                  )
                )}
              </div>
              {isManager && isMatch && mode === "checkin" && checkin === "PRESENT" && (
                <div className="grid grid-cols-4 gap-1 border-t px-2 py-1.5">
                  {(
                    [
                      ["goals", "Goal", "Goal"],
                      ["assists", "Assist", "Assist"],
                      ["yellow_cards", "Amm.", "Ammonizioni"],
                      ["red_cards", "Esp.", "Espulsioni"],
                    ] as Array<[keyof MatchStatDraft, string, string]>
                  ).map(([field, label, ariaLabel]) => (
                    <label
                      className="flex items-center gap-1 text-[10px]"
                      key={field}
                    >
                      {label}
                      <Input
                        aria-label={`${ariaLabel} di ${player.nome} ${player.cognome}`}
                        className="h-8 w-12 px-1 text-center"
                        disabled={saving}
                        min="0"
                        onChange={(event) =>
                          updateStat(player.id, field, event.target.value)
                        }
                        // Lo 0 resta come placeholder: digitando si sovrascrive il valore.
                        onFocus={(event) => event.target.select()}
                        placeholder="0"
                        step="1"
                        type="number"
                        value={stats[player.id]?.[field] || ""}
                      />
                    </label>
                  ))}
                </div>
              )}
            </div>
          )
        })}
        {roster.length === 0 && (
          <p className="py-4 text-center text-sm text-muted-foreground">
            Nessun giocatore in rosa.
          </p>
        )}
      </div>

      {isManager && isMatch && mode === "checkin" && (
        <div className="mt-3 flex items-center gap-2 rounded-lg border p-2">
          <label className="text-xs font-semibold" htmlFor="player-of-match">
            MVP
          </label>
          <select
            className="h-9 min-w-0 flex-1 rounded-md border bg-background px-2 text-sm"
            disabled={saving || pending.size > 0}
            id="player-of-match"
            onChange={(event) => setPlayerOfMatch(event.target.value)}
            value={playerOfMatch}
          >
            <option value="">Non assegnato</option>
            {present.map((player) => (
              <option key={player.id} value={player.id}>
                {player.cognome} {player.nome}
              </option>
            ))}
          </select>
          <Button
            disabled={saving || pending.size > 0}
            onClick={saveStats}
            size="sm"
          >
            <Save aria-hidden="true" />
            Salva statistiche
          </Button>
        </div>
      )}
    </div>
  )
}
