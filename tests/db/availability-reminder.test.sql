begin;

select plan(10);

insert into auth.users (id, email, aud, role, created_at, updated_at)
values
  ('00000000-0000-0000-0000-000000000f01', 'ar-anna@test.local', 'authenticated', 'authenticated', now(), now()),
  ('00000000-0000-0000-0000-000000000f02', 'ar-bruno@test.local', 'authenticated', 'authenticated', now(), now()),
  ('00000000-0000-0000-0000-000000000f03', 'ar-tina@test.local', 'authenticated', 'authenticated', now(), now()),
  ('00000000-0000-0000-0000-000000000f04', 'ar-nico@test.local', 'authenticated', 'authenticated', now(), now());

insert into public.profiles (id, user_id, nome, cognome)
values
  ('10000000-0000-0000-0000-000000000f01', '00000000-0000-0000-0000-000000000f01', 'Anna', 'Assente'),
  ('10000000-0000-0000-0000-000000000f02', '00000000-0000-0000-0000-000000000f02', 'Bruno', 'Votato'),
  ('10000000-0000-0000-0000-000000000f03', '00000000-0000-0000-0000-000000000f03', 'Tina', 'Training'),
  ('10000000-0000-0000-0000-000000000f04', '00000000-0000-0000-0000-000000000f04', 'Nico', 'Norosa');

-- Anna e Bruno in rosa, Tina solo allenamenti, Nico fuori rosa.
insert into public.season_memberships (profile_id, season_id, category, status)
select p.id, s.id, 'PLAYER', v.status::membership_status
from (values
  ('10000000-0000-0000-0000-000000000f01'::uuid, 'YES'),
  ('10000000-0000-0000-0000-000000000f02'::uuid, 'YES'),
  ('10000000-0000-0000-0000-000000000f03'::uuid, 'TRAINING_ONLY'),
  ('10000000-0000-0000-0000-000000000f04'::uuid, 'NO')
) v(profile_id, status)
join public.profiles p on p.id = v.profile_id
join public.seasons s on now()::date between s.starts_on and s.ends_on;

insert into public.events (id, tipo, data_ora, luogo, squadra_casa, squadra_ospite, cancellato)
values
  ('40000000-0000-0000-0000-000000000f01', 'PARTITA', now() + interval '20 hours', 'Campo', 'CIRC. CHIGI', 'AVVERSARI', false),
  ('40000000-0000-0000-0000-000000000f02', 'ALLENAMENTO', now() + interval '22 hours', 'Campo', null, null, false),
  ('40000000-0000-0000-0000-000000000f03', 'PARTITA', now() + interval '30 hours', 'Campo', 'CIRC. CHIGI', 'LONTANI', false),
  ('40000000-0000-0000-0000-000000000f04', 'PARTITA', now() + interval '20 hours', 'Campo', 'CIRC. CHIGI', 'ANNULLATI', true),
  ('40000000-0000-0000-0000-000000000f05', 'PARTITA', now() + interval '20 hours', 'Campo', 'ALTRI', 'ESTRANEI', false),
  ('40000000-0000-0000-0000-000000000f06', 'PARTITA', now() + interval '30 minutes', 'Campo', 'CIRC. CHIGI', 'VICINI', false);

insert into public.attendance (event_id, profile_id, status)
values ('40000000-0000-0000-0000-000000000f01', '10000000-0000-0000-0000-000000000f02', 'PRESENTE');

select private.availability_reminder_tick();
select private.availability_reminder_tick();

create temp table reminder_recipients as
select n.idempotency_key, r.user_id
from public.notifications n
join public.notification_recipients r on r.notification_id = n.id
where n.type = 'AVAILABILITY_REMINDER';

select results_eq(
  $$select user_id from reminder_recipients
    where idempotency_key = 'availability-reminder:40000000-0000-0000-0000-000000000f01'$$,
  $$values ('00000000-0000-0000-0000-000000000f01'::uuid)$$,
  'match: only rostered players who have not answered'
);

select results_eq(
  $$select user_id from reminder_recipients
    where idempotency_key = 'availability-reminder:40000000-0000-0000-0000-000000000f02'
    order by user_id$$,
  $$values ('00000000-0000-0000-0000-000000000f01'::uuid),
           ('00000000-0000-0000-0000-000000000f02'::uuid),
           ('00000000-0000-0000-0000-000000000f03'::uuid)$$,
  'training: training-only players are reminded too'
);

select is(
  (select count(*)::int from public.notifications
   where idempotency_key = 'availability-reminder:40000000-0000-0000-0000-000000000f01'),
  1,
  'a second tick does not create a second reminder'
);

select ok(
  not exists (select 1 from public.notifications
              where idempotency_key = 'availability-reminder:40000000-0000-0000-0000-000000000f03'),
  'events more than 24 hours away wait'
);

select ok(
  not exists (select 1 from public.notifications
              where idempotency_key = 'availability-reminder:40000000-0000-0000-0000-000000000f04'),
  'cancelled events are skipped'
);

select ok(
  not exists (select 1 from public.notifications
              where idempotency_key = 'availability-reminder:40000000-0000-0000-0000-000000000f05'),
  'matches between other teams are skipped'
);

select ok(
  not exists (select 1 from public.notifications
              where idempotency_key = 'availability-reminder:40000000-0000-0000-0000-000000000f06'),
  'no reminder within the last hour'
);

select matches(
  (select body from public.notifications
   where idempotency_key = 'availability-reminder:40000000-0000-0000-0000-000000000f01'),
  '^Partita contro AVVERSARI (oggi|domani) alle [0-9]{2}:[0-9]{2}\. ',
  'body names opponent, day and Rome time'
);

-- Spento nelle impostazioni: niente campanella.
insert into public.notification_preferences (user_id, category, push_enabled)
values ('00000000-0000-0000-0000-000000000f01', 'AVAILABILITY_REMINDER', false);
update public.events set data_ora = now() + interval '23 hours'
where id = '40000000-0000-0000-0000-000000000f03';
select private.availability_reminder_tick();
select ok(
  not exists (
    select 1 from public.notifications n
    join public.notification_recipients r on r.notification_id = n.id
    where n.idempotency_key = 'availability-reminder:40000000-0000-0000-0000-000000000f03'
      and r.user_id = '00000000-0000-0000-0000-000000000f01'
  ),
  'muted users are not reminded'
);

select is(
  (select schedule from cron.job where jobname = 'availability-reminder'),
  '*/15 * * * *',
  'cron job runs every 15 minutes'
);

select * from finish();
rollback;
