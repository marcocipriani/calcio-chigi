# Presenze compatte e voto del manager — design

Data: 2026-12-09

## Perché

Il manager riporta in app il sondaggio WhatsApp ("Presente"/"Assente"), ma
dal 31/08 (commit `0afe3df`, lista unica voto + check-in) l'app non permette
più di votare per un altro giocatore: c'è solo il check-in ufficiale. Il DB lo
consente ancora (policy "Manager gestiscono tutto" su `attendance`), manca la UI.
Inoltre la sezione "Rosa e check-in" occupa ~72px per giocatore (card con
bordo, due righe, switch con etichetta): con 38 giocatori sono ~2.700px su
mobile.

## Obiettivi

- Il manager imposta il voto (disponibilità) di qualsiasi giocatore, singolo o
  in blocco sulla selezione: Presente, Assente, KO (Spettatore in partita),
  togli voto.
- Lista più compatta: una riga per giocatore, ~44px, separatori invece delle card.
- Voto e check-in restano due cose distinte e non si confondono.

## Non obiettivi

- Importazione automatica da WhatsApp: i sondaggi non si esportano come testo.
- Cambiare il calcolo delle statistiche, le RPC o le policy: le presenze
  ufficiali restano solo i check-in.
- Cambiare i riquadri delle partite (Over 35 / Under 35 / Portieri / Spettatori / Assenti).

## Anti-obiettivi

- Due controlli simili sulla stessa riga (voto e check-in) che portano a tap sbagliati.
- Tap target sotto i 44px su touch.

## Approcci considerati

- **A — Lista compatta + interruttore di modalità (scelto).** Il manager
  passa da `Disponibilità` a `Check-in`; ogni riga ha un solo controllo.
- B — Lista compatta con voto e check-in sulla stessa riga: un tap in meno,
  ma nomi tagliati su mobile e tap sbagliati tra due controlli vicini.
- C — Lista divisa per stato: utile per vedere chi manca, ma spezza l'ordine
  alfabetico e nasconde chi non ha votato durante il check-in.

## Design

### Interruttore di modalità (solo manager)

Controllo a due segmenti in testa alla sezione: `Disponibilità | Check-in`.
Default: `Disponibilità` se l'evento non è ancora iniziato, `Check-in` da
quando è iniziato. Cambiando modalità la selezione si azzera. I giocatori non
vedono l'interruttore: lista in sola lettura come oggi.

### Riga

```
☐ ◯ Cipriani Marco  U35          [Presente ▾]   ← Disponibilità
     DIF · 07/12 09:56
☐ ◯ Cipriani Marco  U35               [✓]       ← Check-in
     DIF · 07/12 09:56
```

- `divide-y` al posto delle card; avatar 32px; prima riga "Cognome Nome" con
  troncamento e badge U35/POR; seconda riga piccola con ruolo (3 lettere) e
  ora del voto. Riga ~44-48px.
- Il colore dello stato del voto resta visibile in entrambe le modalità
  (pallino o tendina colorata; sfondo leggero per KO/Spettatore come oggi).
- Disponibilità: a destra una `<select>` nativa con lo stato del voto
  (Presente / Assente / KO o Spettatore / —). Scrive subito.
- Check-in: a destra lo switch come oggi, senza l'etichetta sotto
  ("Presente/Assente/Da fare" va nell'`aria-label`/stato dello switch).
- Ora del voto mantenuta (decisione del manager), in piccolo nella seconda
  riga compatta accanto al ruolo: `DIF · 07/12 09:56`. Se il voto l'ha
  scritto un manager: `DIF · ✎ Cipriani 07/12 09:56` (come l'attuale
  "Modificato da").
- Staff: nessun controllo, come oggi.
- Partite in modalità Check-in: la riga delle statistiche (goal, assist,
  amm., esp.) sotto i presenti e la riga MVP restano invariate.
- Non manager: a destra testo dello stato e spunta verde se ha il check-in.

### Barra azioni (una riga)

- Disponibilità: `N sel.` · `Disponibili` · `Assenti` · `KO`/`Spettatori` ·
  `Togli`; aiuti selezione: `Senza voto`, `Tutti`, `Deseleziona`.
- Check-in: `N sel.` · `Segna presenti` · `Segna assenti`; aiuti:
  `Disponibili`, `Tutti`, `Deseleziona`.

### Scrittura del voto

- Upsert su `attendance` di tutte le righe selezionate in una richiesta,
  `onConflict: event_id,profile_id`, con `modified_by` = profilo del manager.
  `Togli` = delete con `in('profile_id', ids)`.
- Infermeria: il voto scritto dal manager non apre né chiude infortuni.
  `sync_injury_from_vote` reagisce solo al voto del giocatore stesso
  (`modified_by = profile_id`, scelta del design infortuni del 2026-09-30); gli
  infortuni il manager li gestisce dall'Infermeria, e il check-in presente
  chiude quelli aperti. Le presenze contano KO solo dai periodi di infortunio.
- La pagina evento riceve già i cambi di `attendance` via realtime e rilegge
  voti e infortuni. Dopo la scrittura il pannello chiama anche un callback
  `onVotesChanged` della pagina, così la lista si aggiorna anche se il
  realtime tarda. Errori via `toastError`, messaggio in italiano.

### Conteggi

Negli allenamenti i 3 riquadri Presenti/KO/Assenti diventano una riga di
conteggi nella testata della sezione: `Presenti 22 · KO 0 · Assenti 4 · Senza voto 12`, staff escluso.
Nelle partite i riquadri restano.

## Test

- Unit `EventRosterPanel.test.tsx`: voto singolo dalla tendina, voto in blocco
  sulla selezione, togli voto, default di modalità prima e dopo l'inizio,
  staff e non manager senza controlli, check-in invariato.
- E2E esistente (statistiche partita da manager su partita passata) deve
  passare invariato: la modalità di default dopo l'inizio è Check-in.

## Lasciato a chi implementa

Classi esatte, icone, testo dei toast, ordine dei bottoni nella barra.
