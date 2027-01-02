import Link from 'next/link';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import AdminShell from '@/components/admin/AdminShell';
import { deleteWorkAction, moveWorkAction, savePersonAction, setPublishedAction } from '@/lib/cms/actions';
import { adminT, parseAdminLang, ADMIN_LANG_COOKIE, type AdminKey } from '@/lib/cms/admin-copy';
import { CONTENT_COOKIE, contentAuthFromEnv, sessionIsValid } from '@/lib/cms/auth';
import { readAdminPeople, readAdminWorks, type Store } from '@/lib/cms/store';

export const dynamic = 'force-dynamic';

const NOTICES: Record<string, AdminKey> = {
  saved: 'saved',
  deleted: 'deleted',
  published: 'publishedNotice',
  unpublished: 'unpublishedNotice',
  reordered: 'reordered',
  'person-saved': 'personSaved',
};

const FAILURES: Record<string, { title: AdminKey; body: AdminKey }> = {
  'no-database': { title: 'noDatabaseTitle', body: 'noDatabaseBody' },
  'db-error': { title: 'dbUnreachableTitle', body: 'dbUnreachableBody' },
  'person-invalid': { title: 'personBlurbRequired', body: 'peopleLede' },
};

export default async function AdminHome({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const params = await searchParams;
  const jar = await cookies();
  const lang = parseAdminLang(jar.get(ADMIN_LANG_COOKIE)?.value);
  const auth = contentAuthFromEnv();
  if (!sessionIsValid(jar.get(CONTENT_COOKIE)?.value, auth)) redirect('/admin/login?e=session');
  const t = (key: AdminKey) => adminT(lang, key);

  const works = await readAdminWorks();
  const people = await readAdminPeople();
  const notice = params.e && NOTICES[params.e] ? NOTICES[params.e] : undefined;
  const failure = params.e && FAILURES[params.e] ? FAILURES[params.e] : undefined;

  return (
    <AdminShell lang={lang} current="work">
      <div className="admin-head">
        <div>
          <h1>{t('worksTitle')}</h1>
          <p className="admin-lede">{t('worksLede')}</p>
        </div>
        <Link className="admin-button" href="/admin/works/new">{t('newWork')}</Link>
      </div>

      {notice ? <p className="admin-notice" role="status">{t(notice)}</p> : null}
      {failure ? (
        <div className="admin-alert" role="alert">
          <strong>{t(failure.title)}</strong>
          <p>{t(failure.body)}</p>
        </div>
      ) : null}

      {works.status !== 'ready' ? <StoreProblem store={works} lang={lang} /> : (
        works.value.works.length === 0 ? <p className="admin-empty">{t('emptyWorks')}</p> : (
          <ul className="work-list">
            {works.value.works.map((work, index) => (
              <li className="work-row" key={work.id}>
                <div className="work-main">
                  <span className="work-order" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
                  <div className="work-names">
                    <strong>{lang === 'ar' ? work.name.ar : work.name.en}</strong>
                    <span className="work-slug" dir="ltr">/{work.slug}</span>
                  </div>
                  <span className={`badge badge-${work.kind}`}>{t(work.kind === 'delivered' ? 'kindDelivered' : 'kindConcept')}</span>
                  <span className={`badge badge-${work.published ? 'live' : 'draft'}`}>{t(work.published ? 'published' : 'draft')}</span>
                </div>
                <div className="work-actions">
                  <form action={moveWorkAction}>
                    <input type="hidden" name="id" value={work.id} />
                    <input type="hidden" name="direction" value="up" />
                    <button className="admin-ghost" type="submit" disabled={index === 0} aria-label={t('moveUp')}>↑</button>
                  </form>
                  <form action={moveWorkAction}>
                    <input type="hidden" name="id" value={work.id} />
                    <input type="hidden" name="direction" value="down" />
                    <button className="admin-ghost" type="submit" disabled={index === works.value.works.length - 1} aria-label={t('moveDown')}>↓</button>
                  </form>
                  <form action={setPublishedAction}>
                    <input type="hidden" name="id" value={work.id} />
                    <input type="hidden" name="published" value={work.published ? '0' : '1'} />
                    <button className="admin-ghost" type="submit">{t(work.published ? 'unpublish' : 'publish')}</button>
                  </form>
                  <Link className="admin-ghost" href={`/admin/works/${work.id}`}>{t('edit')}</Link>
                  {work.published ? <Link className="admin-ghost" href={`/${lang === 'ar' ? 'ar' : 'en'}/work/${work.slug}`}>{t('viewOnSite')}</Link> : null}
                  <details className="admin-danger">
                    <summary className="admin-ghost">{t('delete')}</summary>
                    <div className="admin-danger-body">
                      <p>{t('deleteWarning')}</p>
                      <form action={deleteWorkAction}>
                        <input type="hidden" name="id" value={work.id} />
                        <button className="admin-button danger" type="submit">{t('deleteConfirm')}</button>
                      </form>
                    </div>
                  </details>
                </div>
              </li>
            ))}
          </ul>
        )
      )}

      <section className="admin-section" id="team">
        <h2>{t('peopleTitle')}</h2>
        <p className="admin-lede">{t('peopleLede')}</p>
        {people.status !== 'ready' ? <StoreProblem store={people} lang={lang} /> : people.value.people.length === 0 ? (
          <p className="admin-empty">{t('peopleEmpty')}</p>
        ) : (
          <ul className="person-list">
            {people.value.people.map((person) => (
              <li key={person.slug}>
                <details className="person-row" open={false}>
                  <summary>
                    <span className="person-name">{lang === 'ar' ? person.nameAr || person.name : person.name}</span>
                    <span className="person-role">{lang === 'ar' ? person.roleAr || person.role : person.role}</span>
                    <span className={`badge badge-${person.published ? 'live' : 'draft'}`}>{t(person.published ? 'published' : 'draft')}</span>
                  </summary>
                  <form className="person-form" action={savePersonAction}>
                    <input type="hidden" name="slug" value={person.slug} />
                    <p className="person-meta">
                      <span>{t('personRole')}: <strong dir="ltr">{person.role}</strong></span>
                      <span>{t('personDepartment')}: <strong dir="ltr">{person.department}</strong></span>
                      <span>{t('personInWorld')}</span>
                    </p>
                    <div className="admin-grid">
                      <label className="admin-field">
                        <span>{t('personRoleAr')}</span>
                        <input name="role_ar" defaultValue={person.roleAr} maxLength={80} dir="rtl" />
                      </label>
                      <label className="admin-field checkbox">
                        <input type="checkbox" name="published" value="1" defaultChecked={person.published} />
                        <span>{t('personPublished')}</span>
                      </label>
                    </div>
                    <label className="admin-field">
                      <span>{t('personBlurbAr')}</span>
                      <textarea name="blurb_ar" defaultValue={person.blurbAr} rows={3} maxLength={400} dir="rtl" />
                    </label>
                    <label className="admin-field">
                      <span>{t('personBlurbEn')}</span>
                      <textarea name="blurb_en" defaultValue={person.blurbEn} rows={3} maxLength={400} dir="ltr" />
                    </label>
                    <button className="admin-button" type="submit">{t('personSave')}</button>
                  </form>
                </details>
              </li>
            ))}
          </ul>
        )}
      </section>
    </AdminShell>
  );
}

/** One honest panel for a store that is not ready, instead of an empty list that looks like "no work". */
function StoreProblem({ store, lang }: { store: Extract<Store<unknown>, { status: 'no-database' } | { status: 'error' }>; lang: 'ar' | 'en' }) {
  const t = (key: AdminKey) => adminT(lang, key);
  const title = store.status === 'no-database' ? 'noDatabaseTitle' : store.reason === 'refused' ? 'dbRefusedTitle' : store.reason === 'schema' ? 'dbSchemaTitle' : 'dbUnreachableTitle';
  const body = store.status === 'no-database' ? 'noDatabaseBody' : store.reason === 'refused' ? 'dbRefusedBody' : store.reason === 'schema' ? 'dbSchemaBody' : 'dbUnreachableBody';
  return (
    <div className="admin-alert" role="alert">
      <strong>{t(title)}</strong>
      <p>{t(body)}</p>
      {store.status === 'error' ? <p className="admin-meta">{t('databaseLabel')}: <span dir="ltr">{store.target}</span></p> : null}
    </div>
  );
}
