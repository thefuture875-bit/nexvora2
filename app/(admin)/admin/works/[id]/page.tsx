import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import AdminShell from '@/components/admin/AdminShell';
import WorkForm from '@/components/admin/WorkForm';
import { adminT, parseAdminLang, ADMIN_LANG_COOKIE, type AdminKey } from '@/lib/cms/admin-copy';
import { CONTENT_COOKIE, contentAuthFromEnv, sessionIsValid } from '@/lib/cms/auth';
import { openStore } from '@/lib/cms/store';
import { findWorkById } from '@/lib/cms/repo';
import { draftFromRecord } from '@/lib/cms/works';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function EditWorkPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const jar = await cookies();
  const lang = parseAdminLang(jar.get(ADMIN_LANG_COOKIE)?.value);
  if (!sessionIsValid(jar.get(CONTENT_COOKIE)?.value, contentAuthFromEnv())) redirect('/admin/login?e=session');
  const t = (key: AdminKey) => adminT(lang, key);

  const store = UUID.test(id) ? await openStore(async (pool) => ({ work: await findWorkById(pool, id) })) : null;
  const work = store?.status === 'ready' ? store.value.work : null;

  return (
    <AdminShell lang={lang} current="work">
      {work ? (
        <>
          <div className="admin-head">
            <div>
              <h1>{t('editWorkTitle')}</h1>
              <p className="admin-lede">{work.slug}</p>
            </div>
          </div>
          <WorkForm id={work.id} initial={draftFromRecord(work)} lang={lang} />
        </>
      ) : (
        <div className="admin-alert" role="alert">
          <strong>{t(store === null ? 'badId' : 'notFound')}</strong>
          <p>{store?.status === 'error' ? t(store.reason === 'refused' ? 'dbRefusedBody' : 'dbUnreachableBody') : ''}</p>
        </div>
      )}
    </AdminShell>
  );
}
