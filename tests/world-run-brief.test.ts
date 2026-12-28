import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chooseReviewer, mechanicalCover, runBrief, statusLabel } from '../lib/world/run-brief.ts';
import { MemoryWorldRepository } from '../lib/world/repository-memory.ts';
import { SEED_EMPLOYEES } from '../lib/world/seed.ts';
import type { Employee } from '../lib/world/types.ts';

const ENV = { GEMINI_API_KEY: 'test-key' };

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const answer = (text: string) =>
  reply({ candidates: [{ content: { parts: [{ text }] } }], usageMetadata: { promptTokenCount: 1000, cachedContentTokenCount: 0, candidatesTokenCount: 500 } });

/** A fetch that answers from a script in call order and keeps every request body. */
function scriptedFetch(script: (() => Response)[]) {
  const bodies: string[] = [];
  const fetchImpl = (async (_url: string, init: RequestInit = {}) => {
    bodies.push(String(init.body ?? ''));
    const next = script.shift();
    if (!next) throw new Error('unexpected fetch call');
    return next();
  }) as typeof fetch;
  return { fetch: fetchImpl, bodies, left: () => script.length };
}

async function fixture() {
  const repository = new MemoryWorldRepository(SEED_EMPLOYEES);
  const run = await repository.createRun({ title: 'Price the launch', brief: 'I want three service tiers with prices I can publish.' });
  return { repository, run };
}

const PLAN = JSON.stringify({
  goal: 'Three publishable service tiers with prices and the working behind them',
  steps: [{ employee: 'cfo', title: 'Price the tiers', instruction: 'Set three tiers with prices.', acceptance: 'Three prices with the working shown.' }],
});

test('a brief becomes a plan, a step, a failed review, a revision, a pass and a report', async () => {
  const { repository, run } = await fixture();
  const { fetch, bodies } = scriptedFetch([
    () => answer(PLAN),
    () => answer('Tier one is 1000 EGP. Tier two is 2500 EGP.'),
    () => answer('{"verdict": "fail", "problems": ["the prices have no basis"], "must_fix": ["show the cost each tier covers"]}'),
    () => answer('Tier one is 1000 EGP: it covers 400 EGP of hosting plus 600 EGP of margin.\n\n### Assumptions that need confirming\n- hosting 400 EGP a month, the 600 EGP margin and the 1000 EGP price derived from them — all need a supplier quote first.'),
    () => answer('{"verdict": "pass", "problems": [], "must_fix": []}'),
    () => answer('Three tiers, priced, with the working.'),
  ]);

  const outcome = await runBrief(run.id, { repository, fetch, env: ENV });
  assert.equal(outcome.ran, true);
  assert.equal(outcome.run?.status, 'succeeded');
  assert.equal(outcome.run?.verdict, 'pass', 'every step was checked and held');

  const tasks = await repository.listRunTasks(run.id);
  assert.deepEqual(
    tasks.map((task) => task.kind),
    ['plan', 'work', 'review', 'revision', 'review', 'report'],
  );
  const [plan, work, firstReview, revision, secondReview, report] = tasks;
  assert.equal(work.verdict, 'fail', 'the first review is kept on the record');
  assert.match(work.reviewNotes ?? '', /the prices have no basis/);
  assert.equal(revision.verdict, 'pass');
  assert.equal(secondReview.verdict, 'pass');
  // The work that passed review is published verbatim under the cover: the
  // report may not rewrite the deliverable it summarises.
  const revisionText = 'Tier one is 1000 EGP: it covers 400 EGP of hosting plus 600 EGP of margin.';
  assert.equal(report.output, 'Three tiers, priced, with the working.', 'the report step writes the cover');
  assert.ok(outcome.run?.output?.startsWith('Three tiers, priced, with the working.'));
  assert.ok(outcome.run?.output?.includes(revisionText), 'the approved work is in the report word for word');

  // The reviewer is never the author, and the revision carries the reason.
  const employees = await repository.listEmployees();
  const author = employees.find((employee) => employee.slug === 'cfo');
  assert.ok(author);
  assert.notEqual(work.reviewedBy, author.id);
  const revisionRequest = bodies[3];
  assert.match(revisionRequest, /the prices have no basis/);
  assert.match(revisionRequest, /show the cost each tier covers/);
  assert.ok(plan.id && revision.id);
});

