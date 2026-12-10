-- Enforce a private, bounded proof bucket even when it already existed before this migration.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values (
  'subscription-proofs',
  'subscription-proofs',
  false,
  5242880,
  array['image/jpeg','image/png','application/pdf']
)
on conflict (id) do update
set name=excluded.name,
    public=false,
    file_size_limit=5242880,
    allowed_mime_types=array['image/jpeg','image/png','application/pdf'];
