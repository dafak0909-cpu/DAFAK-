-- Enforce a per-business subscription-proof quota inside Storage RLS.
-- The advisory transaction lock serializes uploads for the same business, so
-- concurrent devices cannot both pass a stale quota calculation.
create or replace function public.can_upload_subscription_proof(
  p_name text,
  p_metadata jsonb
) returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, storage
as $$
declare
  v_business_text text;
  v_business_id uuid;
  v_file_size bigint;
  v_used_bytes bigint;
  v_file_count bigint;
  v_max_bytes constant bigint := 52428800; -- 50 MiB per business
  v_max_files constant bigint := 20;
  v_max_file_bytes constant bigint := 5242880; -- 5 MiB per file
begin
  if auth.uid() is null or p_name is null or p_metadata is null then
    return false;
  end if;

  v_business_text := split_part(p_name, '/', 1);
  if v_business_text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;
  v_business_id := v_business_text::uuid;

  if not exists (
    select 1 from public.business_members m
    where m.business_id = v_business_id and m.user_id = auth.uid()
  ) then
    return false;
  end if;

  if coalesce(p_metadata->>'size', p_metadata->>'contentLength', '') !~ '^[0-9]{1,12}
    return false;
  end if;
  v_file_size := coalesce(p_metadata->>'size', p_metadata->>'contentLength')::bigint;
  if v_file_size <= 0 or v_file_size > v_max_file_bytes then
    return false;
  end if;

  -- Serialize all proof insertions/replacements for this business.
  perform pg_advisory_xact_lock(hashtextextended('dafak-proof-quota:' || v_business_id::text, 0));

  -- Fail closed if any existing object's byte size is unavailable or malformed.
  if exists (
    select 1
    from storage.objects o
    where o.bucket_id = 'subscription-proofs'
      and split_part(o.name, '/', 1) = v_business_id::text
      and o.name <> p_name
      and coalesce(o.metadata->>'size', o.metadata->>'contentLength', '') !~ '^[0-9]{1,12}
  ) then
    return false;
  end if;

  select
    coalesce(sum(coalesce(o.metadata->>'size', o.metadata->>'contentLength')::bigint), 0),
    count(*)
  into v_used_bytes, v_file_count
  from storage.objects o
  where o.bucket_id = 'subscription-proofs'
    and split_part(o.name, '/', 1) = v_business_id::text
    and o.name <> p_name;

  return v_file_count < v_max_files
    and v_used_bytes + v_file_size <= v_max_bytes;
end;
$$;

revoke all on function public.can_upload_subscription_proof(text, jsonb) from public, anon;
grant execute on function public.can_upload_subscription_proof(text, jsonb) to authenticated;

drop policy if exists "members upload own subscription proof" on storage.objects;
create policy "members upload own subscription proof" on storage.objects
for insert to authenticated
with check (
  bucket_id = 'subscription-proofs'
  and public.can_upload_subscription_proof(name, metadata)
);

-- Allow an idempotent retry to replace the same object without counting its
-- previous version twice; the quota function excludes that exact object name.
drop policy if exists "members update own subscription proof" on storage.objects;
create policy "members update own subscription proof" on storage.objects
for update to authenticated
using (
  bucket_id = 'subscription-proofs'
  and exists (
    select 1 from public.business_members m
    where m.business_id::text = split_part(name, '/', 1)
      and m.user_id = auth.uid()
  )
)
with check (
  bucket_id = 'subscription-proofs'
  and public.can_upload_subscription_proof(name, metadata)
);
 then
    return false;
  end if;
  v_file_size := coalesce(p_metadata->>'size', p_metadata->>'contentLength')::bigint;
  if v_file_size <= 0 or v_file_size > v_max_file_bytes then
    return false;
  end if;

  -- Serialize all proof insertions/replacements for this business.
  perform pg_advisory_xact_lock(hashtextextended('dafak-proof-quota:' || v_business_id::text, 0));

  -- Fail closed if any existing object's byte size is unavailable or malformed.
  if exists (
    select 1
    from storage.objects o
    where o.bucket_id = 'subscription-proofs'
      and split_part(o.name, '/', 1) = v_business_id::text
      and o.name <> p_name
      and coalesce(o.metadata->>'size', o.metadata->>'contentLength') !~ '^[0-9]{1,12}$'
  ) then
    return false;
  end if;

  select
    coalesce(sum(coalesce(o.metadata->>'size', o.metadata->>'contentLength')::bigint), 0),
    count(*)
  into v_used_bytes, v_file_count
  from storage.objects o
  where o.bucket_id = 'subscription-proofs'
    and split_part(o.name, '/', 1) = v_business_id::text
    and o.name <> p_name;

  return v_file_count < v_max_files
    and v_used_bytes + v_file_size <= v_max_bytes;
end;
$$;

