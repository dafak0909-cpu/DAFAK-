-- Supplier purchases, stock receipts, and supplier settlement ledger.
create type public.purchase_status as enum ('unpaid','partial','paid');
create table public.purchases(
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.businesses(id) on delete cascade,
 supplier_id uuid not null references public.suppliers(id) on delete restrict,
 purchase_number text not null,
 purchased_at timestamptz not null default now(),
 subtotal numeric(14,2) not null check(subtotal>=0),
 total numeric(14,2) not null check(total>=0),
 paid_total numeric(14,2) not null default 0 check(paid_total>=0 and paid_total<=total),
 status public.purchase_status not null default 'unpaid',
 notes text,
 created_at timestamptz not null default now(),
 unique(business_id,purchase_number)
);
create table public.purchase_items(
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.businesses(id) on delete cascade,
 purchase_id uuid not null references public.purchases(id) on delete cascade,
 product_id uuid not null references public.products(id) on delete restrict,
 description text not null,
 quantity numeric(14,3) not null check(quantity>0),
 unit_cost numeric(14,2) not null check(unit_cost>=0),
 line_total numeric(14,2) not null check(line_total>=0)
);
create table public.supplier_payments(
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.businesses(id) on delete cascade,
 purchase_id uuid not null references public.purchases(id) on delete restrict,
 amount numeric(14,2) not null check(amount>0),
 method text not null,
 reference text,
 paid_at timestamptz not null default now(),
 notes text
);
alter table public.purchases enable row level security;
alter table public.purchase_items enable row level security;
alter table public.supplier_payments enable row level security;
create policy "members read purchases" on public.purchases for select to authenticated using(public.is_business_member(business_id));
create policy "members read purchase items" on public.purchase_items for select to authenticated using(public.is_business_member(business_id));
create policy "members read supplier payments" on public.supplier_payments for select to authenticated using(public.is_business_member(business_id));
create or replace function public.create_purchase(p_business_id uuid,p_supplier_id uuid,p_purchase_number text,p_items jsonb,p_paid_amount numeric default 0,p_notes text default null)
returns uuid language plpgsql security definer set search_path=public as $$
declare v_purchase uuid; v_item jsonb; v_product public.products%rowtype; v_qty numeric(14,3); v_cost numeric(14,2); v_total numeric(14,2):=0; v_line numeric(14,2);
begin
 if auth.uid() is null or not public.has_business_role(p_business_id,array['owner','manager','accountant']::public.member_role[]) then raise exception 'غير مصرح بتسجيل مشتريات لهذا النشاط'; end if;
 if not exists(select 1 from public.suppliers where id=p_supplier_id and business_id=p_business_id) then raise exception 'المورد لا يتبع هذا النشاط'; end if;
 if jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)=0 then raise exception 'أضف منتجاً واحداً على الأقل'; end if;
 for v_item in select value from jsonb_array_elements(p_items) loop
  v_qty:=(v_item->>'quantity')::numeric; v_cost:=(v_item->>'unit_cost')::numeric;
  if v_qty<=0 or v_cost<0 then raise exception 'الكمية أو تكلفة الشراء غير صالحة'; end if;
  if not exists(select 1 from public.products where id=(v_item->>'product_id')::uuid and business_id=p_business_id and active) then raise exception 'المنتج غير موجود في هذا النشاط'; end if;
  v_total:=v_total+round(v_qty*v_cost,2);
 end loop;
 if p_paid_amount<0 or p_paid_amount>v_total then raise exception 'المبلغ المدفوع غير صالح'; end if;
 insert into public.purchases(business_id,supplier_id,purchase_number,subtotal,total,paid_total,status,notes)
 values(p_business_id,p_supplier_id,p_purchase_number,v_total,v_total,p_paid_amount,
 case when p_paid_amount=0 then 'unpaid'::public.purchase_status when p_paid_amount=v_total then 'paid'::public.purchase_status else 'partial'::public.purchase_status end,p_notes)
 returning id into v_purchase;
 for v_item in select value from jsonb_array_elements(p_items) loop
  v_qty:=(v_item->>'quantity')::numeric; v_cost:=(v_item->>'unit_cost')::numeric; v_line:=round(v_qty*v_cost,2);
  select * into v_product from public.products where id=(v_item->>'product_id')::uuid and business_id=p_business_id and active for update;
  update public.products set quantity=quantity+v_qty,cost_price=case when quantity+v_qty>0 then round(((quantity*cost_price)+(v_qty*v_cost))/(quantity+v_qty),2) else v_cost end where id=v_product.id;
  insert into public.purchase_items(business_id,purchase_id,product_id,description,quantity,unit_cost,line_total)
  values(p_business_id,v_purchase,v_product.id,v_product.name,v_qty,v_cost,v_line);
  insert into public.stock_movements(business_id,product_id,quantity_delta,reason,reference_id)
  values(p_business_id,v_product.id,v_qty,'purchase',v_purchase);
 end loop;
 if p_paid_amount>0 then insert into public.supplier_payments(business_id,purchase_id,amount,method) values(p_business_id,v_purchase,p_paid_amount,'cash'); end if;
 insert into public.audit_logs(business_id,actor_id,action,entity,entity_id,details)
 values(p_business_id,auth.uid(),'create','purchase',v_purchase,jsonb_build_object('purchase_number',p_purchase_number,'total',v_total));
 return v_purchase;
end $$;
create or replace function public.record_supplier_payment(p_business_id uuid,p_purchase_id uuid,p_amount numeric,p_method text,p_reference text default null)
returns uuid language plpgsql security definer set search_path=public as $$
declare v_purchase public.purchases%rowtype; v_id uuid;
begin
 if auth.uid() is null or not public.has_business_role(p_business_id,array['owner','manager','accountant']::public.member_role[]) then raise exception 'غير مصرح بتسجيل سداد المورد'; end if;
 if p_amount<=0 then raise exception 'قيمة السداد يجب أن تكون أكبر من صفر'; end if;
 select * into v_purchase from public.purchases where id=p_purchase_id and business_id=p_business_id for update;
 if not found then raise exception 'فاتورة الشراء غير موجودة'; end if;
 if v_purchase.paid_total+p_amount>v_purchase.total then raise exception 'المبلغ يتجاوز الرصيد المستحق للمورد'; end if;
 insert into public.supplier_payments(business_id,purchase_id,amount,method,reference) values(p_business_id,p_purchase_id,p_amount,p_method,p_reference) returning id into v_id;
 update public.purchases set paid_total=paid_total+p_amount,status=case when paid_total+p_amount>=total then 'paid'::public.purchase_status when paid_total+p_amount>0 then 'partial'::public.purchase_status else 'unpaid'::public.purchase_status end where id=p_purchase_id;
 insert into public.audit_logs(business_id,actor_id,action,entity,entity_id,details) values(p_business_id,auth.uid(),'pay','purchase',p_purchase_id,jsonb_build_object('amount',p_amount));
 return v_id;
end $$;
revoke all on function public.create_purchase(uuid,uuid,text,jsonb,numeric,text) from public;
revoke all on function public.record_supplier_payment(uuid,uuid,numeric,text,text) from public;
grant execute on function public.create_purchase(uuid,uuid,text,jsonb,numeric,text) to authenticated;
grant execute on function public.record_supplier_payment(uuid,uuid,numeric,text,text) to authenticated;
