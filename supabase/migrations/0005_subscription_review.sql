-- Subscription proof submission and privileged manual review.
create table public.platform_admins(user_id uuid primary key references auth.users(id) on delete cascade,created_at timestamptz not null default now());
alter table public.platform_admins enable row level security;
create policy "platform admins can view admins" on public.platform_admins for select using (user_id=auth.uid());
create table public.subscription_plans(code text primary key,name_ar text not null,name_en text not null,price numeric(14,2) not null check(price>=0),duration_days integer not null check(duration_days>0),active boolean not null default true);
insert into public.subscription_plans(code,name_ar,name_en,price,duration_days) values
('monthly','شهري','Monthly',0,30),('quarterly','ثلاثة أشهر','Quarterly',0,90),('yearly','سنوي','Yearly',0,365)
on conflict(code) do nothing;
alter table public.subscription_plans enable row level security;
create policy "authenticated users view active plans" on public.subscription_plans for select to authenticated using(active);
create or replace function public.submit_subscription_proof(p_business_id uuid,p_plan_code text,p_provider text,p_sender_phone text,p_reference text,p_proof_path text)
returns uuid language plpgsql security invoker set search_path=public as $$
declare v_sub uuid; v_record uuid;
begin
 if not public.has_business_role(p_business_id,array['owner','manager']::public.member_role[]) then raise exception 'يجب أن تكون مالك النشاط أو مديره'; end if;
 if not exists(select 1 from public.subscription_plans where code=p_plan_code and active) then raise exception 'الباقة غير متاحة'; end if;
 if p_provider not in ('Bankak','O-Cash','MyCashi','Bravo') then raise exception 'وسيلة الدفع غير مدعومة'; end if;
 if p_proof_path is null or length(trim(p_proof_path))=0 then raise exception 'إرفاق إثبات الدفع مطلوب'; end if;
 insert into public.subscriptions(business_id,plan_code,status) values(p_business_id,p_plan_code,'pending') returning id into v_sub;
 insert into public.payment_records(business_id,subscription_id,provider,sender_phone,transaction_reference,proof_path,status)
 values(p_business_id,v_sub,p_provider,p_sender_phone,p_reference,p_proof_path,'pending') returning id into v_record;
 insert into public.audit_logs(business_id,actor_id,action,entity,entity_id,details) values(p_business_id,auth.uid(),'submit','subscription_payment',v_record,jsonb_build_object('provider',p_provider,'plan',p_plan_code));
 return v_record;
end $$;
create or replace function public.review_subscription_payment(p_payment_id uuid,p_approve boolean)
returns void language plpgsql security definer set search_path=public as $$
declare v_payment public.payment_records%rowtype; v_days integer;
begin
 if not exists(select 1 from public.platform_admins where user_id=auth.uid()) then raise exception 'غير مصرح بمراجعة الاشتراكات'; end if;
 select * into v_payment from public.payment_records where id=p_payment_id for update;
 if not found then raise exception 'طلب الدفع غير موجود'; end if;
 if v_payment.status<>'pending' then raise exception 'تمت مراجعة هذا الطلب مسبقاً'; end if;
 update public.payment_records set status=case when p_approve then 'approved' else 'rejected' end,reviewed_by=auth.uid(),reviewed_at=now() where id=p_payment_id;
 if p_approve then
  select duration_days into v_days from public.subscription_plans where code=(select plan_code from public.subscriptions where id=v_payment.subscription_id);
  update public.subscriptions set status='active',starts_at=now(),ends_at=now()+make_interval(days=>v_days) where id=v_payment.subscription_id;
 else
  update public.subscriptions set status='rejected' where id=v_payment.subscription_id;
 end if;
 insert into public.audit_logs(business_id,actor_id,action,entity,entity_id,details) values(v_payment.business_id,auth.uid(),case when p_approve then 'approve' else 'reject' end,'subscription_payment',p_payment_id,'{}'::jsonb);
end $$;
revoke all on function public.submit_subscription_proof(uuid,text,text,text,text,text) from public;
grant execute on function public.submit_subscription_proof(uuid,text,text,text,text,text) to authenticated;
revoke all on function public.review_subscription_payment(uuid,boolean) from public;
grant execute on function public.review_subscription_payment(uuid,boolean) to authenticated;
-- Create a private Storage bucket named subscription-proofs in Supabase Storage before applying the policies below.