test('a plan that cannot be read still produces one step, and the report says so', async () => {
  const { repository, run } = await fixture();
  const { fetch } = scriptedFetch([
    () => answer('I will handle this personally, step by step.'),
    () => answer('The answer.'),
    () => answer('{"verdict": "pass"}'),
    () => answer('The report.'),
  ]);
  const outcome = await runBrief(run.id, { repository, fetch, env: ENV });
  assert.equal(outcome.run?.status, 'succeeded');
  const plan = await repository.getRun(run.id);
  assert.equal(plan?.plan?.source, 'fallback');
  assert.equal(plan?.plan?.steps.length, 1);
  assert.equal(plan?.plan?.steps[0].employee, 'ceo', 'the director takes the fallback step');
  const tasks = await repository.listRunTasks(run.id);
  assert.deepEqual(tasks.map((task) => task.kind), ['plan', 'work', 'review', 'report']);
});

test('a step that cannot run is reported as failed, not silently dropped', async () => {
  const { repository, run } = await fixture();
  const { fetch } = scriptedFetch([
    () => answer(PLAN),
    () => reply({ error: { message: 'boom' } }, 400),
    () => answer('Only the pricing step could not run.'),
  ]);
  const outcome = await runBrief(run.id, { repository, fetch, env: ENV });
  assert.equal(outcome.ran, true);
  const tasks = await repository.listRunTasks(run.id);
  const work = tasks.find((task) => task.kind === 'work');
  assert.equal(work?.status, 'failed');
  assert.match(work?.error ?? '', /gemini returned 400/);
  assert.equal(outcome.run?.verdict, 'fail');
  assert.equal(outcome.run?.status, 'succeeded', 'the run still ends with a report the owner can read');
  assert.match(outcome.run?.output ?? '', /Price the tiers \(cfo\): failed/, 'the report names the step that did not run');
  assert.match(outcome.run?.output ?? '', /gemini returned 400/);
});

test('a reviewer that answers with prose leaves the work unverified rather than passing it', async () => {
  const { repository, run } = await fixture();
  const { fetch } = scriptedFetch([
    () => answer(PLAN),
    () => answer('The prices are 1000, 2500 and 5000 EGP.'),
    () => answer('Looks fine to me, good work.'),
    () => answer('The report.'),
  ]);
  await runBrief(run.id, { repository, fetch, env: ENV });
  const tasks = await repository.listRunTasks(run.id);
  const work = tasks.find((task) => task.kind === 'work');
  assert.equal(work?.verdict, 'unverified');
  assert.match(work?.reviewNotes ?? '', /no readable verdict/);
  assert.equal((await repository.getRun(run.id))?.verdict, 'unverified');
});

test('an exhausted budget stops the work and says so instead of spending', async () => {
  // A company whose only employee has no budget left for the month.
  const repository = new MemoryWorldRepository([{ ...SEED_EMPLOYEES[0], monthlyBudgetUsd: 0 }]);
  const run = await repository.createRun({ title: 'Price the launch', brief: 'Three tiers, priced.' });
  const { fetch, bodies } = scriptedFetch([]);
  const outcome = await runBrief(run.id, { repository, fetch, env: ENV });
  assert.equal(outcome.ran, true);
  assert.equal(outcome.run?.status, 'failed');
  assert.match(outcome.run?.error ?? '', /budget exhausted/);
  assert.equal(bodies.length, 0, 'nothing was called');
});

test('the reviewer is never the author', async () => {
  const repository = new MemoryWorldRepository(SEED_EMPLOYEES);
  const employees = await repository.listEmployees();
  const byslug = (slug: string): Employee => {
    const found = employees.find((employee) => employee.slug === slug);
    assert.ok(found);
    return found;
  };
  const director = byslug('ceo');
  assert.equal(chooseReviewer(employees, byslug('cfo'), director)?.slug, 'ceo');
  assert.equal(chooseReviewer(employees, director, director)?.slug, 'coo', 'operations checks the director');
  assert.notEqual(chooseReviewer(employees, byslug('coo'), director)?.slug, 'coo');
});

