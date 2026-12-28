import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import Shell from '@/components/salon/Shell';
import { currentUser } from '@/lib/salon/auth';
import { adjustStockAction, saveProductAction } from '@/lib/salon/actions';
import { getSalon, listProducts } from '@/lib/salon/repo';
import { formatMoney, LANG_COOKIE, parseLang, t } from '@/lib/salon/i18n';

export const dynamic = 'force-dynamic';

export default async function InventoryPage({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const params = await searchParams;
  const user = await currentUser();
  if (!user) redirect('/salon/login');
  if (!user.salonId) redirect('/salon/salons');
  if (user.role !== 'owner' && user.role !== 'manager') redirect('/salon?e=noPermission');
  const jar = await cookies();
  const lang = parseLang(jar.get(LANG_COOKIE)?.value);
  const [context, products] = await Promise.all([getSalon(user.salonId), listProducts(user.salonId)]);

  return (
    <Shell user={user} lang={lang} salonName={context?.salon.name ?? ''} active="inventory">
      <div className="topbar"><h1>{t(lang, 'inventory')}</h1><span className="spacer" /><span className="pill"><span className="num">{products.length}</span></span></div>
      {params.e ? <div className="alert err">{t(lang, params.e)}</div> : null}
      <details className="panel" style={{ marginBottom: 16 }}>
        <summary style={{ padding: '14px 18px' }}>{t(lang, 'addProduct')}</summary>
        <form action={saveProductAction} className="panel-body">
          <div className="grid g4">
            <div className="field"><label>{t(lang, 'products')} (AR)</label><input name="nameAr" required /></div>
            <div className="field"><label>{t(lang, 'products')} (EN)</label><input name="nameEn" dir="ltr" /></div>
            <div className="field"><label>{t(lang, 'salePrice')}</label><input name="price" inputMode="decimal" defaultValue="0" /></div>
            <div className="field"><label>{t(lang, 'cost')}</label><input name="cost" inputMode="decimal" defaultValue="0" /></div>
            <div className="field"><label>{t(lang, 'currentQty')}</label><input name="qty" inputMode="numeric" defaultValue="0" /></div>
            <div className="field"><label>{t(lang, 'lowThreshold')}</label><input name="low" inputMode="numeric" defaultValue="3" /></div>
            <div className="field"><button className="btn primary" type="submit">{t(lang, 'save')}</button></div>
          </div>
        </form>
      </details>
      <section className="panel">
        <div className="panel-body" style={{ padding: 0 }}>
          <table className="tbl">
            <thead><tr><th>{t(lang, 'products')}</th><th>{t(lang, 'currentQty')}</th><th>{t(lang, 'lowThreshold')}</th><th>{t(lang, 'salePrice')}</th><th>{t(lang, 'status')}</th><th>{t(lang, 'adjustQty')}</th></tr></thead>
            <tbody>
              {products.map((product) => (
                <tr key={product.id}>
                  <td>{lang === 'ar' ? product.name_ar : product.name_en}</td>
                  <td><span className="num">{product.qty}</span></td>
                  <td><span className="num">{product.low_threshold}</span></td>
                  <td><span className="num">{formatMoney(product.price, lang)}</span></td>
                  <td><span className={`tag ${product.qty === 0 ? 'bad' : product.qty <= product.low_threshold ? 'wait' : 'done'}`}>{product.qty === 0 ? t(lang, 'outOfStock') : product.qty <= product.low_threshold ? t(lang, 'lowStock') : t(lang, 'inStock')}</span></td>
                  <td>
                    <form action={adjustStockAction} className="row" style={{ gap: 4 }}>
                      <input type="hidden" name="id" value={product.id} />
                      <input name="delta" defaultValue="1" inputMode="numeric" style={{ maxWidth: 70 }} />
                      <button className="btn sm" type="submit">{t(lang, 'supply')}</button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </Shell>
  );
}
