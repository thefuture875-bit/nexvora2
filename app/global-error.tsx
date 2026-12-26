'use client';

export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ margin: 0 }}>
        <main style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', background: '#071426', color: '#fff', fontFamily: 'system-ui, sans-serif', padding: '24px' }}>
          <div style={{ textAlign: 'center', maxWidth: 520 }}>
            <div style={{ fontSize: '0.8rem', letterSpacing: '0.18em', color: '#70b2ff', fontWeight: 700, textTransform: 'uppercase', marginBottom: 16 }}>Something went wrong</div>
            <h1 style={{ fontSize: '1.9rem', margin: '0 0 12px' }}>This page could not be loaded.</h1>
            <p style={{ color: '#c0cde0', margin: '0 0 28px', lineHeight: 1.7 }}>An unexpected error occurred. Please try again.</p>
            <button type="button" onClick={() => reset()} style={{ background: '#006BE6', color: '#fff', padding: '12px 20px', borderRadius: 7, fontWeight: 600, border: 0, cursor: 'pointer' }}>Try again</button>
          </div>
        </main>
      </body>
    </html>
  );
}
