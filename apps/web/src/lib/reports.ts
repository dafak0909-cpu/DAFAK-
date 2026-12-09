export type ReportPeriod = "today" | "week" | "month" | "30days";
export type ReportTotals = {
  sales: number;
  collected: number;
  receivables: number;
  expenses: number;
  purchases: number;
  supplierPaid: number;
  supplierPayables: number;
  invoiceCount: number;
};
export function reportRange(period: ReportPeriod, now = new Date()) {
  // Use the device's local calendar. UTC boundaries shift the report day in Sudan
  // and other non-UTC time zones, especially around midnight.
  const end = new Date(now);
  end.setHours(23,59,59,999);
  const start = new Date(now);
  start.setHours(0,0,0,0);
  if (period === "week") start.setDate(start.getDate()-6);
  if (period === "30days") start.setDate(start.getDate()-29);
  if (period === "month") start.setDate(1);
  return { start: start.toISOString(), end: end.toISOString() };
}
export function calculateReportTotals(
  invoices: Array<{total:number|string;paid_total:number|string}>,
  expenses: Array<{amount:number|string}>,
  purchases: Array<{total:number|string;paid_total:number|string}>
): ReportTotals {
  const sales = invoices.reduce((s,x)=>s+Number(x.total),0);
  const collected = invoices.reduce((s,x)=>s+Number(x.paid_total),0);
  const expenseTotal = expenses.reduce((s,x)=>s+Number(x.amount),0);
  const purchaseTotal = purchases.reduce((s,x)=>s+Number(x.total),0);
  const supplierPaid = purchases.reduce((s,x)=>s+Number(x.paid_total),0);
  return {
    sales, collected, receivables: sales-collected, expenses: expenseTotal,
    purchases: purchaseTotal, supplierPaid, supplierPayables: purchaseTotal-supplierPaid,
    invoiceCount: invoices.length
  };
}
export function reportCsv(totals: ReportTotals) {
  const rows: Array<[string,string|number]> = [
    ["المؤشر","القيمة بالجنيه السوداني"],["المبيعات",totals.sales],
    ["المبالغ المحصلة",totals.collected],["ديون العملاء",totals.receivables],
    ["المصروفات",totals.expenses],["المشتريات",totals.purchases],
    ["المسدد للموردين",totals.supplierPaid],["ديون الموردين",totals.supplierPayables],
    ["عدد الفواتير",totals.invoiceCount]
  ];
  return "\uFEFF"+rows.map(row=>row.map(value=>'"'+String(value).replaceAll('"','""')+'"').join(",")).join("\r\n");
}

export async function fetchAllPages<T>(
  loadPage: (from: number, to: number) => PromiseLike<{data: T[] | null; error: unknown | null}>,
  pageSize = 500
): Promise<T[]> {
  if (!Number.isInteger(pageSize) || pageSize < 1) throw new Error("pageSize must be a positive integer");
  const rows: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const result = await loadPage(from, from + pageSize - 1);
    if (result.error) throw result.error;
    const page = result.data ?? [];
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }
}
