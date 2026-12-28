import Link from 'next/link';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import Shell from '@/components/salon/Shell';
import PosTerminal from '@/components/salon/PosTerminal';
import { currentUser } from '@/lib/salon/auth';
import { getSalon, listClients, listInvoices, listPackages, listProducts, listServices, listStaff, openShift } from '@/lib/salon/repo';
import { formatMoney, formatTime, LANG_COOKIE, parseLang, t } from '@/lib/salon/i18n';

export const dynamic = 'force-dynamic';

export default async function PosPage({ searchParams }: { searchParams: Promise<{ e?: string; q?: string }> }) {
  const params = await searchParams;
  const user = await currentUser();
  if (!user) redirect('/salon/login');
  if (!user.salonId) redirect('/salon/salons');
  if (user.role === 'barber') redirect('/salon?e=noPermission');
  const jar = await cookies();
  const lang = parseLang(jar.get(LANG_COOKIE)?.value);
  const salonId = user.salonId;

  const [context, services, products, staff, clients, shift, invoices, packages] = await Promise.all([
    getSalon(salonId), listServices(salonId), listProducts(salonId), listStaff(salonId), listClients(salonId), openShift(salonId), listInvoices(salonId, params.q ?? ''), listPackages(salonId),
  ]);

  return (
    <Shell user={user} lang={lang} salonName={context?.salon.name ?? ''} active="pos">
      <div className="topbar">
        <h1>{t(lang, 'pos')}</h1>
        <span className={shift ? 'pill ok' : 'pill bad'}>{shift ? `${t(lang, 'openShift')} · ${formatTime(shift.opened_at, lang)}` : t(lang, 'noOpenShift')}</span>
        <span className="spacer" />
        <Link className="btn" href="/salon/shift">{t(lang, 'shift')}</Link>
      </div>
      {params.e ? <div className="alert err">{t(lang, params.e)}</div> : null}
      {!shift ? <div className="alert warn">{t(lang, 'drawerNotOpen')} <Link href="/salon/shift">{t(lang, 'openShift')}</Link></div> : null}

      <PosTerminal
        lang={lang}
        services={services.map((service) => ({ id: service.id, nameAr: service.name_ar, nameEn: service.name_en, price: Number(service.price), duration: service.duration_min, staffIds: service.staff_ids }))}
        products={products.map((product) => ({ id: product.id, nameAr: product.name_ar, nameEn: product.name_en, price: Number(product.price), qty: product.qty }))}
        staff={staff.map((person) => ({ id: person.id, name: person.name }))}
        clients={clients.map((client) => ({ id: client.id, name: client.name, phone: client.phone }))}
        packages={packages.map((pack) => ({ id: pack.id, nameAr: pack.name_ar, nameEn: pack.name_en, price: Number(pack.price), services: pack.services }))}
        discountLimit={Number(context?.salon.discount_limit_percent ?? 10)}
        taxEnabled={Boolean(context?.salon.tax_enabled)}
        taxRate={Number(context?.salon.tax_rate ?? 0)}
        shiftOpen={Boolean(shift)}
        cashierName={user.displayName}
      />

      <section className="panel" style={{ marginTop: 18 }}>
        <div className="panel-head"><h2>{t(lang, 'invoices')}</h2>
          <form className="row" style={{ gap: 6 }} action="/salon/pos" method="get">
            <input name="q" placeholder={t(lang, 'searchInvoice')} defaultValue={params.q ?? ''} style={{ maxWidth: 160 }} />
            <button className="btn sm" type="submit">{t(lang, 'search')}</button>
          </form>
        </div>
        <div className="panel-body" style={{ padding: 0 }}>
          {invoices.length === 0 ? <div className="empty">{t(lang, 'noInvoices')}</div> : (
            <table className="tbl">
              <thead><tr><th>{t(lang, 'invoiceNumber')}</th><th>{t(lang, 'client')}</th><th>{t(lang, 'item')}</th><th>{t(lang, 'total')}</th><th>{t(lang, 'paymentMethod')}</th><th>{t(lang, 'status')}</th><th>{t(lang, 'time')}</th><th /></tr></thead>
              <tbody>
                {invoices.map((invoice) => (
                  <tr key={invoice.id}>
                    <td><span className="num">#{invoice.number}</span></td>
                    <td>{invoice.client_name}</td>
                    <td style={{ color: '#6b7a76' }}>{invoice.items}</td>
                    <td><span className="num">{formatMoney(invoice.total, lang)}</span></td>
                    <td>{t(lang, invoice.payment_method)}</td>
                    <td><span className={`tag ${invoice.status === 'paid' ? 'done' : 'warn'}`}>{invoice.status === 'paid' ? t(lang, 'saleDone') : invoice.status}</span></td>
                    <td><span className="num">{formatTime(invoice.created_at, lang)}</span></td>
                    <td><Link className="btn sm" href={`/salon/pos/receipt/${invoice.id}`}>{t(lang, 'receipt')}</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </Shell>
  );
}
