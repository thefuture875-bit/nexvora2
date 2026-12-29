'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { currentUser } from './auth';
import { withSalon } from './db.ts';
import { flushOutbox } from './outbox.ts';
import { disconnectWhatsapp, saveWhatsappAccount } from './whatsapp.ts';

const MAY_CONNECT = ['owner', 'manager'];

export async function connectWhatsappAction(formData: FormData): Promise<void> {
  const user = await currentUser();
  if (!user) redirect('/salon/login');
  const salonId = user.salonId;
  if (!salonId) redirect('/salon/salons');
  if (!MAY_CONNECT.includes(user.role)) redirect('/salon/messages?e=noPermission');
  const phoneNumberId = String(formData.get('phoneNumberId') ?? '').trim();
  const token = String(formData.get('token') ?? '').trim();
  const wabaId = String(formData.get('wabaId') ?? '').trim();
  const displayPhone = String(formData.get('displayPhone') ?? '').trim();
  if (!phoneNumberId || !token) redirect('/salon/messages?e=whatsappIncomplete');
  await withSalon(salonId, (client) => saveWhatsappAccount(client, { salonId, wabaId, phoneNumberId, displayPhone, token }));
  revalidatePath('/salon/messages');
  redirect('/salon/messages?saved=whatsapp');
}

export async function disconnectWhatsappAction(): Promise<void> {
  const user = await currentUser();
  if (!user) redirect('/salon/login');
  const salonId = user.salonId;
  if (!salonId) redirect('/salon/salons');
  if (!MAY_CONNECT.includes(user.role)) redirect('/salon/messages?e=noPermission');
  await withSalon(salonId, (client) => disconnectWhatsapp(client));
  revalidatePath('/salon/messages');
  redirect('/salon/messages?saved=disconnected');
}

/** Retries everything waiting, including rows that backed off earlier. */
export async function retryMessagesAction(): Promise<void> {
  const user = await currentUser();
  if (!user) redirect('/salon/login');
  const salonId = user.salonId;
  if (!salonId) redirect('/salon/salons');
  if (!MAY_CONNECT.includes(user.role) && user.role !== 'reception') redirect('/salon/messages?e=noPermission');
  const result = await withSalon(salonId, (client) => flushOutbox(client));
  revalidatePath('/salon/messages');
  redirect(`/salon/messages?flushed=${result.sent}-${result.queued}-${result.failed}`);
}