revoke all on function public.can_upload_subscription_proof(text, jsonb) from public, anon;
grant execute on function public.can_upload_subscription_proof(text, jsonb) to authenticated;

drop policy if exists "members upload own subscription proof" on storage.objects;
create policy "members upload own subscription proof" on storage.objects
for insert to authenticated
with check (
  bucket_id = 'subscription-proofs'
  and public.can_upload_subscription_proof(name, metadata)
);

-- Allow an idempotent retry to replace the same object without counting its
-- previous version twice; the quota function excludes that exact object name.
drop policy if exists "members update own subscription proof" on storage.objects;
create policy "members update own subscription proof" on storage.objects
for update to authenticated
using (
  bucket_id = 'subscription-proofs'
  and exists (
    select 1 from public.business_members m
    where m.business_id::text = split_part(name, '/', 1)
      and m.user_id = auth.uid()
  )
)
with check (
  bucket_id = 'subscription-proofs'
  and public.can_upload_subscription_proof(name, metadata)
);

  ) then
    return false;
  end if;

  select
    coalesce(sum(coalesce(o.metadata->>'size', o.metadata->>'contentLength')::bigint), 0),
    count(*)
  into v_used_bytes, v_file_count
  from storage.objects o
  where o.bucket_id = 'subscription-proofs'
    and split_part(o.name, '/', 1) = v_business_id::text
    and o.name <> p_name;

  return v_file_count < v_max_files
    and v_used_bytes + v_file_size <= v_max_bytes;
end;
$$;

revoke all on function public.can_upload_subscription_proof(text, jsonb) from public, anon;
grant execute on function public.can_upload_subscription_proof(text, jsonb) to authenticated;

drop policy if exists "members upload own subscription proof" on storage.objects;
create policy "members upload own subscription proof" on storage.objects
for insert to authenticated
with check (
  bucket_id = 'subscription-proofs'
  and public.can_upload_subscription_proof(name, metadata)
);

-- Allow an idempotent retry to replace the same object without counting its
-- previous version twice; the quota function excludes that exact object name.
drop policy if exists "members update own subscription proof" on storage.objects;
create policy "members update own subscription proof" on storage.objects
for update to authenticated
using (
  bucket_id = 'subscription-proofs'
  and exists (
    select 1 from public.business_members m
    where m.business_id::text = split_part(name, '/', 1)
      and m.user_id = auth.uid()
  )
)
with check (
  bucket_id = 'subscription-proofs'
  and public.can_upload_subscription_proof(name, metadata)
);
 then
    return false;
  end if;
  v_file_size := coalesce(p_metadata->>'size', p_metadata->>'contentLength')::bigint;
  if v_file_size <= 0 or v_file_size > v_max_file_bytes then
    return false;
  end if;

  -- Serialize all proof insertions/replacements for this business.
  perform pg_advisory_xact_lock(hashtextextended('dafak-proof-quota:' || v_business_id::text, 0));

  -- Fail closed if any existing object's byte size is unavailable or malformed.
  if exists (
    select 1
    from storage.objects o
    where o.bucket_id = 'subscription-proofs'
      and split_part(o.name, '/', 1) = v_business_id::text
      and o.name <> p_name
      and coalesce(o.metadata->>'size', o.metadata->>'contentLength') !~ '^[0-9]{1,12}$'
  ) then
    return false;
  end if;

  select
    coalesce(sum(coalesce(o.metadata->>'size', o.metadata->>'contentLength')::bigint), 0),
    count(*)
  into v_used_bytes, v_file_count
  from storage.objects o
  where o.bucket_id = 'subscription-proofs'
    and split_part(o.name, '/', 1) = v_business_id::text
    and o.name <> p_name;

  return v_file_count < v_max_files
    and v_used_bytes + v_file_size <= v_max_bytes;
end;
$$;

revoke all on function public.can_upload_subscription_proof(text, jsonb) from public, anon;
grant execute on function public.can_upload_subscription_proof(text, jsonb) to authenticated;

drop policy if exists "members upload own subscription proof" on storage.objects;
create policy "members upload own subscription proof" on storage.objects
for insert to authenticated
with check (
  bucket_id = 'subscription-proofs'
  and public.can_upload_subscription_proof(name, metadata)
);

-- Allow an idempotent retry to replace the same object without counting its
-- previous version twice; the quota function excludes that exact object name.
drop policy if exists "members update own subscription proof" on storage.objects;
create policy "members update own subscription proof" on storage.objects
for update to authenticated
using (
  bucket_id = 'subscription-proofs'
  and exists (
    select 1 from public.business_members m
    where m.business_id::text = split_part(name, '/', 1)
      and m.user_id = auth.uid()
  )
)
with check (
  bucket_id = 'subscription-proofs'
  and public.can_upload_subscription_proof(name, metadata)
);
