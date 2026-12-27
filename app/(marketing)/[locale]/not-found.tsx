import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="page-main">
      <section className="section container">
        <div className="section-title">
          <span className="eyebrow">404</span>
          <p className="error-code" aria-hidden="true">404</p>
          <div className="nf-en" lang="en">
            <h1>Page not found</h1>
            <p>The page you are looking for does not exist or has moved.</p>
            <div className="hero-actions">
              <Link className="button" href="/en">Back to home</Link>
              <Link className="text-link" href="/en/contact">Contact us</Link>
            </div>
          </div>
          <div className="nf-ar" lang="ar" dir="rtl">
            <h1>الصفحة غير موجودة</h1>
            <p>الصفحة التي تبحث عنها غير موجودة أو تم نقلها.</p>
            <div className="hero-actions">
              <Link className="button" href="/ar">العودة إلى الرئيسية</Link>
              <Link className="text-link" href="/ar/contact">تواصل معنا</Link>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
