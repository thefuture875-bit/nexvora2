/**
 * What the store starts with, the first time it is created.
 *
 * Two kinds of row, and nothing invented:
 *
 *   - The one delivered system that exists: the salon and spa management system
 *     at ahmed-yousef-beauty-spa.vercel.app. Every claim in it is a feature the
 *     running system has; it carries no figure the owner did not give.
 *   - The three concept entries the site already published. Their text is read
 *     from `lib/content.ts` at seed time rather than retyped, so the store opens
 *     with exactly the words the site shows today and nothing shifts under him.
 *
 * Seeding happens once, when the table is created, and only then: deleting every
 * entry later must not bring these back.
 */

import { getContent } from '../content.ts';
import type { WorkInput } from './works.ts';

const SALON: WorkInput = {
  slug: 'ahmed-yousef-salon-spa',
  kind: 'delivered',
  published: true,
  sortOrder: 10,
  imageUrl: '/work/ahmed-yousef-salon.png',
  liveUrl: 'https://ahmed-yousef-beauty-spa.vercel.app',
  name: { ar: 'نظام إدارة صالون وسبا — أحمد يوسف', en: 'Ahmed Yousef Salon & Spa' },
  category: { ar: 'برمجيات · حجز ونقاط بيع', en: 'Software · Booking & POS' },
  title: {
    ar: 'نظام واحد يدير يوم الصالون كاملًا، يعمل الآن في القاهرة',
    en: 'One system that runs the salon day, live in Cairo',
  },
  challenge: {
    ar: 'يوم الصالون يحتاج حجزًا مرتبطًا بتوافر الفريق فعليًا، ودرج كاش يُفتح ويُغلق ويُطابق، وبيع خدمات ومنتجات على فاتورة واحدة، وملفات عملاء مع دفتر صور، ومخزونًا وموردين، وتقارير تربط الإيراد باليوم والخدمة والموظف وطريقة الدفع. توزيع هذه التفاصيل على أدوات منفصلة يترك الأرقام متفرقة.',
    en: 'A salon day needs bookings tied to who is actually available, a cash drawer that opens and closes and reconciles, service and product sales on one invoice, customer files with a look book, stock and suppliers, and reports that connect revenue to the day, the service, the employee and the payment method. Split across separate tools, those numbers never meet.',
  },
  solution: {
    ar: 'نظام عربي أولًا وبتخطيط من اليمين إلى اليسار يدير اليوم بالكامل: نقطة بيع تفتح وتغلق وردية الكاش مع النقد المتوقع والمعدود والفرق بينهما، وبيع الخدمات والمنتجات على فاتورة واحدة، وحجز يعتمد على توافر الموظفين فعليًا فيرفض الحجز المزدوج، وملفات عملاء بدفتر صور، وخدمات بأسعار ومدد، والفريق والغرف، والمخزون والموردين، والمصروفات وحصص الشركاء، وشاشة تقارير بالإيراد حسب اليوم والتصنيف والخدمة والموظف وطريقة الدفع. الصلاحيات حسب الدور مع سجل تدقيق، والعميل يحجز من صفحة عامة دون حساب، وفريق العمل يستخدم تطبيقًا للجوال لمواعيد اليوم.',
    en: 'An Arabic-first, right-to-left system that runs the whole day: a point of sale that opens and closes a cash shift with expected versus counted cash and the variance, service and product sales on one invoice, bookings against real employee availability that refuse a double booking, customer files with a look book, services with prices and durations, the team and the rooms, inventory and suppliers, expenses and partner shares, and a reports screen with revenue by day, category, service, employee and payment method. Permissions follow the role and every action lands in an audit log; the client books from a public page with no account, and the team works from a mobile app for the day\'s appointments.',
  },
  tools: { ar: 'Next.js 15، Postgres (Supabase)، Vercel', en: 'Next.js 15, Postgres (Supabase), Vercel' },
  description: {
    ar: 'نظام حقيقي يعمل ويُستخدم كأول تنصيب، وليس نموذجًا توضيحيًا. صفحة الحجز العامة لا تحتاج تسجيل دخول.',
    en: 'Live and in use as the first installation, not a mockup. The public booking page needs no login.',
  },
};

/** The three concepts the site published before the store existed, taken from the site content itself. */
export function legacyConceptWorks(): WorkInput[] {
  const en = getContent('en').projects;
  const ar = getContent('ar').projects;
  return en.map((project, index) => {
    const arabic = ar.find((candidate) => candidate.slug === project.slug) ?? ar[index];
    return {
      slug: project.slug,
      kind: 'concept' as const,
      published: true,
      sortOrder: 20 + index * 10,
      imageUrl: null,
      liveUrl: null,
      name: { ar: arabic.name, en: project.name },
      category: { ar: arabic.category, en: project.category },
      title: { ar: arabic.title, en: project.title },
      challenge: { ar: arabic.challenge, en: project.challenge },
      solution: { ar: arabic.solution, en: project.solution },
      tools: { ar: arabic.tools, en: project.tools },
      description: { ar: arabic.description, en: project.description },
    };
  });
}

/** The salon first, then the three concepts in the order they already appear. */
export function seedWorks(): WorkInput[] {
  return [SALON, ...legacyConceptWorks()];
}
