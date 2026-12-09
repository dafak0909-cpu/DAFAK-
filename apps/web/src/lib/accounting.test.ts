import {describe,expect,it} from "vitest";
import {invoiceLineTotal,localDateKey,paymentStatus,remainingBalance,weightedAverageCost} from "./accounting";
describe("DAFAK accounting helpers",()=>{
 it("calculates invoice line totals to two decimals",()=>expect(invoiceLineTotal(2.5,10.25)).toBe(25.63));
 it("calculates outstanding balance",()=>expect(remainingBalance(100,35)).toBe(65));
 it("does not return negative balances",()=>expect(remainingBalance(100,130)).toBe(0));
 it("distinguishes unpaid, partial and paid invoices",()=>{expect(paymentStatus(100,0)).toBe("unpaid");expect(paymentStatus(100,20)).toBe("partial");expect(paymentStatus(100,100)).toBe("paid");});
 it("rejects invalid payment amounts",()=>expect(()=>paymentStatus(100,110)).toThrow());
});

describe("local business date boundaries",()=>{
 it("formats the device calendar date without UTC rollover",()=>{
  const date=new Date(2026,11,9,0,15);
  expect(localDateKey(date)).toBe("2026-12-09");
 });
});
