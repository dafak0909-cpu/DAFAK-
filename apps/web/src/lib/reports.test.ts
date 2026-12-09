import {describe,expect,it} from "vitest";
import {calculateReportTotals,reportCsv,reportRange} from "./reports";
describe("DAFAK reports",()=>{
 it("calculates receivables and supplier payables separately",()=>{
  expect(calculateReportTotals([{total:100,paid_total:40}], [{amount:10}], [{total:70,paid_total:20}])).toEqual({
   sales:100,collected:40,receivables:60,expenses:10,purchases:70,supplierPaid:20,supplierPayables:50,invoiceCount:1
  });
 });
 it("creates stable UTC date windows",()=>{
  expect(reportRange("month",new Date("2026-12-09T12:00:00.000Z"))).toEqual({
   start:"2026-12-01T00:00:00.000Z",end:"2026-12-09T23:59:59.999Z"
  });
 });
 it("exports Arabic CSV with spreadsheet-safe quoting and BOM",()=>{
  const csv=reportCsv(calculateReportTotals([],[],[]));
  expect(csv.startsWith("\uFEFF")).toBe(true);
  expect(csv).toContain('"المبيعات"');
 });
});
