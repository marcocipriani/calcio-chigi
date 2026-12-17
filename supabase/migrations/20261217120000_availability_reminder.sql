-- Promemoria disponibilità: 24 ore prima di partite, amichevoli e allenamenti
-- una push a chi è in rosa per quell'evento (come get_event_roster) e non ha
-- ancora risposto. Un solo invio per evento: la chiave di idempotenza è
-- l'evento, quindi i giri successivi non riscrivono a nessuno.
-- Tipo AVAILABILITY_REMINDER, non critico: si spegne dalle impostazioni.

create or replace function private.availability_reminder_tick()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  ev public.events;
  target_users uuid[];
  rome_start timestamp;
begin
  for ev in
    select e.*
    from public.events e
    where not e.cancellato
      and e.tipo in ('PARTITA', 'AMICHEVOLE', 'ALLENAMENTO')
      -- Come chigio_tick: solo le nostre partite (R8 in ROADMAP).
      and (e.tipo <> 'PARTITA' or e.squadra_casa ilike '%chigi%' or e.squadra_ospite ilike '%chigi%'
           or (e.squadra_casa is null and e.squadra_ospite is null))
      -- ponytail: entro l'ora prima del via non serve più; un evento creato
      -- con meno di 24 ore di anticipo riceve il promemoria al giro dopo.
      and e.data_ora > now() + interval '1 hour'
      and e.data_ora <= now() + interval '24 hours'
      and not exists (
        select 1 from public.notifications n
        where n.idempotency_key = 'availability-reminder:' || e.id::text
      )
  loop
    select array_agg(distinct profile.user_id) into target_users
    from public.season_memberships membership
    join public.profiles profile on profile.id = membership.profile_id
    where membership.season_id = ev.season_id
      and (
        membership.status = 'YES'
        or (membership.status = 'TRAINING_ONLY' and ev.tipo in ('ALLENAMENTO', 'AMICHEVOLE'))
      )
      and profile.user_id is not null
      and profile.deleted_at is null
      and not exists (
        select 1 from public.attendance a
        where a.event_id = ev.id
          and a.profile_id = profile.id
          and a.status is not null
      );

    rome_start := ev.data_ora at time zone 'Europe/Rome';

    -- Anche senza destinatari si crea la notifica: segna l'evento come fatto.
    perform public.create_notification(
      'AVAILABILITY_REMINDER',
      'Ci sei?',
      case ev.tipo
        when 'ALLENAMENTO' then 'Allenamento'
        when 'AMICHEVOLE' then 'Amichevole contro ' || private.match_opponent(ev)
        else 'Partita contro ' || private.match_opponent(ev)
      end
        || case when rome_start::date = (now() at time zone 'Europe/Rome')::date then ' oggi' else ' domani' end
        || ' alle ' || to_char(rome_start, 'HH24:MI')
        || '. Non hai ancora detto se ci sei.',
      '/evento/' || ev.id::text,
      coalesce(target_users, array[]::uuid[]),
      false,
      'availability-reminder:' || ev.id::text,
      null
    );
  end loop;
end;
$$;

revoke all on function private.availability_reminder_tick() from public, anon, authenticated;

do $$
declare
  existing_job bigint;
begin
  select jobid into existing_job from cron.job where jobname = 'availability-reminder' limit 1;
  if existing_job is not null then
    perform cron.unschedule(existing_job);
  end if;
  perform cron.schedule('availability-reminder', '*/15 * * * *', 'select private.availability_reminder_tick();');
end;
$$;
