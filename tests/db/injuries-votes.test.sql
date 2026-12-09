begin;

select plan(3);

insert into public.profiles (id, user_id, nome, cognome, is_manager, is_staff)
values
  ('10000000-0000-0000-0000-000000000c01', null, 'Kevin', 'Ko', false, false),
  ('10000000-0000-0000-0000-000000000c02', null, 'Paolo', 'Presente', false, false),
  ('10000000-0000-0000-0000-000000000c03', null, 'Mara', 'Mister', true, false);

insert into public.season_memberships (id, profile_id, season_id, category, status)
select v.id, v.profile_id, s.id, 'PLAYER', 'YES'
from (values
  ('20000000-0000-0000-0000-000000000c01'::uuid, '10000000-0000-0000-0000-000000000c01'::uuid),
  ('20000000-0000-0000-0000-000000000c02'::uuid, '10000000-0000-0000-0000-000000000c02'::uuid)
) as v(id, profile_id)
cross join lateral (select id from public.seasons order by starts_on desc limit 1) s;

insert into public.events (id, tipo, data_ora, luogo, cancellato)
values
  ('30000000-0000-0000-0000-000000000c01', 'ALLENAMENTO', now() + interval '1 day', 'Campo infermeria', false),
  ('30000000-0000-0000-0000-000000000c02', 'ALLENAMENTO', now() + interval '3 days', 'Campo infermeria', false);

-- Il manager riporta il KO dal sondaggio: l'infortunio si apre come per il
-- voto del giocatore.
insert into public.attendance (event_id, profile_id, status, modified_by)
values (
  '30000000-0000-0000-0000-000000000c01',
  '10000000-0000-0000-0000-000000000c01',
  'INFORTUNATO_PRESENTE',
  '10000000-0000-0000-0000-000000000c03'
);
select results_eq(
  $$select started_on from public.injuries
     where profile_id = '10000000-0000-0000-0000-000000000c01' and ended_on is null$$,
  $$select ((now() + interval '1 day') at time zone 'Europe/Rome')::date$$,
  'manager KO vote on a training opens the injury'
);

-- Il manager lo segna disponibile più avanti: rientro dal giorno dell'evento.
insert into public.attendance (event_id, profile_id, status, modified_by)
values (
  '30000000-0000-0000-0000-000000000c02',
  '10000000-0000-0000-0000-000000000c01',
  'PRESENTE',
  '10000000-0000-0000-0000-000000000c03'
);
select results_eq(
  $$select ended_on from public.injuries
     where profile_id = '10000000-0000-0000-0000-000000000c01'$$,
  $$select ((now() + interval '3 days') at time zone 'Europe/Rome')::date - 1$$,
  'manager present vote closes the open injury'
);

-- Check-in presente sul giorno del KO del giocatore: resta la regola del
-- check-in (l'infortunio iniziato quel giorno resta), il voto riscritto dal
-- check-in non lo tratta come un tap sbagliato.
insert into public.attendance (event_id, profile_id, status, modified_by)
values (
  '30000000-0000-0000-0000-000000000c01',
  '10000000-0000-0000-0000-000000000c02',
  'INFORTUNATO_PRESENTE',
  '10000000-0000-0000-0000-000000000c02'
);
insert into public.event_checkins (event_id, profile_id, status, checked_in_by)
values (
  '30000000-0000-0000-0000-000000000c01',
  '10000000-0000-0000-0000-000000000c02',
  'PRESENT',
  '10000000-0000-0000-0000-000000000c03'
);
update public.attendance
set status = 'PRESENTE', modified_by = '10000000-0000-0000-0000-000000000c03'
where event_id = '30000000-0000-0000-0000-000000000c01'
  and profile_id = '10000000-0000-0000-0000-000000000c02';
select results_eq(
  $$select count(*)::int from public.injuries
     where profile_id = '10000000-0000-0000-0000-000000000c02' and ended_on is null$$,
  array[1],
  'present check-in keeps the injury that starts that day'
);

select * from finish();
rollback;
