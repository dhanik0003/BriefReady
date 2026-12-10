import Link from "next/link";
import type { Metadata } from "next";
import "./style.css";

export const metadata: Metadata = { title: "BriefReady", description: "Turn vague client requests into clear project requirements." };

export default function Layout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>
    <header className="site-header"><nav>
      <Link className="brand" href="/"><span className="brand-mark" aria-hidden="true">▤</span> BriefReady</Link>
      <div className="actions"><Link className="button secondary" href="/projects">My projects</Link></div>
    </nav></header>
    <main>{children}</main>
    <footer><Link href="/">BriefReady</Link><Link href="/privacy">Privacy</Link></footer>
  </body></html>;
}
