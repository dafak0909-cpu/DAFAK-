import {describe,expect,it} from "vitest";
import {calculateReportTotals,fetchAllPages,reportCsv,reportRange} from "./reports";
describe("DAFAK reports",()=>{
 it("calculates receivables and supplier payables separately",()=>{
  expect(calculateReportTotals([{total:100,paid_total:40}], [{amount:10}], [{total:70,paid_total:20}])).toEqual({
   sales:100,collected:40,receivables:60,expenses:10,purchases:70,supplierPaid:20,supplierPayables:50,invoiceCount:1
  });
 });
 it("creates date windows using the local calendar",()=>{
  expect(reportRange("month",new Date("2026-12-09T12:00:00.000Z"))).toEqual({
   start:new Date(2026,11,1,0,0,0,0).toISOString(),end:new Date(2026,11,9,23,59,59,999).toISOString()
  });
 });
 it("exports Arabic CSV with spreadsheet-safe quoting and BOM",()=>{
  const csv=reportCsv(calculateReportTotals([],[],[]));
  expect(csv.startsWith("\uFEFF")).toBe(true);
  expect(csv).toContain('"المبيعات"');
 });
});

describe("paginated financial data",()=>{
 it("loads every page instead of silently stopping at the API row limit",async()=>{
  const calls:number[][]=[];
  const rows=await fetchAllPages(async(from,to)=>{
   calls.push([from,to]);
   const all=[1,2,3,4,5];
   return {data:all.slice(from,to+1),error:null};
  },2);
  expect(rows).toEqual([1,2,3,4,5]);
  expect(calls).toEqual([[0,1],[2,3],[4,5]]);
 });
 it("stops and surfaces a page error",async()=>{
  await expect(fetchAllPages(async()=>({data:null,error:new Error("permission denied")}),10)).rejects.toThrow("permission denied");
 });
});
