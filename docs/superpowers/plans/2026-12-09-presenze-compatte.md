# Presenze compatte e voto del manager — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Il manager imposta il voto di disponibilità degli altri (singolo e in blocco) e la sezione "Rosa e check-in" diventa una lista compatta con interruttore `Disponibilità | Check-in`.

**Architecture:** Tutto in `EventRosterPanel` (client). Il voto scrive direttamente su `attendance` con la policy esistente "Manager gestiscono tutto" (verificata su prod il 2026-12-09); nessuna migrazione. La pagina evento passa `votingOpen` e un callback di refresh, e negli allenamenti sostituisce i 3 riquadri con la riga di conteggi del pannello.

**Tech Stack:** Next.js (App Router, client component), React, Tailwind, Supabase JS, Vitest + Testing Library, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-09-presenze-compatte-design.md`

## Global Constraints

- Nessuna modifica a DB, RPC, policy o calcolo statistiche: presenze ufficiali = solo `event_checkins`.
- Testi UI in italiano; errori con `toastError(title, error)` da `@/lib/errors`, mai testo grezzo Supabase.
- Tap target ≥44px su touch (`pointer-coarse:`), come il resto dell'app.
- Staff (`is_staff`) senza controlli in entrambe le modalità.
- Ora del voto mantenuta nella riga (decisione del manager).
- Nelle partite i riquadri Over 35 / Under 35 / Portieri / Spettatori / Assenti restano invariati.
- Pulsanti azione manager viola (`bg-operative`) solo per azioni primarie, come oggi; la barra resta `variant="outline"`/`ghost`.

## Review Focus

- Partita: la tendina e il bottone in blocco dicono "Spettatore"/"Spettatori", non "KO" → test in Task 1.
- Cambio modalità con righe selezionate: la selezione si azzera, così un "Segna presenti" non parte su una selezione fatta per i voti → test in Task 1.
- Scrittura voto fallita: la lista non resta in uno stato falso e compare il toast d'errore → test in Task 1.
- Evento passato aperto dal manager: parte in Check-in (l'e2e statistiche partita ci conta) → test in Task 1 (default senza `votingOpen`).
- Non manager: nessuna tendina, nessun interruttore, nessuna barra → test esistente esteso in Task 1.

---

### Task 1: Voto del manager e lista compatta in `EventRosterPanel`

**Files:**
- Modify: `src/components/events/EventRosterPanel.tsx`
- Test: `src/components/events/EventRosterPanel.test.tsx`

**Interfaces:**
- Produces (nuove props, entrambe opzionali):
  - `votingOpen?: boolean` — default `false`; se `true` la modalità iniziale è `"vote"`, altrimenti `"checkin"`.
  - `onVotesChanged?: () => void` — chiamata dopo ogni scrittura voto riuscita.
- Tipi interni: `type RosterMode = "vote" | "checkin"`, `type VoteStatus = "PRESENTE" | "ASSENTE" | "INFORTUNATO_PRESENTE"`.
- Nomi accessibili (li usano test ed e2e):
  - gruppo `role="group"` `aria-label="Modalità"` con bottoni `Disponibilità` e `Check-in` (`aria-pressed`);
  - tendina per riga: `<select aria-label="Voto di {nome} {cognome}">`, opzioni `""`→`—`, `PRESENTE`→`Presente`, `ASSENTE`→`Assente`, `INFORTUNATO_PRESENTE`→`KO` (allenamento) / `Spettatore` (partita);
  - barra in modalità voto: `Disponibili`, `Assenti`, `KO`|`Spettatori`, `Togli`; aiuti `Senza voto`, `Tutti`, `Deseleziona`;
  - barra in modalità check-in: invariata (`Segna presenti`, `Segna assenti`, `Seleziona disponibili`, `Tutti`, `Deseleziona`);
  - switch `Check-in {nome} {cognome}` e checkbox `Seleziona {nome} {cognome}` invariati.

- [ ] **Step 1: Estendere il mock e scrivere i test che falliscono**

Il mock `supabase.from` deve restituire anche `upsert` e `delete().eq().in()` registrabili. Aggiungere un `renderPanel` con opzioni `{ votingOpen, onVotesChanged }` (gli esistenti restano senza: partono in Check-in e devono passare invariati).

```tsx
it("starts in check-in after the event and in availability before it", async () => {
  const { unmount } = renderPanel()
  expect(await screen.findByRole("button", { name: "Check-in" })).toHaveAttribute("aria-pressed", "true")
  unmount()
  renderPanel(true, false, roster, { votingOpen: true })
  expect(await screen.findByRole("button", { name: "Disponibilità" })).toHaveAttribute("aria-pressed", "true")
  expect(screen.getByLabelText("Voto di Marco Secondo")).toBeVisible()
  expect(screen.queryByLabelText("Check-in Marco Secondo")).not.toBeInTheDocument()
})

