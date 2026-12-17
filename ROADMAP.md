# Roadmap

Aggiornata il 17 dicembre 2026 (v2.14.1).

## 1. Rilasciato da ottobre

- **v2.8 — Modalità partita**: segnapunti con un solo manager alla volta,
  timer dal server, eventi in campo con un tocco, cambi con limiti e quota U35,
  coda offline, fischio finale con riepilogo e diretta pubblica con push sui
  goal. Specifica e piano in
  [`docs/superpowers/specs/2026-10-24-modalita-partita-design.md`](docs/superpowers/specs/2026-10-24-modalita-partita-design.md)
  e
  [`docs/superpowers/plans/2026-10-24-modalita-partita.md`](docs/superpowers/plans/2026-10-24-modalita-partita.md).
- **v2.9**: riepilogo post-partita, chiusura automatica delle partite
  dimenticate, maglie solo per gli allenamenti.
- **v2.10**: notifiche della partita e impostazioni notifiche per tipo;
  avatar dei presenti nelle card del calendario.
- **v2.11–v2.12**: CronoChigio (pagina privata del test, tabella ordinabile,
  export CSV); avatar rimpiccioliti prima dell'upload.
- **v2.13**: errori comprensibili al posto dei messaggi crudi di Supabase,
  avviso di disservizio su quota e 5xx; guardie contro la quota di egress
  (avatar 256×256 JPEG ≤ 512 KB) dopo il blocco del 27/11–8/12.
- **v2.14**: il manager imposta disponibilità e check-in per conto degli altri,
  anche in blocco; lista presenze compatta.
- **v2.14.1**: dipendenze e piattaforma aggiornate (Next 16.5, React 19.3,
  ESLint 10, Vitest 5, TypeScript 6, Supabase CLI v3, Actions v7, Edge
  Functions con supabase-js 2.120 e web-push 4); fix su presenze, Finale della
  modalità partita, proposta maglie e nomi accessibili (WCAG 2.5.3).

La review del 23 ottobre (header di sicurezza, CI con pgTAP, errori visibili
invece di liste vuote, caricamento pigro di ExcelJS, RLS con
`(select auth.uid())`) è nel codice. I componenti oltre le 1000 righe sono
stati spezzati: il più grande, `ManagementDashboard`, ne ha 943.

## 2. Ora (dicembre 2026 – gennaio 2027)

Nessuna di queste voci è ancora iniziata.

- **Promemoria disponibilità**: push a chi non ha risposto, 48 e 24 ore prima
  di partite e allenamenti, con un job `pg_cron` sull'outbox esistente (oggi
  girano solo `dispatch-team-notifications`, `chigio-doro-tick`,
  `chigio-madama-open` e `purge-trashed-profiles`).
- **Promemoria scadenze**: certificato medico in scadenza (a 30 e a 7 giorni) e
  quote aperte (settimanale), via push con collegamento a `/profilo`. Il
  promemoria quote oggi è solo un dialog in app, una volta al giorno.
- **"Evento aggiornato" con il dettaglio**: "Orario spostato alle 21:00",
  "Campo: SS Romulea". Il trigger ha già `old` e `new` ma manda un testo
  generico.

## 3. Prossimo (inverno 2026–27)

- **Calendario ICS**: feed `webcal://` personale da una route
  `app/calendario.ics/route.ts`, che si sincronizza con Google e Apple
  Calendar.
- **Offline in campo**: pagina offline e cache di calendario, prossimo evento e
  formazione pubblicata; usa la stessa coda della modalità partita.
- **Tesoreria**: riepilogo dei contanti per destinatario, saldo per stagione,
  export Excel di quote e versamenti.
- **Monitoraggio errori**: Sentry o log su tabella per gli errori client e i
  fallimenti del sync Enjore. Oggi l'avviso di disservizio c'è, ma nessuno
  raccoglie gli errori.

## 4. Prima della stagione 2027–28 (entro luglio 2027)

- **R1 — Cambio stagione senza codice**: il client legge le stagioni da
  `seasons` al posto della costante `SEASONS` in `src/lib/season.ts`; `seasons`
  ottiene `enjore_tournament_id`, letto dal sync al posto di
  `SEASON_START_YEAR` e `t=114793`.
- **R8 — Squadra propria esplicita**: `teams.is_own` ed `events.is_own_match`
  al posto di `ilike '%chigi%'` (23 occorrenze tra migrazioni e `src/`).
- **Procedura di inizio stagione** per i manager: conferma della rosa
  precedente, quote di default, apertura delle preferenze maglia.

## 5. Da decidere

- Modalità partita: tempi supplementari e rigori per le gare a eliminazione
  diretta (Coppa); se mostrare i cambi anche nella cronaca pubblica (oggi solo
  goal e cartellini).
- Storico multi-stagione nella scheda giocatore.
- Pagella post-partita legata al Chigio d'Oro.
- Car pooling per le trasferte dalla pagina evento.

## 6. Manutenzione in attesa

- **TypeScript 7**: bloccato finché `typescript-eslint` accetta solo
  `<6.1.0`; Next 16.5 lo supporterebbe già con `tsc`.
- **Node 26 LTS**: Vercel offre al massimo `24.x`; CI e sviluppo restano su 24.
- **`npm audit`**: 5 moderate su `glob@7` dentro `exceljs` → `archiver`, senza
  fix a monte; l'override `unzipper ^0.12.5` ha chiuso le due alte.