test('the report publishes the approved work in full, however long it is', async () => {
  const { repository, run } = await fixture();
  const long = Array.from({ length: 60 }, (_, index) => `Screen ${index + 1}: the fields, the actions and who may take them.`).join('\n');
  const { fetch } = scriptedFetch([
    () => answer(PLAN),
    () => answer(long),
    () => answer('{"verdict": "pass"}'),
    () => answer('Checked and complete.'),
  ]);
  await runBrief(run.id, { repository, fetch, env: ENV });
  const finished = await repository.getRun(run.id);
  assert.ok(finished?.output?.includes('Screen 60: the fields, the actions and who may take them.'), 'nothing was trimmed away');
  assert.ok(finished?.output?.includes('Screen 1: the fields'), 'the first line of the work survives too');
});

test('a cover that invents a figure is replaced, and the work is published anyway', async () => {
  const { repository, run } = await fixture();
  const { fetch, bodies } = scriptedFetch([
    () => answer(PLAN),
    () => answer('Tier one is 1000 EGP.\n\n### Assumptions that need confirming\n- the 1000 EGP price needs a supplier quote.'),
    () => answer('{"verdict": "pass"}'),
    () => answer('The tiers are ready, and the total is 4,700 EGP.'),
    () => answer('The tiers are ready, and the total is 9,900 EGP.'),
  ]);
  const outcome = await runBrief(run.id, { repository, fetch, env: ENV });
  const published = outcome.run?.output ?? '';
  assert.ok(published.includes('Tier one is 1000 EGP.'), 'the approved work is still published');
  assert.ok(!published.includes('4,700'), 'the first invented figure never reaches the owner');
  assert.ok(!published.includes('9,900'), 'nor the second');
  assert.equal(outcome.run?.verdict, 'unverified', 'a cover that could not be trusted is not a clean run');
  assert.equal(bodies.length, 5, 'the cover was re-run once with the reason attached');
});

test('a run whose steps are sections publishes both, not just the last', async () => {
  const repository = new MemoryWorldRepository(SEED_EMPLOYEES);
  const run = await repository.createRun({ title: 'Scope it', brief: 'Write the phase one scope.' });
  const plan = JSON.stringify({
    goal: 'A phase one scope',
    steps: [
      { employee: 'cfo', title: 'The screens', instruction: 'List the screens.', acceptance: 'Every screen.' },
      { employee: 'coo', title: 'The edge cases', instruction: 'List the edge cases.', acceptance: 'Every edge case.' },
    ],
  });
  const screens = 'Screen A: the fields, the actions and who may take them.\nScreen B: the same, for the till.';
  const edges = 'Walk-in with no booking: the receptionist opens a quick ticket.\nNo-show: the slot is freed after the grace period.';
  const { fetch } = scriptedFetch([
    () => answer(plan),
    () => answer(screens),
    () => answer('{"verdict": "pass"}'),
    () => answer(edges),
    () => answer('{"verdict": "pass"}'),
    () => answer('Both sections checked.'),
  ]);
  const outcome = await runBrief(run.id, { repository, fetch, env: ENV });
  assert.ok(outcome.run?.output?.includes('Screen B'), 'the first step is published too');
  assert.ok(outcome.run?.output?.includes('No-show'), 'and the second one');
});

