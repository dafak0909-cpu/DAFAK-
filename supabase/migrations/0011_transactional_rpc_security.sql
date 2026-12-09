-- Execute vetted financial/subscription RPCs with narrowly scoped definer privileges.
-- Each function validates the authenticated user and business role internally.
create or replace function public.create_sales_invoice(
 p_business_id uuid,p_customer_id uuid,p_invoice_number text,p_items jsonb,p_paid_amount numeric default 0,p_notes text default null
) returns uuid language plpgsql security definer set search_path=public as $$
declare v_invoice uuid; v_subtotal numeric(14,2):=0; v_total numeric(14,2):=0; v_item jsonb; v_product public.products%rowtype; v_description text; v_qty numeric(14,3); v_price numeric(14,2); v_line numeric(14,2);
begin
 if auth.uid() is null or not public.has_business_role(p_business_id,array['owner','manager','accountant']::public.member_role[]) then raise exception 'غير مصرح بإنشاء فاتورة لهذا النشاط'; end if;
 if p_customer_id is not null and not exists(select 1 from public.customers where id=p_customer_id and business_id=p_business_id) then raise exception 'العميل لا يتبع هذا النشاط'; end if;
 if jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)=0 then raise exception 'يجب إضافة صنف واحد على الأقل'; end if;
 if p_paid_amount<0 then raise exception 'المبلغ المدفوع غير صالح'; end if;
 for v_item in select value from jsonb_array_elements(p_items) loop
  v_qty:=(v_item->>'quantity')::numeric; v_price:=(v_item->>'unit_price')::numeric;
  if v_qty<=0 or v_price<0 then raise exception 'الكمية أو السعر غير صالح'; end if;
  v_subtotal:=v_subtotal+round(v_qty*v_price,2);
 end loop;
 v_total:=round(v_subtotal,2);
 if p_paid_amount>v_total then raise exception 'المبلغ المدفوع أكبر من إجمالي الفاتورة'; end if;
 insert into public.invoices(business_id,customer_id,invoice_number,subtotal,total,paid_total,status,notes)
 values(p_business_id,p_customer_id,p_invoice_number,v_subtotal,v_total,p_paid_amount,
 case when p_paid_amount=0 then 'unpaid'::public.payment_status when p_paid_amount=v_total then 'paid'::public.payment_status else 'partial'::public.payment_status end,p_notes)
 returning id into v_invoice;
 for v_item in select value from jsonb_array_elements(p_items) loop
  v_product:=null; v_description:=null; v_qty:=(v_item->>'quantity')::numeric; v_price:=(v_item->>'unit_price')::numeric; v_line:=round(v_qty*v_price,2);
  if nullif(v_item->>'product_id','') is not null then
   select * into v_product from public.products where id=(v_item->>'product_id')::uuid and business_id=p_business_id and active for update;
   if not found then raise exception 'المنتج غير موجود في هذا النشاط'; end if;
   if v_product.quantity<v_qty then raise exception 'المخزون غير كافٍ للمنتج: %',v_product.name; end if;
   v_description:=v_product.name;
   update public.products set quantity=quantity-v_qty where id=v_product.id;
   insert into public.stock_movements(business_id,product_id,quantity_delta,reason,reference_id) values(p_business_id,v_product.id,-v_qty,'sale',v_invoice);
  end if;
  insert into public.invoice_items(business_id,invoice_id,product_id,description,quantity,unit_price,line_total)
  values(p_business_id,v_invoice,nullif(v_item->>'product_id','')::uuid,coalesce(nullif(v_item->>'description',''),v_description,'صنف'),v_qty,v_price,v_line);
 end loop;
 if p_paid_amount>0 then insert into public.payments(business_id,invoice_id,amount,method) values(p_business_id,v_invoice,p_paid_amount,'cash'); end if;
 insert into public.audit_logs(business_id,actor_id,action,entity,entity_id,details) values(p_business_id,auth.uid(),'create','invoice',v_invoice,jsonb_build_object('invoice_number',p_invoice_number,'total',v_total));
 return v_invoice;
