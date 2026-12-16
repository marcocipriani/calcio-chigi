-- Al fischio finale, manuale o automatico, la sessione prende il risultato
-- appena salvato sull'evento. Il riepilogo può correggere la cronaca (un goal
-- subito non registrato), ma match_apply_summary aggiorna l'evento quando la
-- sessione non è ancora FINISHED: trg_match_session_follows_result non la
-- tocca e il "Finale" restava sul punteggio della cronaca (05/11: 2-1 invece
-- di 2-2). Stessa regola di match_apply_summary: Chigi in casa se è squadra_casa.

create or replace function private.match_session_score_from_event()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  ev public.events;
  chigi_home boolean;
begin
  select * into ev from public.events where id = new.event_id;
  if ev.gol_casa is not null and ev.gol_ospite is not null then
    chigi_home := coalesce(ev.squadra_casa ilike '%chigi%', false);
    new.score_ours := case when chigi_home then ev.gol_casa else ev.gol_ospite end;
    new.score_theirs := case when chigi_home then ev.gol_ospite else ev.gol_casa end;
  end if;
  return new;
end;
$$;

revoke all on function private.match_session_score_from_event() from public, anon, authenticated;

drop trigger if exists trg_match_session_score_on_finish on public.match_sessions;
create trigger trg_match_session_score_on_finish
before update of status on public.match_sessions
for each row
when (new.status = 'FINISHED' and old.status is distinct from 'FINISHED')
execute function private.match_session_score_from_event();

-- Partite già chiuse con il punteggio della cronaca.
update public.match_sessions s
set score_ours = case when coalesce(e.squadra_casa ilike '%chigi%', false) then e.gol_casa else e.gol_ospite end,
    score_theirs = case when coalesce(e.squadra_casa ilike '%chigi%', false) then e.gol_ospite else e.gol_casa end
from public.events e
where e.id = s.event_id
  and s.status = 'FINISHED'
  and e.gol_casa is not null
  and e.gol_ospite is not null
  and (s.score_ours, s.score_theirs) is distinct from (
    case when coalesce(e.squadra_casa ilike '%chigi%', false) then e.gol_casa else e.gol_ospite end,
    case when coalesce(e.squadra_casa ilike '%chigi%', false) then e.gol_ospite else e.gol_casa end
  );