it("sets a single vote from the row select as the manager", async () => {
  const onVotesChanged = vi.fn()
  renderPanel(true, false, roster, { votingOpen: true, onVotesChanged })
  fireEvent.change(await screen.findByLabelText("Voto di Marco Secondo"), { target: { value: "ASSENTE" } })
  await waitFor(() => expect(upsert).toHaveBeenCalledWith(
    [{ event_id: "event-1", profile_id: "player-2", status: "ASSENTE", modified_by: "manager-1" }],
    { onConflict: "event_id,profile_id" },
  ))
  expect(onVotesChanged).toHaveBeenCalled()
})

it("applies a bulk vote and clears votes for the selection only", async () => {
  renderPanel(true, false, roster, { votingOpen: true })
  fireEvent.click(await screen.findByLabelText("Seleziona Piero Player"))
  fireEvent.click(screen.getByLabelText("Seleziona Marco Secondo"))
  fireEvent.click(screen.getByRole("button", { name: "Disponibili" }))
  await waitFor(() => expect(upsert).toHaveBeenCalledWith(
    [
      { event_id: "event-1", profile_id: "player-1", status: "PRESENTE", modified_by: "manager-1" },
      { event_id: "event-1", profile_id: "player-2", status: "PRESENTE", modified_by: "manager-1" },
    ],
    { onConflict: "event_id,profile_id" },
  ))
  fireEvent.click(screen.getByRole("button", { name: "Togli" }))
  await waitFor(() => expect(deleteIn).toHaveBeenCalledWith("profile_id", ["player-1", "player-2"]))
})

it("labels the injured option Spettatore in matches", async () => {
  renderPanel(true, true, roster, { votingOpen: true })
  expect(await screen.findByRole("button", { name: "Spettatori" })).toBeVisible()
  expect(within(screen.getByLabelText("Voto di Marco Secondo")).getByRole("option", { name: "Spettatore" })).toBeInTheDocument()
})

it("clears the selection when switching mode", async () => {
  renderPanel(true, false, roster, { votingOpen: true })
  fireEvent.click(await screen.findByLabelText("Seleziona Marco Secondo"))
  fireEvent.click(screen.getByRole("button", { name: "Check-in" }))
  expect(screen.getByLabelText("Seleziona Marco Secondo")).not.toBeChecked()
  expect(screen.getByRole("button", { name: "Segna presenti" })).toBeDisabled()
})

