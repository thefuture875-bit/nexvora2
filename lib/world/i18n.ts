/** The console speaks both languages the site speaks, and flips the document direction with them. */
import type { TaskStatus } from './types.ts';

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
  invalidTaskId: 'That task link is not valid. Pick a task from the list.',
  invalidRunId: 'That brief link is not valid. Pick a brief from the list.',
  dbWriteFailed: 'The task was not created. The database refused the request; the panel above says why.',
  databaseTarget: 'Database',
  errorCode: 'Error code',
  failureLogHint: 'The full error is in the deployment log under this code.',
  dbBadUrlTitle: 'The connection string is not an address the console can read.',
  dbBadUrlBody:
    'WORLD_DATABASE_URL is set, but it is not a Postgres URL the driver accepts. Copy it again from Neon (Connect, then the string that starts with postgresql://), paste it whole with no quotes and no spaces, then redeploy.',
  dbUnreachableTitle: 'The console cannot reach its database.',
  dbUnreachableBody:
    'The address is set, but nothing answered. The database may be paused, the host may be wrong, or the network may refuse the connection. Nothing was lost: no task was written and nothing was spent.',
  dbAuthTitle: 'The database refused the credentials.',
  dbAuthBody:
    'The host answered and rejected the user or the password in the connection string. Copy the string again from Neon and redeploy.',
  dbMissingDatabaseTitle: 'The database named in the connection string does not exist.',
  dbMissingDatabaseBody:
    'The host answered, but it has no database with that name. Check which Neon project and branch the string came from.',
  dbMissingTablesTitle: 'The database is reachable, but the world tables are not in it.',
  dbMissingTablesBody:
    'The connection works, so this is a different database than the one the migrations ran against. Either point WORLD_DATABASE_URL at the migrated database, or run scripts/world-migrate.ts against this one.',
  dbOutdatedSchemaTitle: 'The database is behind the code.',
  dbOutdatedSchemaBody:
    'The tables are there, but a column the console reads is missing. Run scripts/world-migrate.ts against this database, then reload.',
  dbInvalidIdTitle: 'The task id in the link is not valid.',
  dbInvalidIdBody:
    'The console reads task ids in the usual UUID form only. Open the console and pick a task from the list instead.',
  dbUnknownTitle: 'The console could not read its database.',
  dbUnknownBody:
    'The database answered with an error the console does not recognise. The code and the full message are in the deployment log.',
  runFailed: 'That run did not finish. The reason is below.',
  cancelTask: 'Cancel task',
  retryTask: 'Retry task',
  cancelNote: 'Cancelling stops the record. A model call already in flight may still finish and be billed.',
  retryNote: 'A retry starts a new task with the same brief; the old one stays in the list.',
  retryOf: 'retry of',
  taskNotFound: 'That task no longer exists.',
  notRetryable: 'Only a failed or cancelled task can be retried.',
  taskActionFailed: 'The action did not complete. The panel above says why.',
  recoveredTasks: 'Abandoned runs were closed. The office and the console show the result.',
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
  statusCancelled: 'cancelled',
  backToConsole: 'Back to the console',
  brandHome: 'Home',
  office: 'Office',
  console: 'Console',
  officePhase: 'Phase 2',
  officeTitle: 'The office',
  officeLede: 'Everyone at their desk. A person moves when one of their tasks is really running, and sits back down when it is done.',
  officeHint: 'Click a person, a name below, or MY in his office.',
  officeWalk: 'Or walk the floor: WASD or the arrow keys to move, drag to look around, Esc to go back to the fixed view.',
  officeIdle: 'idle',
  officeThinking: 'thinking',
  officeWorking: 'working',
  officeDone: 'done',
  officeFailed: 'stopped',
  officeWaiting: 'waiting for work',
  officeEmpty: 'No one is on the roster yet. Run scripts/world-migrate.ts to seed the eight.',
  officeLive: 'Live',
  officePaused: 'Paused',
  officeUpdated: 'Updated',
  officeReading: 'Reading the floor',
  officeStale: 'This may be out of date: the last read failed.',
  officeClose: 'Close',
  panelRole: 'Role',
  panelDepartment: 'Department',
  panelLanguage: 'Works in',
  panelSpent: 'Spent this month',
  panelBudget: 'Monthly budget',
  panelRecent: 'Recent tasks',
  panelNoTasks: 'No tasks yet.',
  ownerWord: 'Owner',
  ownerRole: 'Owner of NEXVORA',
  ownerNote: 'MY owns the company and has his own office on the floor. He is not on the employee roster: no department, no budget and no tasks of his own.',
  ownerWhere: 'Office',
  ownerOffice: 'His own, off the floor',
  ownerRoster: 'Roster',
  ownerRosterValue: 'Not an employee',
  ownerChip: 'MY · Owner',
  langEnglish: 'English',
  langArabic: 'Arabic',
  newBrief: 'New brief',
  recentRuns: 'Recent briefs',
  emptyRuns: 'No briefs yet. The first one is yours.',
  runGoal: 'Goal',
  runSteps: 'Steps',
  runReport: 'Report',
  runVerdict: 'Verdict',
  runCost: 'Run cost',
  runPlanFallback: 'The plan could not be read, so one step ran instead.',
  stepKind: 'Step',
  stepVerdict: 'Check',
  noVerdict: 'not checked',
  verdictPass: 'verified',
  verdictFail: 'failed',
  verdictUnverified: 'unverified',
  kindPlan: 'plan',
  kindWork: 'work',
  kindReview: 'review',
  kindRevision: 'revision',
  kindConsult: 'consultation',
  kindReport: 'report',
  legacyTasks: 'Single tasks',
  runEstimate: 'A run of {steps} steps: about {minutes} minutes and roughly ${usd}. The work stops at that ceiling and the report says what did not finish.',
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
  invalidTaskId: 'رابط المهمة غير صالح. اختر مهمة من القائمة.',
  invalidRunId: 'رابط الموجز غير صالح. اختر موجزًا من القائمة.',
  dbWriteFailed: 'لم تُنشأ المهمة. قاعدة البيانات رفضت الطلب، واللوحة فوق توضح السبب.',
  databaseTarget: 'قاعدة البيانات',
  errorCode: 'رمز الخطأ',
  failureLogHint: 'الخطأ الكامل موجود في سجل النشر تحت هذا الرمز.',
  dbBadUrlTitle: 'رابط الاتصال ليس عنوانًا تستطيع اللوحة قراءته.',
  dbBadUrlBody:
    'المتغير WORLD_DATABASE_URL مضبوط، لكنه ليس رابط Postgres يقبله البرنامج. انسخه مرة أخرى من Neon (Connect ثم الرابط الذي يبدأ بـ postgresql://) والصقه كاملًا بلا علامات اقتباس ولا مسافات، ثم أعد النشر.',
  dbUnreachableTitle: 'اللوحة لا تصل إلى قاعدة البيانات.',
  dbUnreachableBody:
    'العنوان مضبوط لكن لا شيء ردّ عليه. قد تكون قاعدة البيانات متوقفة مؤقتًا، أو العنوان خطأ، أو الشبكة ترفض الاتصال. لم يضع شيء: لم تُكتب مهمة ولم يُصرف مال.',
  dbAuthTitle: 'قاعدة البيانات رفضت بيانات الدخول.',
  dbAuthBody:
    'الخادم ردّ ورفض المستخدم أو كلمة المرور الموجودة في رابط الاتصال. انسخ الرابط من Neon مرة أخرى وأعد النشر.',
  dbMissingDatabaseTitle: 'قاعدة البيانات المذكورة في الرابط غير موجودة.',
  dbMissingDatabaseBody:
    'الخادم ردّ لكن ليس فيه قاعدة بهذا الاسم. تحقق من مشروع Neon والفرع الذي جاء منه الرابط.',
  dbMissingTablesTitle: 'قاعدة البيانات موجودة لكن جداول العالم ليست فيها.',
  dbMissingTablesBody:
    'الاتصال يعمل، إذًا هذه قاعدة بيانات أخرى غير التي شُغّلت عليها الترحيلات. إما أن توجّه WORLD_DATABASE_URL إلى القاعدة الصحيحة، أو تشغّل scripts/world-migrate.ts على هذه.',
  dbOutdatedSchemaTitle: 'قاعدة البيانات أقدم من الكود.',
  dbOutdatedSchemaBody:
    'الجداول موجودة لكن عمودًا تقرأه اللوحة ناقص. شغّل scripts/world-migrate.ts على قاعدة البيانات هذه ثم أعد التحميل.',
  dbInvalidIdTitle: 'معرّف المهمة في الرابط غير صالح.',
  dbInvalidIdBody:
    'اللوحة تقرأ معرّفات المهام بالصيغة المعتادة فقط. افتح اللوحة واختر مهمة من القائمة.',
  dbUnknownTitle: 'اللوحة لم تستطع قراءة قاعدة بياناتها.',
  dbUnknownBody:
    'قاعدة البيانات ردّت بخطأ لا تعرفه اللوحة. الرمز والرسالة الكاملة في سجل النشر.',
  runFailed: 'لم تكتمل هذه المهمة. السبب أدناه.',
  cancelTask: 'إلغاء المهمة',
  retryTask: 'إعادة المحاولة',
  cancelNote: 'الإلغاء يوقف السجل. قد يكتمل نداء نموذج بدأ بالفعل ويُحتسب.',
  retryNote: 'إعادة المحاولة تنشئ مهمة جديدة بنفس الموجز، وتبقى القديمة في القائمة.',
  retryOf: 'إعادة للمهمة',
  taskNotFound: 'هذه المهمة لم تعد موجودة.',
  notRetryable: 'لا يمكن إعادة المحاولة إلا لمهمة فشلت أو أُلغيت.',
  taskActionFailed: 'لم يكتمل الإجراء. اللوحة فوق توضح السبب.',
  recoveredTasks: 'أُغلقت التشغيلات المتروكة. المكتب واللوحة يعرضان النتيجة.',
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
  statusCancelled: 'أُلغيت',
  backToConsole: 'عودة إلى اللوحة',
  brandHome: 'الرئيسية',
  office: 'المكتب',
  console: 'اللوحة',
  officePhase: 'المرحلة الثانية',
  officeTitle: 'المكتب',
  officeLede: 'الكل على مكاتبهم. الشخص يتحرك لما تكون له مهمة شغالة فعلًا، ويقعد تاني لما تخلص.',
  officeHint: 'اضغط على أي شخص، أو على اسم تحت، أو على MY في مكتبه.',
  officeWalk: 'أو امشِ في المكتب: WASD أو الأسهم للحركة، واسحب بالماوس لتدوير النظر، و Esc للرجوع للمنظر الثابت.',
  officeIdle: 'فاضي',
  officeThinking: 'بيفكر',
  officeWorking: 'بيشتغل',
  officeDone: 'خلص',
  officeFailed: 'اتوقفت',
  officeWaiting: 'مستني شغل',
  officeEmpty: 'لا يوجد أحد في الفريق بعد. شغّل scripts/world-migrate.ts لتهيئة الثمانية.',
  officeLive: 'مباشر',
  officePaused: 'متوقف',
  officeUpdated: 'آخر تحديث',
  officeReading: 'بيقرأ المكتب',
  officeStale: 'قد تكون هذه المعلومات قديمة: آخر قراءة فشلت.',
  officeClose: 'إغلاق',
  panelRole: 'الدور',
  panelDepartment: 'القسم',
  panelLanguage: 'يعمل بـ',
  panelSpent: 'المصروف هذا الشهر',
  panelBudget: 'الميزانية الشهرية',
  panelRecent: 'أحدث المهام',
  panelNoTasks: 'لا مهام بعد.',
  ownerWord: 'المالك',
  ownerRole: 'مالك نيكسفورا',
  ownerNote: 'MY هو مالك الشركة، وله مكتبه الخاص على نفس الدور. مش من ضمن فريق الموظفين: مفيش قسم ولا ميزانية ولا مهام باسمه.',
  ownerWhere: 'المكتب',
  ownerOffice: 'مكتبه الخاص، على نفس الدور',
  ownerRoster: 'الفريق',
  ownerRosterValue: 'مش موظف',
  ownerChip: 'MY · المالك',
  langEnglish: 'الإنجليزية',
  langArabic: 'العربية',
  newBrief: 'موجز جديد',
  recentRuns: 'أحدث الموجزات',
  emptyRuns: 'لا موجزات بعد. أول واحد لك.',
  runGoal: 'الهدف',
  runSteps: 'الخطوات',
  runReport: 'التقرير',
  runVerdict: 'الحكم',
  runCost: 'تكلفة التشغيل',
  runPlanFallback: 'لم تُقرأ الخطة، فنُفّذت خطوة واحدة بديلة.',
  stepKind: 'النوع',
  stepVerdict: 'المراجعة',
  noVerdict: 'لم تُراجَع',
  verdictPass: 'مُتحقَّق منه',
  verdictFail: 'فشل',
  verdictUnverified: 'غير مُتحقَّق منه',
  kindPlan: 'خطة',
  kindWork: 'تنفيذ',
  kindReview: 'مراجعة',
  kindRevision: 'إعادة',
  kindConsult: 'استشارة',
  kindReport: 'تقرير',
  legacyTasks: 'مهام مفردة',
  runEstimate: 'تشغيل من {steps} خطوات: نحو {minutes} دقيقة وتكلفة تقديرية ${usd}. العمل يتوقف عند هذا الحد، والتقرير يقول ما لم يكتمل.',
};

