import Link from "next/link";
import { Wordmark } from "@/components/brand/Logo";

export function SiteFooter() {
  return (
    <footer className="site-foot">
      <div className="wrap foot-grid">
        <div>
          <Wordmark size={26} />
          <p className="foot-note">Swipe right on real jobs near you. Built for high school and college students.</p>
        </div>
        <nav aria-label="Product">
          <h2>Product</h2>
          <ul><li><Link href="/#how">How it works</Link></li><li><Link href="/#try">Try the demo</Link></li><li><Link href="/#pricing">Pricing</Link></li><li><Link href="/login?mode=signup">Create an account</Link></li></ul>
        </nav>
        <nav aria-label="Company">
          <h2>Company</h2>
          <ul><li><Link href="/about">About JobGoblin</Link></li><li><Link href="/security">Security</Link></li><li><Link href="/sources">Sources and credits</Link></li><li><Link href="/privacy">Privacy</Link></li></ul>
        </nav>
      </div>
      <div className="wrap foot-base">
        <p>© {new Date().getFullYear()} JobGoblin. Every statistic on this site is cited on the <Link href="/sources">sources page</Link>.</p>
      </div>
    </footer>
  );
}
