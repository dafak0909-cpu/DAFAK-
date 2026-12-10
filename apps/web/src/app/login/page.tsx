"use client";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { validateLoginCredentials } from "@/lib/registration-validation";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const validationError = validateLoginCredentials(email, password);
    if (validationError) {
      setMessage(validationError);
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) throw error;
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError) throw userError;
      if (!user) throw new Error("تعذر التحقق من جلسة الدخول. حاول مرة أخرى.");
      const { data: member, error: memberError } = await supabase
        .from("business_members")
        .select("id")
        .eq("user_id", user.id)
        .limit(1)
        .maybeSingle();
      if (memberError) throw memberError;
      router.replace(member ? "/" : "/setup-business");
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "تعذر تسجيل الدخول حالياً.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-shell" dir="rtl">
      <form className="auth-card" onSubmit={submit}>
        <div className="auth-brand">دفعك <span>DAFAK</span></div>
        <h1>تسجيل الدخول</h1>
        <p>أدخل بيانات حسابك للوصول إلى نشاطك التجاري.</p>
        <label>
          البريد الإلكتروني
          <input type="email" autoComplete="email" inputMode="email" maxLength={254} required value={email}
            onChange={event => setEmail(event.target.value)} dir="ltr" />
        </label>
        <label>
          كلمة المرور
          <input type="password" autoComplete="current-password" maxLength={128} required value={password}
            onChange={event => setPassword(event.target.value)} />
        </label>
        {message && <div className="auth-error" role="alert" aria-live="polite">{message}</div>}
        <button type="submit" disabled={busy}>{busy ? "جارٍ الدخول…" : "دخول"}</button>
        <small>ليس لديك حساب؟ <Link href="/signup">إنشاء حساب جديد</Link></small>
        <small><Link href="/">العودة إلى الصفحة الرئيسية</Link></small>
        <small>Sign in · DAFAK Business</small>
      </form>
    </main>
  );
}
