"use client";
import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { flushOfflineOperations, listOfflineOperations, recoverInterruptedOfflineOperations, retryFailedOfflineOperation, type QueuedOperation } from "@/lib/offline-queue";

export function OfflineSyncStatus() {
  const [rows, setRows] = useState<QueuedOperation[]>([]);
  const [online, setOnline] = useState(true);
  const reloadingAfterSync = useRef(false);
  async function refresh() {
    try {
      const { data: { session } } = await createClient().auth.getSession();
      setRows(session?.user ? await listOfflineOperations(session.user.id) : []);
    } catch { /* IndexedDB or local auth storage may be unavailable. */ }
  }
  async function syncAndRefresh() {
    const result = await flushOfflineOperations();
    if (result.synced > 0 && typeof window !== "undefined" && !reloadingAfterSync.current) {
      reloadingAfterSync.current = true;
      // Reload active data screens so their local snapshots reflect server-committed transactions.
      window.location.reload();
      return;
    }
    await refresh();
  }
  useEffect(() => {
    setOnline(navigator.onLine);
    const bootstrap = async () => {
      const { data: { session }, error } = await createClient().auth.getSession();
      if (error) throw error;
      if (session?.user) {
        await recoverInterruptedOfflineOperations(session.user.id);
        if (navigator.onLine) {
          try { await syncAndRefresh(); } catch { /* Keep queued operations for the next retry. */ }
        }
      }
      await refresh();
    };
    void bootstrap().catch(refresh);
    const sync = async () => {
      setOnline(navigator.onLine);
      if (navigator.onLine) {
        try { await syncAndRefresh(); } catch { /* Preserve the queue when local storage is temporarily unavailable. */ }
        await refresh();
      }
    };
    const changed = () => { void refresh(); };
    const becameVisible = () => { if (document.visibilityState === "visible" && navigator.onLine) void sync(); };
    const authClient = createClient();
    const { data: { subscription } } = authClient.auth.onAuthStateChange(() => { void sync(); });
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    window.addEventListener("pageshow", sync);
    document.addEventListener("visibilitychange", becameVisible);
    window.addEventListener("dafak:queue-change", changed);
    void refresh();
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
      window.removeEventListener("pageshow", sync);
      document.removeEventListener("visibilitychange", becameVisible);
      window.removeEventListener("dafak:queue-change", changed);
      subscription.unsubscribe();
    };
  }, []);
  useEffect(() => {
    if (!online) return;
    const due = rows.filter(row => row.status === "pending").reduce((next, row) => Math.min(next, row.nextAttemptAt), Number.POSITIVE_INFINITY);
    if (!Number.isFinite(due)) return;
    const timer = window.setTimeout(() => { void syncAndRefresh().catch(refresh); }, Math.max(0, due - Date.now()));
    return () => window.clearTimeout(timer);
  }, [rows, online]);
  const pending = rows.filter(row => row.status !== "failed").length;
  const failed = rows.filter(row => row.status === "failed").length;
  if (!rows.length && online) return null;
  return <aside role="status" dir="rtl" style={{position:"fixed",zIndex:40,bottom:14,insetInline:14,maxWidth:560,marginInline:"auto",padding:"11px 15px",borderRadius:10,background:failed?"#fff1f0":"#eaf4f1",border:"1px solid #d7e8e2",color:"#243b53",boxShadow:"0 5px 22px #243b5318",fontSize:12}}>
    <strong>{online ? "حالة مزامنة دفعك · DAFAK sync" : "أنت تعمل دون اتصال · Offline"}</strong>
    <span style={{display:"block",marginTop:4}}>{pending} عملية بانتظار المزامنة · {failed} عملية تحتاج مراجعة</span>{rows.filter(row=>row.status==="failed").slice(0,2).map(row=><small key={row.id} style={{display:"block",marginTop:5,color:"#8b302a"}}>{row.lastError||"تعذرت مزامنة العملية"}</small>)}{failed>0&&<button type="button" onClick={async()=>{try { for(const row of rows)if(row.status==="failed")await retryFailedOfflineOperation(row.id); await syncAndRefresh(); } catch { /* Keep failed records visible. */ } await refresh();}} style={{marginTop:8,border:0,borderRadius:7,padding:"7px 10px",background:"#243b53",color:"#fff",font:"inherit",cursor:"pointer"}}>إعادة محاولة العمليات الفاشلة · Retry</button>}
  </aside>;
}
