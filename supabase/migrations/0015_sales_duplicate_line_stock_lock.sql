-- Prevent overselling when the same product appears on multiple invoice lines.
-- Lock product rows in a stable order and validate aggregated quantities before creating the invoice.
create or replace function public.create_sales_invoice(
 p_business_id uuid,p_customer_id uuid,p_invoice_number text,p_items jsonb,p_paid_amount numeric default 0,p_notes text default null
) returns uuid language plpgsql security definer set search_path=public as $$
declare
 v_invoice uuid; v_subtotal numeric(14,2):=0; v_total numeric(14,2):=0;
 v_item jsonb; v_product public.products%rowtype; v_description text;
 v_qty numeric(14,3); v_price numeric(14,2); v_line numeric(14,2);
 v_required record;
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
 -- Aggregate duplicate product lines so they cannot each pass against the same stock balance.
 for v_required in
  select (item->>'product_id')::uuid as product_id,sum((item->>'quantity')::numeric) as required_qty
  from jsonb_array_elements(p_items) as entries(item)
  where nullif(item->>'product_id','') is not null
  group by (item->>'product_id')::uuid
  order by (item->>'product_id')::uuid
 loop
  select * into v_product from public.products
   where id=v_required.product_id and business_id=p_business_id and active
   for update;
  if not found then raise exception 'المنتج غير موجود في هذا النشاط'; end if;
  if v_product.quantity<v_required.required_qty then
   raise exception 'المخزون غير كافٍ للمنتج: %',v_product.name;
  end if;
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
