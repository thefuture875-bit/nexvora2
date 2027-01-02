export type Locale = 'en' | 'ar';
export const locales: Locale[] = ['en', 'ar'];
export const pageKeys = ['about', 'services', 'portfolio', 'contact'] as const;
export type PageKey = typeof pageKeys[number];

const en = {
  nav: { home: 'Home', about: 'About', services: 'Services', portfolio: 'Portfolio', contact: 'Contact', contactCta: 'Contact us' },
  home: {
    eyebrow: 'ENGINEERING · SOFTWARE · INTELLIGENT TECHNOLOGIES',
    title: 'Engineering Tomorrow. Building Possibilities.',
    intro: 'NEXVORA combines engineering, software, and intelligent technologies to create innovative solutions for modern businesses.',
    start: 'Start Your Project', explore: 'Explore Our Services', quote: 'Request a quote',
    aboutTitle: 'Where Engineering Meets Innovation', aboutText: 'NEXVORA is a multidisciplinary engineering and technology company. We start from the practical need, then shape a thoughtful solution around it.',
    servicesTitle: 'What We Do', whyTitle: 'Why NEXVORA', why: ['Integrated expertise', 'Innovation-driven approach', 'Quality-focused delivery', 'Practical solutions', 'Client-centered process'],
    workTitle: 'Selected Concepts', workTitleMixed: 'Selected Work', processTitle: 'How We Work', ctaTitle: 'Have an idea? Let’s build it.', ctaText: 'Tell us what you are working on. We will help define a practical next step.'
  },
  about: { title: 'About NEXVORA', intro: 'A multidisciplinary company combining engineering design, software, AI, automation and digital innovation. We start from the practical need, then choose the disciplines and technology that fit it.', visionTitle: 'Vision', vision: 'To become a trusted innovation partner delivering intelligent engineering and technology solutions.', missionTitle: 'Mission', mission: 'To transform ideas into practical, reliable, and high-quality solutions through engineering, software, and emerging technologies.', valuesTitle: 'Core Values', values: ['Innovation', 'Integrity', 'Excellence', 'Precision', 'Collaboration', 'Continuous learning'] },
  services: { title: 'Services', intro: 'A connected set of capabilities to help turn ideas and business needs into useful digital and technical solutions.', noteTitle: 'Important service boundary', note: 'Engineering support presented here may include conceptual design and documentation. Regulated engineering work, approvals, and licensed sign-off require appropriately qualified professionals and any applicable authorizations.' },
  portfolio: { title: 'Portfolio', intro: 'A selection of demonstration concepts showing the kinds of problems NEXVORA is being built to solve.', label: 'Concept Project — Demonstration Work', view: 'View concept', challenge: 'Challenge', solution: 'Proposed solution', tools: 'Proposed tools', labelDelivered: 'Delivered Work', introDelivered: 'Work we have delivered and that runs today, next to the concepts that show how we think.', viewWork: 'View the work', visit: 'Visit the live site' },
  contact: { title: 'Let’s Discuss Your Next Project.', intro: 'Share a little about your goals and we will have a clearer starting point for the conversation.', name: 'Full name', company: 'Company (optional)', email: 'Email address', phone: 'Phone (optional)', service: 'Service required', choose: 'Choose a service', budget: 'Estimated budget (optional)', details: 'Project details', send: 'Send inquiry', sending: 'Sending…', success: 'Your inquiry has been sent. Thank you for contacting NEXVORA.', failure: 'We could not send your inquiry. Please try again later or contact us by email.', config: 'The contact form is not connected yet. Please configure the SMTP settings in the deployment environment before launch.', privacy: 'Your details will only be used to respond to this inquiry.', honeypot: 'Leave this field empty' },
  servicesList: [
    { icon: 'engineering', title: 'Engineering Design', short: 'CAD drafting, 2D technical drawings, and 3D modeling.', items: ['CAD drafting', '2D technical drawings', '3D modeling', 'Product concept development', 'Technical documentation'] },
    { icon: 'software', title: 'Software Development', short: 'Business websites, web applications, and custom software.', items: ['Business websites', 'Web applications', 'Custom software', 'Business dashboards', 'Digital platforms'] },
    { icon: 'ai', title: 'AI & Automation', short: 'AI-enabled workflows, process automation, and intelligent assistants.', items: ['AI workflows', 'Process automation', 'Intelligent assistants', 'Data processing', 'Productivity solutions'] },
    { icon: 'design', title: 'Digital Solutions & Design', short: 'Clear, useful digital interfaces and brand assets.', items: ['UI/UX design', 'Website interfaces', 'Digital brand assets', 'Visual presentations'] },
    { icon: '3d', title: '3D Modeling & Visualization', short: 'Product models, concept visualization, and technical presentations.', items: ['3D product models', 'Concept visualization', 'Technical presentations', 'Rendered product scenes'] },
    { icon: 'consulting', title: 'Technical Consulting', short: 'Early project assessment, technology selection, and workflow improvement.', items: ['Initial project assessment', 'Technology selection', 'Workflow improvement', 'Technical feasibility discussions'] }
  ],
  projects: [
    { slug: 'orbita', name: 'ORBITA', category: 'Software', title: 'Business website concept', challenge: 'Explain a complex offer quickly.', solution: 'A clear bilingual page structure.', tools: 'Next.js, TypeScript', description: 'A demonstration concept for a bilingual business website with a focused information architecture.' },
    { slug: 'moduform', name: 'MODUFORM', category: 'Engineering / 3D', title: 'Modular product design concept', challenge: 'One product, many configurations.', solution: 'Shared parts with interchangeable modules.', tools: 'CAD, 3D', description: 'A conceptual modular product system exploring configurable components and reusable parts.' },
    { slug: 'nexflow', name: 'NEXFLOW', category: 'AI & Automation', title: 'Business automation concept', challenge: 'Repetitive manual data entry.', solution: 'Automated intake with human review.', tools: 'APIs, AI', description: 'A proposed workflow for structured intake, automated processing, and human review.' }
  ],
  team: { title: 'The team', intro: 'NEXVORA runs with a team of AI employees, one per specialism: strategy, technology, marketing, finance, operations, design, risk and law. Each one owns their part of the work.' },
  divisions: [
    { key: 'engineering', title: 'Engineering & Design', intro: 'From a requirement to something buildable: technical drawings, 3D models, and the documentation that travels with them.', icons: ['engineering', '3d'] },
    { key: 'software', title: 'Software & Intelligence', intro: 'The systems a business day runs on: web platforms, custom software, automation, and the interfaces people actually use.', icons: ['software', 'ai', 'design', 'consulting'] }
  ],
  // The one place business contact details go. Fill these in and they appear on the
  // contact page; empty means nothing is shown. No phone number, WhatsApp number or
  // address is invented anywhere on this site.
  business: { phone: '', whatsapp: '', address: '' },
  process: [{title:'Discover',text:'Understand your needs'},{title:'Define',text:'Set scope and requirements'},{title:'Design',text:'Develop the solution'},{title:'Develop',text:'Build and implement'},{title:'Deliver',text:'Test, review and hand over'}],
  footer: 'Design. Develop. Innovate.', rights: 'All rights reserved.'
};
const ar: typeof en = {
  nav: { home: 'الرئيسية', about: 'من نحن', services: 'الخدمات', portfolio: 'الأعمال', contact: 'تواصل معنا', contactCta: 'تواصل معنا' },
  home: {
    eyebrow: 'الهندسة · البرمجيات · التقنيات الذكية', title: 'نهندس المستقبل ونحوّل الأفكار إلى واقع.',
    intro: 'نجمع في NEXVORA بين الهندسة والبرمجيات والتقنيات الذكية لتقديم حلول مبتكرة للأعمال الحديثة.',
    start: 'ابدأ مشروعك', explore: 'اكتشف خدماتنا', quote: 'اطلب عرض سعر', aboutTitle: 'حيث تلتقي الهندسة بالابتكار', aboutText: 'نيكسفورا شركة هندسة وتقنية متعددة التخصصات. نبدأ من الاحتياج العملي، ثم نطوّر الحل المناسب له.',
    servicesTitle: 'ماذا نقدم', whyTitle: 'لماذا NEXVORA', why: ['خبرات متكاملة', 'نهج قائم على الابتكار', 'تسليم يركز على الجودة', 'حلول عملية', 'عملية محورها العميل'],
    workTitle: 'نماذج من المفاهيم', workTitleMixed: 'أعمال مختارة', processTitle: 'كيف نعمل', ctaTitle: 'لديك فكرة؟ لنبنِها معًا.', ctaText: 'أخبرنا بما تعمل عليه لنساعدك في تحديد الخطوة العملية التالية.'
  },
  about: { title: 'من نحن', intro: 'شركة متعددة التخصصات تجمع التصميم الهندسي والبرمجيات والذكاء الاصطناعي والأتمتة والابتكار الرقمي. نبدأ من الحاجة العملية ثم نختار التخصصات والتقنيات المناسبة.', visionTitle: 'الرؤية', vision: 'أن نكون شريك ابتكار موثوقًا يقدم حلولًا هندسية وتقنية ذكية.', missionTitle: 'الرسالة', mission: 'تحويل الأفكار إلى حلول عملية وموثوقة وعالية الجودة عبر الهندسة والبرمجيات والتقنيات الناشئة.', valuesTitle: 'قيمنا الأساسية', values: ['الابتكار', 'النزاهة', 'التميز', 'الدقة', 'التعاون', 'التعلم المستمر'] },
  services: { title: 'الخدمات', intro: 'مجموعة مترابطة من القدرات للمساعدة في تحويل الأفكار واحتياجات الأعمال إلى حلول تقنية ورقمية مفيدة.', noteTitle: 'حدود مهمة للخدمات', note: 'قد يشمل الدعم الهندسي المعروض هنا التصميم المفاهيمي والتوثيق. أما الأعمال الهندسية المنظمة والاعتمادات والتوقيعات المهنية فتتطلب مختصين مؤهلين وأي تراخيص أو تصاريح واجبة.' },
  portfolio: { title: 'الأعمال', intro: 'مجموعة من المفاهيم التوضيحية التي تعرض أنواع المشكلات التي تسعى NEXVORA إلى حلها.', label: 'مشروع تصوري — عمل توضيحي', view: 'عرض المفهوم', challenge: 'التحدي', solution: 'الحل المقترح', tools: 'الأدوات المقترحة', labelDelivered: 'عمل منفَّذ', introDelivered: 'أعمال سلّمناها وتعمل الآن، إلى جانب المفاهيم التي توضّح طريقة تفكيرنا.', viewWork: 'عرض العمل', visit: 'زيارة الموقع الحيّ' },
  contact: { title: 'لنتحدث عن مشروعك القادم.', intro: 'شاركنا بعض التفاصيل عن أهدافك حتى نبدأ الحوار من نقطة واضحة.', name: 'الاسم الكامل', company: 'الشركة (اختياري)', email: 'البريد الإلكتروني', phone: 'الهاتف (اختياري)', service: 'الخدمة المطلوبة', choose: 'اختر الخدمة', budget: 'الميزانية التقديرية (اختياري)', details: 'تفاصيل المشروع', send: 'إرسال الطلب', sending: 'جارٍ الإرسال…', success: 'تم إرسال طلبك. شكرًا لتواصلك مع NEXVORA.', failure: 'تعذر إرسال طلبك. حاول مرة أخرى لاحقًا أو تواصل معنا عبر البريد.', config: 'نموذج التواصل غير متصل بعد. يجب إعداد بيانات SMTP في بيئة الاستضافة قبل الإطلاق.', privacy: 'سنستخدم بياناتك للرد على هذا الاستفسار فقط.', honeypot: 'اترك هذا الحقل فارغًا' },
  servicesList: [
    { icon: 'engineering', title: 'التصميم الهندسي', short: 'الرسم بالحاسوب والرسومات الفنية ثنائية الأبعاد والنمذجة ثلاثية الأبعاد.', items: ['الرسم باستخدام CAD', 'الرسومات الفنية ثنائية الأبعاد', 'النمذجة ثلاثية الأبعاد', 'تطوير مفاهيم المنتجات', 'التوثيق الفني'] },
    { icon: 'software', title: 'تطوير البرمجيات', short: 'مواقع الشركات وتطبيقات الويب والبرمجيات المخصصة.', items: ['مواقع الشركات', 'تطبيقات الويب', 'برمجيات مخصصة', 'لوحات تحكم الأعمال', 'المنصات الرقمية'] },
    { icon: 'ai', title: 'الذكاء الاصطناعي والأتمتة', short: 'سير عمل مدعوم بالذكاء الاصطناعي وأتمتة العمليات والمساعدون الأذكياء.', items: ['سير عمل ذكي', 'أتمتة العمليات', 'مساعدون أذكياء', 'معالجة البيانات', 'حلول الإنتاجية'] },
    { icon: 'design', title: 'الحلول والتصميم الرقمي', short: 'واجهات رقمية واضحة وعملية وأصول بصرية للعلامات التجارية.', items: ['تصميم UI/UX', 'واجهات المواقع', 'أصول العلامة الرقمية', 'العروض المرئية'] },
    { icon: '3d', title: 'النمذجة والتصور ثلاثي الأبعاد', short: 'نماذج المنتجات وتصور المفاهيم والعروض الفنية.', items: ['نماذج منتجات ثلاثية الأبعاد', 'تصور المفاهيم', 'العروض الفنية', 'مشاهد المنتجات المصيّرة'] },
    { icon: 'consulting', title: 'الاستشارات التقنية', short: 'التقييم الأولي للمشروعات واختيار التقنية وتحسين سير العمل.', items: ['التقييم الأولي للمشروع', 'اختيار التقنيات', 'تحسين سير العمل', 'مناقشة الجدوى التقنية'] }
  ],
  projects: [
    { slug: 'orbita', name: 'ORBITA', category: 'برمجيات', title: 'مفهوم موقع شركة', challenge: 'شرح عرض معقد بسرعة.', solution: 'هيكل صفحات واضح بلغتين.', tools: 'Next.js, TypeScript', description: 'مفهوم توضيحي لموقع أعمال ثنائي اللغة بهيكل معلومات واضح.' },
    { slug: 'moduform', name: 'MODUFORM', category: 'هندسة / ثلاثي الأبعاد', title: 'مفهوم تصميم منتج معياري', challenge: 'منتج واحد بتكوينات متعددة.', solution: 'أجزاء مشتركة ووحدات قابلة للتبديل.', tools: 'CAD, 3D', description: 'تصور لنظام منتج معياري يستكشف المكونات القابلة للتخصيص وإعادة الاستخدام.' },
    { slug: 'nexflow', name: 'NEXFLOW', category: 'ذكاء اصطناعي وأتمتة', title: 'مفهوم أتمتة الأعمال', challenge: 'إدخال يدوي متكرر للبيانات.', solution: 'استقبال آلي مع مراجعة بشرية.', tools: 'APIs, AI', description: 'تصور لسير عمل يجمع البيانات وينظم معالجتها آليًا مع المراجعة البشرية.' }
  ],
  team: { title: 'الفريق', intro: 'تعمل NEXVORA بفريق من موظفي الذكاء الاصطناعي، لكل واحد تخصصه: الاستراتيجية والتقنية والتسويق والمالية والتشغيل والتصميم والمخاطر والقانون. كل واحد مسؤول عن جزء من العمل.' },
  divisions: [
    { key: 'engineering', title: 'الهندسة والتصميم', intro: 'من الاحتياج إلى شيء قابل للتنفيذ: رسومات فنية ونماذج ثلاثية الأبعاد والتوثيق الذي يسير معها.', icons: ['engineering', '3d'] },
    { key: 'software', title: 'البرمجيات والذكاء', intro: 'الأنظمة التي يدور عليها يوم العمل: منصات ويب وبرمجيات مخصصة وأتمتة وواجهات يستخدمها الناس فعلًا.', icons: ['software', 'ai', 'design', 'consulting'] }
  ],
  // نفس المكان الوحيد لبيانات التواصل. املأها فتظهر في صفحة التواصل، وتركها فارغة يعني ألا يظهر شيء.
  business: { phone: '', whatsapp: '', address: '' },
  process: [{title:'الاكتشاف',text:'فهم احتياجاتك'},{title:'التحديد',text:'ضبط النطاق والمتطلبات'},{title:'التصميم',text:'تطوير الحل'},{title:'التطوير',text:'البناء والتنفيذ'},{title:'التسليم',text:'الاختبار والمراجعة والتسليم'}],
  footer: 'Design. Develop. Innovate.', rights: 'جميع الحقوق محفوظة.'
};
export function getContent(locale: Locale) { return locale === 'ar' ? ar : en; }
export function isLocale(value: string): value is Locale { return locales.includes(value as Locale); }
export function pageLabel(locale: Locale, key: PageKey) { return getContent(locale).nav[key]; }
