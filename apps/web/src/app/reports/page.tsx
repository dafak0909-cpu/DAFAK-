"use client";
import {useEffect,useMemo,useState} from "react";
import Link from "next/link";
import {createClient} from "@/lib/supabase/client";
import {calculateReportTotals,fetchAllPages,reportCsv,reportRange,type ReportPeriod,type ReportTotals} from "@/lib/reports";
const empty:ReportTotals={sales:0,collected:0,receivables:0,expenses:0,purchases:0,supplierPaid:0,supplierPayables:0,invoiceCount:0};
const labels:Record<ReportPeriod,string>={today:"اليوم · Today",week:"آخر 7 أيام · 7 days",month:"هذا الشهر · This month", "30days":"آخر 30 يوماً · 30 days"};
export default function Reports(){
 const [period,setPeriod]=useState<ReportPeriod>("month"),[data,setData]=useState(empty),[loading,setLoading]=useState(true),[msg,setMsg]=useState("");
 const range=useMemo(()=>reportRange(period),[period]);
 useEffect(()=>{let cancelled=false;(async()=>{
  setLoading(true);setMsg("");
  try{
   const db=createClient();const {data:{user}}=await db.auth.getUser();
   if(!user){location.href="/login";return;}
   const {data:m,error:me}=await db.from("business_members").select("business_id").eq("user_id",user.id).limit(1).maybeSingle();
   if(me)throw me;if(!m)throw Error("أنشئ نشاطك التجاري أولاً");
   const [invoices,expenses,purchases]=await Promise.all([
    fetchAllPages((from,to)=>db.from("invoices").select("total,paid_total").eq("business_id",m.business_id).gte("issued_at",range.start).lte("issued_at",range.end).order("issued_at",{ascending:true}).range(from,to)),
    fetchAllPages((from,to)=>db.from("expenses").select("amount").eq("business_id",m.business_id).gte("spent_at",range.start).lte("spent_at",range.end).order("spent_at",{ascending:true}).range(from,to)),
    fetchAllPages((from,to)=>db.from("purchases").select("total,paid_total").eq("business_id",m.business_id).gte("purchased_at",range.start).lte("purchased_at",range.end).order("purchased_at",{ascending:true}).range(from,to))
   ]);
   if(!cancelled)setData(calculateReportTotals(invoices,expenses,purchases));
  }catch(error){if(!cancelled)setMsg(error instanceof Error?error.message:"تعذر تحميل التقرير");}
  finally{if(!cancelled)setLoading(false);}
 })();return()=>{cancelled=true;};},[period,range.start,range.end]);
 const fmt=(n:number)=>n.toLocaleString("en-US",{maximumFractionDigits:2})+" SDG";
 const metrics=[
  ["إجمالي المبيعات · Sales",fmt(data.sales)],["المبالغ المحصلة · Collected",fmt(data.collected)],
  ["ديون العملاء · Receivables",fmt(data.receivables)],["المصروفات · Expenses",fmt(data.expenses)],
  ["المشتريات · Purchases",fmt(data.purchases)],["المسدد للموردين · Supplier paid",fmt(data.supplierPaid)],
  ["ديون الموردين · Supplier payables",fmt(data.supplierPayables)],["عدد الفواتير · Invoices",String(data.invoiceCount)]
 ];
 function exportCsv(){const blob=new Blob([reportCsv(data)],{type:"text/csv;charset=utf-8"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="dafak-report.csv";a.click();URL.revokeObjectURL(url);}\n function printReport(){window.print();}
 return <main className="data-page" dir="rtl"><header className="data-head"><Link href="/">← دفعك | DAFAK</Link><span>التقارير · Reports</span></header><section className="data-wrap"><div className="print-brand">دفعك | DAFAK — تقرير مالي</div><div className="list-heading"><div><h1>التقارير المالية · Financial reports</h1><p>ملخص المبيعات والتحصيل والمشتريات والالتزامات حسب الفترة.</p></div><div className="report-actions"><button className="secondary-button" type="button" onClick={printReport} disabled={loading}>طباعة / حفظ PDF · Print / Save PDF</button><button className="primary-link" type="button" onClick={exportCsv} disabled={loading}>تصدير CSV · Excel</button></div></div><label className="report-period">الفترة · Period<select value={period} onChange={e=>setPeriod(e.target.value as ReportPeriod)}>{Object.entries(labels).map(([key,value])=><option key={key} value={key}>{value}</option>)}</select></label>{msg&&<p className="data-error">{msg}</p>}{loading?<p className="data-empty">جارٍ إعداد التقرير…</p>:<><div className="report-grid">{metrics.map(([label,value])=><article className="stat" key={label}><span>{label}</span><strong>{value}</strong></article>)}</div><p className="report-note">تنبيه محاسبي: هذه مؤشرات حركة مالية للفترة وليست قائمة أرباح نهائية؛ لا يتم احتساب تكلفة البضاعة المباعة أو الأرصدة الافتتاحية أو مردودات المبيعات ضمن الربح.</p></>}</section></main>;
}
