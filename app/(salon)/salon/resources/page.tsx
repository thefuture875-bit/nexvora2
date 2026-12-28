import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import Shell from '@/components/salon/Shell';
import { currentUser } from '@/lib/salon/auth';
import { getSalon, listResources, utilisation } from '@/lib/salon/repo';
import { cairoDay, dayRange, LANG_COOKIE, parseLang, t } from '@/lib/salon/i18n';

export const dynamic = 'force-dynamic';

export default async function ResourcesPage() {
  const user = await currentUser();
  if (!user) redirect('/salon/login');
  if (!user.salonId) redirect('/salon/salons');
  const jar = await cookies();
  const lang = parseLang(jar.get(LANG_COOKIE)?.value);
  const today = cairoDay();
  const [context, resources, usage] = await Promise.all([
    getSalon(user.salonId),
    listResources(user.salonId),
    utilisation(user.salonId, dayRange(today)),
  ]);
  const percents = usage.rows.map((row) => row.percent);
  const busiest = percents.length ? Math.max(...percents) : 0;

  return (
    <Shell user={user} lang={lang} salonName={context?.salon.name ?? ''} active="resources">
      <div className="topbar">
        <h1>{t(lang, 'resources')}</h1>
        <span className="pill">{t(lang, 'today')} · <span className="num">{usage.window.from}–{usage.window.to}</span></span>
        <span className={`pill ${busiest > 50 ? 'ok' : 'warn'}`}>{t(lang, 'utilisation')} · <span className="num">{busiest}%</span></span>
        <span className="spacer" />
        <span className="pill"><span className="num">{resources.length}</span></span>
      </div>
      <div className="grid g2">
        {['therapist', 'chair', 'room', 'sauna', 'jacuzzi', 'vip', 'station'].map((kind) => {
          const list = resources.filter((resource) => resource.kind === kind);
          if (!list.length) return null;
          return (
            <section className="panel" key={kind}>
              <div className="panel-head"><h2>{t(lang, `kind_${kind}`)}</h2><span style={{ flex: 1 }} /><span className="pill"><span className="num">{list.length}</span></span></div>
              <div className="panel-body" style={{ padding: 0 }}>
                <table className="tbl">
                  <thead><tr><th>{t(lang, 'resources')}</th><th>{t(lang, 'bookedMinutes')}</th><th>{t(lang, 'utilisation')}</th></tr></thead>
                  <tbody>
                    {list.map((resource) => {
                      const row = usage.rows.find((entry) => entry.id === resource.id);
                      return (
                        <tr key={resource.id}>
                          <td><span className="dot" style={{ background: resource.color, display: 'inline-block', marginInlineEnd: 8 }} />{resource.name}</td>
                          <td><span className="num">{Math.round(Number(row?.minutes ?? 0))}</span></td>
                          <td><span className={`tag ${Number(row?.percent ?? 0) > 50 ? 'done' : Number(row?.percent ?? 0) > 20 ? 'wait' : 'bad'}`}><span className="num">{row?.percent ?? 0}%</span></span></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          );
        })}
      </div>
      <p className="pill" style={{ marginTop: 14 }}>{t(lang, 'utilisation')} = {t(lang, 'bookedMinutes')} / <span className="num">{usage.openMinutes}</span> {t(lang, 'minutes') || 'دقيقة'}</p>
    </Shell>
  );
}
