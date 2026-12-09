
-- Keep employee permissions read-only by restricting writes to owner, manager and accountant.
create policy "owners managers manage businesses" on public.businesses for update using (public.has_business_role(id,array['owner','manager']::public.member_role[])) with check (public.has_business_role(id,array['owner','manager']::public.member_role[]));
