"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { validateAccountRegistration } from "@/lib/registration-validation";

export default function Signup() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [isError, setIsError] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;

    const validationError = validateAccountRegistration({
      fullName: name,
      businessName,
      email,
      phone,
      password,
    });
    if (validationError) {
      setIsError(true);
      setMsg(validationError);
      return;
    }

    setBusy(true);
    setMsg("");
    setIsError(false);
    try {
      const db = createClient();
      const { data, error } = await db.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            full_name: name.trim(),
            phone: phone.trim(),
            business_name: businessName.trim(),
          },
        },
      });
      if (error) throw error;

      if (!data.session) {
        setIsError(false);
        setMsg("تم إنشاء الحساب. تحقق من بريدك الإلكتروني لتأكيده، ثم سجّل الدخول لإكمال إعداد نشاطك التجاري.");
        return;
      }

      const { error: businessError } = await db.rpc("create_business", {
        p_name: businessName.trim(),
      });
      if (businessError) throw businessError;

      router.replace("/");
      router.refresh();
    } catch (error) {
      setIsError(true);
      setMsg(error instanceof Error ? error.message : "تعذر إنشاء الحساب حالياً.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-shell" dir="rtl">
      <form className="auth-card" onSubmit={submit}>
        <div className="auth-brand">دفعك <span>DAFAK</span></div>
        <h1>إنشاء حساب ونشاط تجاري</h1>
        <p>أدخل بياناتك واسم النشاط الذي تريد إدارته.</p>
        <label>
          الاسم الكامل
          <input required minLength={2} maxLength={100} autoComplete="name"
            value={name} onChange={event => setName(event.target.value)} />
        </label>
        <label>
          اسم النشاط التجاري
          <input required minLength={2} maxLength={120} autoComplete="organization"
            value={businessName} onChange={event => setBusinessName(event.target.value)}
            placeholder="مثال: متجر النور" />
        </label>
        <label>
          البريد الإلكتروني
          <input type="email" required maxLength={254} autoComplete="email" inputMode="email"
            value={email} onChange={event => setEmail(event.target.value)} dir="ltr" />
        </label>
        <label>
          رقم الهاتف (اختياري)
          <input type="tel" maxLength={32} autoComplete="tel" inputMode="tel"
            value={phone} onChange={event => setPhone(event.target.value)} dir="ltr" />
        </label>
        <label>
          كلمة المرور
          <input type="password" minLength={8} maxLength={128} required autoComplete="new-password"
            value={password} onChange={event => setPassword(event.target.value)} />
        </label>
        {msg && <div className={isError ? "auth-error" : "auth-notice"} role={isError ? "alert" : "status"} aria-live="polite">{msg}</div>}
        <button type="submit" disabled={busy}>{busy ? "جارٍ إنشاء الحساب…" : "إنشاء الحساب"}</button>
        <small>لديك حساب؟ <Link href="/login">تسجيل الدخول</Link></small>
      </form>
    </main>
  );
}
