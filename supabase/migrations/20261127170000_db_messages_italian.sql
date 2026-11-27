-- I messaggi di `raise exception` arrivano all'utente (il client mostra i P0001
-- così come sono): da inglese a italiano in tutte le funzioni attuali.
-- Riscrive le definizioni con replace() invece di ricopiare 50 corpi di funzione.
-- Restano i codici MATCH_*, che traduce il client (lib/match-api).
-- Le funzioni nuove vanno scritte direttamente con messaggi in italiano.
begin;

create temporary table message_translation (en text primary key, it text not null) on commit drop;

insert into message_translation (en, it) values
  ('Account is already associated', 'Account già associato'),
  ('Account temporarily blocked after rejection', 'Account bloccato temporaneamente dopo il rifiuto'),
  ('Approved account required', 'Serve un account approvato'),
  ('Associated profile required', 'Serve un profilo associato all’account'),
  ('At least one player is required', 'Serve almeno un giocatore'),
  ('Authentication required', 'Accesso richiesto'),
  ('Certificate membership cannot be changed', 'Il certificato non può cambiare tesseramento'),
  ('Certificate not found', 'Certificato non trovato'),
  ('Certificate verification fields are manager-only', 'Solo i manager possono verificare i certificati'),
  ('Event is in the future', 'L’evento non è ancora avvenuto'),
  ('Event not found', 'Evento non trovato'),
  ('Existing profile % not found', 'Profilo % non trovato'),
  ('Formation module is required', 'Indica il modulo della formazione'),
  ('Formation player is required', 'Indica il giocatore della formazione'),
  ('Formation position does not match starter status', 'Il ruolo non corrisponde a titolare o riserva'),
  ('Historical rows contain duplicate player phases', 'Lo storico contiene giocatori ripetuti nella stessa fase'),
  ('Historical rows contain invalid player statistics', 'Lo storico contiene statistiche non valide'),
  ('Historical rows have an invalid shape', 'Formato dello storico non valido'),
  ('Historical rows must be a non-empty JSON array', 'Lo storico deve essere una lista non vuota'),
  ('Historical source URL is required', 'Indica l’indirizzo della fonte dello storico'),
  ('Import plan people must be an array', 'Il piano di importazione deve contenere una lista di persone'),
  ('Import seasons are not configured', 'Stagioni da importare non configurate'),
  ('Invalid assist', 'Assist non valido'),
  ('Invalid event kind', 'Tipo di evento non valido'),
  ('Invalid substitution', 'Sostituzione non valida'),
  ('Jersey assignment already confirmed', 'Numero di maglia già confermato'),
  ('Limit must be between 1 and 100', 'Il limite deve essere tra 1 e 100'),
  ('Manager permission required', 'Serve il ruolo di manager'),
  ('Manager role required', 'Serve il ruolo di manager'),
  ('Match date is required for U35 validation', 'Serve la data della partita per controllare gli U35'),
  ('Match not found', 'Partita non trovata'),
  ('Match stats require a present player', 'Le statistiche richiedono un giocatore presente'),
  ('Membership changed by another manager', 'Tesseramento modificato da un altro manager: ricarica la pagina'),
  ('Membership not found', 'Tesseramento non trovato'),
  ('Name and surname are required', 'Nome e cognome sono obbligatori'),
  ('No season configured for event date', 'Nessuna stagione configurata per la data dell’evento'),
  ('Notification type, title, body and idempotency key are required', 'Notifica incompleta: servono tipo, titolo, testo e chiave'),
  ('Only managers can modify membership fields', 'Solo i manager possono modificare il tesseramento'),
  ('Only managers can modify protected profile fields', 'Solo i manager possono modificare questi dati del profilo'),
  ('Only managers can modify role assignments', 'Solo i manager possono assegnare i ruoli'),
  ('Only notification read state can be changed', 'Della notifica si può cambiare solo lo stato di lettura'),
  ('Outbox item is not being processed', 'Notifica in coda non in elaborazione'),
  ('Passport photo is locked after active registration', 'La fototessera è bloccata dopo il tesseramento'),
  ('Patch contains unsupported fields', 'Modifica con campi non supportati'),
  ('Pending association request not found', 'Richiesta di associazione non trovata'),
  ('Person changed by another manager', 'Persona modificata da un altro manager: ricarica la pagina'),
  ('Person not found, already trashed or manager', 'Persona non trovata, già nel cestino o manager'),
  ('Person not in trash', 'La persona non è nel cestino'),
  ('Player is not eligible for this match formation', 'Giocatore non convocabile per questa partita'),
  ('Player is required for this event', 'Indica il giocatore'),
  ('Profile does not match account email', 'Il profilo non corrisponde all’email dell’account'),
  ('Profile is already associated', 'Profilo già associato a un account'),
  ('Profile is not available', 'Profilo non disponibile'),
  ('Profile is not in the event season roster', 'Il giocatore non è in rosa nella stagione dell’evento'),
  ('Profile not found', 'Profilo non trovato'),
  ('Published formation not found', 'Formazione pubblicata non trovata'),
  ('Rejection reason is required', 'Indica il motivo del rifiuto'),
  ('Review status must be VALID or REJECTED', 'Esito della verifica non valido'),
  ('Review status must be VERIFIED or REJECTED', 'Esito della verifica non valido'),
  ('Reviewer must be a manager', 'Solo un manager può verificare'),
  ('Season not found', 'Stagione non trovata'),
  ('Season not found: %', 'Stagione non trovata: %'),
  ('Service role required', 'Operazione riservata al sistema'),
  ('Shift must be within 10 minutes', 'Lo spostamento massimo è di 10 minuti'),
  ('Starters are required', 'Indica i titolari'),
  ('The match can end only during the second half', 'La partita si chiude solo durante il secondo tempo'),
  ('U35 quota exceeded: maximum 3 on field and 5 called up', 'Quota U35 superata: massimo 3 in campo e 5 convocati'),
  ('Unknown formation visibility', 'Visibilità della formazione non valida'),
  ('Unsupported player role', 'Ruolo non supportato'),
  ('Use match_finish to end the second half', 'Il secondo tempo si chiude con il fischio finale'),
  ('avatar_url must point to your own avatar file', 'L’avatar deve essere un tuo file caricato nell’app');

do $$
declare
  fn record;
  definition text;
  original text;
  translation record;
begin
  for fn in
    select p.oid
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prokind in ('f', 'p')
      and exists (
        select 1 from message_translation t where p.prosrc like '%''' || t.en || '''%'
      )
  loop
    definition := pg_get_functiondef(fn.oid);
    original := definition;
    for translation in select en, it from message_translation loop
      -- Con gli apici: 'Season not found' non tocca 'Season not found: %'.
      definition := replace(definition, '''' || translation.en || '''', '''' || translation.it || '''');
    end loop;
    if definition <> original then
      execute definition;
    end if;
  end loop;
end;
$$;

-- Nessun messaggio inglese deve essere rimasto.
do $$
declare
  leftover text;
begin
  select string_agg(distinct m[1], ', ') into leftover
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace,
    regexp_matches(p.prosrc, 'raise exception\s+''([^'']+)''', 'g') m
  where n.nspname = 'public'
    and m[1] in (select en from message_translation);
  if leftover is not null then
    raise exception 'Messaggi non tradotti: %', leftover;
  end if;
end;
$$;

commit;
