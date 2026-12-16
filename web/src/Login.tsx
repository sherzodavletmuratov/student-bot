import { useState } from "react";
import { supabase, configured } from "./supabase.ts";

export default function Login() {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [msg, setMsg] = useState("");

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setState("sending");
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: window.location.origin },
    });
    if (error) { setState("error"); setMsg(error.message); } else setState("sent");
  }

  return (
    <main className="login">
      <div className="login-card">
        <div className="brand"><span className="logo">✓</span><span>Vazifam</span></div>
        {!configured && <p className="err">VITE_SUPABASE_ANON_KEY sozlanmagan (web/.env.local).</p>}
        {state === "sent" ? (
          <p>Havola <b>{email}</b> manziliga yuborildi. Pochtani ochib, havolani shu qurilmada bosing.</p>
        ) : (
          <form onSubmit={send}>
            <label htmlFor="em">Email</label>
            <input id="em" type="email" required autoComplete="email" value={email}
              onChange={(e) => setEmail(e.target.value)} placeholder="siz@pochta.uz" />
            <button className="primary" disabled={state === "sending"}>{state === "sending" ? "Yuborilmoqda..." : "Kirish havolasini yuborish"}</button>
            {state === "error" && <p className="err">{msg}</p>}
          </form>
        )}
      </div>
    </main>
  );
}