test('a section a later step rewrote is published once, not twice', async () => {
  const repository = new MemoryWorldRepository(SEED_EMPLOYEES);
  const run = await repository.createRun({ title: 'Scope it', brief: 'Write the phase one scope.' });
  const plan = JSON.stringify({
    goal: 'A phase one scope',
    steps: [
      { employee: 'cfo', title: 'Screens and a sketch', instruction: 'Screens.', acceptance: 'Screens.' },
      { employee: 'coo', title: 'The detail', instruction: 'Detail.', acceptance: 'Detail.' },
    ],
  });
  const first = 'Screen A: the till.\n\nالحالات الحدية:\n- زبون بدون حجز: تذكرة فورية.\n- عدم حضور: يتحرر الموعد.';
  const second = '### الحالات الحدية (خطوة بخطوة)\n- زبون بدون حجز: يفتح الاستقبال تذكرة فورية ويدرجها في الطابور.\n- عدم حضور: يتحرر الموعد بعد المدة النظامية.\n\n### المراحل اللاحقة\n- المرحلة الثانية: ربط عدة فروع.';
  const { fetch } = scriptedFetch([
    () => answer(plan),
    () => answer(first),
    () => answer('{"verdict": "pass"}'),
    () => answer(second),
    () => answer('{"verdict": "pass"}'),
    () => answer('Both checked.'),
  ]);
  const outcome = await runBrief(run.id, { repository, fetch, env: ENV });
  const published = outcome.run?.output ?? '';
  assert.ok(published.includes('Screen A'), 'the screens survive');
  assert.ok(published.includes('يتحرر الموعد بعد المدة النظامية'), 'the fuller edge cases are published');
  assert.ok(!published.includes('زبون بدون حجز: تذكرة فورية.'), 'the earlier sketch of the same section is not published');
  assert.equal(published.split('الحالات الحدية').length - 1, 1, 'the section appears once');
});

test('the opening lines before a heading are a section too, and are not published twice', async () => {
  const repository = new MemoryWorldRepository(SEED_EMPLOYEES);
  const run = await repository.createRun({ title: 'Scope it', brief: 'Write the scope.' });
  const plan = JSON.stringify({
    goal: 'A scope',
    steps: [
      { employee: 'cfo', title: 'One', instruction: 'One.', acceptance: 'One.' },
      { employee: 'coo', title: 'Two', instruction: 'Two.', acceptance: 'Two.' },
    ],
  });
  const first = 'نطاق الرقم: عرض سعر مقطوع لصالون.\n\n### الخلاصة\n- جدول الأسعار كامل هنا.';
  const second = 'نطاق الرقم: عرض سعر مقطوع ومستمر لصالون.\n\n### الخلاصة\n- جدول الأسعار كامل هنا وفي تفصيل أوضح.';
  const { fetch } = scriptedFetch([
    () => answer(plan),
    () => answer(first),
    () => answer('{"verdict": "pass"}'),
    () => answer(second),
    () => answer('{"verdict": "pass"}'),
    () => answer('Both checked.'),
  ]);
  const outcome = await runBrief(run.id, { repository, fetch, env: ENV });
  const published = outcome.run?.output ?? '';
  assert.equal(published.split('نطاق الرقم').length - 1, 1, 'the opening line is published once');
  assert.ok(published.includes('وفي تفصيل أوضح'), 'and it is the later one that survives');
});

test('a step that passed with assumptions is not described as one that failed', () => {
  const ar = { passed: 'أُجيز بالمراجعة', unverified: 'أُجيز مع افتراضات معلنة تحتاج تأكيدًا', failed: 'لم يُنجز', skipped: 'لم يُنفَّذ' } as const;
  assert.equal(statusLabel('passed', 'ar'), ar.passed);
  assert.equal(statusLabel('unverified', 'ar'), ar.unverified);
  assert.equal(statusLabel('failed', 'ar'), ar.failed);
  const cover = mechanicalCover(
    [
      { step: { employee: 'cfo', title: 'A', instruction: '', acceptance: '' }, employeeSlug: 'cfo', status: 'unverified', output: 'x', note: 'pass · 2 assumptions flagged', costUsd: 0 },
      { step: { employee: 'cfo', title: 'B', instruction: '', acceptance: '' }, employeeSlug: 'cfo', status: 'failed', output: null, note: 'gemini returned 429', costUsd: 0 },
    ],
    'ar',
    null,
  );
  assert.ok(cover.includes('أُجيز مع افتراضات معلنة تحتاج تأكيدًا'), 'the assumption case says so');
  assert.ok(cover.includes('لم يُنجز'), 'the failure case says so');
  assert.ok(!/A \(cfo\): لم يُنجز/.test(cover), 'the step that passed is not called a failure');
});
