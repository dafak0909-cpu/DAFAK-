export type PaymentStatus="unpaid"|"partial"|"paid";
export function remainingBalance(total:number,paid:number){if(!Number.isFinite(total)||!Number.isFinite(paid)||total<0||paid<0)throw new Error("Invalid money amount");return Math.max(0,Number((total-paid).toFixed(2)));}
export function paymentStatus(total:number,paid:number):PaymentStatus{if(total<0||paid<0||paid>total)throw new Error("Invalid payment");return paid===0?"unpaid":paid===total?"paid":"partial";}
export function invoiceLineTotal(quantity:number,unitPrice:number){if(!Number.isFinite(quantity)||!Number.isFinite(unitPrice)||quantity<=0||unitPrice<0)throw new Error("Invalid invoice line");return Number((quantity*unitPrice).toFixed(2));}

export function weightedAverageCost(currentQuantity:number,currentCost:number,receivedQuantity:number,unitCost:number){
 if(![currentQuantity,currentCost,receivedQuantity,unitCost].every(Number.isFinite)||currentQuantity<0||currentCost<0||receivedQuantity<=0||unitCost<0)throw new Error("Invalid inventory valuation");
 const quantity=currentQuantity+receivedQuantity;
 return Number((((currentQuantity*currentCost)+(receivedQuantity*unitCost))/quantity).toFixed(2));
}

export function localDateKey(date: Date): string {
 return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`;
}
