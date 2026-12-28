import Link from 'next/link';
import { logoutAction, setLangAction } from '@/lib/salon/actions';
import { t, type Lang } from '@/lib/salon/i18n';
import type { SalonUser } from '@/lib/salon/crypto';

const DESK = ['chairman', 'owner', 'manager'];
const ITEMS: Array<{ key: string; href: string; roles: string[] }> = [
  { key: 'dashboard', href: '/salon', roles: [...DESK, 'partner', 'reception', 'barber'] },
  { key: 'pos', href: '/salon/pos', roles: [...DESK, 'reception'] },
  { key: 'bookings', href: '/salon/bookings', roles: [...DESK, 'reception', 'barber'] },
  { key: 'messages', href: '/salon/messages', roles: [...DESK, 'reception'] },
  { key: 'clients', href: '/salon/clients', roles: [...DESK, 'reception', 'barber'] },
  { key: 'staff', href: '/salon/staff', roles: [...DESK, 'barber'] },
  { key: 'inventory', href: '/salon/inventory', roles: DESK },
  { key: 'reports', href: '/salon/reports', roles: [...DESK, 'partner', 'barber'] },
  { key: 'resources', href: '/salon/resources', roles: [...DESK, 'reception'] },
  { key: 'shift', href: '/salon/shift', roles: [...DESK, 'reception'] },
  { key: 'settings', href: '/salon/settings', roles: [...DESK, 'reception'] },
  { key: 'salons', href: '/salon/salons', roles: ['platform'] },
];

const ICONS: Record<string, string> = {
  dashboard: '◧', pos: '₪', bookings: '🗓', clients: '👤', staff: '✂', inventory: '📦',
  messages: '✉', reports: '📊', shift: '💵', settings: '⚙', salons: '🏷', resources: '🛋',
};

export default function Shell({
  user,
  lang,
  salonName,
  active,
  children,
}: {
  user: SalonUser;
  lang: Lang;
  salonName: string;
  active: string;
  children: React.ReactNode;
}) {
  const items = ITEMS.filter((item) => item.roles.includes(user.role));
  return (
    <div className="shell">
      <aside className="side">
        <div className="brand">
          <span className="brand-mark">✂</span>
          <div>
            <div className="brand-name">{salonName || t(lang, 'product')}</div>
            <div className="brand-sub">{t(lang, 'product')}</div>
          </div>
        </div>
        <nav className="nav">
          {items.map((item) => (
            <Link key={item.key} href={item.href} aria-current={active === item.key ? 'page' : undefined}>
              <span className="ico" aria-hidden="true">{ICONS[item.key]}</span>
              {t(lang, item.key)}
            </Link>
          ))}
        </nav>
        <div className="side-foot">
          <div>{user.displayName} · {t(lang, `role_${user.role}`)}</div>
          <div className="row" style={{ gap: 8 }}>
            <form action={setLangAction}>
              <input type="hidden" name="lang" value={lang === 'ar' ? 'en' : 'ar'} />
              <input type="hidden" name="next" value={ITEMS.find((item) => item.key === active)?.href ?? '/salon'} />
              <button className="btn sm ghost" type="submit" style={{ color: '#cfe0da', borderColor: 'rgba(255,255,255,.2)' }}>{t(lang, 'language')}</button>
            </form>
            <form action={logoutAction}>
              <button className="btn sm ghost" type="submit" style={{ color: '#cfe0da', borderColor: 'rgba(255,255,255,.2)' }}>{t(lang, 'signOut')}</button>
            </form>
          </div>
        </div>
      </aside>
      <main className="main">{children}</main>
    </div>
  );
}
