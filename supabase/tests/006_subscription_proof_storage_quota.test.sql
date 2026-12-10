begin;
select plan(7);

insert into auth.users(
  id,aud,role,email,encrypted_password,email_confirmed_at,
  raw_app_meta_data,raw_user_meta_data,created_at,updated_at
) values
  ('31111111-1111-4111-8111-111111111111','authenticated','authenticated',
   'quota-owner@dafak.invalid','',now(),'{}'::jsonb,'{}'::jsonb,now(),now()),
  ('32111111-1111-4111-8111-111111111111','authenticated','authenticated',
   'quota-outsider@dafak.invalid','',now(),'{}'::jsonb,'{}'::jsonb,now(),now());

insert into public.businesses(id,name) values
  ('33111111-1111-4111-8111-111111111111','DAFAK quota exact boundary'),
  ('33222222-2222-4222-8222-222222222222','DAFAK quota file count'),
  ('33333333-3333-4333-8333-333333333333','DAFAK quota replacement');
insert into public.business_members(business_id,user_id,role) values
  ('33111111-1111-4111-8111-111111111111','31111111-1111-4111-8111-111111111111','owner'),
  ('33222222-2222-4222-8222-222222222222','31111111-1111-4111-8111-111111111111','owner'),
  ('33333333-3333-4333-8333-333333333333','31111111-1111-4111-8111-111111111111','owner');

-- Existing objects occupy exactly 46 MiB minus 6 bytes.
insert into storage.objects(bucket_id,name,metadata)
select
  'subscription-proofs',
  '33111111-1111-4111-8111-111111111111/existing-' || n || '.png',
  jsonb_build_object('size',4823449)
from generate_series(1,10) n;

-- A separate tenant already has the maximum 20 stored proofs.
insert into storage.objects(bucket_id,name,metadata)
select
  'subscription-proofs',
  '33222222-2222-4222-8222-222222222222/proof-' || n || '.png',
  jsonb_build_object('size',1024)
from generate_series(1,20) n;

insert into storage.objects(bucket_id,name,metadata) values
  ('subscription-proofs','33333333-3333-4333-8333-333333333333/retry.png',jsonb_build_object('size',5242880));

set local role authenticated;
select set_config('request.jwt.claim.sub','31111111-1111-4111-8111-111111111111',true);

select ok(
  public.can_upload_subscription_proof(
    '33111111-1111-4111-8111-111111111111/exact-limit.png',
    jsonb_build_object('size',4194310)
  ),
  'an upload that reaches exactly 50 MiB is allowed'
);

select ok(
  not public.can_upload_subscription_proof(
    '33111111-1111-4111-8111-111111111111/one-byte-over.png',
    jsonb_build_object('size',4194311)
  ),
  'an upload that exceeds 50 MiB by one byte is rejected'
);

select ok(
  not public.can_upload_subscription_proof(
    '33111111-1111-4111-8111-111111111111/too-large.png',
    jsonb_build_object('size',5242881)
  ),
  'a single proof larger than 5 MiB is rejected'
);

select ok(
  not public.can_upload_subscription_proof(
    '33111111-1111-4111-8111-111111111111/unknown-size.png',
    '{}'::jsonb
  ),
  'uploads without trustworthy size metadata are rejected'
);

select ok(
  not public.can_upload_subscription_proof(
    '33222222-2222-4222-8222-222222222222/proof-21.png',
    jsonb_build_object('size',1)
  ),
  'the twenty-first proof file is rejected'
);

select ok(
  public.can_upload_subscription_proof(
    '33333333-3333-4333-8333-333333333333/retry.png',
    jsonb_build_object('size',5242880)
  ),
  'replacing the same proof path does not count the previous version twice'
);

select set_config('request.jwt.claim.sub','32111111-1111-4111-8111-111111111111',true);
select ok(
  not public.can_upload_subscription_proof(
    '33111111-1111-4111-8111-111111111111/not-a-member.png',
    jsonb_build_object('size',1)
  ),
  'a user outside the business cannot consume its proof quota'
);

select * from finish();
rollback;