export const DICTIONARY: Record<WorldLang, Record<WorldKey, string>> = { en, ar };

export function t(lang: WorldLang, key: WorldKey): string {
  return DICTIONARY[lang][key] ?? DICTIONARY.en[key];
}

/** The label for a task status in the chosen language. */
export function statusLabel(lang: WorldLang, status: TaskStatus): string {
  const key = {
    queued: 'statusQueued',
    running: 'statusRunning',
    succeeded: 'statusSucceeded',
    failed: 'statusFailed',
    cancelled: 'statusCancelled',
  } as const;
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

/** The label for a review verdict, or for what a run came to. */
export function verdictLabel(lang: WorldLang, verdict: 'pass' | 'fail' | 'unverified' | null): string {
  const key = { pass: 'verdictPass', fail: 'verdictFail', unverified: 'verdictUnverified' } as const;
  return verdict ? t(lang, key[verdict]) : t(lang, 'noVerdict');
}

/** The label for what part of the work a task is. */
export function kindLabel(lang: WorldLang, kind: 'work' | 'plan' | 'review' | 'revision' | 'consult' | 'report'): string {
  const key = {
    work: 'kindWork',
    plan: 'kindPlan',
    review: 'kindReview',
    revision: 'kindRevision',
    consult: 'kindConsult',
    report: 'kindReport',
  } as const;
  return t(lang, key[kind]);
}
