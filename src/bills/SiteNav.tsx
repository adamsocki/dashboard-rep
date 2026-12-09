import { PAGES, type PageId } from './links';

const base = import.meta.env.BASE_URL;

export default function SiteNav({ current, title }: { current: PageId; title: string }) {
  return (
    <nav className="topbar" aria-label="Texas pages">
      <span><a href={base}><b className="mark">/</b> SOCKI.ORG</a> <span className="muted">/ {title}</span></span>
      <span className="site-links">
        {PAGES.map((p) => <a key={p.id} href={p.href} aria-current={p.id === current ? 'page' : undefined}>{p.label}</a>)}
      </span>
    </nav>
  );
}
