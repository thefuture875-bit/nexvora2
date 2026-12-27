'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const pathname = usePathname() || '';
  const ar = pathname.startsWith('/ar');
  return (
    <main className="page-main">
      <section className="section container">
        <div className="section-title">
          <span className="eyebrow">{ar ? 'حدث خطأ' : 'SOMETHING WENT WRONG'}</span>
          <h1>{ar ? 'تعذّر تحميل هذه الصفحة.' : 'This page could not be loaded.'}</h1>
          <p>{ar ? 'حدث خطأ غير متوقع. يمكنك المحاولة مرة أخرى.' : 'An unexpected error occurred. You can try again.'}</p>
        </div>
        <div className="hero-actions">
          <button className="button" type="button" onClick={() => reset()}>{ar ? 'إعادة المحاولة' : 'Try again'}</button>
          <Link className="text-link" href={`/${ar ? 'ar' : 'en'}`}>{ar ? 'العودة إلى الرئيسية' : 'Back to home'}</Link>
        </div>
        {error.digest && <p className="muted-note">{ar ? 'الرمز المرجعي' : 'Reference'}: {error.digest}</p>}
      </section>
    </main>
  );
}
