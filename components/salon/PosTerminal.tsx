'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { createSale } from '@/lib/salon/actions';
import { formatMoney, t, type Lang } from '@/lib/salon/i18n';

type ServiceTile = { id: string; nameAr: string; nameEn: string; price: number; duration: number; staffIds: string[] };
type ProductTile = { id: string; nameAr: string; nameEn: string; price: number; qty: number };
type Person = { id: string; name: string };
type ClientOption = { id: string; name: string; phone: string };
type PackageTile = { id: string; nameAr: string; nameEn: string; price: number; services: string };

type CartLine = { key: string; kind: 'service' | 'product' | 'package'; refId: string; nameAr: string; nameEn: string; price: number; qty: number; staffId: string | null };

const QUEUE_KEY = 'salon_offline_sales_v1';

export default function PosTerminal({
  lang,
  services,
  products,
  staff,
  clients,
  packages,
  discountLimit,
  taxEnabled,
  taxRate,
  shiftOpen,
  cashierName,
}: {
  lang: Lang;
  services: ServiceTile[];
  products: ProductTile[];
  staff: Person[];
  clients: ClientOption[];
  packages: PackageTile[];
  discountLimit: number;
  taxEnabled: boolean;
  taxRate: number;
  shiftOpen: boolean;
  cashierName: string;
}) {
  const [tab, setTab] = useState<'services' | 'products' | 'packages'>('services');
  const [query, setQuery] = useState('');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [clientId, setClientId] = useState('');
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [clientQuery, setClientQuery] = useState('');
  const [discountType, setDiscountType] = useState<'none' | 'percent' | 'amount'>('none');
  const [discountValue, setDiscountValue] = useState('0');
  const [method, setMethod] = useState<'cash' | 'card' | 'wallet'>('cash');
  const [approverUser, setApproverUser] = useState('');
  const [approverPass, setApproverPass] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<{ id: string; number: number; total: string } | null>(null);
  const [online, setOnline] = useState(true);
  const [queued, setQueued] = useState(0);
  const flushing = useRef(false);

  useEffect(() => {
    setOnline(navigator.onLine);
    const read = () => {
      try {
        const raw = localStorage.getItem(QUEUE_KEY);
        setQueued(raw ? (JSON.parse(raw) as unknown[]).length : 0);
      } catch {
        setQueued(0);
      }
    };
    read();
    const up = () => { setOnline(true); void flush(); };
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    window.addEventListener('salon:queued', read);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
      window.removeEventListener('salon:queued', read);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filteredServices = useMemo(
    () => services.filter((service) => `${service.nameAr} ${service.nameEn}`.toLowerCase().includes(query.toLowerCase())),
    [services, query],
  );
  const filteredProducts = useMemo(
    () => products.filter((product) => `${product.nameAr} ${product.nameEn}`.toLowerCase().includes(query.toLowerCase())),
    [products, query],
  );
  const filteredClients = useMemo(() => {
    const needle = clientQuery.trim();
    if (!needle) return clients.slice(0, 8);
    return clients.filter((client) => client.name.includes(needle) || client.phone.includes(needle)).slice(0, 8);
  }, [clients, clientQuery]);

  const subtotal = cart.reduce((sum, line) => sum + line.price * line.qty, 0);
  const requested = discountType === 'amount' ? Number(discountValue || 0) : discountType === 'percent' ? (subtotal * Number(discountValue || 0)) / 100 : 0;
  const discountAmount = Math.min(subtotal, Math.max(0, Math.round(requested * 100) / 100));
  const effectivePercent = subtotal > 0 ? (discountAmount / subtotal) * 100 : 0;
  const needsApproval = effectivePercent > discountLimit + 0.001;
  const net = subtotal - discountAmount;
  const tax = taxEnabled ? Math.round(net * taxRate) / 100 : 0;
  const total = Math.round((net + tax) * 100) / 100;

  function addService(service: ServiceTile) {
    setError('');
    setDone(null);
    setCart((current) => {
      const existing = current.find((line) => line.kind === 'service' && line.refId === service.id);
      if (existing) return current.map((line) => (line === existing ? { ...line, qty: line.qty + 1 } : line));
      return [...current, { key: `${service.id}-${Date.now()}`, kind: 'service', refId: service.id, nameAr: service.nameAr, nameEn: service.nameEn, price: service.price, qty: 1, staffId: service.staffIds[0] ?? null }];
    });
  }

  function addPackage(pack: PackageTile) {
    setError('');
    setDone(null);
    setCart((current) => {
      const existing = current.find((line) => line.kind === 'package' && line.refId === pack.id);
      if (existing) return current.map((line) => (line === existing ? { ...line, qty: line.qty + 1 } : line));
      return [...current, { key: `${pack.id}-${Date.now()}`, kind: 'package', refId: pack.id, nameAr: pack.nameAr, nameEn: pack.nameEn, price: pack.price, qty: 1, staffId: null }];
    });
  }

  function addProduct(product: ProductTile) {
    setError('');
    setDone(null);
    setCart((current) => {
      const existing = current.find((line) => line.kind === 'product' && line.refId === product.id);
      if (existing) return current.map((line) => (line === existing ? { ...line, qty: line.qty + 1 } : line));
      return [...current, { key: `${product.id}-${Date.now()}`, kind: 'product', refId: product.id, nameAr: product.nameAr, nameEn: product.nameEn, price: product.price, qty: 1, staffId: null }];
    });
  }

  function setQty(key: string, delta: number) {
    setCart((current) => current.map((line) => (line.key === key ? { ...line, qty: Math.max(1, line.qty + delta) } : line)));
  }

  function removeLine(key: string) {
    setCart((current) => current.filter((line) => line.key !== key));
  }

  function payload() {
    return {
      clientId: clientId || null,
      clientName: clientId ? '' : clientName,
      clientPhone: clientId ? '' : clientPhone,
      items: cart.map((line) => ({ kind: line.kind, refId: line.refId, qty: line.qty, staffId: line.staffId })),
      discountType,
      discountValue: Number(discountValue || 0),
      paymentMethod: method,
      approvedByUsername: needsApproval ? approverUser : undefined,
      approvedByPassword: needsApproval ? approverPass : undefined,
      clientUuid: typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`,
    };
  }

  function queueLocally(body: ReturnType<typeof payload>) {
    try {
      const raw = localStorage.getItem(QUEUE_KEY);
      const list = raw ? (JSON.parse(raw) as unknown[]) : [];
      list.push({ ...body, offline: true, at: new Date().toISOString() });
      localStorage.setItem(QUEUE_KEY, JSON.stringify(list));
      window.dispatchEvent(new Event('salon:queued'));
    } catch {
      /* storage full or blocked */
    }
  }

  async function flush() {
    if (flushing.current) return;
    flushing.current = true;
    try {
      const raw = localStorage.getItem(QUEUE_KEY);
      const list = raw ? (JSON.parse(raw) as Array<ReturnType<typeof payload> & { offline?: boolean }>) : [];
      const remaining: unknown[] = [];
      for (const item of list) {
        try {
          const result = await createSale({ ...item, offline: true });
          if (!result.ok) remaining.push(item);
        } catch {
          remaining.push(item);
        }
      }
      localStorage.setItem(QUEUE_KEY, JSON.stringify(remaining));
      window.dispatchEvent(new Event('salon:queued'));
    } finally {
      flushing.current = false;
    }
  }

  async function submit() {
    if (!cart.length) { setError(t(lang, 'invoiceEmpty')); return; }
    if (!shiftOpen) { setError(t(lang, 'drawerNotOpen')); return; }
    if (method === 'card' && !online) { setError(t(lang, 'offlineCardBlocked')); return; }
    setBusy(true);
    setError('');
    const body = payload();
    try {
      const result = await createSale(body);
      if (!result.ok) {
        setError(t(lang, result.error ?? 'serverError'));
      } else {
        setDone({ id: result.invoiceId!, number: result.number!, total: result.total! });
        setCart([]);
        setClientId(''); setClientName(''); setClientPhone(''); setClientQuery('');
        setDiscountType('none'); setDiscountValue('0'); setApproverUser(''); setApproverPass('');
      }
    } catch {
      if (method === 'cash') {
        queueLocally(body);
        setDone(null);
        setCart([]);
        setError(t(lang, 'offlineQueued'));
      } else {
        setError(t(lang, 'offlineCardBlocked'));
      }
    } finally {
      setBusy(false);
    }
  }

  const money = (value: number) => <span className="num">{formatMoney(value, lang)}</span>;

  return (
    <div className="pos">
      <section className="panel">
        <div className="tabs" role="tablist">
          <button role="tab" aria-selected={tab === 'services'} onClick={() => setTab('services')}>{t(lang, 'services')}</button>
          <button role="tab" aria-selected={tab === 'products'} onClick={() => setTab('products')}>{t(lang, 'products')}</button>
          <button role="tab" aria-selected={tab === 'packages'} onClick={() => setTab('packages')}>{t(lang, 'packages')}</button>
          <div style={{ flex: 1 }} />
          <div style={{ padding: '7px 0', width: 220 }}>
            <input placeholder={t(lang, 'search')} value={query} onChange={(event) => setQuery(event.target.value)} />
          </div>
        </div>
        <div className="tiles">
          {tab === 'services'
            ? filteredServices.map((service) => (
                <button key={service.id} className="tile" onClick={() => addService(service)} type="button">
                  <div className="t-name">{lang === 'ar' ? service.nameAr : service.nameEn}</div>
                  <div className="t-meta"><span>{money(service.price)}</span><span className="num">{service.duration}′</span></div>
                </button>
              ))
            : tab === 'packages'
            ? packages.map((pack) => (
                <button key={pack.id} className="tile" onClick={() => addPackage(pack)} type="button">
                  <div className="t-name">{lang === 'ar' ? pack.nameAr : pack.nameEn}</div>
                  <div className="t-meta"><span>{money(pack.price)}</span><span style={{ fontSize: '.7rem' }}>{pack.services}</span></div>
                </button>
              ))
            : filteredProducts.map((product) => (
                <button key={product.id} className="tile" onClick={() => addProduct(product)} type="button">
                  <div className="t-name">{lang === 'ar' ? product.nameAr : product.nameEn}</div>
                  <div className="t-meta"><span>{money(product.price)}</span><span className="num">{product.qty}</span></div>
                </button>
              ))}
        </div>
      </section>

      <aside className="panel cart">
        <div className="panel-head">
          <h2>{t(lang, 'cart')}</h2>
          <span className="spacer" style={{ flex: 1 }} />
          {!online ? <span className="pill bad">{t(lang, 'offline')}</span> : null}
          {queued > 0 ? <span className="pill warn"><span className="num">{queued}</span> {t(lang, 'pendingSync')}</span> : null}
        </div>
        <div className="panel-body">
          <div className="field" style={{ marginBottom: 12 }}>
            <label>{t(lang, 'pickClient')}</label>
            <input placeholder={t(lang, 'searchClient')} value={clientQuery} onChange={(event) => { setClientQuery(event.target.value); setClientId(''); }} />
            {!clientId ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 4 }}>
                {filteredClients.map((client) => (
                  <button key={client.id} type="button" className="btn sm ghost" style={{ justifyContent: 'space-between' }} onClick={() => { setClientId(client.id); setClientQuery(client.name); }}>
                    <span>{client.name}</span><span className="num" style={{ color: '#6b7a76' }}>{client.phone}</span>
                  </button>
                ))}
                <div className="row" style={{ gap: 6, marginTop: 4 }}>
                  <input placeholder={t(lang, 'walkIn')} value={clientName} onChange={(event) => setClientName(event.target.value)} />
                  <input placeholder={t(lang, 'phone')} value={clientPhone} onChange={(event) => setClientPhone(event.target.value)} dir="ltr" style={{ maxWidth: 130 }} />
                </div>
              </div>
            ) : <div className="pill ok">{clientQuery}</div>}
          </div>

          <div style={{ borderTop: '1px solid var(--s-line)', margin: '8px 0' }} />
          {cart.length === 0 ? <div className="empty" style={{ padding: 16 }}>{t(lang, 'emptyCart')}</div> : cart.map((line) => (
            <div className="cart-line" key={line.key}>
              <div>
                <div className="cl-name">{lang === 'ar' ? line.nameAr : line.nameEn}</div>
                <div className="cl-sub">{money(line.price)} × <span className="num">{line.qty}</span></div>
              </div>
              <div className="cl-actions">
                <button type="button" className="qty-btn" onClick={() => setQty(line.key, -1)}>−</button>
                <span className="num">{line.qty}</span>
                <button type="button" className="qty-btn" onClick={() => setQty(line.key, 1)}>+</button>
                <button type="button" className="qty-btn" onClick={() => removeLine(line.key)} aria-label="remove">×</button>
              </div>
            </div>
          ))}

          <div className="row" style={{ gap: 6, marginTop: 12 }}>
            <select value={discountType} onChange={(event) => setDiscountType(event.target.value as 'none' | 'percent' | 'amount')} style={{ maxWidth: 120 }}>
              <option value="none">{t(lang, 'none')}</option>
              <option value="percent">{t(lang, 'discountPercent')}</option>
              <option value="amount">{t(lang, 'discountAmount')}</option>
            </select>
            <input value={discountValue} onChange={(event) => setDiscountValue(event.target.value)} inputMode="decimal" style={{ maxWidth: 90 }} disabled={discountType === 'none'} />
            <span className="pill">{t(lang, 'discountLimit')}: <span className="num">{discountLimit}%</span></span>
          </div>

          {needsApproval ? (
            <div className="alert warn" style={{ marginTop: 12 }}>
              <div style={{ marginBottom: 6 }}>{t(lang, 'managerApprovalHint')}</div>
              <div className="row" style={{ gap: 6 }}>
                <input placeholder={t(lang, 'username')} value={approverUser} onChange={(event) => setApproverUser(event.target.value)} dir="ltr" />
                <input placeholder={t(lang, 'password')} type="password" value={approverPass} onChange={(event) => setApproverPass(event.target.value)} dir="ltr" />
              </div>
            </div>
          ) : null}

          <div className="row" style={{ gap: 6, marginTop: 12 }}>
            {(['cash', 'card', 'wallet'] as const).map((option) => (
              <button key={option} type="button" className={`btn sm ${method === option ? 'primary' : ''}`} onClick={() => setMethod(option)} disabled={option === 'card' && !online}>
                {t(lang, option)}
              </button>
            ))}
          </div>

          <div className="totals">
            <div className="tr"><span>{t(lang, 'subtotal')}</span><span>{money(subtotal)}</span></div>
            {discountAmount > 0 ? <div className="tr"><span>{t(lang, 'discount')}</span><span>− {money(discountAmount)}</span></div> : null}
            {taxEnabled ? <div className="tr"><span>{t(lang, 'tax')} <span className="num">{taxRate}%</span></span><span>{money(tax)}</span></div> : null}
            <div className="tr grand"><span>{t(lang, 'total')}</span><span>{money(total)}</span></div>
          </div>

          {error ? <div className="alert err" style={{ marginTop: 12 }} role="alert">{error}</div> : null}
          {done ? (
            <div className="alert ok" style={{ marginTop: 12 }}>
              {t(lang, 'saleDone')} · <span className="num">#{done.number}</span> · {money(Number(done.total))}
              <div className="row" style={{ marginTop: 8, gap: 6 }}>
                <Link className="btn sm" href={`/salon/pos/receipt/${done.id}`}>{t(lang, 'receipt')}</Link>
              </div>
            </div>
          ) : null}

          <button className="btn primary" type="button" onClick={submit} disabled={busy || !cart.length} style={{ width: '100%', marginTop: 12, padding: 12 }}>
            {busy ? '…' : `${t(lang, 'pay')} · ${formatMoney(total, lang)}`}
          </button>
          <div className="pill" style={{ marginTop: 8, width: '100%', justifyContent: 'center' }}>{cashierName}</div>
        </div>
      </aside>
    </div>
  );
}
