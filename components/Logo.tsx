import Link from 'next/link';
import type { Locale } from '@/lib/content';
export default function Logo({ locale }: { locale: Locale }) {
  return <Link className="logo" href={`/${locale}`} aria-label="NEXVORA home">
    <svg viewBox="0 0 44 44" role="img" aria-label="NEXVORA orbital N mark">
      <path d="M13 31V13l18 18V13" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="square" />
      <ellipse cx="22" cy="22" rx="20" ry="8.5" transform="rotate(-28 22 22)" fill="none" stroke="var(--blue)" strokeWidth="1.7" />
      <circle cx="39" cy="12" r="2.2" fill="var(--blue)" />
    </svg><span>NEXVORA</span>
  </Link>;
}
