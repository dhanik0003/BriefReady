"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

export default function JudgeSignIn() {
  const started = useRef(false);
  const [error, setError] = useState("");

  const openWorkspace = useCallback(async () => {
    setError("");
    const signal = AbortSignal.timeout(15000);
    try {
      const response = await fetch("/api/judge-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
        signal,
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.error?.message ?? "The judge demo could not reach the backend.");
      if (typeof result?.path !== "string" || !/^\/projects\/[0-9a-f-]{36}$/.test(result.path)) {
        throw new Error("The backend did not return a sample project.");
      }
      window.location.replace(result.path);
    } catch (failure) {
      setError(signal.aborted ? "The judge demo took too long to respond. Try again." :
        failure instanceof Error ? failure.message : "Judge demo is unavailable.");
    }
  }, []);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void openWorkspace();
  }, [openWorkspace]);

  return <section className="narrow"><div className="card">
    <h1>Hackathon judge demo</h1>
    {error ? <>
      <p role="alert" className="error">{error}</p>
      <div className="actions">
        <button onClick={() => void openWorkspace()}>Try again</button>
        <Link href="/sign-in">Back to sign in</Link>
      </div>
    </> : <p role="status">Opening your sample project…</p>}
  </div></section>;
}
