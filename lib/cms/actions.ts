'use server';

/**
 * Everything the admin can do, as server actions.
 *
 * Two properties matter here. Every action starts by checking the owner's
 * session, so a form posted by someone else does nothing. And every action that
 * cannot reach the database says so instead of appearing to succeed: a save that
 * was not written must not look like a save.
 */

import { revalidatePath } from 'next/cache';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { callerKey } from '../world/auth.ts';
import { ADMIN_LANG_COOKIE, parseAdminLang } from './admin-copy.ts';
import {
  CONTENT_COOKIE,
  CONTENT_HOME,
  CONTENT_LOGIN_PATH,
  contentAuthFromEnv,
  loginThrottle,
  newSessionCookie,
  passwordMatches,
  sessionIsValid,
} from './auth.ts';
import * as repo from './repo.ts';
import { personDraftFromForm, validatePerson, type PersonField } from './people.ts';
import { writablePool } from './store.ts';
import { draftFromForm, validateWork, type WorkDraft, type WorkField } from './works.ts';

const COOKIE_PATH = '/admin';

/** The guard every action runs first. */
async function requireOwner(): Promise<void> {
  const auth = contentAuthFromEnv();
  const jar = await cookies();
  if (!sessionIsValid(jar.get(CONTENT_COOKIE)?.value, auth)) redirect(`${CONTENT_LOGIN_PATH}?e=session`);
}

// ---------------------------------------------------------------- session

export async function loginAction(formData: FormData): Promise<void> {
  const auth = contentAuthFromEnv();
  if (!auth.passwordHash || !auth.sessionSecret) redirect(`${CONTENT_LOGIN_PATH}?e=unconfigured`);
  const caller = callerKey({ headers: await headers() } as unknown as Request);
  if (loginThrottle.blocked(caller)) redirect(`${CONTENT_LOGIN_PATH}?e=throttled`);
  const password = String(formData.get('password') ?? '');
  if (!passwordMatches(password, auth)) {
    loginThrottle.fail(caller);
    redirect(`${CONTENT_LOGIN_PATH}?e=bad`);
  }
  loginThrottle.clear(caller);
  const cookie = newSessionCookie(auth);
  const jar = await cookies();
  jar.set(cookie.name, cookie.value, {
    httpOnly: true,
    sameSite: 'lax',
    path: COOKIE_PATH,
    maxAge: cookie.maxAge,
    secure: process.env.NODE_ENV === 'production',
  });
  redirect(CONTENT_HOME);
}

export async function logoutAction(): Promise<void> {
  const jar = await cookies();
  jar.delete({ name: CONTENT_COOKIE, path: COOKIE_PATH });
  redirect(`${CONTENT_LOGIN_PATH}?e=session`);
}

export async function setAdminLangAction(formData: FormData): Promise<void> {
  const jar = await cookies();
  jar.set(ADMIN_LANG_COOKIE, parseAdminLang(String(formData.get('lang') ?? 'ar')), {
    path: COOKIE_PATH,
    maxAge: 60 * 60 * 24 * 365,
    sameSite: 'lax',
  });
  redirect(String(formData.get('next') ?? CONTENT_HOME));
}

// ---------------------------------------------------------------- work

export type WorkFormState = {
  ok: boolean;
  draft: WorkDraft;
  errors: WorkField[];
  notice?: 'no-database' | 'db-error' | 'slug-taken' | 'not-found' | 'bad-id';
};

function isUniqueViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: string }).code === '23505';
}

/** Create or update one work. Invalid input comes back with the values still in the fields. */
export async function saveWorkAction(_previous: WorkFormState | null, formData: FormData): Promise<WorkFormState> {
  await requireOwner();
  const draft = draftFromForm(formData);
  const validated = validateWork(draft);
  if (!validated.ok) return { ok: false, draft, errors: validated.errors };

  const id = String(formData.get('id') ?? '').trim();
  const writable = writablePool();
  if ('error' in writable) return { ok: false, draft, errors: [], notice: 'no-database' };

  // A new entry with no order given goes last, not first: 0 would put it on top of the page.
  if (!id && String(formData.get('sort_order') ?? '').trim() === '') {
    validated.value.sortOrder = await repo.orderForNewWork(writable.pool);
  }

  try {
    if (id) {
      const updated = await repo.updateWork(writable.pool, id, validated.value);
      if (!updated) return { ok: false, draft, errors: [], notice: 'not-found' };
    } else {
      await repo.insertWork(writable.pool, validated.value);
    }
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, draft, errors: ['slug'], notice: 'slug-taken' };
    return { ok: false, draft, errors: [], notice: 'db-error' };
  }

  revalidatePath('/admin');
  redirect(`${CONTENT_HOME}?e=saved`);
}

/** Publish or unpublish from the list. */
export async function setPublishedAction(formData: FormData): Promise<void> {
  await requireOwner();
  const id = String(formData.get('id') ?? '');
  const published = String(formData.get('published') ?? '') === '1';
  const writable = writablePool();
  if ('error' in writable) redirect(`${CONTENT_HOME}?e=no-database`);
  try {
    await repo.setWorkPublished(writable.pool, id, published);
  } catch {
    redirect(`${CONTENT_HOME}?e=db-error`);
  }
  revalidatePath('/admin');
  redirect(`${CONTENT_HOME}?e=${published ? 'published' : 'unpublished'}`);
}

export async function moveWorkAction(formData: FormData): Promise<void> {
  await requireOwner();
  const id = String(formData.get('id') ?? '');
  const direction = String(formData.get('direction') ?? '') === 'down' ? 'down' : 'up';
  const writable = writablePool();
  if ('error' in writable) redirect(`${CONTENT_HOME}?e=no-database`);
  try {
    await repo.moveWork(writable.pool, id, direction);
  } catch {
    redirect(`${CONTENT_HOME}?e=db-error`);
  }
  revalidatePath('/admin');
  redirect(`${CONTENT_HOME}?e=reordered`);
}

export async function deleteWorkAction(formData: FormData): Promise<void> {
  await requireOwner();
  const id = String(formData.get('id') ?? '');
  const writable = writablePool();
  if ('error' in writable) redirect(`${CONTENT_HOME}?e=no-database`);
  try {
    await repo.deleteWork(writable.pool, id);
  } catch {
    redirect(`${CONTENT_HOME}?e=db-error`);
  }
  revalidatePath('/admin');
  redirect(`${CONTENT_HOME}?e=deleted`);
}

// ---------------------------------------------------------------- people

export type PersonFormState = { ok: boolean; errors: PersonField[]; notice?: 'no-database' | 'db-error' };

/** The public presentation of one AI employee. Nothing here reaches the employee's own row. */
export async function savePersonAction(formData: FormData): Promise<void> {
  await requireOwner();
  const slug = String(formData.get('slug') ?? '').trim();
  const validated = validatePerson(personDraftFromForm(formData));
  if (!slug || !validated.ok) redirect(`${CONTENT_HOME}?e=person-invalid&person=${encodeURIComponent(slug)}`);
  const writable = writablePool();
  if ('error' in writable) redirect(`${CONTENT_HOME}?e=no-database`);
  try {
    await repo.savePerson(writable.pool, slug, validated.value);
  } catch {
    redirect(`${CONTENT_HOME}?e=db-error`);
  }
  revalidatePath('/admin');
  redirect(`${CONTENT_HOME}?e=person-saved#team`);
}
