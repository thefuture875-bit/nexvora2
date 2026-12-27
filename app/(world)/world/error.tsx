'use client';

/**
 * The last resort for the world pages.
 *
 * The console now draws its own database failures, so this boundary is for
 * everything else: a render error, a font that will not load, a bug. It says so
 * in both languages, offers a retry, and shows the digest that matches the
 * deployment log, instead of leaving the owner on the site-wide error page.
 */
export default function WorldError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="world-shell">
      <div className="world-console">
        <section className="world-panel world-wide" role="alert">
          <h1>This page could not be loaded. / تعذّر تحميل هذه الصفحة.</h1>
          <p className="world-note">
            Something in the console failed while it was drawing. Try again; if it keeps failing, the deployment log has the
            detail under the code below.
          </p>
          <p className="world-note" dir="rtl" lang="ar">
            حدث خطأ داخل اللوحة أثناء الرسم. أعد المحاولة، وإذا تكرر الخطأ فسجل النشر يحتوي على التفاصيل تحت الرمز أدناه.
          </p>
          <dl className="world-facts">
            {error.digest ? (
              <div>
                <dt>Code / الرمز</dt>
                <dd dir="ltr">{error.digest}</dd>
              </div>
            ) : null}
          </dl>
          <button className="world-button" type="button" onClick={() => reset()}>
            Try again / إعادة المحاولة
          </button>
        </section>
      </div>
    </main>
  );
}
