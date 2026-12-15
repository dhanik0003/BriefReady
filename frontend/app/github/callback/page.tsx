"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { api } from "../../../lib/api";
export default function Callback() {
  const once = useRef(false);
  const [message, set] = useState("Connecting GitHub…");
  useEffect(() => {
    if (once.current) return;
    once.current = true;
    const params = new URLSearchParams(location.search);
    history.replaceState(null, "", "/github/callback");
    api<{ projectId: string }>("github/callback", "POST", {
      code: params.get("code"),
      state: params.get("state"),
    })
      .then((v) => location.replace("/projects/" + v.projectId + "#github"))
      .catch((e) => set(e.message));
  }, []);
  return (
    <section className="workspace">
      <p role="status">{message}</p>
      <Link href="/projects">My projects</Link>
    </section>
  );
}
