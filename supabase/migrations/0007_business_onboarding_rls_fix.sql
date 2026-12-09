-- Fix first-run business creation under row-level security.
create or replace function public.create_business(p_name text)
returns uuid language plpgsql security definer set search_path=public as $$
declare v_id uuid;
begin
 if auth.uid() is null then raise exception 'يجب تسجيل الدخول أولاً'; end if;
 if length(trim(p_name))<2 then raise exception 'اسم النشاط قصير جداً'; end if;
 insert into public.businesses(name) values(trim(p_name)) returning id into v_id;
 insert into public.business_members(business_id,user_id,role) values(v_id,auth.uid(),'owner');
 insert into public.audit_logs(business_id,actor_id,action,entity,entity_id) values(v_id,auth.uid(),'create','business',v_id);
 return v_id;
end $$;
revoke all on function public.create_business(text) from public;
grant execute on function public.create_business(text) to authenticated;
