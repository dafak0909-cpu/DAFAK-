"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { validateBusinessName } from "@/lib/registration-validation";

export default function SetupBusiness() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    let active = true;
    createClient().auth.getUser().then(({ data, error }) => {
      const suggestedName = data.user?.user_metadata?.business_name;
      if (!error && active && typeof suggestedName === "string" && suggestedName.trim()) {
        setName(suggestedName.trim());
      }
    });
    return () => {
      active = false;
    };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;

    const validationError = validateBusinessName(name);
    if (validationError) {
      setMsg(validationError);
      return;
    }

    setBusy(true);
    setMsg("");
    try {
      const db = createClient();
      const { data: { user }, error: userError } = await db.auth.getUser();
      if (userError) throw userError;
      if (!user) throw new Error("سجّل الدخول أولاً.");

      const { error } = await db.rpc("create_business", { p_name: name.trim() });
      if (error) throw error;

      router.replace("/");
      router.refresh();
    } catch (error) {
      setMsg(error instanceof Error ? error.message : "تعذر إنشاء النشاط حالياً.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-shell" dir="rtl">
      <form className="auth-card" onSubmit={submit}>
        <div className="auth-brand">دفعك <span>DAFAK</span></div>
        <h1>إعداد نشاطك التجاري · Business setup</h1>
        <p>أدخل الاسم الذي سيظهر في سجلات وفواتير نشاطك.</p>
        <label>
          اسم النشاط التجاري
          <input required minLength={2} maxLength={120} autoComplete="organization"
            value={name} onChange={event => setName(event.target.value)}
            placeholder="مثال: متجر النور" />
        </label>
        {msg && <div className="auth-error" role="alert" aria-live="polite">{msg}</div>}
        <button type="submit" disabled={busy}>{busy ? "جارٍ الإنشاء…" : "إنشاء النشاط · Create business"}</button>
      </form>
    </main>
  );
}
