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
  assert.deepEqual(failed, { verdict: 'fail', problems: ['the figure has no source'], mustFix: ['label it unverified'] });
  assert.deepEqual(parseReview('{"verdict": "pass"}'), { verdict: 'pass', problems: [], mustFix: [] });
  assert.equal(parseReview('looks good to me'), null);
  assert.equal(parseReview('{"verdict": "maybe"}'), null);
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
    reviewSummary({ verdict: 'fail', problems: ['missing source'], mustFix: ['add one'] }, 'Youssef'),
    'Youssef: fail — missing source. Must fix: add one',
  );
  assert.equal(reviewSummary({ verdict: 'pass', problems: [], mustFix: [] }, 'Heba'), 'Heba: pass');
});
