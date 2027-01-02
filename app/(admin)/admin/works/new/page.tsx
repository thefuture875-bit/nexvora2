import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import AdminShell from '@/components/admin/AdminShell';
import WorkForm from '@/components/admin/WorkForm';
import { adminT, parseAdminLang, ADMIN_LANG_COOKIE, type AdminKey } from '@/lib/cms/admin-copy';
import { CONTENT_COOKIE, contentAuthFromEnv, sessionIsValid } from '@/lib/cms/auth';
import type { WorkDraft } from '@/lib/cms/works';

export const dynamic = 'force-dynamic';

const EMPTY: WorkDraft = {
  slug: '',
  kind: 'concept',
  published: false,
  sortOrder: '',
  imageUrl: '',
  liveUrl: '',
  text: {
    name: { ar: '', en: '' },
    category: { ar: '', en: '' },
    title: { ar: '', en: '' },
    description: { ar: '', en: '' },
    challenge: { ar: '', en: '' },
    solution: { ar: '', en: '' },
    tools: { ar: '', en: '' },
  },
};

export default async function NewWorkPage() {
  const jar = await cookies();
  const lang = parseAdminLang(jar.get(ADMIN_LANG_COOKIE)?.value);
  if (!sessionIsValid(jar.get(CONTENT_COOKIE)?.value, contentAuthFromEnv())) redirect('/admin/login?e=session');
  const t = (key: AdminKey) => adminT(lang, key);
  return (
    <AdminShell lang={lang} current="work">
      <div className="admin-head">
        <div>
          <h1>{t('newWorkTitle')}</h1>
          <p className="admin-lede">{t('formLede')}</p>
        </div>
      </div>
      <WorkForm id={null} initial={EMPTY} lang={lang} />
    </AdminShell>
  );
}
