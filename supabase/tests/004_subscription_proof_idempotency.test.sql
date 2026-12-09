begin;
select plan(5);

insert into auth.users(
  id,aud,role,email,encrypted_password,email_confirmed_at,
  raw_app_meta_data,raw_user_meta_data,created_at,updated_at
) values (
  '18111111-1111-4111-8111-111111111111','authenticated','authenticated',
  'subscription-owner@dafak.invalid','',now(),'{}'::jsonb,'{}'::jsonb,now(),now()
);

insert into public.businesses(id,name) values
  ('19111111-1111-4111-8111-111111111111','DAFAK subscription idempotency test');
insert into public.business_members(business_id,user_id,role) values
  ('19111111-1111-4111-8111-111111111111','18111111-1111-4111-8111-111111111111','owner');

insert into storage.objects(bucket_id,name) values
  ('subscription-proofs','19111111-1111-4111-8111-111111111111/proof.png');

select set_config('request.jwt.claim.sub','18111111-1111-4111-8111-111111111111',true);

create temporary table subscription_proof_ids(id uuid);
insert into subscription_proof_ids
select public.submit_subscription_proof_idempotent(
  '20111111-1111-4111-8111-111111111111',
  '19111111-1111-4111-8111-111111111111',
  'monthly','Bankak','0990000000','TX-DAFAK-1',
  '19111111-1111-4111-8111-111111111111/proof.png'
);

select is(
  public.submit_subscription_proof_idempotent(
    '20111111-1111-4111-8111-111111111111',
    '19111111-1111-4111-8111-111111111111',
    'monthly','Bankak','0990000000','TX-DAFAK-1',
    '19111111-1111-4111-8111-111111111111/proof.png'
  ),
  (select id from subscription_proof_ids),
  'a repeated subscription proof request returns the original payment record'
);

select is(
  (select count(*)::integer from public.payment_records
   where business_id='19111111-1111-4111-8111-111111111111'),
  1,
  'a repeated proof request creates one payment record'
);

select is(
  (select count(*)::integer from public.subscriptions
   where business_id='19111111-1111-4111-8111-111111111111'),
  1,
  'a repeated proof request creates one subscription row'
);

select throws_ok(
  $q$select public.submit_subscription_proof_idempotent(
    '20111111-1111-4111-8111-111111111111',
    '19111111-1111-4111-8111-111111111111',
    'monthly','O-Cash','0990000000','TX-DAFAK-1',
    '19111111-1111-4111-8111-111111111111/proof.png'
  )$q$,
  'P0001',
  'معرف الطلب مستخدم لبيانات اشتراك مختلفة',
  'a subscription request id cannot be reused with a different provider or payload'
);

select throws_ok(
  $q$select public.submit_subscription_proof_idempotent(
    '21111111-1111-4111-8111-111111111111',
    '19111111-1111-4111-8111-111111111111',
    'monthly','Bankak','0990000000','TX-DAFAK-2',
    '19111111-1111-4111-8111-111111111111/missing.png'
  )$q$,
  'P0001',
  'لم يتم رفع إثبات الدفع',
  'a proof path without a stored object is rejected'
);

select * from finish();
rollback;
