-- Extend request idempotency to every financial mutation exposed by the client.
create extension if not exists pgcrypto;

alter table public.financial_request_deduplication
  drop constraint if exists financial_request_deduplication_operation_check;
alter table public.financial_request_deduplication
  add constraint financial_request_deduplication_operation_check
  check (operation in ('sales_invoice','invoice_payment','expense','purchase','supplier_payment'));

create or replace function public.record_invoice_payment_idempotent(
 p_request_id uuid,p_business_id uuid,p_invoice_id uuid,p_amount numeric,p_method text,p_reference text default null
) returns uuid language plpgsql security definer set search_path=public as $$
declare v_hash text; v_existing public.financial_request_deduplication%rowtype; v_result uuid;
begin
 if auth.uid() is null or p_request_id is null then raise exception 'جلسة الدخول ومعرف الطلب مطلوبان'; end if;
 if not public.has_business_role(p_business_id,array['owner','manager','accountant']::public.member_role[]) then raise exception 'غير مصرح بتسجيل التحصيل'; end if;
 v_hash:=encode(digest(convert_to(jsonb_build_object('business_id',p_business_id,'invoice_id',p_invoice_id,'amount',p_amount,'method',p_method,'reference',p_reference)::text,'UTF8'),'sha256'),'hex');
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text||':'||p_business_id::text||':invoice_payment:'||p_request_id::text,0));
 select * into v_existing from public.financial_request_deduplication where business_id=p_business_id and user_id=auth.uid() and operation='invoice_payment' and request_id=p_request_id;
 if found then if v_existing.payload_hash<>v_hash then raise exception 'معرف الطلب مستخدم لبيانات تحصيل مختلفة'; end if; return v_existing.response_id; end if;
 v_result:=public.record_invoice_payment(p_business_id,p_invoice_id,p_amount,p_method,p_reference);
 insert into public.financial_request_deduplication(business_id,user_id,request_id,operation,payload_hash,response_id) values(p_business_id,auth.uid(),p_request_id,'invoice_payment',v_hash,v_result);
 return v_result;
end $$;

create or replace function public.register_expense_idempotent(
 p_request_id uuid,p_business_id uuid,p_title text,p_amount numeric,p_notes text default null
) returns uuid language plpgsql security definer set search_path=public as $$
declare v_hash text; v_existing public.financial_request_deduplication%rowtype; v_result uuid;
begin
 if auth.uid() is null or p_request_id is null then raise exception 'جلسة الدخول ومعرف الطلب مطلوبان'; end if;
 if not public.has_business_role(p_business_id,array['owner','manager','accountant']::public.member_role[]) then raise exception 'غير مصرح بتسجيل المصروف'; end if;
 v_hash:=encode(digest(convert_to(jsonb_build_object('business_id',p_business_id,'title',p_title,'amount',p_amount,'notes',p_notes)::text,'UTF8'),'sha256'),'hex');
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text||':'||p_business_id::text||':expense:'||p_request_id::text,0));
 select * into v_existing from public.financial_request_deduplication where business_id=p_business_id and user_id=auth.uid() and operation='expense' and request_id=p_request_id;
 if found then if v_existing.payload_hash<>v_hash then raise exception 'معرف الطلب مستخدم لبيانات مصروف مختلفة'; end if; return v_existing.response_id; end if;
 v_result:=public.register_expense(p_business_id,p_title,p_amount,p_notes);
 insert into public.financial_request_deduplication(business_id,user_id,request_id,operation,payload_hash,response_id) values(p_business_id,auth.uid(),p_request_id,'expense',v_hash,v_result);
 return v_result;
end $$;

