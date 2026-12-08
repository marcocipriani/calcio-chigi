-- Dopo il blocco del progetto per egress (27/11–8/12) e i bug minori rimasti.

-- 1. Avatar: il client li rimpicciolisce a 256 px JPEG (~10 KB). Il bucket
--    rifiuta tutto il resto, così un client vecchio o uno script non può
--    rimettere online foto da 2 MB e bruciare di nuovo la quota di egress.
update storage.buckets
set file_size_limit = 524288,
    allowed_mime_types = array['image/jpeg']
where id = 'avatars';

-- 2. Capitano e vice devono stare nella formazione pubblicata.
CREATE OR REPLACE FUNCTION public.publish_official_formation(p_event_id uuid, p_formation_module text, p_shirt_color text, p_captain_profile_id uuid, p_vice_captain_profile_id uuid, p_snapshot jsonb, p_players jsonb, p_visibility text DEFAULT 'PRIVATE'::text)
 RETURNS official_formations
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  formation public.official_formations;
  target_users uuid[];
  event_label text;
  event_date date;
  event_season_id uuid;
  event_tipo text;
  eligible_player_count integer;
  u35_field_count integer;
  u35_total_count integer;
  was_published boolean;
begin
  if not public.is_current_user_manager() then
    raise exception 'Serve il ruolo di manager' using errcode = '42501';
  end if;
  if p_visibility is null or p_visibility not in ('PRIVATE', 'PUBLIC') then
    raise exception 'Visibilità della formazione non valida';
  end if;
  if nullif(trim(p_formation_module), '') is null then
    raise exception 'Indica il modulo della formazione';
  end if;
  if jsonb_typeof(coalesce(p_players, '[]'::jsonb)) <> 'array'
     or jsonb_array_length(coalesce(p_players, '[]'::jsonb)) = 0 then
    raise exception 'Serve almeno un giocatore';
  end if;

  select
    (event.data_ora at time zone 'Europe/Rome')::date,
    event.season_id,
    event.tipo
  into event_date, event_season_id, event_tipo
  from public.events event
  where event.id = p_event_id
    and event.tipo in ('PARTITA', 'AMICHEVOLE');

  if event_date is null or event_season_id is null then
    raise exception 'Serve la data della partita per controllare gli U35';
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(p_players) as player(
      profile_id uuid,
      player_snapshot jsonb,
      is_starter boolean,
      position_key text,
      sort_order integer
    )
    where player.position_key is null
       or player.is_starter is distinct from
          (player.position_key !~ '^P([1-9]|1[0-2])$')
  ) then
    raise exception 'Il ruolo non corrisponde a titolare o riserva';
  end if;

  with payload as (
    select *
    from jsonb_to_recordset(p_players) as player(
      profile_id uuid,
      player_snapshot jsonb,
      is_starter boolean,
      position_key text,
      sort_order integer
    )
  )
  select
    count(*)::integer,
    count(*) filter (
      where upper(coalesce(membership.role, '')) <> 'PORTIERE'
        and payload.position_key <> 'POR'
        and payload.position_key !~ '^P([1-9]|1[0-2])$'
        and profile.data_nascita is not null
        and profile.data_nascita <= event_date
        and date_part('year', age(event_date, profile.data_nascita)) < 35
    )::integer,
    count(*) filter (
      where upper(coalesce(membership.role, '')) <> 'PORTIERE'
        and payload.position_key <> 'POR'
        and profile.data_nascita is not null
        and profile.data_nascita <= event_date
        and date_part('year', age(event_date, profile.data_nascita)) < 35
    )::integer
  into eligible_player_count, u35_field_count, u35_total_count
  from payload
  join public.season_memberships membership
    on membership.profile_id = payload.profile_id
   and membership.season_id = event_season_id
   and membership.category = 'PLAYER'
   and (
     membership.status = 'YES'
     or (membership.status = 'TRAINING_ONLY' and event_tipo = 'AMICHEVOLE')
   )
  join public.profiles profile on profile.id = payload.profile_id;

  if eligible_player_count <> jsonb_array_length(p_players) then
    raise exception 'Giocatore non convocabile per questa partita';
  end if;
  if event_tipo = 'PARTITA' and (u35_field_count > 3 or u35_total_count > 5) then
    raise exception 'Quota U35 superata: massimo 3 in campo e 5 convocati';
  end if;

  -- Capitano e vice tra i convocati, e non la stessa persona.
  if p_captain_profile_id = p_vice_captain_profile_id
     or exists (
       select 1
       from unnest(array[p_captain_profile_id, p_vice_captain_profile_id]) as armband(profile_id)
       where armband.profile_id is not null
         and not exists (
           select 1
           from jsonb_to_recordset(p_players) as player(profile_id uuid)
           where player.profile_id = armband.profile_id
         )
     ) then
    raise exception 'Capitano e vice devono essere due convocati diversi';
  end if;

  -- Una formazione ritirata e ripubblicata torna "pubblicata", non "aggiornata".
  select exists (
    select 1
    from public.official_formations existing
    where existing.event_id = p_event_id
      and existing.status = 'PUBLISHED'
  )
  into was_published;

  insert into public.official_formations (
    event_id,
    formation_module,
    shirt_color,
    captain_profile_id,
    vice_captain_profile_id,
    snapshot,
    status,
    visibility,
    published_by,
    published_at,
    withdrawn_at
  )
  values (
    p_event_id,
    trim(p_formation_module),
    nullif(trim(p_shirt_color), ''),
    p_captain_profile_id,
    p_vice_captain_profile_id,
    coalesce(p_snapshot, '{}'::jsonb),
    'PUBLISHED',
    p_visibility,
    public.current_profile_id(),
    now(),
    null
  )
  on conflict (event_id) do update
  set formation_module = excluded.formation_module,
      shirt_color = excluded.shirt_color,
      captain_profile_id = excluded.captain_profile_id,
      vice_captain_profile_id = excluded.vice_captain_profile_id,
      snapshot = excluded.snapshot,
      status = 'PUBLISHED',
      visibility = excluded.visibility,
      published_by = excluded.published_by,
      published_at = now(),
      withdrawn_at = null,
      updated_at = now()
  returning * into formation;

  delete from public.official_formation_players
  where formation_id = formation.id;

  insert into public.official_formation_players (
    formation_id,
    profile_id,
    player_snapshot,
    is_starter,
    position_key,
    sort_order
  )
  select
    formation.id,
    player.profile_id,
    player.player_snapshot,
    player.is_starter,
    nullif(trim(player.position_key), ''),
    player.sort_order
  from jsonb_to_recordset(p_players) as player(
    profile_id uuid,
    player_snapshot jsonb,
    is_starter boolean,
    position_key text,
    sort_order integer
  );

  select
    coalesce(event.avversario, event.squadra_ospite, event.squadra_casa, 'prossima partita'),
    array_agg(distinct profile.user_id) filter (where profile.user_id is not null)
  into event_label, target_users
  from public.events event
  join public.season_memberships membership
    on membership.season_id = event.season_id
   and membership.status <> 'NO'
  join public.profiles profile on profile.id = membership.profile_id
  where event.id = p_event_id
  group by event.id;

  perform public.create_notification(
    'OFFICIAL_FORMATION_PUBLISHED',
    case
      when p_visibility = 'PRIVATE' and was_published then 'Convocati aggiornati'
      when p_visibility = 'PRIVATE' then 'Convocati pubblicati'
      when was_published then 'Formazione aggiornata'
      else 'Formazione ufficiale pubblicata'
    end,
    case
      when p_visibility = 'PRIVATE' and was_published
        then 'I convocati per ' || coalesce(event_label, 'la prossima partita') || ' sono cambiati.'
      when p_visibility = 'PRIVATE'
        then 'Sono usciti i convocati per ' || coalesce(event_label, 'la prossima partita') || '.'
      when was_published
        then 'La formazione per ' || coalesce(event_label, 'la prossima partita') || ' è cambiata.'
      else 'È disponibile la formazione per ' || coalesce(event_label, 'la prossima partita') || '.'
    end,
    '/evento/' || p_event_id::text,
    target_users,
    true,
    'official-formation:' || formation.id::text || ':' || formation.published_at::text,
    public.current_profile_id()
  );

  return formation;
end;
$function$
;

-- 3. Documenti dell'iscrizione: il percorso è {profileId}/{membershipId}/{id}
--    e deve appartenere proprio a quell'iscrizione, anche per i manager.
alter policy membership_documents_self_manager_insert
on public.membership_documents
with check (
  uploaded_by = public.current_profile_id()
  and exists (
    select 1
    from public.season_memberships m
    where m.id = membership_documents.membership_id
      and membership_documents.document_path
        like m.profile_id::text || '/' || m.id::text || '/%'
      and (
        public.is_current_user_manager()
        or m.profile_id = public.current_profile_id()
      )
  )
);

-- 4. Lo staff non paga quote: finora lo impediva solo l'interfaccia.
create or replace function private.reject_staff_payment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (
    select 1
    from public.season_memberships m
    where m.id = new.membership_id
      and m.category = 'STAFF'
  ) then
    raise exception 'Lo staff non paga quote';
  end if;
  return new;
end;
$$;

revoke all on function private.reject_staff_payment() from public, anon, authenticated;

create trigger trg_reject_staff_payment
before insert or update of membership_id on public.payments
for each row execute function private.reject_staff_payment();
