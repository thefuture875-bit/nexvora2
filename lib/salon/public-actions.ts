'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { cancelByToken, createPublicBooking } from './public.ts';

/** The customer app's only two writes. Both take a slug or a token, never a salon id. */
export async function bookPublicAction(formData: FormData): Promise<void> {
  const slug = String(formData.get('slug') ?? '');
  const serviceId = String(formData.get('serviceId') ?? '');
  const packageId = String(formData.get('packageId') ?? '');
  const start = String(formData.get('start') ?? '');
  const name = String(formData.get('name') ?? '');
  const phone = String(formData.get('phone') ?? '');
  const result = await createPublicBooking({ slug, serviceId: serviceId || undefined, packageId: packageId || undefined, start, name, phone });
  if (!result.ok) {
    const target = packageId ? `/book/${slug}/book?package=${packageId}` : `/book/${slug}/book?service=${serviceId}`;
    redirect(`${target}&e=${result.error}&start=${encodeURIComponent(start)}`);
  }
  revalidatePath(`/book/${slug}`);
  redirect(`/book/${slug}/b/${result.token}`);
}

export async function cancelPublicAction(formData: FormData): Promise<void> {
  const slug = String(formData.get('slug') ?? '');
  const token = String(formData.get('token') ?? '');
  const result = await cancelByToken(token);
  redirect(`/book/${slug}/b/${token}${result.ok ? '?c=1' : `?e=${result.error}`}`);
}
