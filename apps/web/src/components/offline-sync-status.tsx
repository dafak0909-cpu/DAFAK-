"use client";
import { useEffect, useState } from "react";
import { flushOfflineOperations, listOfflineOperations, recoverInterruptedOfflineOperations, type QueuedOperation } from "@/lib/offline-queue";

export function OfflineSyncStatus() {
  const [rows, setRows] = useState<QueuedOperation[]>([]);
  const [online, setOnline] = useState(true);
  async function refresh() {
    try { setRows(await listOfflineOperations()); } catch { /* IndexedDB may be unavailable in private contexts. */ }
  }
  useEffect(() => {
    setOnline(navigator.onLine);
    void recoverInterruptedOfflineOperations().then(refresh);
    const sync = async () => {
      setOnline(navigator.onLine);
      if (navigator.onLine) {
        await flushOfflineOperations();
        await refresh();
      }
    };
    const changed = () => { void refresh(); };
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    window.addEventListener("dafak:queue-change", changed);
    void refresh();
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
      window.removeEventListener("dafak:queue-change", changed);
    };
  }, []);
  const pending = rows.filter(row => row.status !== "failed").length;
  const failed = rows.filter(row => row.status === "failed").length;
  if (!rows.length) return null;
  return <aside role="status" dir="rtl" style={{position:"fixed",zIndex:40,bottom:14,insetInline:14,maxWidth:560,marginInline:"auto",padding:"11px 15px",borderRadius:10,background:failed?"#fff1f0":"#eaf4f1",border:"1px solid #d7e8e2",color:"#243b53",boxShadow:"0 5px 22px #243b5318",fontSize:12}}>
    <strong>{online ? "حالة مزامنة دفعك · DAFAK sync" : "أنت تعمل دون اتصال · Offline"}</strong>
    <span style={{display:"block",marginTop:4}}>{pending} عملية بانتظار المزامنة · {failed} عملية تحتاج مراجعة</span>
  </aside>;
}
