"use client";
import { useEffect, useRef, useState } from "react";
import { signOut } from "next-auth/react";
import { api } from "../lib/api";
import { Icon } from "./icons";

type User = { name?: string | null; email?: string | null };
export default function Profile() {
  const [user, setUser] = useState<User | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    let active = true;
    let request = 0;
    function load() {
      const id = ++request;
      api<User>("profile")
        .then((data) => {
          if (active && request === id) setUser(data);
        })
        .catch(() => {
          if (active && request === id) setUser(null);
        });
    }
    load();
    window.addEventListener("focus", load);
    return () => {
      active = false;
      window.removeEventListener("focus", load);
    };
  }, []);
  if (!user) return null;
  const judge = user.email?.endsWith("@briefready.invalid");
  const identity = judge ? "Judge demo" : user.email || "Signed in";
  async function perform(task: () => Promise<void>) {
    setBusy(true);
    setNotice("");
    try {
      await task();
    } catch (error) {
      setNotice((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button
        className="avatar"
        aria-label="Open profile"
        aria-haspopup="dialog"
        title="Profile"
        onClick={() => {
          setNotice("");
          dialog.current?.querySelector("form")?.reset();
          dialog.current?.querySelector("details")?.removeAttribute("open");
          dialog.current?.showModal();
        }}
      >
        <Icon name="person" size={21} />
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="profile-title"
        className="profile-panel"
        onClick={(e) => {
          if (e.target === e.currentTarget) dialog.current?.close();
        }}
      >
        <div key={user.email}>
          <div className="row">
            <h2 id="profile-title">Profile</h2>
            <button
              className="secondary"
              aria-label="Close profile"
              onClick={() => dialog.current?.close()}
            >
              ✕
            </button>
          </div>
          <p className="muted">{identity}</p>
          {judge && (
            <p className="notice">
              You’re in a sample workspace. A new judge login starts a fresh
              one. Disconnect GitHub before signing out if you connected it.
            </p>
          )}
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const name = String(
                new FormData(event.currentTarget).get("name"),
              ).trim();
              if (!name) {
                setNotice("Enter a display name.");
                return;
              }
              void perform(async () => {
                await api("profile", "PATCH", { name });
                setUser((current) => (current ? { ...current, name } : null));
                setNotice("Profile saved.");
              });
            }}
          >
            <label>
              Display name
              <input
                key={user.name}
                name="name"
                defaultValue={user.name ?? ""}
                maxLength={100}
                required
                disabled={busy}
              />
            </label>
            <div className="actions">
              <button disabled={busy}>Save profile</button>
              <button
                type="button"
                className="secondary"
                disabled={busy}
                onClick={() =>
                  void perform(async () => {
                    await signOut({ redirectTo: "/" });
                  })
                }
              >
                <Icon name="logout" />
                Sign out
              </button>
            </div>
            <p role="status">{busy ? "Working…" : notice}</p>
          </form>
          <details className="divider">
            <summary>Delete account</summary>
            <p>
              This permanently removes your account, projects, briefs and share
              links.
            </p>
            <button
              className="danger secondary"
              disabled={busy}
              onClick={() => {
                if (
                  confirm(
                    "Permanently delete this account and its projects? This cannot be undone.",
                  )
                )
                  void perform(async () => {
                    await api("profile", "DELETE", { confirm: true });
                    await signOut({ redirectTo: "/" });
                  });
              }}
            >
              <Icon name="trash" />
              Delete account permanently
            </button>
          </details>
        </div>
      </dialog>
    </>
  );
}
