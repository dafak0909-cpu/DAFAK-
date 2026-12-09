export type MemberRole = "owner" | "manager" | "accountant" | "employee";
export type PaymentStatus = "unpaid" | "partial" | "paid";
export type Money = number;
export interface Business { id:string; name:string; currency:"SDG"; }
export interface Customer { id:string; business_id:string; name:string; phone:string|null; address:string|null; notes:string|null; }
export interface Product { id:string; business_id:string; name:string; sku:string|null; unit:string; cost_price:Money; sale_price:Money; quantity:number; reorder_level:number; }
export interface Invoice { id:string; business_id:string; invoice_number:string; customer_id:string|null; total:Money; paid_total:Money; status:PaymentStatus; issued_at:string; due_at:string|null; }
export interface InvoiceItem { id:string; invoice_id:string; product_id:string|null; description:string; quantity:number; unit_price:Money; line_total:Money; }
export interface Expense { id:string; business_id:string; title:string; amount:Money; spent_at:string; }
export const remainingBalance=(total:Money,paid:Money):Money=>Math.max(0,Number((total-paid).toFixed(2)));
export const paymentStatus=(total:Money,paid:Money):PaymentStatus=>paid<=0?"unpaid":paid>=total?"paid":"partial";
