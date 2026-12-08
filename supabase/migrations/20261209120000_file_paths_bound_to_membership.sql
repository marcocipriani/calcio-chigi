-- Fototessera e certificato medico stanno nella cartella {profilo}/{tesseramento}/
-- della persona, come i documenti (20261208120000): un percorso non può puntare
-- al file di un altro, nemmeno per errore di un manager.

alter table public.season_memberships
  add constraint season_memberships_passport_photo_path_folder
  check (
    passport_photo_path is null
    or passport_photo_path like profile_id::text || '/' || id::text || '/%'
  );

create or replace function private.guard_certificate_path()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.document_path is not null and not exists (
    select 1 from public.season_memberships m
    where m.id = new.membership_id
      and new.document_path like m.profile_id::text || '/' || m.id::text || '/%'
  ) then
    raise exception 'Il certificato deve stare nella cartella del tesseramento';
  end if;
  return new;
end;
$$;

revoke all on function private.guard_certificate_path() from public, anon, authenticated;

create trigger trg_guard_certificate_path
before insert or update of document_path, membership_id on public.medical_certificates
for each row execute function private.guard_certificate_path();
