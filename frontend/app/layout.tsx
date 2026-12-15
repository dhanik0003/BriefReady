import Link from "next/link";
import type { Metadata } from "next";
import "./style.css";
import "./design.css";
import Navigation from "../components/navigation";

export const metadata: Metadata = {
  title: "BriefReady",
  description: "Turn vague client requests into clear project requirements.",
};

export default function Layout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{if(localStorage.getItem('brief-theme')==='light')document.documentElement.dataset.theme='light'}catch{}",
          }}
        />
      </head>
      <body>
        <Navigation />
        <main>{children}</main>
        <footer>
          <Link href="/">BriefReady</Link>
          <Link href="/privacy">Privacy</Link>
        </footer>
      </body>
    </html>
  );
}
