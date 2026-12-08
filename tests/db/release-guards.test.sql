begin;

select plan(9);

insert into auth.users (id, email, email_confirmed_at, aud, role, created_at, updated_at)
values
  ('00000000-0000-0000-0000-000000000e01', 'guard-player@test.local', now(), 'authenticated', 'authenticated', now(), now()),
  ('00000000-0000-0000-0000-000000000e02', 'guard-manager@test.local', now(), 'authenticated', 'authenticated', now(), now());

insert into public.profiles (id, user_id, nome, cognome, is_manager, is_staff)
values
  ('10000000-0000-0000-0000-000000000e01', '00000000-0000-0000-0000-000000000e01', 'Gino', 'Guard', false, false),
  ('10000000-0000-0000-0000-000000000e02', '00000000-0000-0000-0000-000000000e02', 'Mina', 'Manager', true, false),
  ('10000000-0000-0000-0000-000000000e03', null, 'Sara', 'Staff', false, true);

insert into public.season_memberships (id, profile_id, season_id, category, status)
select v.id, v.profile_id, s.id, v.category::public.membership_category, 'YES'
from (values
  ('20000000-0000-0000-0000-000000000e01'::uuid, '10000000-0000-0000-0000-000000000e01'::uuid, 'PLAYER'),
  ('20000000-0000-0000-0000-000000000e03'::uuid, '10000000-0000-0000-0000-000000000e03'::uuid, 'STAFF')
) as v(id, profile_id, category)
cross join lateral (select id from public.seasons order by starts_on desc limit 1) s;

select throws_ok(
  $$insert into public.payments (membership_id, description, amount_due, due_on)
    values ('20000000-0000-0000-0000-000000000e03', 'Quota', 100, current_date + 30)$$,
  'P0001',
  'Lo staff non paga quote',
  'staff membership cannot get a payment'
);
select lives_ok(
  $$insert into public.payments (membership_id, description, amount_due, due_on)
    values ('20000000-0000-0000-0000-000000000e01', 'Quota', 100, current_date + 30)$$,
  'player membership still gets a payment'
);

select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000e01', true);

select lives_ok(
  $$insert into public.membership_documents (membership_id, kind, document_path, content_type)
    values (
      '20000000-0000-0000-0000-000000000e01', 'IDENTITY',
      '10000000-0000-0000-0000-000000000e01/20000000-0000-0000-0000-000000000e01/doc-1',
      'application/pdf'
    )$$,
  'player attaches a document under their own membership folder'
);
select throws_like(
  $$insert into public.membership_documents (membership_id, kind, document_path, content_type)
    values (
      '20000000-0000-0000-0000-000000000e01', 'REGISTRATION_FORM',
      '10000000-0000-0000-0000-000000000e02/20000000-0000-0000-0000-000000000e01/doc-2',
      'application/pdf'
    )$$,
  '%row-level security%',
  'player cannot point a document at another profile folder'
);

select lives_ok(
  $$update public.season_memberships
    set passport_photo_path = '10000000-0000-0000-0000-000000000e01/20000000-0000-0000-0000-000000000e01/passport-photo'
    where id = '20000000-0000-0000-0000-000000000e01'$$,
  'player sets a passport photo in their own folder'
);
select throws_ok(
  $$update public.season_memberships
    set passport_photo_path = '10000000-0000-0000-0000-000000000e03/20000000-0000-0000-0000-000000000e03/passport-photo'
    where id = '20000000-0000-0000-0000-000000000e01'$$,
  '23514',
  null,
  'player cannot point the passport photo at another folder'
);
select lives_ok(
  $$insert into public.medical_certificates
      (membership_id, document_path, status, competitive_declared, visit_on, expires_on, laboratory)
    values (
      '20000000-0000-0000-0000-000000000e01',
      '10000000-0000-0000-0000-000000000e01/20000000-0000-0000-0000-000000000e01/cert-1.pdf',
      'PENDING_REVIEW', true, current_date, current_date + 365, 'Lab'
    )$$,
  'player uploads a certificate in their own folder'
);
select throws_ok(
  $$update public.medical_certificates
    set document_path = '10000000-0000-0000-0000-000000000e03/20000000-0000-0000-0000-000000000e03/cert-2.pdf'
    where membership_id = '20000000-0000-0000-0000-000000000e01'$$,
  'P0001',
  'Il certificato deve stare nella cartella del tesseramento',
  'player cannot point a certificate at another folder'
);

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000e02', true);
select throws_like(
  $$insert into public.membership_documents (membership_id, kind, document_path, content_type)
    values (
      '20000000-0000-0000-0000-000000000e01', 'REGISTRATION_FORM',
      '10000000-0000-0000-0000-000000000e01/20000000-0000-0000-0000-000000000e03/doc-3',
      'application/pdf'
    )$$,
  '%row-level security%',
  'manager cannot file a document under another membership folder'
);

select * from finish();
rollback;