end $$;
create or replace function public.record_invoice_payment(p_business_id uuid,p_invoice_id uuid,p_amount numeric,p_method text,p_reference text default null)
returns uuid language plpgsql security definer set search_path=public as $$
declare v_invoice public.invoices%rowtype; v_payment uuid;
begin
 if auth.uid() is null or not public.has_business_role(p_business_id,array['owner','manager','accountant']::public.member_role[]) then raise exception 'غير مصرح بتسجيل التحصيل'; end if;
 if p_amount<=0 then raise exception 'قيمة التحصيل يجب أن تكون أكبر من صفر'; end if;
 select * into v_invoice from public.invoices where id=p_invoice_id and business_id=p_business_id for update;
 if not found then raise exception 'الفاتورة غير موجودة'; end if;
 if v_invoice.paid_total+p_amount>v_invoice.total then raise exception 'قيمة التحصيل تتجاوز الرصيد المتبقي'; end if;
 insert into public.payments(business_id,invoice_id,amount,method,reference) values(p_business_id,p_invoice_id,p_amount,p_method,p_reference) returning id into v_payment;
 update public.invoices set paid_total=paid_total+p_amount,status=case when paid_total+p_amount>=total then 'paid'::public.payment_status when paid_total+p_amount>0 then 'partial'::public.payment_status else 'unpaid'::public.payment_status end where id=p_invoice_id;
 insert into public.audit_logs(business_id,actor_id,action,entity,entity_id,details) values(p_business_id,auth.uid(),'collect','invoice',p_invoice_id,jsonb_build_object('amount',p_amount,'method',p_method));
 return v_payment;
end $$;
create or replace function public.register_expense(p_business_id uuid,p_title text,p_amount numeric,p_notes text default null)
returns uuid language plpgsql security definer set search_path=public as $$
declare v_id uuid;
begin
 if auth.uid() is null or not public.has_business_role(p_business_id,array['owner','manager','accountant']::public.member_role[]) then raise exception 'غير مصرح بتسجيل مصروف'; end if;
 if p_amount<=0 or length(trim(p_title))=0 then raise exception 'بيانات المصروف غير صالحة'; end if;
 insert into public.expenses(business_id,title,amount,notes) values(p_business_id,trim(p_title),p_amount,p_notes) returning id into v_id;
 insert into public.audit_logs(business_id,actor_id,action,entity,entity_id,details) values(p_business_id,auth.uid(),'create','expense',v_id,jsonb_build_object('amount',p_amount));
 return v_id;
end $$;
create or replace function public.submit_subscription_proof(p_business_id uuid,p_plan_code text,p_provider text,p_sender_phone text,p_reference text,p_proof_path text)
returns uuid language plpgsql security definer set search_path=public as $$
declare v_sub uuid; v_record uuid;
begin
 if auth.uid() is null or not public.has_business_role(p_business_id,array['owner','manager']::public.member_role[]) then raise exception 'يجب أن تكون مالك النشاط أو مديره'; end if;
 if not exists(select 1 from public.subscription_plans where code=p_plan_code and active) then raise exception 'الباقة غير متاحة'; end if;
 if p_provider not in ('Bankak','O-Cash','MyCashi','Bravo') then raise exception 'وسيلة الدفع غير مدعومة'; end if;
 if p_proof_path is null or split_part(p_proof_path,'/',1)<>p_business_id::text then raise exception 'مسار إثبات الدفع غير صالح'; end if;
 if not exists(select 1 from storage.objects where bucket_id='subscription-proofs' and name=p_proof_path) then raise exception 'لم يتم رفع إثبات الدفع'; end if;
 insert into public.subscriptions(business_id,plan_code,status) values(p_business_id,p_plan_code,'pending') returning id into v_sub;
 insert into public.payment_records(business_id,subscription_id,provider,sender_phone,transaction_reference,proof_path,status)
 values(p_business_id,v_sub,p_provider,p_sender_phone,p_reference,p_proof_path,'pending') returning id into v_record;
 insert into public.audit_logs(business_id,actor_id,action,entity,entity_id,details) values(p_business_id,auth.uid(),'submit','subscription_payment',v_record,jsonb_build_object('provider',p_provider,'plan',p_plan_code));
 return v_record;
end $$;
revoke all on function public.create_sales_invoice(uuid,uuid,text,jsonb,numeric,text) from public;
revoke all on function public.record_invoice_payment(uuid,uuid,numeric,text,text) from public;
revoke all on function public.register_expense(uuid,text,numeric,text) from public;
revoke all on function public.submit_subscription_proof(uuid,text,text,text,text,text) from public;
grant execute on function public.create_sales_invoice(uuid,uuid,text,jsonb,numeric,text) to authenticated;
grant execute on function public.record_invoice_payment(uuid,uuid,numeric,text,text) to authenticated;
grant execute on function public.register_expense(uuid,text,numeric,text) to authenticated;
grant execute on function public.submit_subscription_proof(uuid,text,text,text,text,text) to authenticated;