create or replace function public.create_purchase_idempotent(
 p_request_id uuid,p_business_id uuid,p_supplier_id uuid,p_purchase_number text,p_items jsonb,p_paid_amount numeric default 0,p_notes text default null
) returns uuid language plpgsql security definer set search_path=public as $$
declare v_hash text; v_existing public.financial_request_deduplication%rowtype; v_result uuid;
begin
 if auth.uid() is null or p_request_id is null then raise exception 'جلسة الدخول ومعرف الطلب مطلوبان'; end if;
 if not public.has_business_role(p_business_id,array['owner','manager','accountant']::public.member_role[]) then raise exception 'غير مصرح بتسجيل المشتريات'; end if;
 v_hash:=encode(digest(convert_to(jsonb_build_object('business_id',p_business_id,'supplier_id',p_supplier_id,'purchase_number',p_purchase_number,'items',p_items,'paid_amount',p_paid_amount,'notes',p_notes)::text,'UTF8'),'sha256'),'hex');
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text||':'||p_business_id::text||':purchase:'||p_request_id::text,0));
 select * into v_existing from public.financial_request_deduplication where business_id=p_business_id and user_id=auth.uid() and operation='purchase' and request_id=p_request_id;
 if found then if v_existing.payload_hash<>v_hash then raise exception 'معرف الطلب مستخدم لبيانات شراء مختلفة'; end if; return v_existing.response_id; end if;
 v_result:=public.create_purchase(p_business_id,p_supplier_id,p_purchase_number,p_items,p_paid_amount,p_notes);
 insert into public.financial_request_deduplication(business_id,user_id,request_id,operation,payload_hash,response_id) values(p_business_id,auth.uid(),p_request_id,'purchase',v_hash,v_result);
 return v_result;
end $$;

create or replace function public.record_supplier_payment_idempotent(
 p_request_id uuid,p_business_id uuid,p_purchase_id uuid,p_amount numeric,p_method text,p_reference text default null
) returns uuid language plpgsql security definer set search_path=public as $$
declare v_hash text; v_existing public.financial_request_deduplication%rowtype; v_result uuid;
begin
 if auth.uid() is null or p_request_id is null then raise exception 'جلسة الدخول ومعرف الطلب مطلوبان'; end if;
 if not public.has_business_role(p_business_id,array['owner','manager','accountant']::public.member_role[]) then raise exception 'غير مصرح بسداد المورد'; end if;
 v_hash:=encode(digest(convert_to(jsonb_build_object('business_id',p_business_id,'purchase_id',p_purchase_id,'amount',p_amount,'method',p_method,'reference',p_reference)::text,'UTF8'),'sha256'),'hex');
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text||':'||p_business_id::text||':supplier_payment:'||p_request_id::text,0));
 select * into v_existing from public.financial_request_deduplication where business_id=p_business_id and user_id=auth.uid() and operation='supplier_payment' and request_id=p_request_id;
 if found then if v_existing.payload_hash<>v_hash then raise exception 'معرف الطلب مستخدم لبيانات سداد مختلفة'; end if; return v_existing.response_id; end if;
 v_result:=public.record_supplier_payment(p_business_id,p_purchase_id,p_amount,p_method,p_reference);
 insert into public.financial_request_deduplication(business_id,user_id,request_id,operation,payload_hash,response_id) values(p_business_id,auth.uid(),p_request_id,'supplier_payment',v_hash,v_result);
 return v_result;
end $$;

revoke all on function public.record_invoice_payment_idempotent(uuid,uuid,uuid,numeric,text,text) from public;
revoke all on function public.register_expense_idempotent(uuid,uuid,text,numeric,text) from public;
revoke all on function public.create_purchase_idempotent(uuid,uuid,uuid,text,jsonb,numeric,text) from public;
revoke all on function public.record_supplier_payment_idempotent(uuid,uuid,uuid,numeric,text,text) from public;
grant execute on function public.record_invoice_payment_idempotent(uuid,uuid,uuid,numeric,text,text) to authenticated;
grant execute on function public.register_expense_idempotent(uuid,uuid,text,numeric,text) to authenticated;
grant execute on function public.create_purchase_idempotent(uuid,uuid,uuid,text,jsonb,numeric,text) to authenticated;
grant execute on function public.record_supplier_payment_idempotent(uuid,uuid,uuid,numeric,text,text) to authenticated;
