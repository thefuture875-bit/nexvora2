export type Lang = 'ar' | 'en';
export const LANG_COOKIE = 'salon_lang';
export const TIME_ZONE = 'Africa/Cairo';

const AR: Record<string, string> = {
  brand: 'صالون',
  product: 'نظام إدارة الصالون',
  signIn: 'تسجيل الدخول',
  signOut: 'خروج',
  username: 'اسم المستخدم',
  password: 'كلمة المرور',
  loginTitle: 'ادخل إلى نظام الصالون',
  loginLede: 'حسابك يحدد صالونك وصلاحياتك.',
  loginInvalid: 'بيانات الدخول غير صحيحة.',
  loginSuspended: 'هذا الحساب موقوف. راجع صاحب الصالون.',
  loginRequired: 'أدخل اسم المستخدم وكلمة المرور.',
  loginUnconfigured: 'النظام غير مهيأ بعد (مفتاح الجلسة غير مضبوط).',
  dashboard: 'الرئيسية',
  pos: 'الكاشير',
  bookings: 'الحجوزات',
  clients: 'العملاء',
  staff: 'الموظفون',
  inventory: 'المخزون',
  reports: 'التقارير',
  settings: 'الإعدادات',
  shift: 'الدرج',
  salons: 'الصالونات',
  waiting: 'في الانتظار',
  todaySales: 'مبيعات اليوم',
  todayBookings: 'حجوزات اليوم',
  todayClients: 'عملاء اليوم',
  openDrawer: 'الدرج مفتوح',
  drawerClosed: 'الدرج مغلق',
  upcoming: 'المواعيد القادمة',
  noUpcoming: 'لا مواعيد قادمة اليوم.',
  refresh: 'تحديث',
  goBookings: 'إلى الحجوزات',
  goPos: 'إلى الكاشير',
  serverError: 'تعذر الاتصال بالخادم.',
  // POS
  newInvoice: 'فاتورة جديدة',
  pickClient: 'اختر العميل',
  walkIn: 'زبون بدون حجز',
  searchClient: 'ابحث بالاسم أو الهاتف',
  services: 'الخدمات',
  products: 'المنتجات',
  cart: 'الفاتورة',
  emptyCart: 'الفاتورة فارغة. اختر خدمة أو منتجًا.',
  subtotal: 'الإجمالي',
  discount: 'الخصم',
  discountPercent: 'خصم %',
  discountAmount: 'خصم مبلغ',
  tax: 'الضريبة',
  total: 'المجموع',
  pay: 'تحصيل',
  print: 'طباعة الإيصال',
  receipt: 'إيصال',
  paymentMethod: 'طريقة الدفع',
  cash: 'نقدي',
  card: 'بطاقة',
  wallet: 'محفظة إلكترونية',
  managerApproval: 'اعتماد المدير',
  managerApprovalHint: 'الخصم يتجاوز الحد المسموح. أدخل كلمة مرور المدير.',
  discountLimit: 'حد الخصم المسموح',
  discountOverLimit: 'تجاوز الحد الأقصى للخصم المسموح.',
  approvalWrong: 'كلمة المرور غير صحيحة أو ليست لمدير.',
  drawerNotOpen: 'الدرج غير مفتوح. افتح الوردية قبل التحصيل.',
  invoiceEmpty: 'الفاتورة فارغة.',
  saleDone: 'تم التحصيل',
  invoiceNumber: 'رقم الفاتورة',
  item: 'البند',
  qty: 'الكمية',
  price: 'السعر',
  lineTotal: 'الإجمالي',
  barber: 'الحلاق',
  servedBy: 'الحلاق',
  refund: 'استرجاع',
  refundReason: 'سبب الاسترجاع',
  refundMethod: 'طريقة الاسترجاع',
  refundDone: 'تم تسجيل الاسترجاع',
  refundPending: 'الاسترجاع مسجل كمعلق حتى تأكيد جهاز الدفع.',
  invoices: 'الفواتير',
  searchInvoice: 'رقم الفاتورة',
  noInvoices: 'لا فواتير.',
  offline: 'غير متصل',
  offlineQueued: 'محفوظة على الجهاز — ستُزامن عند عودة الاتصال',
  offlineCardBlocked: 'الدفع بالبطاقة يحتاج اتصالًا. استخدم النقدي أو انتظر.',
  synced: 'تمت المزامنة',
  pendingSync: 'عمليات بانتظار المزامنة',
  // Bookings
  dayView: 'عرض اليوم',
  newBooking: 'حجز جديد',
  checkIn: 'تسجيل حضور',
  noShow: 'لم يحضر',
  cancel: 'إلغاء',
  cancelAfterStart: 'إلغاء بعد البدء',
  cancelReason: 'سبب الإلغاء',
  status: 'الحالة',
  time: 'الوقت',
  client: 'العميل',
  service: 'الخدمة',
  phone: 'الهاتف',
  date: 'التاريخ',
  save: 'حفظ',
  back: 'رجوع',
  slotTaken: 'هذا الموعد محجوز مسبقًا.',
  phoneInvalid: 'رقم الهاتف غير صحيح.',
  required: 'هذا الحقل مطلوب.',
  noBookings: 'لا حجوزات في هذا اليوم.',
  allBarbers: 'كل الحلاقين',
  walkInCreated: 'تم إنشاء تذكرة الحضور المباشر.',
  // statuses
  st_confirmed: 'مؤكد',
  st_checked_in: 'حضر',
  st_in_service: 'جارٍ',
  st_done: 'منتهٍ',
  st_no_show: 'لم يحضر',
  st_canceled: 'ملغي',
  st_canceled_after_start: 'ملغي بعد البدء',
  st_walk_in: 'حضور مباشر',
  // Clients
  addClient: 'إضافة عميل',
  editClient: 'تعديل عميل',
  birthDate: 'تاريخ الميلاد',
  notes: 'ملاحظات وتفضيلات',
  visitHistory: 'سجل الزيارات',
  lookFile: 'ملف القصة والصور',
  lookTitle: 'القصة',
  photoUrl: 'رابط الصورة',
  noLooks: 'لا صور أو قصات محفوظة بعد.',
  noVisits: 'لا زيارات بعد.',
  phoneTaken: 'رقم الهاتف مسجل مسبقًا لهذا العميل.',
  noClients: 'لا عملاء.',
  visits: 'زيارة',
  lastVisit: 'آخر زيارة',
  totalSpent: 'إجمالي الصرف',
  // Staff
  addStaff: 'إضافة موظف',
  workingDays: 'أيام العمل',
  hours: 'ساعات العمل',
  from: 'من',
  to: 'إلى',
  staffServices: 'الخدمات التي يؤديها',
  leave: 'إجازة',
  leaveFrom: 'من تاريخ',
  leaveTo: 'إلى تاريخ',
  leaveReason: 'سبب الغياب',
  addLeave: 'تسجيل إجازة',
  deleteStaff: 'حذف',
  staffDeleteBlocked: 'لا يمكن حذف موظف لديه مواعيد مستقبلية مؤكدة.',
  staffNoService: 'يجب اختيار خدمة واحدة على الأقل لكل حلاق.',
  staffBadHours: 'ساعات العمل غير صالحة (وقت النهاية يجب أن يكون بعد وقت البداية).',
  active: 'نشط',
  inactive: 'موقوف',
  sun: 'الأحد', mon: 'الاثنين', tue: 'الثلاثاء', wed: 'الأربعاء', thu: 'الخميس', fri: 'الجمعة', sat: 'السبت',
  // Inventory
  addProduct: 'إضافة منتج',
  currentQty: 'الكمية الحالية',
  lowThreshold: 'حد التنبيه',
  salePrice: 'سعر البيع',
  cost: 'التكلفة',
  adjustQty: 'تعديل الكمية',
  qtyNegative: 'الكمية لا يمكن أن تكون سالبة.',
  lowStock: 'قارب على النفاد',
  inStock: 'متوفر',
  outOfStock: 'نفد',
  supply: 'توريد',
  adjust: 'تسوية',
  // Reports
  period: 'الفترة',
  totalSales: 'إجمالي المبيعات',
  totalRefunds: 'إجمالي المرتجعات',
  netSales: 'الصافي',
  servicesDone: 'خدمات مؤداة',
  invoiceCount: 'عدد الفواتير',
  byBarber: 'حسب الحلاق',
  byService: 'حسب الخدمة',
  byPayment: 'حسب طريقة الدفع',
  byRevenue: 'الإيراد حسب النوع',
  rev_treatment: 'علاجات',
  rev_cafe: 'كافيه',
  rev_retail: 'منتجات',
  minutes: 'دقيقة',
  generate: 'إنشاء التقرير',
  exportCsv: 'تصدير CSV',
  badRange: 'تاريخ البداية يجب ألا يكون بعد تاريخ النهاية.',
  noReportData: 'لا توجد بيانات مطابقة للفلاتر المحددة لإنشاء التقرير.',
  all: 'الكل',
  // Settings
  salonName: 'اسم الصالون',
  address: 'العنوان',
  branchCode: 'كود الفرع',
  branchName: 'اسم الفرع',
  openTime: 'وقت الفتح',
  closeTime: 'وقت الغلق',
  taxEnabled: 'تفعيل الضريبة',
  taxRate: 'نسبة الضريبة',
  printerName: 'اسم الطابعة',
  paperSize: 'حجم الورق',
  discountLimitSetting: 'حد الخصم المسموح (%)',
  taxRateInvalid: 'نسبة الضريبة يجب أن تكون رقماً موجباً.',
  branchRequired: 'حقل الفرع الرئيسي إجباري ولا يمكن تركه فارغاً.',
  saved: 'تم الحفظ',
  subscription: 'الاشتراك',
  subscriptionState: 'حالة الاشتراك',
  subscriptionPrice: 'قيمة الاشتراك الشهري',
  renewsOn: 'يتجدد في',
  sub_trial: 'تجريبي',
  sub_active: 'مدفوع',
  sub_grace: 'مهلة',
  sub_suspended: 'موقوف',
  addSalon: 'إضافة صالون',
  createSalon: 'إنشاء صالون',
  ownerAccount: 'حساب صاحب الصالون',
  salonCreated: 'تم إنشاء الصالون مع خدماته وموظفيه.',
  slugTaken: 'هذا المعرف مستخدم.',
  usernameTaken: 'اسم المستخدم محجوز. اختر غيره.',
  createFailed: 'تعذر إنشاء الصالون. راجع البيانات وحاول مرة أخرى.',
  tenantCount: 'عملاء',
  // Shift
  openShift: 'فتح الوردية',
  closeShift: 'إغلاق الوردية',
  openingFloat: 'النقدية الافتتاحية',
  countedCash: 'النقدية الفعلية بالدرج',
  expectedCash: 'المتوقع',
  difference: 'الفرق',
  shiftNote: 'ملاحظة تفسير الفرق',
  shiftMismatch: 'يوجد عدم مطابقة بين النقدية الفعلية والمسجلة بقيمة',
  shiftNoteRequired: 'اكتب ملاحظة تفسر الفرق قبل إغلاق الوردية.',
  shiftClosed: 'تم إغلاق الوردية',
  shiftClosedMismatch: 'مغلق مع اختلاف',
  noOpenShift: 'لا وردية مفتوحة.',
  shiftOpenNow: 'الوردية مفتوحة',
  // common
  actions: 'إجراءات',
  add: 'إضافة',
  edit: 'تعديل',
  search: 'بحث',
  none: 'لا يوجد',
  language: 'English',
  role: 'الدور',
  role_platform: 'المالك (NEXVORA)',
  role_owner: 'المالك',
  role_chairman: 'رئيس مجلس الإدارة',
  role_partner: 'شريك مالي',
  role_manager: 'المدير',
  role_barber: 'الحلاق',
  role_reception: 'الاستقبال',
  noPermission: 'لا تملك صلاحية لهذا الإجراء.',
  barberOwnOnly: 'الحلاق يرى جدوله فقط.',
  today: 'اليوم',
  resources: 'الغرف والمرافق',
  packages: 'الباقات',
  messages: 'تأكيدات الحجز',
  package: 'باقة',
  resourceBusy: 'لا يوجد مورد متاح في هذا الوقت. جرّب وقتًا آخر.',
  utilisation: 'إشغال الموارد',
  cafe: 'الكافيه',
  kind_therapist: 'الحلاقون والأخصائيون',
  kind_chair: 'الكراسي',
  kind_room: 'غرف العلاج',
  kind_sauna: 'الساونا',
  kind_jacuzzi: 'الجاكوزي',
  kind_vip: 'غرف VIP',
  kind_station: 'الكافيه',
  bookedMinutes: 'دقائق محجوزة',
  addResource: 'إضافة مورد',
};

