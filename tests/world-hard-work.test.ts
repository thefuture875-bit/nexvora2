import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_ACCEPTANCE,
  extractAsk,
  parsePlan,
  parseReview,
  readJsonObject,
  reviewSummary,
  withStepCap,
} from '../lib/world/hard-work.ts';
import { unsourcedFigures } from '../lib/world/figures.ts';

const ROSTER = ['ceo', 'cto', 'cmo', 'cfo', 'coo', 'cdo', 'cro', 'clo'];

test('a JSON object is found inside fences, prose and braces in strings', () => {
  assert.deepEqual(readJsonObject('{"a": 1}'), { a: 1 });
  assert.deepEqual(readJsonObject('here you go:\n```json\n{"a": {"b": 2}}\n```\nthanks'), { a: { b: 2 } });
  assert.deepEqual(readJsonObject('{"note": "a } inside a string"}'), { note: 'a } inside a string' });
  assert.equal(readJsonObject('no json at all'), null);
  assert.equal(readJsonObject('{"broken": '), null);
  assert.equal(readJsonObject('[1, 2]'), null);
});

test('a plan is read, capped, and repaired rather than trusted', () => {
  const reply = `\`\`\`json
{"goal": "A pricing page the owner can publish", "steps": [
  {"employee": "CFO", "title": "Price the tiers", "instruction": "Set three tiers.", "acceptance": "Three prices with the working shown."},
  {"employee": "ghost", "title": "Someone who does not exist", "instruction": "Do the thing."},
  {"employee": "cto", "title": "Third", "instruction": "Build it."},
  {"employee": "cmo", "title": "Fourth", "instruction": "Write it."}
]}
\`\`\``;
  const plan = parsePlan(reply, ROSTER, { maxSteps: 3, defaultAcceptance: DEFAULT_ACCEPTANCE.en });
  assert.ok(plan);
  assert.equal(plan.source, 'model');
  assert.equal(plan.goal, 'A pricing page the owner can publish');
  assert.equal(plan.steps.length, 3, 'capped at the step limit');
  assert.equal(plan.steps[0].employee, 'cfo', 'the slug is lowercased');
  assert.equal(plan.steps[0].acceptance, 'Three prices with the working shown.');
  assert.equal(plan.steps[1].employee, '', 'an unknown slug is kept but marked as unassigned');
  assert.match(plan.steps[1].instruction, /not in the roster: "ghost"/);
  assert.equal(plan.steps[1].acceptance, DEFAULT_ACCEPTANCE.en, 'a missing criterion gets the default one');
});

test('a plan that cannot be read is null, so the caller can fall back to one step', () => {
  assert.equal(parsePlan('I will think about it.', ROSTER, { maxSteps: 3, defaultAcceptance: 'x' }), null);
  assert.equal(parsePlan('{"goal": "g", "steps": []}', ROSTER, { maxSteps: 3, defaultAcceptance: 'x' }), null);
  assert.equal(parsePlan('{"steps": [{"employee": "cfo", "instruction": "do"}]}', ROSTER, { maxSteps: 3, defaultAcceptance: 'x' }), null, 'no goal');
  assert.equal(parsePlan('{"goal": "g", "steps": [{"employee": "cfo", "instruction": "  "}]}', ROSTER, { maxSteps: 3, defaultAcceptance: 'x' }), null, 'no instruction');
});

test('a review is a verdict plus reasons, and anything else is no verdict at all', () => {
  const failed = parseReview('```json\n{"verdict": "FAIL", "problems": ["the figure has no source"], "must_fix": ["label it unverified"]}\n```');
  assert.deepEqual(failed, { verdict: 'fail', problems: ['the figure has no source'], mustFix: ['label it unverified'], assumptions: [] });
  assert.deepEqual(parseReview('{"verdict": "pass"}'), { verdict: 'pass', problems: [], mustFix: [], assumptions: [] });

  const withAssumptions = parseReview(
    '{"verdict": "fail", "problems": ["a price with no basis"], "must_fix": ["show the inputs"], "assumptions": ["20,000 EGP monthly cost — needs a supplier quote"]}',
  );
  assert.ok(withAssumptions, 'a fail verdict that carries assumptions is still a review');
  assert.deepEqual(withAssumptions, {
    verdict: 'fail',
    problems: ['a price with no basis'],
    mustFix: ['show the inputs'],
    assumptions: ['20,000 EGP monthly cost — needs a supplier quote'],
  });

  assert.equal(parseReview('looks good to me'), null);
  assert.equal(parseReview('{"verdict": "maybe"}'), null);
  assert.equal(parseReview('{"problems": ["a problem without a verdict"]}'), null, 'a review without a verdict is no review');
});

