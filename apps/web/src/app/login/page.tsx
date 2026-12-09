"use client";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
export default function LoginPage(){
 const router=useRouter(); const [email,setEmail]=useState(""); const [password,setPassword]=useState(""); const [busy,setBusy]=useState(false); const [message,setMessage]=useState("");
 async function submit(e:FormEvent){e.preventDefault();setBusy(true);setMessage("");try{const supabase=createClient();const {error}=await supabase.auth.signInWithPassword({email,password});if(error)throw error;const {data:{user}}=await supabase.auth.getUser();const {data:member,error:memberError}=await supabase.from("business_members").select("id").eq("user_id",user!.id).limit(1).maybeSingle();if(memberError)throw memberError;router.replace(member?"/":"/setup-business");router.refresh();}catch(err){setMessage(err instanceof Error?err.message:"تعذر تسجيل الدخول حالياً.");}finally{setBusy(false);}}
 return <main className="auth-shell" dir="rtl"><form className="auth-card" onSubmit={submit}><div className="auth-brand">دفعك <span>DAFAK</span></div><h1>تسجيل الدخول</h1><p>أدخل بيانات حسابك للوصول إلى نشاطك التجاري.</p><label>البريد الإلكتروني<input type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)}/></label><label>كلمة المرور<input type="password" autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)}/></label>{message&&<div className="auth-error" role="alert">{message}</div>}<button disabled={busy}>{busy?"جارٍ الدخول…":"دخول"}</button><small>Sign in · DAFAK Business</small></form></main>;
}