const EN: Record<string, string> = {
  brand: 'Salon', product: 'Salon management', signIn: 'Sign in', signOut: 'Sign out',
  username: 'Username', password: 'Password', loginTitle: 'Sign in to the salon system',
  loginLede: 'Your account sets your salon and your permissions.',
  loginInvalid: 'Wrong username or password.', loginSuspended: 'This account is suspended.',
  loginRequired: 'Enter a username and password.', loginUnconfigured: 'Not configured: the session key is missing.',
  dashboard: 'Home', pos: 'Till', bookings: 'Bookings', clients: 'Clients', staff: 'Staff',
  inventory: 'Inventory', reports: 'Reports', settings: 'Settings', shift: 'Drawer', salons: 'Salons',
  waiting: 'waiting',
  todaySales: "Today's sales", todayBookings: "Today's bookings", todayClients: "Today's clients",
  openDrawer: 'Drawer open', drawerClosed: 'Drawer closed', upcoming: 'Upcoming', noUpcoming: 'No more appointments today.',
  refresh: 'Refresh', goBookings: 'To bookings', goPos: 'To till', serverError: 'Cannot reach the server.',
  newInvoice: 'New invoice', pickClient: 'Pick a client', walkIn: 'Walk-in', searchClient: 'Search name or phone',
  services: 'Services', products: 'Products', cart: 'Invoice', emptyCart: 'The invoice is empty. Pick a service or product.',
  subtotal: 'Subtotal', discount: 'Discount', discountPercent: 'Discount %', discountAmount: 'Discount amount',
  tax: 'Tax', total: 'Total', pay: 'Charge', print: 'Print receipt', receipt: 'Receipt',
  paymentMethod: 'Payment', cash: 'Cash', card: 'Card', wallet: 'Wallet',
  managerApproval: 'Manager approval', managerApprovalHint: 'The discount is over the limit. Enter a manager password.',
  discountLimit: 'Discount limit', discountOverLimit: 'Over the discount limit for your role.',
  approvalWrong: 'That password is wrong or is not a manager.', drawerNotOpen: 'The drawer is closed. Open the shift first.',
  invoiceEmpty: 'The invoice is empty.', saleDone: 'Charged', invoiceNumber: 'Invoice', item: 'Item', qty: 'Qty',
  price: 'Price', lineTotal: 'Total', barber: 'Barber', servedBy: 'Barber', refund: 'Refund', refundReason: 'Refund reason',
  refundMethod: 'Refund method', refundDone: 'Refund recorded', refundPending: 'Refund held pending card-terminal confirmation.',
  invoices: 'Invoices', searchInvoice: 'Invoice number', noInvoices: 'No invoices.',
  offline: 'Offline', offlineQueued: 'Saved on this device, will sync when the connection returns',
  offlineCardBlocked: 'Card payment needs a connection. Take cash or wait.', synced: 'Synced',
  pendingSync: 'sales waiting to sync', dayView: 'Day view', newBooking: 'New booking', checkIn: 'Check in',
  noShow: 'No-show', cancel: 'Cancel', cancelAfterStart: 'Cancel after start', cancelReason: 'Reason', status: 'Status',
  time: 'Time', client: 'Client', service: 'Service', phone: 'Phone', date: 'Date', save: 'Save', back: 'Back',
  slotTaken: 'That slot is already booked.', phoneInvalid: 'That phone number is not valid.', required: 'This field is required.',
  noBookings: 'No bookings this day.', allBarbers: 'All barbers', walkInCreated: 'Walk-in ticket created.',
  st_confirmed: 'Confirmed', st_checked_in: 'Checked in', st_in_service: 'In service', st_done: 'Done',
  st_no_show: 'No-show', st_canceled: 'Canceled', st_canceled_after_start: 'Canceled after start', st_walk_in: 'Walk-in',
  addClient: 'Add client', editClient: 'Edit client', birthDate: 'Birth date', notes: 'Notes and preferences',
  visitHistory: 'Visit history',
  lookFile: 'Look file',
  lookTitle: 'Look',
  photoUrl: 'Photo URL',
  noLooks: 'No looks saved yet.', noVisits: 'No visits yet.', phoneTaken: 'That phone is already on file for this client.',
  noClients: 'No clients.', visits: 'visits', lastVisit: 'Last visit', totalSpent: 'Total spent',
  addStaff: 'Add staff', workingDays: 'Working days', hours: 'Hours', from: 'From', to: 'To', staffServices: 'Services',
  leave: 'Leave', leaveFrom: 'From', leaveTo: 'To', leaveReason: 'Reason', addLeave: 'Record leave', deleteStaff: 'Delete',
  staffDeleteBlocked: 'This person has confirmed bookings ahead and cannot be deleted.',
  staffNoService: 'Each barber needs at least one service.', staffBadHours: 'Invalid hours: the end must be after the start.',
  active: 'Active', inactive: 'Inactive',
  sun: 'Sunday', mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday',
  addProduct: 'Add product', currentQty: 'Qty', lowThreshold: 'Low at', salePrice: 'Price', cost: 'Cost',
  adjustQty: 'Adjust qty', qtyNegative: 'Quantity cannot be negative.', lowStock: 'Low', inStock: 'In stock',
  outOfStock: 'Out', supply: 'Supply', adjust: 'Adjust', period: 'Period', totalSales: 'Sales', totalRefunds: 'Refunds',
  netSales: 'Net', servicesDone: 'Services done', invoiceCount: 'Invoices', byBarber: 'By barber', byService: 'By service',
  byPayment: 'By payment',
  byRevenue: 'Revenue by type',
  rev_treatment: 'Treatments',
  rev_cafe: 'Cafe',
  rev_retail: 'Retail',
  minutes: 'minutes', generate: 'Run report', exportCsv: 'Export CSV', badRange: 'The start date cannot be after the end date.',
  noReportData: 'No data matches those filters.', all: 'All', salonName: 'Salon name', address: 'Address',
  branchCode: 'Branch code', branchName: 'Branch name', openTime: 'Opens', closeTime: 'Closes', taxEnabled: 'Tax on invoices',
  taxRate: 'Tax rate', printerName: 'Printer', paperSize: 'Paper size', discountLimitSetting: 'Discount limit (%)',
  taxRateInvalid: 'The tax rate must be a positive number.', branchRequired: 'The branch is required.', saved: 'Saved',
  subscription: 'Subscription', subscriptionState: 'State', subscriptionPrice: 'Monthly price', renewsOn: 'Renews on',
  sub_trial: 'Trial', sub_active: 'Paying', sub_grace: 'Grace', sub_suspended: 'Suspended', addSalon: 'Add salon',
  createSalon: 'Create salon', ownerAccount: 'Salon owner account', salonCreated: 'Salon created with its services and staff.',
  slugTaken: 'That slug is taken.',
  usernameTaken: 'That username is taken.',
  createFailed: 'The salon could not be created. Check the details and try again.', tenantCount: 'clients', openShift: 'Open shift', closeShift: 'Close shift',
  openingFloat: 'Opening cash', countedCash: 'Counted cash', expectedCash: 'Expected', difference: 'Difference',
  shiftNote: 'Note explaining the difference', shiftMismatch: 'The counted cash does not match the recorded cash by',
  shiftNoteRequired: 'Write a note explaining the difference before closing.', shiftClosed: 'Shift closed',
  shiftClosedMismatch: 'Closed with a difference', noOpenShift: 'No shift is open.', shiftOpenNow: 'Shift is open',
  actions: 'Actions', add: 'Add', edit: 'Edit', search: 'Search', none: 'None', language: 'العربية',
  role: 'Role', role_platform: 'Platform owner', role_owner: 'Owner', role_manager: 'Manager', role_barber: 'Barber',
  role_reception: 'Reception', noPermission: 'You do not have permission for that.', barberOwnOnly: 'A barber sees only their own schedule.',
  today: 'Today',
  resources: 'Rooms & facilities',
  packages: 'Packages',
  messages: 'Booking confirmations',
  package: 'Package',
  resourceBusy: 'Nothing is free at that time. Try another slot.',
  utilisation: 'Resource utilisation',
  cafe: 'Cafe',
  kind_therapist: 'Barbers & therapists',
  kind_chair: 'Chairs',
  kind_room: 'Treatment rooms',
  kind_sauna: 'Sauna',
  kind_jacuzzi: 'Jacuzzi',
  kind_vip: 'VIP rooms',
  kind_station: 'Cafe',
  bookedMinutes: 'Booked minutes',
  addResource: 'Add resource',
};