it("shows an error toast and keeps the row unchanged when the vote write fails", async () => {
  upsert.mockResolvedValueOnce({ error: { message: "boom" } })
  renderPanel(true, false, roster, { votingOpen: true })
  const select = await screen.findByLabelText("Voto di Marco Secondo")
  fireEvent.change(select, { target: { value: "ASSENTE" } })
  await waitFor(() => expect(toastErrorMock).toHaveBeenCalled())
  expect(select).toHaveValue("")
})
```

Estendere "keeps staff and non managers out…": senza manager nessun `Voto di …`, nessun gruppo `Modalità`; staff senza `Voto di Sara Staff`. Mockare `@/lib/errors` (`toastError: toastErrorMock`) come si fa per `sonner`.

- [ ] **Step 2: Eseguire e verificare che falliscano**

Run: `npx vitest run src/components/events/EventRosterPanel.test.tsx`
Expected: i nuovi test FAIL (nessun bottone "Check-in"/"Disponibilità", nessun "Voto di …"); i 4 esistenti PASS.

- [ ] **Step 3: Implementare modalità, voto e riga compatta**

- `const [mode, setMode] = useState<RosterMode>(votingOpen ? "vote" : "checkin")`; cambio modalità → `setSelected(new Set())`. Interruttore visibile solo a `isManager`.
- `async function applyVote(profileIds: string[], status: VoteStatus | null): Promise<void>`: ritorna subito se lista vuota o `!managerProfileId`; usa lo stesso `pending`/`generationRef` di `applyCheckin`; `status` → `supabaseBrowser.from("attendance").upsert(rows, { onConflict: "event_id,profile_id" })`, `null` → `.delete().eq("event_id", eventId).in("profile_id", profileIds)`; errore → `toastError("Voto non salvato", error)`; successo → `toast.success(n === 1 ? "Voto aggiornato" : \`${n} voti aggiornati\`)` e `onVotesChanged?.()`. Nessuno stato ottimistico: la tendina è controllata da `player.status` (props), quindi su errore resta com'era e su successo si aggiorna col refresh della pagina.
- Aiuto `Senza voto`: seleziona `checkable` con `status === null`.
- Riga: contenitore lista `divide-y rounded-lg border` al posto di `space-y-2` + card per riga; padding `px-2 py-1.5`; avatar `size-8`; prima riga `Cognome Nome` (`truncate`) + badge U35/POR; seconda riga `text-[11px]` con ruolo (3 lettere), pallino colore voto, ora del voto e, se modificato da manager, `✎ {Cognome}` (stesso testo informativo di oggi, più corto). A destra: modalità voto → `<select>` (classi come la select MVP, `h-9`, colore testo da `availabilityTone`); modalità check-in → `Switch` senza etichetta sotto. Non manager → testo stato + `CheckCircle2` se check-in.
- Statistiche partita e MVP: mostrate solo in modalità `checkin` (stessa condizione di oggi più `mode === "checkin"`).
- Barra: una riga `flex-wrap`, bottoni della modalità corrente.

- [ ] **Step 4: Eseguire i test**

Run: `npx vitest run src/components/events/EventRosterPanel.test.tsx`
Expected: tutti PASS.

- [ ] **Step 5: Commit**

```bash
git add src/components/events/EventRosterPanel.tsx src/components/events/EventRosterPanel.test.tsx docs/superpowers/specs/2026-12-09-presenze-compatte-design.md docs/superpowers/plans/2026-12-09-presenze-compatte.md
git commit -m "feat: voto del manager e lista presenze compatta"
```

### Task 2: Pagina evento — props, refresh e conteggi negli allenamenti

**Files:**
- Modify: `src/app/evento/[id]/page.tsx` (effetto realtime ~L169-196, riquadri ~L525-541, render pannello ~L614-622)
- Modify: `src/components/events/EventRosterPanel.tsx` (riga conteggi)
- Test: `src/components/events/EventRosterPanel.test.tsx`

**Interfaces:**
- Consumes: `votingOpen`, `onVotesChanged` da Task 1.
- Produces: `refreshAttendance` come `useCallback` di pagina (fetch `fetchAttendanceForEvent` + `refreshInjuries`), riusato dall'effetto realtime e passato come `onVotesChanged`.

- [ ] **Step 1: Test che fallisce per la riga conteggi**

```tsx
it("shows the training counters in the header, not in matches", async () => {
  const { unmount } = renderPanel(false, false, [
    ...roster,
    { ...roster[1], id: "p-3", nome: "Kappa", cognome: "Ko", status: "INFORTUNATO_PRESENTE" },
    { ...roster[1], id: "p-4", nome: "Assa", cognome: "Assente", status: "ASSENTE" },
  ])
  expect(await screen.findByText("Presenti 1 · KO 1 · Assenti 1 · Senza voto 1")).toBeVisible()
  unmount()
  renderPanel(false, true)
  expect(screen.queryByText(/Senza voto \d/)).not.toBeInTheDocument()
})
```

Conteggi sui giocatori non staff (`checkable`, lo staff resta fuori come dal check-in): Presenti = `PRESENTE`, KO = `INFORTUNATO_PRESENTE`, Assenti = `ASSENTE`, Senza voto = `null`. Testo esatto: `Presenti {p} · KO {k} · Assenti {a} · Senza voto {n}` (etichetta prima del numero: niente plurali sbagliati).

- [ ] **Step 2: Verificare che fallisca**

Run: `npx vitest run src/components/events/EventRosterPanel.test.tsx -t "training counters"`
Expected: FAIL (testo non trovato).

- [ ] **Step 3: Implementare**

- Pannello: riga conteggi sotto il titolo "Rosa e check-in" solo se `!isMatch`, al posto di `{present.length} check-in` resta il contatore check-in a destra del titolo.
- Pagina: estrarre `refreshAttendance` in `useCallback([id, refreshInjuries])`, usarlo nell'effetto realtime; passare `votingOpen={canVote}` e `onVotesChanged={refreshAttendance}` a `EventRosterPanel`; rimuovere il blocco allenamento con i 3 `StatTile` (Presenti/KO/Assenti) e le variabili/import che restano inutilizzati (`countTrainingPresent`, `countTrainingKO`, icone). Il blocco partita resta.

- [ ] **Step 4: Verifica**

Run: `npx vitest run src/components/events src/app && npm run lint && npm run typecheck`
Expected: PASS, nessun warning su variabili inutilizzate.

- [ ] **Step 5: Commit**

```bash
git add src/app/evento/[id]/page.tsx src/components/events/EventRosterPanel.tsx src/components/events/EventRosterPanel.test.tsx
git commit -m "feat: conteggi presenze nella lista e refresh dopo il voto del manager"
```

### Task 3: Gate di rilascio e versione 2.14.0

**Files:**
- Modify: `package.json`, `package-lock.json`, `src/components/AppCredits.tsx` (fallback versione), `README.md` (badge)

- [ ] **Step 1: Controllo visivo** su mobile (375px) e desktop della pagina di un allenamento futuro da manager: modalità, tendina, barra su una riga, nessun overflow; partita passata: check-in, statistiche, MVP.
- [ ] **Step 2: Gate completo** (memoria release-bug-hunt): `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:import`, `npm run test:brand`, `npm run build`, `npm run test:db`, `npm run test:e2e` (prima `colima start`, `npx supabase start`, `npx supabase migration up --local`). Expected: tutto verde; l'e2e "Rosa e check-in" + statistiche partita passa invariato.
- [ ] **Step 3: Caccia bug** — 1 funzionale + 1 sicurezza sul diff e su un'area a rotazione (meno auditata di recente: infermeria/notifiche); `npm audit`; advisors `npx supabase db advisors --remote --type security`. Aggiornare il rotation log in memoria.
- [ ] **Step 4: Bump** `git diff package.json` vuoto → `npm version 2.14.0 --no-git-tag-version`, fallback in `AppCredits.tsx`, badge README.
- [ ] **Step 5: Commit** `v2.14.0: voto del manager e presenze compatte`. Push solo su richiesta.
