import Link from 'next/link';

export default function RootNotFound() {
  return (
    <main style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', background: '#071426', color: '#fff', fontFamily: 'system-ui, sans-serif', padding: '24px' }}>
      <div style={{ textAlign: 'center', maxWidth: 520 }}>
        <div style={{ fontSize: '0.8rem', letterSpacing: '0.18em', color: '#70b2ff', fontWeight: 700, textTransform: 'uppercase', marginBottom: 16 }}>Error 404</div>
        <div style={{ fontSize: '4rem', fontWeight: 700, letterSpacing: '-0.04em', lineHeight: 1 }}>404</div>
        <p style={{ color: '#c0cde0', margin: '16px 0 28px', lineHeight: 1.7 }}>Page not found. الصفحة غير موجودة.</p>
        <Link href="/en" style={{ display: 'inline-block', background: '#006BE6', color: '#fff', padding: '12px 20px', borderRadius: 7, fontWeight: 600, textDecoration: 'none' }}>NEXVORA</Link>
      </div>
    </main>
  );
}
