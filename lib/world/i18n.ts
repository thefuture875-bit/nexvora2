/** The console speaks both languages the site speaks, and flips the document direction with them. */

export type WorldLang = 'en' | 'ar';
export const WORLD_LANGS: readonly WorldLang[] = ['en', 'ar'];
export const LANG_COOKIE = 'world_lang';

export function parseLang(value: string | null | undefined): WorldLang {
  return value === 'ar' ? 'ar' : 'en';
}

export function dirFor(lang: WorldLang): 'rtl' | 'ltr' {
  return lang === 'ar' ? 'rtl' : 'ltr';
}

export function otherLang(lang: WorldLang): WorldLang {
  return lang === 'ar' ? 'en' : 'ar';
}

const en = {
  brand: 'NEXVORA AI WORLD',
  phase: 'Phase 0',
  signOut: 'Sign out',
  switchLanguage: 'العربية',
  loginTitle: 'Owner sign-in',
  loginLede: 'This console belongs to the owner of NEXVORA. One password, no accounts.',
  passwordLabel: 'Password',
  signIn: 'Sign in',
  loginBad: 'That password is not right.',
  loginThrottled: 'Too many attempts. Wait fifteen minutes and try again.',
  loginUnconfigured: 'Sign-in is not configured yet: set WORLD_OWNER_PASSWORD_HASH and WORLD_SESSION_SECRET, then redeploy.',
  loginExpired: 'Your session ended. Sign in again.',
  consoleTitle: 'The console',
  consoleLede: 'Write a brief, hand it to the CEO, read what comes back.',
  newTask: 'New task',
  titleLabel: 'Title',
  titleHint: 'A short name for the task.',
  briefLabel: 'Brief',
  briefHint: 'What the employee should do, in plain words.',
  runTask: 'Create and run',
  recentTasks: 'Recent tasks',
  emptyTasks: 'No tasks yet. The first one is yours.',
  noDatabase: 'No database is connected yet. Set WORLD_DATABASE_URL, then run scripts/world-migrate.ts.',
  noEmployee: 'There is no active employee. Run scripts/world-migrate.ts to seed the CEO.',
  invalidInput: 'A title and a brief are both required.',
  runFailed: 'That run did not finish. The reason is below.',
  status: 'Status',
  cost: 'Cost',
  tokens: 'Tokens',
  tokensIn: 'Tokens in',
  tokensOut: 'Tokens out',
  output: 'Output',
  errorLabel: 'Error',
  attempts: 'Attempts',
  statusQueued: 'queued',
  statusRunning: 'running',
  statusSucceeded: 'succeeded',
  statusFailed: 'failed',
  backToConsole: 'Back to the console',
  brandHome: 'Home',
};

export type WorldKey = keyof typeof en;

const ar: Record<WorldKey, string> = {
  brand: 'عالم نيكسفورا',
  phase: 'المرحلة صفر',
  signOut: 'تسجيل الخروج',
  switchLanguage: 'English',
  loginTitle: 'دخول المالك',
  loginLede: 'هذه اللوحة مخصّصة لمالك نيكسفورا. كلمة مرور واحدة، بلا حسابات.',
  passwordLabel: 'كلمة المرور',
  signIn: 'دخول',
  loginBad: 'كلمة المرور غير صحيحة.',
  loginThrottled: 'محاولات كثيرة. انتظر خمس عشرة دقيقة ثم أعد المحاولة.',
  loginUnconfigured: 'لم يُضبط الدخول بعد: عيّن WORLD_OWNER_PASSWORD_HASH و WORLD_SESSION_SECRET ثم أعد النشر.',
  loginExpired: 'انتهت الجلسة. سجّل الدخول مرة أخرى.',
  consoleTitle: 'اللوحة',
  consoleLede: 'اكتب المهمة، سلّمها للرئيس التنفيذي، واقرأ ما يعود.',
  newTask: 'مهمة جديدة',
  titleLabel: 'العنوان',
  titleHint: 'اسم قصير للمهمة.',
  briefLabel: 'الموجز',
  briefHint: 'ما المطلوب من الموظف، بكلمات واضحة.',
  runTask: 'أنشئ ونفّذ',
  recentTasks: 'أحدث المهام',
  emptyTasks: 'لا مهام بعد. الأولى لك.',
  noDatabase: 'لا توجد قاعدة بيانات بعد. عيّن WORLD_DATABASE_URL ثم شغّل scripts/world-migrate.ts.',
  noEmployee: 'لا يوجد موظف نشط. شغّل scripts/world-migrate.ts لتهيئة الرئيس التنفيذي.',
  invalidInput: 'العنوان والموجز مطلوبان معًا.',
  runFailed: 'لم تكتمل هذه المهمة. السبب أدناه.',
  status: 'الحالة',
  cost: 'التكلفة',
  tokens: 'الرموز',
  tokensIn: 'الرموز الداخلة',
  tokensOut: 'الرموز الخارجة',
  output: 'المخرجات',
  errorLabel: 'الخطأ',
  attempts: 'المحاولات',
  statusQueued: 'في الانتظار',
  statusRunning: 'قيد التنفيذ',
  statusSucceeded: 'تمّت',
  statusFailed: 'فشلت',
  backToConsole: 'عودة إلى اللوحة',
  brandHome: 'الرئيسية',
};

export const DICTIONARY: Record<WorldLang, Record<WorldKey, string>> = { en, ar };

export function t(lang: WorldLang, key: WorldKey): string {
  return DICTIONARY[lang][key] ?? DICTIONARY.en[key];
}

/** The label for a task status in the chosen language. */
export function statusLabel(lang: WorldLang, status: 'queued' | 'running' | 'succeeded' | 'failed'): string {
  const key = { queued: 'statusQueued', running: 'statusRunning', succeeded: 'statusSucceeded', failed: 'statusFailed' } as const;
  return t(lang, key[status]);
}

/** Numbers and money follow the page's language without breaking the layout. */
export function formatNumber(lang: WorldLang, value: number): string {
  // Latin digits in both languages: the console sits next to Latin model names and dollar amounts.
  return new Intl.NumberFormat(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US').format(value);
}

export function formatUsd(lang: WorldLang, value: number): string {
  return `$${new Intl.NumberFormat(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US', { minimumFractionDigits: 4, maximumFractionDigits: 4 }).format(value)}`;
}
