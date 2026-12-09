-- modified_by lo decide il DB: è chi scrive. Prima un giocatore poteva
-- mandare l'id di un manager e far comparire "Modificato da" sul proprio voto.
-- Senza utente (service role, script) resta il valore inviato.
create or replace function public.attendance_stamp_modified_by()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  new.modified_by := coalesce(public.current_profile_id(), new.modified_by);
  return new;
end;
$function$;

revoke all on function public.attendance_stamp_modified_by()
  from public, anon, authenticated;

create trigger attendance_stamp_modified_by
before insert or update on public.attendance
for each row execute function public.attendance_stamp_modified_by();
