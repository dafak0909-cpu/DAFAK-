begin;
select plan(6);

insert into auth.users(
  id,aud,role,email,encrypted_password,email_confirmed_at,
  raw_app_meta_data,raw_user_meta_data,created_at,updated_at
) values
  ('12111111-1111-4111-8111-111111111111','authenticated','authenticated',
   'subscription-member@dafak.invalid','',now(),'{}'::jsonb,'{}'::jsonb,now(),now()),
  ('13111111-1111-4111-8111-111111111111','authenticated','authenticated',
   'subscription-outsider@dafak.invalid','',now(),'{}'::jsonb,'{}'::jsonb,now(),now());

insert into public.businesses(id,name) values
  ('14111111-1111-4111-8111-111111111111','DAFAK subscription security test');

insert into public.business_members(business_id,user_id,role) values
  ('14111111-1111-4111-8111-111111111111','12111111-1111-4111-8111-111111111111','accountant');

select diag('RPC ACL: ' || coalesce((select p.proacl::text from pg_proc p where p.oid='public.submit_subscription_proof_idempotent(uuid,uuid,text,text,text,text,text)'::regprocedure),'NULL'));
select diag('authenticated EXECUTE: ' || has_function_privilege('authenticated','public.submit_subscription_proof_idempotent(uuid,uuid,text,text,text,text,text)'::regprocedure,'EXECUTE'));
select ok(
  has_function_privilege(
    'authenticated',
    'public.submit_subscription_proof_idempotent(uuid,uuid,text,text,text,text,text)'::regprocedure,
    'EXECUTE'
  )
  and not exists (
    select 1
    from pg_proc p
    cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) acl
    where p.oid='public.submit_subscription_proof_idempotent(uuid,uuid,text,text,text,text,text)'::regprocedure
      and acl.privilege_type='EXECUTE'
      and acl.grantee in (0,(select oid from pg_roles where rolname='anon'))
  ),
  'subscription proof RPC is executable by authenticated but not PUBLIC or anon'
);

select is(
  (select file_size_limit::bigint from storage.buckets where id='subscription-proofs'),
  5242880::bigint,
  'subscription proof storage enforces a five MiB per-file limit'
);

select ok(
  (select not public from storage.buckets where id='subscription-proofs')
  and (select allowed_mime_types @> array['image/jpeg','image/png','application/pdf']::text[] from storage.buckets where id='subscription-proofs'),
  'subscription proof bucket is private and only allows supported proof formats'
);

select set_config('request.jwt.claim.sub','',true);
select throws_ok(
  $$select public.submit_subscription_proof_idempotent(
    '15111111-1111-4111-8111-111111111111',
    '14111111-1111-4111-8111-111111111111','monthly','Bankak',null,null,'invalid/path'
  )$$,
  'P0001',
  'جلسة الدخول ومعرف الطلب مطلوبان',
  'anonymous callers cannot submit subscription proofs'
);

select set_config('request.jwt.claim.sub','13111111-1111-4111-8111-111111111111',true);
select throws_ok(
  $$select public.submit_subscription_proof_idempotent(
    '16111111-1111-4111-8111-111111111111',
    '14111111-1111-4111-8111-111111111111','monthly','Bankak',null,null,'invalid/path'
  )$$,
  'P0001',
  'يجب أن تكون مالك النشاط أو مديره',
  'users outside the business cannot submit its subscription proof'
);

select set_config('request.jwt.claim.sub','12111111-1111-4111-8111-111111111111',true);
select throws_ok(
  $$select public.submit_subscription_proof_idempotent(
    '17111111-1111-4111-8111-111111111111',
    '14111111-1111-4111-8111-111111111111','monthly','Bankak',null,null,'invalid/path'
  )$$,
  'P0001',
  'يجب أن تكون مالك النشاط أو مديره',
  'accountants cannot submit subscription proofs'
);

select * from finish();
rollback;
