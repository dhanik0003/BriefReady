"use client";
import {Icon} from "../../components/icons";

import Link from "next/link";
import { signIn } from "next-auth/react";
import { useState, type FormEvent } from "react";

export default function SignIn() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [create, setCreate] = useState(false);

  async function perform(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try { await action(); }
    catch (failure) {
      setError(failure instanceof Error ? failure.message : "Sign-in is unavailable.");
    } finally { setBusy(false); }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void perform(async () => {
      const response = await fetch(create ? "/api/password-register" : "/api/password-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: data.get("email"), password: data.get("password") }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error?.message ?? "Sign-in is unavailable.");
      window.location.assign(result.path);
    });
  }

  return <section className="narrow"><div className="card">
    <h1>{create ? "Create an account" : "Sign in"}</h1>
    <p className="muted">Invited to review? Continue with Google using the email on your invitation.</p><form onSubmit={submit}>
      <label>Email<input name="email" type="email" required maxLength={254} autoComplete="email" /></label>
      <label>Password<input name="password" type="password" required minLength={12} maxLength={128} autoComplete={create ? "new-password" : "current-password"} /></label>
      {create && <p className="muted">Use at least 12 characters.</p>}
      {error && <p role="alert" className="error">{error}</p>}
      <button disabled={busy}>{create ? "Create account" : "Sign in"}</button>
      <button className="secondary" type="button" disabled={busy} onClick={() => { setCreate(!create); setError(""); }}>{create ? "Back to sign in" : "Create an account"}</button>
    </form>
    <div className="actions">
      <button className="secondary" disabled={busy} onClick={() => void perform(async () => {
        const setup = await fetch("/api/health", { cache: "no-store" });
        if (!setup.ok || !(await setup.json()).authConfigured) throw new Error("Google sign-in is unavailable.");
        await signIn("google", { redirectTo: location.search.includes("review=1") ? "/reviews" : "/projects" });
      })}><b aria-hidden="true">G</b> Continue with Google</button>
      <Link className="button secondary" prefetch={false} href="/judge"><Icon name="play"/>Judge demo login</Link>
    </div>
  </div></section>;
}
