"use client";
import Profile from "./profile";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useEffect } from "react";
import { Icon } from "./icons";
export default function Navigation() {
  const path = usePathname();
  const [light, set] = useState(false);
  useEffect(() => {
    queueMicrotask(() =>
      set(document.documentElement.dataset.theme === "light"),
    );
  }, []);
  return (
    <header className="site-header">
      <nav aria-label="Main">
        <Link href="/" className="brand">
          <span className="brand-mark">
            <Icon name="brief" size={23} />
          </span>
          BriefReady
        </Link>
        <div className="top-links">
          {[
            ["/projects", "projects", "My projects"],
            ["/reviews", "clients", "Client reviews"],
          ].map(([href, name, label]) => (
            <Link
              key={href}
              href={href}
              aria-current={
                (href === "/" ? path === href : path.startsWith(href))
                  ? "page"
                  : undefined
              }
            >
              {path !== "/" && <Icon name={name} />}
              {label}
            </Link>
          ))}
        </div>
        <button
          className="secondary theme"
          aria-label={light ? "Switch to dark mode" : "Switch to light mode"}
          onClick={() => {
            const theme = light ? "dark" : "light";
            document.documentElement.dataset.theme = theme;
            set(!light);
            try {
              localStorage.setItem("brief-theme", theme);
            } catch {}
          }}
        >
          <Icon name={light ? "moon" : "sun"} />
        </button>
        <Profile key={path} />
      </nav>
    </header>
  );
}