test('a colleague request is lifted out of the answer, never left in the deliverable', () => {
  const reply = 'The draft answer.\n\n```json\n{"ask": {"employee": "CFO", "question": "What does hosting cost per month?"}}\n```';
  const { ask, answer } = extractAsk(reply);
  assert.deepEqual(ask, { employee: 'cfo', question: 'What does hosting cost per month?' });
  assert.equal(answer, 'The draft answer.');
  assert.equal(extractAsk('Just an answer.').ask, null);
  assert.equal(extractAsk('Text\n{"ask": {"employee": "cfo"}}').ask, null, 'a question is required');
});

test('the step cap reaches the contract, and a review summary names who decided', () => {
  assert.equal(withStepCap('at most {MAX_STEPS} steps', 4), 'at most 4 steps');
  assert.equal(
    reviewSummary({ verdict: 'fail', problems: ['missing source'], mustFix: ['add one'], assumptions: [] }, 'Youssef'),
    'Youssef: fail — missing source. Must fix: add one',
  );
  assert.equal(reviewSummary({ verdict: 'pass', problems: [], mustFix: [], assumptions: [] }, 'Heba'), 'Heba: pass');
});

test('a step the director planned for himself is routed to the specialist who owns it', async () => {
  const { routeSteps } = await import('../lib/world/hard-work.ts');
  const roster = [
    { slug: 'ceo', id: 'e-ceo', role: 'Chief Executive Officer', department: 'Executive', systemPrompt: 'أنت تخطّط وتكتب التقرير.' },
    { slug: 'cfo', id: 'e-cfo', role: 'Chief Financial Officer', department: 'Finance', systemPrompt: 'الميزانيات وتحليل التكلفة والإيراد والتقارير المالية والتسعير.' },
    { slug: 'cmo', id: 'e-cmo', role: 'Chief Marketing Officer', department: 'Marketing', systemPrompt: 'استراتيجية التسويق والحملات والرسالة والجمهور.' },
    { slug: 'cdo', id: 'e-cdo', role: 'Chief Design Officer', department: 'Design', systemPrompt: 'الهوية البصرية وتصميم الواجهات وتجربة المستخدم والألوان والخطوط.' },
  ];
  const steps = [
    { employee: 'ceo', title: 'تحديد أسعار الباقات', instruction: 'حدد أسعار الباقات الثلاث والتكلفة.', acceptance: 'a' },
    { employee: '', title: 'كتابة رسالة الإطلاق', instruction: 'اكتب الرسالة والحملة للجمهور.', acceptance: 'b' },
    { employee: 'cmo', title: 'Post', instruction: 'Write it.', acceptance: 'c' },
  ];
  const { steps: routed, notes } = routeSteps(steps, roster, 'e-ceo');
  assert.equal(routed[0].employee, 'cfo', 'pricing goes to finance, not to the director');
  assert.equal(routed[1].employee, 'cmo', 'an unnamed step goes to the matching specialist');
  assert.equal(routed[2].employee, 'cmo', 'a correctly routed step is left alone');
  assert.match(routed[0].instruction, /\[routed: the plan named ceo/);
  assert.equal(notes.length, 2);

  // A step the plan gave to the wrong specialist is moved when the evidence is
  // clear, and left alone when it is not.
  const misrouted = [
    { employee: 'cfo', title: 'تحديد الهوية البصرية وتصميم الواجهة', instruction: 'صمّم الهوية البصرية والألوان وتجربة المستخدم للصفحة.', acceptance: 'd' },
    { employee: 'cfo', title: 'تحديد أسعار الباقات', instruction: 'حدد أسعار الباقات والتكلفة.', acceptance: 'e' },
  ];
  const second = routeSteps(misrouted, roster, 'e-ceo');
  assert.equal(second.steps[0].employee, 'cdo', 'design work leaves finance for the designer');

  // The case that failed on a real brief: system design and schema named to the CFO.
  const architecture = [
    { employee: 'cfo', title: 'تصميم البنية التقنية وقاعدة البيانات', instruction: 'صمّم قاعدة البيانات والجداول والعلاقات بين الكيانات.', acceptance: 'f' },
  ];
  const withCto = [...roster, { slug: 'cto', id: 'e-cto', role: 'Chief Technology Officer', department: 'Technology', systemPrompt: 'البرمجة ومعمارية الأنظمة ومراجعة الكود.' }];
  const third = routeSteps(architecture, withCto, 'e-ceo');
  assert.equal(third.steps[0].employee, 'cto', 'a database design belongs to the CTO, not the CFO');
  assert.match(third.notes[0], /routed to cto/);
  assert.equal(second.steps[1].employee, 'cfo', 'a correct assignment is left alone');
});

test('a figure with no basis in the record cannot pass, and a stated one is left alone', async () => {
  const { unsourcedFigures, splitAssumptions } = await import('../lib/world/figures.ts');
  const record = 'عميل طلب عرض سعر لموقع تعريفي من خمس صفحات.';
  const invented = 'السعر 15,750 EGP: تكلفة مباشرة 1,500 EGP وهامش 50%.';
  assert.deepEqual(unsourcedFigures(invented, record).sort(), ['1500', '15750', '50'].sort());

  // The same price with its assumptions declared at the end is allowed to stand.
  // Every figure the owner could act on is declared, derived ones included: a
  // price computed from an assumed cost is still a figure with no basis.
  const declared = `${invented}\n\n### افتراضات تحتاج تأكيد\n- التكلفة المباشرة 1,500 EGP — تحتاج عرض سعر من المزوّد.\n- السعر 15,750 EGP وهامش 50% مشتقان من هذه التكلفة، وكلاهما يحتاج تأكيد المدخل أولًا.`;
  assert.deepEqual(unsourcedFigures(declared, record), []);

  // Labels and names are not quantities.
  assert.deepEqual(unsourcedFigures('1. الخطوة الأولى\n2. الخطوة الثانية\nNEXVORA2 و v3.1', record), []);
  assert.equal(splitAssumptions(declared).body.includes('افتراضات'), false);
});

test('a cited link that the record does not contain is flagged, and one it does is not', async () => {
  const { unsourcedLinks } = await import('../lib/world/figures.ts');
  const record = 'المصدر المتاح: https://example.org/report';
  assert.deepEqual(unsourcedLinks('كما ورد في https://example.org/report', record), []);
  assert.deepEqual(unsourcedLinks('كما ورد في https://made-up.example.com/x', record), ['https://made-up.example.com/x']);
});

test('arithmetic the brief asked for is not an invented figure', async () => {
  const { unsourcedFigures } = await import('../lib/world/figures.ts');
  const record = 'لدينا ميزانية تسويق شهرية 4,000 جنيه، وسعر الساعة للفريق 200 جنيه، ومدة المشروع 6 أسابيع.';
  // A weekly plan that uses the given figures and one honest total.
  const honest = 'التكلفة الأسبوعية للفريق 1,200 جنيه (200 × 6 ساعات)، والإجمالي 5,200 جنيه (4,000 + 1,200) على مدى 6 أسابيع.';
  const missing = unsourcedFigures(honest, record);
  assert.deepEqual(missing, [], `honest arithmetic was flagged: ${missing.join(', ')}`);
  // A figure nobody gave and no arithmetic explains is still caught.
  assert.deepEqual(unsourcedFigures('السعر 15,750 جنيه.', record), ['15750']);
  // A divisor the brief never gave is caught: "4 weeks in a month" is an
  // assumption, and it is the author's job to say so.
  assert.deepEqual(unsourcedFigures('الميزانية الأسبوعية 1,000 جنيه (4,000 على 4 أسابيع).', record), ['4']);
});

test('a number the brief wrote as a word is not an invented figure', async () => {
  const { unsourcedFigures } = await import('../lib/world/figures.ts');
  const record = 'عميل طلب عرض سعر لموقع تعريفي من خمس صفحات.';
  // The author writes the page count as a digit: it is the owner's own number.
  assert.deepEqual(unsourcedFigures('عرض سعر لموقع من 5 صفحات.', record), []);
  assert.deepEqual(unsourcedFigures('A quote for a five-page site.', 'a five page site'), []);
  // A figure that nobody wrote, in words or digits, is still caught.
  assert.deepEqual(unsourcedFigures('عرض سعر لموقع من 12 صفحة.', record), ['12']);
});

test('a rounded division is not an invented figure', async () => {
  const { unsourcedFigures } = await import('../lib/world/figures.ts');
  const record = 'ميزانية تسويق شهرية 4,000 جنيه، ومدة الحملة 6 أسابيع.';
  // 4,000 over 6 weeks: the author may round up or down, and either is the same sum.
  for (const written of ['666.66', '666.67', '666.68', '667']) {
    const missing = unsourcedFigures(`الإنفاق الأسبوعي ${written} جنيه.`, record);
    assert.deepEqual(missing, [], `${written} was flagged: ${missing.join(', ')}`);
  }
  // A figure a percent away from any arithmetic is still caught.
  assert.deepEqual(unsourcedFigures('الإنفاق الأسبوعي 1,250 جنيه.', record), ['1250']);
});

test('a number used as an index is a label, not a figure', async () => {
  const { unsourcedFigures } = await import('../lib/world/figures.ts');
  const record = 'ميزانية 4,000 جنيه ومدة 6 أسابيع.';
  for (const line of ['الأسبوع 2: 666.67 جنيه.', 'week 3: 666.67 EGP', 'tier 2: 4,000 EGP']) {
    assert.deepEqual(unsourcedFigures(line, record), [], `${line} was flagged`);
  }
  assert.deepEqual(unsourcedFigures('نحتاج 2 مصممين.', record), ['2']);
});

test('list structure is not a figure, and a priced offer still is', async () => {
  const { unsourcedFigures } = await import('../lib/world/figures.ts');
  const record = 'نطاق نظام إدارة صالون: الكاشير، الحجز، الموظفون، الحسابات، المخزون.';
  const structured = ['1. الكاشير', '2) الحجز', '| 1 | جدول المستخدمين |', '| 2 | جدول الخدمات |', '3'].join('\n');
  assert.deepEqual(unsourcedFigures(structured, record), [], 'structure was read as figures');
  // A price in the same document is still a price.
  assert.deepEqual(unsourcedFigures('1. الكاشير: 8,500 جنيه', record), ['8500']);
});

test('a chained label is a label: "phase 2 and 3" and "screen 3" are not figures', () => {
  const record = 'نطاق المرحلة الأولى لنظام إدارة صالون.';
  assert.deepEqual(unsourcedFigures('نطاق المرحلة الأولى.\nالمرحلة 2 والمرحلة 3: سطر لكل واحدة.', record), []);
  assert.deepEqual(unsourcedFigures('Phase 1 is the build. Phase 2 and 3 are one line each.', record), []);
  assert.deepEqual(unsourcedFigures('شاشة 3: الحقول والإجراءات.\nScreen 12: the fields.', record), []);
});

test('a price is still a price: the exemption does not swallow a real figure', () => {
  const record = 'نطاق المرحلة الأولى.';
  assert.deepEqual(unsourcedFigures('المرحلة 2: 15,000 جنيه.', record), ['15000']);
});

test('markdown furniture before a list marker is still a marker', () => {
  const record = 'نطاق المرحلة الأولى.';
  const doc = '#### 1. شاشة تسجيل الدخول\n#### 2. شاشة المواعيد\n- خطوة 1: يفتح الكاشير الشاشة.\n- خطوة 2: يختار الخدمة.';
  assert.deepEqual(unsourcedFigures(doc, record), []);
});
