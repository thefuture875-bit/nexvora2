import Link from 'next/link';
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { currentUser } from '@/lib/salon/auth';
import { receipt } from '@/lib/salon/repo';
import { refundAction } from '@/lib/salon/actions';
import { can } from '@/lib/salon/crypto';
import { formatDate, formatMoney, formatTime, LANG_COOKIE, parseLang, t } from '@/lib/salon/i18n';

export const dynamic = 'force-dynamic';

export default async function ReceiptPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ r?: string }> }) {
  const { id } = await params;
  const query = await searchParams;
  const user = await currentUser();
  if (!user) redirect('/salon/login');
  if (!user.salonId) redirect('/salon/salons');
  const jar = await cookies();
  const lang = parseLang(jar.get(LANG_COOKIE)?.value);
  const data = await receipt(user.salonId, id);
  if (!data) notFound();
  const { invoice, items, refunded } = data;
  const money = (value: string | number) => <span className="num">{formatMoney(value, lang)}</span>;

  return (
    <div style={{ padding: '26px 30px', display: 'flex', flexDirection: 'column', gap: 16, alignItems: 'center' }}>
      <div className="row no-print" style={{ width: 'min(520px,100%)', justifyContent: 'space-between' }}>
        <Link className="btn" href="/salon/pos">{t(lang, 'back')}</Link>
        <a className="btn primary" href={`/salon/pos/receipt/${invoice.id}?print=1`} target="_blank" rel="noreferrer">{t(lang, 'print')}</a>
      </div>
      {query.r ? <div className="alert ok no-print" style={{ width: 'min(520px,100%)' }}>{t(lang, 'refundDone')}</div> : null}

      <div className="receipt" id="receipt">
        <h3>{invoice.salon_name}</h3>
        <div className="r-sub">{invoice.salon_address}<br /><span className="num">{invoice.salon_phone}</span></div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '.8rem', color: '#6b7a76', marginBottom: 8 }}>
          <span>#{invoice.number}</span>
          <span className="num">{formatDate(invoice.created_at, lang)} · {formatTime(invoice.created_at, lang)}</span>
        </div>
        <div style={{ fontSize: '.85rem', marginBottom: 8 }}>
          {t(lang, 'client')}: {invoice.client_name || t(lang, 'walkIn')}
          {invoice.staff_name ? <> · {t(lang, 'barber')}: {invoice.staff_name}</> : null}
        </div>
        <table>
          <tbody>
            {items.map((item, index) => (
              <tr key={index}>
                <td>{lang === 'ar' ? item.name_ar : item.name_en}{item.qty > 1 ? <span className="num"> ×{item.qty}</span> : null}</td>
                <td style={{ textAlign: 'end' }}>{money(item.line_total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div style={{ marginTop: 8, fontSize: '.85rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>{t(lang, 'subtotal')}</span><span>{money(invoice.subtotal)}</span></div>
          {Number(invoice.discount_amount) > 0 ? <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>{t(lang, 'discount')}</span><span>− {money(invoice.discount_amount)}</span></div> : null}
          {Number(invoice.tax_amount) > 0 ? <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>{t(lang, 'tax')} <span className="num">{Number(invoice.tax_rate)}%</span></span><span>{money(invoice.tax_amount)}</span></div> : null}
        </div>
        <div className="r-total"><span>{t(lang, 'total')}</span><span>{money(invoice.total)}</span></div>
        <div style={{ marginTop: 8, fontSize: '.8rem', color: '#6b7a76', display: 'flex', justifyContent: 'space-between' }}>
          <span>{t(lang, 'paymentMethod')}: {t(lang, invoice.payment_method)}</span>
          <span>{invoice.cashier_name}</span>
        </div>
        {Number(refunded) > 0 ? <div style={{ marginTop: 6, fontSize: '.8rem', color: '#b42318' }}>{t(lang, 'refund')}: {money(refunded)}</div> : null}
        <div style={{ textAlign: 'center', marginTop: 12, fontSize: '.75rem', color: '#6b7a76' }}>{t(lang, 'product')}</div>
      </div>

      {can(user, 'manager') ? (
        <form action={refundAction} className="panel no-print" style={{ width: 'min(520px,100%)' }}>
          <div className="panel-head"><h2>{t(lang, 'refund')}</h2></div>
          <div className="panel-body">
            <input type="hidden" name="invoiceId" value={invoice.id} />
            <div className="row">
              <div className="field" style={{ flex: 1 }}><label>{t(lang, 'discountAmount')}</label><input name="amount" defaultValue={invoice.total} inputMode="decimal" /></div>
              <div className="field"><label>{t(lang, 'refundMethod')}</label>
                <select name="method" defaultValue={invoice.payment_method}><option value="cash">{t(lang, 'cash')}</option><option value="card">{t(lang, 'card')}</option><option value="wallet">{t(lang, 'wallet')}</option></select>
              </div>
              <div className="field" style={{ flex: 2 }}><label>{t(lang, 'refundReason')}</label><input name="reason" required /></div>
              <button className="btn danger" type="submit">{t(lang, 'refund')}</button>
            </div>
          </div>
        </form>
      ) : null}
    </div>
  );
}
