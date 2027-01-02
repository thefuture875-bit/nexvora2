'use client';

import { useActionState } from 'react';
import { saveWorkAction, type WorkFormState } from '@/lib/cms/actions';
import { adminT, type AdminKey, type AdminLang } from '@/lib/cms/admin-copy';
import { REQUIRED_TEXT_FIELDS, WORK_LIMITS, type TextField, type WorkDraft, type WorkField } from '@/lib/cms/works';

const LABELS: Record<TextField, AdminKey> = {
  name: 'fieldName',
  category: 'fieldCategory',
  title: 'fieldTitle',
  description: 'fieldDescription',
  challenge: 'fieldChallenge',
  solution: 'fieldSolution',
  tools: 'fieldTools',
};

/** The order the form asks for them: what the card shows first, then the long text. */
const ORDER: TextField[] = ['name', 'category', 'title', 'description', 'challenge', 'solution', 'tools'];

const NOTICES: Partial<Record<NonNullable<WorkFormState['notice']>, AdminKey>> = {
  'no-database': 'noDatabaseBody',
  'db-error': 'dbUnreachableBody',
  'slug-taken': 'slugTaken',
  'not-found': 'notFound',
};

export default function WorkForm({ id, initial, lang }: { id: string | null; initial: WorkDraft; lang: AdminLang }) {
  const [state, formAction, pending] = useActionState(saveWorkAction, null);
  const t = (key: AdminKey) => adminT(lang, key);
  const draft = state?.draft ?? initial;
  const errors = new Set<WorkField>(state?.errors ?? []);
  const notice = state?.notice ? NOTICES[state.notice] : undefined;

  const label = (field: WorkField): string => {
    if (field === 'slug') return t('fieldSlug');
    if (field === 'kind') return t('fieldKind');
    if (field === 'sort_order') return t('fieldOrder');
    if (field === 'image_url') return t('fieldImage');
    if (field === 'live_url') return t('fieldLive');
    const [text, locale] = field.split('_') as [TextField, 'ar' | 'en'];
    return `${t(LABELS[text])} — ${locale === 'ar' ? 'العربية' : 'English'}`;
  };

  const invalid = (field: WorkField) => (errors.has(field) ? { 'aria-invalid': true as const } : {});

  return (
    <form action={formAction} className="work-form">
      {id ? <input type="hidden" name="id" value={id} /> : null}

      {errors.size > 0 ? (
        <div className="admin-alert" role="alert">
          <strong>{t('errorSummary')}</strong>
          <ul>{[...errors].map((field) => <li key={field}>{label(field)}</li>)}</ul>
        </div>
      ) : null}
      {notice ? <div className="admin-alert" role="alert">{t(notice)}</div> : null}

      <section className="admin-card">
        <h2>{t('sectionBasics')}</h2>
        {ORDER.map((field) => {
          const required = REQUIRED_TEXT_FIELDS.includes(field);
          const limit = WORK_LIMITS[field];
          const long = field === 'description' || field === 'challenge' || field === 'solution';
          return (
            <fieldset className="bilingual" key={field}>
              <legend>
                {t(LABELS[field])} {required ? <span className="req" aria-hidden="true">*</span> : null}
              </legend>
              <div className="bilingual-grid">
                <label className="admin-field">
                  <span className="lang-chip">العربية</span>
                  {long ? (
                    <textarea name={`${field}_ar`} defaultValue={draft.text[field].ar} rows={field === 'solution' ? 7 : 4} maxLength={limit} dir="rtl" required={required} {...invalid(`${field}_ar`)} />
                  ) : (
                    <input name={`${field}_ar`} defaultValue={draft.text[field].ar} maxLength={limit} dir="rtl" required={required} {...invalid(`${field}_ar`)} />
                  )}
                </label>
                <label className="admin-field">
                  <span className="lang-chip">English</span>
                  {long ? (
                    <textarea name={`${field}_en`} defaultValue={draft.text[field].en} rows={field === 'solution' ? 7 : 4} maxLength={limit} dir="ltr" required={required} {...invalid(`${field}_en`)} />
                  ) : (
                    <input name={`${field}_en`} defaultValue={draft.text[field].en} maxLength={limit} dir="ltr" required={required} {...invalid(`${field}_en`)} />
                  )}
                </label>
              </div>
            </fieldset>
          );
        })}
      </section>

      <section className="admin-card">
        <h2>{t('sectionPublishing')}</h2>
        <div className="admin-grid">
          <label className="admin-field">
            <span>{t('fieldKind')}</span>
            <select name="kind" defaultValue={draft.kind}>
              <option value="delivered">{t('kindDelivered')}</option>
              <option value="concept">{t('kindConcept')}</option>
            </select>
            <small>{t('kindHint')}</small>
          </label>
          <label className="admin-field">
            <span>{t('fieldOrder')}</span>
            <input type="number" name="sort_order" defaultValue={draft.sortOrder} min={0} max={100000} step={10} dir="ltr" {...invalid('sort_order')} />
            <small>{t('orderHint')}</small>
          </label>
          <label className="admin-field">
            <span>{t('fieldSlug')}</span>
            <input name="slug" defaultValue={draft.slug} maxLength={WORK_LIMITS.slug} dir="ltr" placeholder="ahmed-yousef-salon-spa" {...invalid('slug')} />
            <small>{t('slugHint')}</small>
          </label>
          <label className="admin-field checkbox">
            <input type="checkbox" name="published" value="1" defaultChecked={draft.published} />
            <span>{t('fieldPublished')}</span>
          </label>
          <label className="admin-field">
            <span>{t('fieldImage')}</span>
            <input name="image_url" defaultValue={draft.imageUrl} maxLength={WORK_LIMITS.url} dir="ltr" placeholder="/work/name.png" {...invalid('image_url')} />
            <small>{t('imageHint')}</small>
          </label>
          <label className="admin-field">
            <span>{t('fieldLive')}</span>
            <input name="live_url" defaultValue={draft.liveUrl} maxLength={WORK_LIMITS.url} dir="ltr" placeholder="https://" {...invalid('live_url')} />
            <small>{t('liveHint')}</small>
          </label>
        </div>
      </section>

      <div className="admin-form-actions">
        <button className="admin-button" type="submit" disabled={pending}>{pending ? '…' : t('save')}</button>
      </div>
    </form>
  );
}