export function t(lang: Lang, key: string): string {
  const table = lang === 'ar' ? AR : EN;
  return table[key] ?? AR[key] ?? key;
}

export function otherLang(lang: Lang): Lang {
  return lang === 'ar' ? 'en' : 'ar';
}

export function parseLang(value: string | undefined | null): Lang {
  return value === 'en' ? 'en' : 'ar';
}

/**
 * Money and counts always render in Latin digits inside an isolated LTR run, so
 * a receipt or a total is never mirrored or re-shaped by the RTL layout.
 */
export function formatMoney(value: number | string, lang: Lang, currency = 'EGP'): string {
  const amount = typeof value === 'string' ? Number(value) : value;
  const safe = Number.isFinite(amount) ? amount : 0;
  const formatted = new Intl.NumberFormat('en-EG', { minimumFractionDigits: safe % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 }).format(safe);
  return lang === 'ar' ? `${formatted} ج.م` : `${formatted} ${currency}`;
}

export function formatNumber(value: number | string, lang: Lang): string {
  const amount = typeof value === 'string' ? Number(value) : value;
  return new Intl.NumberFormat('en-EG', { maximumFractionDigits: 2 }).format(Number.isFinite(amount) ? amount : 0);
}

export function formatDate(value: Date | string, lang: Lang): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', {
    timeZone: TIME_ZONE,
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

