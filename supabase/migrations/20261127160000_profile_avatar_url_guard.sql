-- Un giocatore poteva mettere nel proprio avatar_url qualunque URL (es. un pixel
-- esterno caricato da tutta la squadra a ogni apertura del calendario).
-- Da ora, senza ruolo manager, avatar_url è null o il proprio file nel bucket avatars.
begin;

create or replace function public.prevent_profile_privilege_changes()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if auth.role() = 'service_role' or public.is_current_user_manager() then
    return new;
  end if;

  if current_setting('app.email_claim_profile', true) = old.id::text
     and old.user_id is null
     and new.user_id = auth.uid() then
    return new;
  end if;

  if new.id is distinct from old.id
     or new.user_id is distinct from old.user_id
     or new.is_manager is distinct from old.is_manager
     or new.is_staff is distinct from old.is_staff
     or new.ruolo is distinct from old.ruolo
     or new.numero_maglia is distinct from old.numero_maglia
     or new.tessera_asi is distinct from old.tessera_asi
     or new.joined_on is distinct from old.joined_on
     or new.deleted_at is distinct from old.deleted_at
     or new.created_at is distinct from old.created_at then
    raise exception 'Only managers can modify protected profile fields';
  end if;

  if new.avatar_url is distinct from old.avatar_url
     and new.avatar_url is not null
     and new.avatar_url !~ (
       '^(https://[a-z0-9]+\.supabase\.co|http://(127\.0\.0\.1|localhost):[0-9]+)'
       || '/storage/v1/object/public/avatars/players/'
       || old.id::text
       || '\.(jpg|png|webp)(\?v=[0-9]+)?$'
     ) then
    raise exception 'avatar_url must point to your own avatar file';
  end if;

  return new;
end;
$$;

commit;