export function formatTime(value: Date | string, lang: Lang): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', {
    timeZone: TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

export function formatDayShort(value: Date | string, lang: Lang): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', {
    timeZone: TIME_ZONE,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(date);
}

/** Cairo-local calendar day as YYYY-MM-DD, so "today" means the salon's today, not UTC's. */
export function cairoDay(value: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(value);
}

/** Cairo's offset for a given day, so the range is right in summer time too. */
function cairoOffset(day: string): string {
  const probe = new Date(`${day}T12:00:00Z`);
  const named = new Intl.DateTimeFormat('en-US', { timeZone: TIME_ZONE, timeZoneName: 'longOffset' }).formatToParts(probe).find((part) => part.type === 'timeZoneName');
  const match = /GMT([+-]\d{2}:\d{2})/.exec(named?.value ?? '');
  return match ? match[1] : '+02:00';
}

/** Start and end of a Cairo calendar day as instants. */
export function dayRange(day: string): { start: string; end: string } {
  const start = new Date(`${day}T00:00:00${cairoOffset(day)}`);
  const end = new Date(start.getTime() + 24 * 3600 * 1000);
  return { start: start.toISOString(), end: end.toISOString() };
}

export function minutesToTime(minutes: number): string {
  const h = Math.floor(minutes / 60) % 24;
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}
