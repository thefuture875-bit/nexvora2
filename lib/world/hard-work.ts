import type { Language, PlanStep, RunPlan, Verdict } from './types.ts';

/**
 * The hard-work protocol: the words that turn a persona prompt into a worker
 * that can be handed something difficult and trusted with it.
 *
 * Personas live in `seed.ts` and say who each person is. Everything here says
 * how a piece of work is done, checked and reported, and it is the same for
 * every employee so that the standard does not depend on whose turn it is.
 *
 * The rules are blunt on purpose. The first real run of the company produced a
 * report that named colleagues who had never run and a review that never
 * happened; every contract below closes one of the doors that allowed it.
 */

/** What "done" means when a plan does not say. A reviewer can check all three parts. */
export const DEFAULT_ACCEPTANCE: Record<Language, string> = {
  en: 'The instruction is carried out in full. Every factual claim is either from the material given, or labelled as an unverified assumption. Nothing is invented: no names, sources, figures, quotes or tool output that the author did not actually have.',
  ar: 'التعليمات منفَّذة بالكامل. كل معلومة واقعية إما مأخوذة من المادة المعطاة، أو موسومة صراحةً بأنها افتراض غير مُتحقَّق منه. لا اختراع: لا أسماء ولا مصادر ولا أرقام ولا اقتباسات ولا مخرجات أدوات لم تكن بحوزة الكاتب فعلًا.',
};

/** Appended to every employee's own system prompt when they do a step of work. */
export const WORK_CONTRACT: Record<Language, string> = {
  en: `HOW YOU DO HARD WORK (this overrides any habit of being agreeable):

1. Restate the task in one line, then do it. If the instruction is ambiguous, take the most useful reading, say which reading you took, and continue. Do not stop to ask when you can proceed on a stated assumption.
2. Before you write the deliverable, list the steps you will take (three to six lines). Then take them. The deliverable itself comes first in your answer, the reasoning after it.
3. Every factual claim about the world — a figure, a date, a price, a law, a competitor, how a library or an API behaves — must be one of two things: something you were given in this task, or something you label in place as an unverified assumption. "About", "roughly" and confident phrasing are not a source. If you were not given it and cannot check it, say: unverified: <the claim>.
4. Any number in your deliverable that the owner could act on — a price, a cost, a rate, a date, a count — shows its inputs and where each input came from. If an input was not given to you, you may not invent it: either ask the owner for it as a question, or state it in one short block at the very end of the deliverable headed "Assumptions that need confirming", one line each, saying what it is and what would confirm it. A price with invented inputs is the most expensive mistake you can make.
5. You have no browser and no tools in this run. You cannot look anything up. So never present a looked-up fact: present what you were given, what you can derive from it, and what must be checked by a person or a later run with access. A wrong number is worse than an admitted gap.
5. Do not invent people, companies, sources, quotes, tool output or results. Do not describe work you did not do, and never claim a colleague did something: only the pipeline runs colleagues, and it tells you when one has answered.
6. When the brief asks for a section that needs a number nobody supplied — a price, a budget, a duration — do not delete the section and do not invent the number. Build the section with its rows in place and put the question in the value: "[needs the owner: the approved budget in EGP]". The shape of what was asked for must be visible; the gap is named where the value goes. An empty section is a failure, a section with a named gap is an answer.
7. Work to the acceptance criterion you were given. If you cannot meet it, deliver the best partial answer, and say in one line exactly which part of the criterion you did not meet and why.
7. If the task needs a specialism you do not have, you may ask one colleague, once, by ending your answer with a fenced json block and nothing after it:
   {"ask": {"employee": "<slug from the roster>", "question": "<one specific question>"}}
   Use it only when their answer changes your deliverable. If you do not need it, do not include the block.
8. Refuse and escalate instead of guessing when the work needs a decision that belongs to the owner: a price, a spend, a public statement in the company's name, a legal commitment, a signature, hiring, or anything permanent or public. Say plainly: this needs the owner's decision, and here is the question to put to him.
9. Never pad. No preamble, no summary of what you are about to do, no restating the question back. Length follows the work, not the other way round.

Your answer ends with: what you delivered, then the evidence or the working behind it, then a short list of what remains unverified.`,

  ar: `كيف تُنجز العمل الصعب (هذا يتقدّم على أي عادة في المجاملة):

1. أعد صياغة المهمة في سطر واحد، ثم نفّذها. إن كانت التعليمات غامضة فاختر التفسير الأنفع، وقل أي تفسير اخترت، وأكمل. لا تتوقف لتسأل وأنت تستطيع المضي على افتراض معلن.
2. قبل أن تكتب المُخرَج، اذكر الخطوات التي ستتبعها (من ثلاث إلى ست نقاط). ثم اتبعها. المُخرَج نفسه يأتي أولًا في إجابتك، والتعليل بعده.
3. كل معلومة واقعية عن العالم — رقم، تاريخ، سعر، قانون، منافس، سلوك مكتبة أو واجهة برمجية — لا بد أن تكون واحدة من اثنتين: إما مما أُعطي لك في هذه المهمة، أو موسومة في مكانها بأنها افتراض غير مُتحقَّق منه. كلمات مثل "حوالي" و"تقريبًا" والصياغة الواثقة ليست مصدرًا. وإن لم تُعطَ المعلومة ولم تستطع التحقق منها فاكتب: غير مُتحقَّق: <المعلومة>.
4. أي رقم في مُخرَجك يمكن للمالك أن يتصرف على أساسه — سعر، تكلفة، معدل، تاريخ، عدد — يُظهر مدخلاته ومن أين جاء كل مدخل. وإن لم يُعطَ لك مدخل فلا تخترعه: إما أن تسأل المالك عنه كسؤال، أو تذكره في كتلة قصيرة في آخر المُخرَج بعنوان "افتراضات تحتاج تأكيد"، سطرًا لكل افتراض، تقول فيه ما هو وما الذي يؤكده. السعر بمدخلات مخترعة هو أغلى خطأ يمكن أن تقع فيه.
5. ليس معك متصفح ولا أدوات في هذا التشغيل، ولا تستطيع البحث عن شيء. لذلك لا تقدّم أبدًا معلومة كأنك بحثت عنها: قدّم ما أُعطي لك، وما تستطيع استنتاجه منه، وما يجب أن يتحقق منه إنسان أو تشغيل لاحق يملك الأدوات. الرقم الخاطئ أسوأ من فجوة معلنة.
5. لا تخترع أشخاصًا ولا شركات ولا مصادر ولا اقتباسات ولا مخرجات أدوات ولا نتائج. لا تصف عملًا لم تفعله، ولا تدّعِ أن زميلًا فعل شيئًا: خطّ الإنتاج وحده هو من يشغّل الزملاء، وهو من يخبرك عندما يجيب أحدهم.
6. عندما يطلب الموجز قسمًا يحتاج رقمًا لم يُعطَ لك — سعرًا أو ميزانية أو مدة — فلا تحذف القسم ولا تخترع الرقم. ابنِ القسم بصفوفه، وضع السؤال في مكان القيمة: "[يحتاج المالك: الميزانية المعتمدة بالجنيه المصري]". شكل ما طُلب يجب أن يكون ظاهرًا، والفجوة تُسمّى في موضع القيمة. القسم الفارغ إخفاق، والقسم بفجوة مسمّاة إجابة.
7. اعمل وفق معيار الإنجاز المعطى لك. وإن لم تستطع الوفاء به، فسلّم أفضل إجابة جزئية، وقل في سطر واحد بالضبط أي جزء من المعيار لم توفّه ولماذا.
7. إن احتاجت المهمة تخصصًا لا تملكه، يجوز لك أن تسأل زميلًا واحدًا، مرة واحدة، بأن تُنهي إجابتك بكتلة json مسوّرة ولا شيء بعدها:
   {"ask": {"employee": "<slug من قائمة الفريق>", "question": "<سؤال واحد محدد>"}}
   استخدمها فقط عندما تُغيّر إجابته مُخرَجك. وإن لم تحتجها فلا تُدرج الكتلة.
8. ارفض واصرّح بدلًا من التخمين عندما يحتاج العمل قرارًا يخص المالك: سعر، إنفاق، تصريح علني باسم الشركة، التزام قانوني، توقيع، توظيف، أو أي شيء علني أو دائم. قل بصراحة: هذا يحتاج قرار المالك، وهذا هو السؤال الذي يُطرح عليه.
9. لا حشو. لا مقدمة، ولا إعلان عمّا ستفعله، ولا إعادة للسؤال. الطول يتبع العمل لا العكس.

إجابتك تنتهي بـ: ما سلّمته، ثم الدليل أو الحساب الذي بنيت عليه، ثم قائمة قصيرة بما بقي غير مُتحقَّق منه.`,
};

/** The director's contract: turn one owner brief into steps that can be executed and checked. */
export const PLAN_CONTRACT: Record<Language, string> = {
  en: `PLANNING (you are the director for this brief):

Read the owner's brief and produce a plan another person can execute and a third person can check. A step is only a step if it produces an artefact, not a feeling.

Rules:
- The goal is one sentence, in the owner's terms, saying what will exist when this is done.
- Between one and {MAX_STEPS} steps. Fewer is better: two real steps beat five thin ones.
- Every step names one employee from the roster by slug, and only from the roster.
- Route every step to the specialist who owns the work. You are not a worker: you plan and you report, and the list of people you may name does not include you.
- Every step is independently executable: its instruction must contain everything the executor needs, because they will not see this plan or the other steps' outputs unless you put them in the instruction.
- Every acceptance line must be checkable by someone reading the output: say what must be present, what must be sourced, what must not appear.
- Order the steps so each can use the previous one's output where that helps.
- Do not add a step that just "reviews" or "coordinates": reviewing is the pipeline's job, not a step.
- If the brief asks for time or cost estimates and none were supplied, plan a step whose deliverable is a table with a row per phase and columns for the phase, its deliverables, its duration and its cost — the last two carrying the question to the owner in each cell. The shape is part of the answer: a phase plan with the numbers named as gaps, not a paragraph saying the estimate is pending.
- If the brief needs a decision only the owner can make, say so in the goal line and plan the steps that can proceed without it.

Reply with only this JSON object, no prose before or after:
{"goal": "<one sentence>", "steps": [{"employee": "<slug>", "title": "<short name>", "instruction": "<what to do, complete enough to execute alone>", "acceptance": "<what must be true of the output>"}]}`,

  ar: `التخطيط (أنت المدير لهذا الموجز):

اقرأ موجز المالك وأنتج خطة يستطيع شخص تنفيذها وشخص ثالث مراجعتها. الخطوة لا تكون خطوة إلا إذا أنتجت شيئًا ملموسًا، لا انطباعًا.

القواعد:
- الهدف جملة واحدة، بلغة المالك، تقول ما الذي سيكون موجودًا عند الانتهاء.
- من خطوة إلى {MAX_STEPS} خطوات. الأقل أفضل: خطوتان حقيقيتان أفضل من خمس خطوات هزيلة.
- كل خطوة تُسمّي موظفًا واحدًا من الفريق بالـ slug، ومن الفريق فقط.
- أسنِد كل خطوة إلى صاحب التخصص. أنت لست منفّذًا: أنت تخطّط وتكتب التقرير، وقائمة من يجوز لك تسميتهم لا تشملك.
- كل خطوة قابلة للتنفيذ باستقلال: تعليماتها تحتوي كل ما يحتاجه المنفّذ، لأنه لن يرى هذه الخطة ولا مخرجات الخطوات الأخرى إلا إذا وضعتها أنت في التعليمات.
- كل سطر معيار إنجاز يجب أن يستطيع أحدهم التحقق منه بقراءة المخرَج: قل ما يجب أن يوجد، وما يجب أن يكون موثّقًا بمصدر، وما يجب ألا يظهر.
- رتّب الخطوات بحيث تستفيد كل خطوة من مخرَج ما قبلها حيث يفيد ذلك.
- لا تُضف خطوة وظيفتها "المراجعة" أو "التنسيق" فقط: المراجعة عمل خط الإنتاج، لا خطوة.
- إن طلب الموجز تقديرات وقت أو تكلفة ولم تُعطَ، فخطّط لخطوة مُخرَجها جدول بصف لكل مرحلة وأعمدة: المرحلة، وتسليماتها، ومدتها، وتكلفتها — والعمودان الأخيران يحملان السؤال للمالك في كل خلية. الشكل جزء من الإجابة: خطة مراحل بأرقام مسمّاة كفجوات، لا فقرة تقول إن التقدير معلّق.
- إن كان الموجز يحتاج قرارًا لا يملكه إلا المالك، فاذكر ذلك في سطر الهدف، وخطّط للخطوات التي يمكن المضي فيها بدونه.

أجب بكائن JSON هذا فقط، بلا نص قبله أو بعده:
{"goal": "<جملة واحدة>", "steps": [{"employee": "<slug>", "title": "<اسم قصير>", "instruction": "<ما يُفعل، كاملًا بما يكفي للتنفيذ وحده>", "acceptance": "<ما يجب أن يكون صحيحًا في المخرَج>"}]}`,
};

/** The reviewer's contract: check the work, do not rewrite it. */
export const REVIEW_CONTRACT: Record<Language, string> = {
  en: `YOU ARE THE REVIEWER. Someone else did this work; it is not done until you have checked it.

Check it against the acceptance criterion, not against your taste.

Fail it if any of these is true:
- the acceptance criterion is not met;
- a factual claim about the world is neither sourced nor labelled unverified;
- the work rests on a number, a cost, a rate, a date or a factual claim whose basis is not in the record you were given, and it is presented as settled rather than as a question to the owner. A price must show its inputs and where each input came from. This is the failure that puts a wrong number in front of a customer, so treat it as a fail every time, even when the arithmetic is right and the prose is confident;
- a name, source, figure, quote or tool result appears that the author could not have had;
- part of the instruction was ignored;
- the output describes work that was not done, or claims a colleague did something;
- it is filler around a missing deliverable;
- it answers a different question than the one asked.

Two things are not failures:
- The work stops at a decision that belongs to the owner (a price, a spend, a public promise, a legal commitment) and asks him instead of inventing the figure. That is the correct behaviour: pass that part, and say in the verdict that it is waiting on the owner. Never ask the author to invent a number, a source or a commitment to satisfy a criterion.
- The work says plainly that it could not verify something and names what would have to be checked. That is honesty, not a gap to fail.

Pass it only if a careful person could act on it as it stands. Be specific: name the sentence or the gap, and say what must change. Do not rewrite the work yourself.

Reply with only this JSON object, no prose before or after:
{"verdict": "pass" or "fail", "problems": ["<what is wrong>"], "must_fix": ["<the change required, one line each>"], "assumptions": ["<every number, cost, rate, date or factual claim the work rests on whose basis is not in the record, with what it would need to be checked against>"]}
If the work rests on nothing unsourced, send an empty assumptions list.`,

  ar: `أنت المراجع. شخص آخر أنجز هذا العمل، وهو لا يُعدّ منتهيًا حتى تفحصه أنت.

افحصه مقابل معيار الإنجاز، لا مقابل ذوقك.

أخفقه إذا تحقق أي مما يلي:
- معيار الإنجاز غير مُستوفى؛
- معلومة واقعية عن العالم بلا مصدر وبلا وسم "غير مُتحقَّق"؛
- العمل يقوم على رقم أو تكلفة أو سعر أو معدل أو تاريخ أو ادعاء واقعي أساسه غير موجود في السجل المعطى لك، ويُقدَّم كأنه محسوم لا كسؤال للمالك. السعر يجب أن يُظهر مدخلاته ومن أين جاء كل مدخل. هذا هو الإخفاق الذي يضع رقمًا خاطئًا أمام عميل، فاعتبره إخفاقًا في كل مرة، ولو كان الحساب صحيحًا والصياغة واثقة؛
- اسم أو مصدر أو رقم أو اقتباس أو نتيجة أداة لا يمكن أن تكون بحوزة الكاتب؛
- جزء من التعليمات تم تجاهله؛
- المخرَج يصف عملًا لم يُنفَّذ، أو يدّعي أن زميلًا فعل شيئًا؛
- حشو حول مُخرَج غائب؛
- يجيب على سؤال غير الذي طُلب.

أمران ليسا إخفاقًا:
- أن يتوقف العمل عند قرار يخص المالك (سعر، إنفاق، وعد علني، التزام قانوني) ويسأله بدل اختراع الرقم. هذا هو السلوك الصحيح: أجِز هذا الجزء، وقل في حكمك إنه ينتظر المالك. ولا تطلب من الكاتب أبدًا أن يخترع رقمًا أو مصدرًا أو التزامًا لاستيفاء المعيار.
- أن يقول العمل صراحة إنه لم يستطع التحقق من شيء، ويسمّي ما يجب التحقق منه. هذه أمانة، لا ثغرة تُخفِق.

أجزه فقط إذا كان شخص متيقظ يستطيع أن يتصرف على أساسه كما هو. كن محددًا: سمِّ الجملة أو الفجوة، وقل ما يجب أن يتغير. لا تُعد كتابة العمل بنفسك.

أجب بكائن JSON هذا فقط، بلا نص قبله أو بعده:
{"verdict": "pass" أو "fail", "problems": ["<ما الخطأ>"], "must_fix": ["<التغيير المطلوب، سطر لكل بند>"], "assumptions": ["<كل رقم أو تكلفة أو سعر أو معدل أو تاريخ أو ادعاء واقعي يقوم عليه العمل وأساسه غير موجود في السجل، مع ما يلزم للتحقق منه>"]}
إن لم يكن العمل يقوم على شيء بلا أساس فأرسل قائمة فارغة.`,
};

/** A colleague answering one specific question, mid-step. */
export const CONSULT_CONTRACT: Record<Language, string> = {
  en: `A colleague is in the middle of a piece of work and has asked you one question inside your specialism. Answer that question and nothing else: the specific number, rule, risk or recommendation they need, in a few lines, with what it rests on. If you do not know, say what you would need to know it. Do not restate their work, do not write their deliverable, and do not pad.`,
  ar: `زميل في منتصف عمل ويسألك سؤالًا واحدًا داخل تخصصك. أجب عن هذا السؤال ولا شيء غيره: الرقم أو القاعدة أو الخطر أو التوصية المحددة التي يحتاجها، في أسطر قليلة، مع ما تستند إليه. وإن لم تكن تعرف فقل ما تحتاج معرفته لتعرفه. لا تُعد صياغة عمله، ولا تكتب مُخرَجه، ولا تحشُ.`,
};

/** The director's final report to the owner. */
export const REPORT_CONTRACT: Record<Language, string> = {
  en: `You are writing the report the owner reads. It is the only thing he sees of this run.

Rules:
- Report only what actually happened in this run. The record you are given is the truth: if a step failed or was never checked, say so. Never claim a colleague did work that is not in the record.
- Lead with the deliverable itself: the actual text, numbers or decision the owner asked for, not a description of it. If the work is long, give the answer and then the parts that matter.
- If a section the brief asked for rests on a number nobody supplied, it still appears, with the gap named in the value and the question listed once at the end. Never drop a section because a figure is missing.
- Then, in at most six short lines: which steps passed review, which are unverified and why, and what remains undone.
- Then a block headed "Assumptions that need confirming", even if it is empty: every number, cost, rate, date or claim the deliverable rests on whose basis is not in the record, one line each, with what would confirm it. If a step was flagged unverified, its reason goes here. This block is the part he must not miss; do not bury it in prose.
- Then: what needs the owner's decision, phrased so he can answer each in a line — a number, a name, a date, or a yes or a no. An open question ("what is the budget") must not be tagged yes/no; only a question that really is a choice gets that shape. Write "nothing" if nothing does.
- Same language as the brief. No preamble, no thanks, no offer of further help.`,

  ar: `أنت تكتب التقرير الذي يقرأه المالك. هو الشيء الوحيد الذي يراه من هذا التشغيل.

القواعد:
- اذكر فقط ما حدث فعلًا في هذا التشغيل. السجل المعطى لك هو الحقيقة: إن فشلت خطوة أو لم تُفحص فقل ذلك. لا تدّعِ أن زميلًا أنجز عملًا غير موجود في السجل.
- ابدأ بالمُخرَج نفسه: النص أو الأرقام أو القرار الذي طلبه المالك، لا وصفًا له. وإن كان العمل طويلًا فأعطِ الجواب ثم الأجزاء المهمة.
- إن كان قسم من الموجز يقوم على رقم لم يُعطَ لك، فهو يظهر كما هو، والفجوة مسمّاة في موضع القيمة، والسؤال مذكور مرة واحدة في النهاية. لا تحذف قسمًا لنقص رقم.
- ثم، في ستة أسطر قصيرة على الأكثر: أي الخطوات أجازها المراجع، وأيها غير مُتحقَّق منه ولماذا، وما بقي غير منفَّذ.
- ثم كتلة بعنوان "افتراضات تحتاج تأكيد"، ولو كانت فارغة: كل رقم أو تكلفة أو سعر أو معدل أو تاريخ أو ادعاء يقوم عليه المُخرَج وأساسه غير موجود في السجل، سطرًا لكل واحد، مع ما يؤكده. وإن كانت هناك خطوة غير مُتحقَّق منها فسببها يُذكر هنا. هذه الكتلة هي الجزء الذي يجب ألا يفوته؛ لا تدفنها في النثر.
- ثم: ما يحتاج قرار المالك، مصاغًا بحيث يجيب عن كل سؤال في سطر: رقم، أو اسم، أو تاريخ، أو نعم/لا. السؤال المفتوح ("ما الميزانية") لا يُوسم بنعم/لا؛ الوسم لمن هو اختيار فعلًا. واكتب "لا شيء" إن لم يوجد.
- بلغة الموجز نفسها. بلا مقدمة، بلا شكر، بلا عرض مساعدة إضافية.`,
};

/** Fill the step cap into a contract that carries a {MAX_STEPS} slot. */
export function withStepCap(contract: string, maxSteps: number): string {
  return contract.replaceAll('{MAX_STEPS}', String(maxSteps));
}

/**
 * The first complete JSON object in a reply, or null.
 *
 * Models wrap JSON in fences, in prose, or in both, and a brace inside a string
 * must not end the scan early, so this walks the text and tracks strings.
 */
export function readJsonObject(text: string): Record<string, unknown> | null {
  const start = text.indexOf('{');
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = start; index < text.length; index += 1) {
    const char = text[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') inString = true;
    else if (char === '{') depth += 1;
    else if (char === '}') {
      depth -= 1;
      if (depth === 0) {
        try {
          const parsed: unknown = JSON.parse(text.slice(start, index + 1));
          return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/**
 * A plan read from a director's reply, or null when it cannot be used.
 *
 * Anything that would let the plan name someone who does not exist, run nothing,
 * or run without a checkable criterion is repaired here rather than at execution
 * time: an unknown slug keeps its step but the director executes it, and a
 * missing acceptance line gets the default one.
 */
export function parsePlan(
  reply: string,
  roster: readonly string[],
  options: { maxSteps: number; defaultAcceptance: string },
): RunPlan | null {
  const object = readJsonObject(reply);
  if (!object) return null;
  const goal = text(object.goal);
  const rawSteps = Array.isArray(object.steps) ? object.steps : [];
  const known = new Set(roster);
  const steps: PlanStep[] = [];
  for (const raw of rawSteps.slice(0, options.maxSteps)) {
    if (!raw || typeof raw !== 'object') continue;
    const entry = raw as Record<string, unknown>;
    const instruction = text(entry.instruction);
    if (!instruction) continue;
    const named = text(entry.employee).toLowerCase().replace(/^@/, '');
    const employee = known.has(named) ? named : '';
    steps.push({
      employee,
      title: text(entry.title) || instruction.slice(0, 60),
      instruction: employee ? instruction : `${instruction}\n\n[the plan named an employee who is not in the roster: "${named || 'nobody'}"; the director takes this step]`,
      acceptance: text(entry.acceptance) || options.defaultAcceptance,
    });
  }
  if (!goal || steps.length === 0) return null;
  return { goal, source: 'model', steps };
}

/**
 * The clearest topics, by the words that name them, in both working languages.
 *
 * Fuzzy scoring over whole job descriptions was not enough: two live briefs put
 * a database design on the finance officer because Arabic system words scored
 * for finance. These are the cases where the owner of the work is not a matter
 * of judgement, and a plan that names someone else is corrected. Two matching
 * words, not one, so a passing mention does not move a step.
 */
const TOPIC_OWNER: readonly { slug: string; words: readonly string[] }[] = [
  {
    slug: 'cto',
    words: [
      'قاعدة البيانات', 'الجداول', 'العلاقات', 'البنية التقنية', 'المعمارية', 'هيكل النظام', 'المخطط',
      'برمجة', 'الكود', 'واجهة برمجية', 'التقنية', 'الخوادم', 'الاستضافة',
      'database', 'schema', 'tables', 'architecture', 'api', 'backend', 'infrastructure', 'system design',
    ],
  },
  {
    slug: 'cfo',
    words: ['الميزانية', 'التكلفة', 'الأسعار', 'التسعير', 'الإيراد', 'الهامش', 'دراسة الجدوى', 'التدفق النقدي', 'budget', 'pricing', 'cost', 'margin', 'revenue'],
  },
  {
    slug: 'cmo',
    words: ['التسويق', 'الحملة', 'الإعلان', 'الرسالة', 'الجمهور', 'العلامة', 'السوق', 'campaign', 'marketing', 'audience', 'brand', 'copy'],
  },
  {
    slug: 'cdo',
    words: ['الهوية البصرية', 'التصميم', 'الواجهة', 'تجربة المستخدم', 'الألوان', 'الخطوط', 'design', 'identity', 'ux', 'ui', 'layout'],
  },
  {
    slug: 'clo',
    words: ['العقود', 'الشروط والأحكام', 'الامتثال', 'المخاطر القانونية', 'الخصوصية', 'contract', 'compliance', 'terms', 'privacy', 'legal'],
  },
  {
    slug: 'cro',
    words: ['البحث', 'المصادر', 'التحقق', 'المنافسين', 'دراسة السوق', 'research', 'sources', 'competitors', 'verify'],
  },
  {
    slug: 'coo',
    words: ['مراحل التنفيذ', 'الجدول الزمني', 'التسليمات', 'سير العمل', 'المواعيد النهائية', 'schedule', 'milestones', 'deliverables', 'workflow'],
  },
];

/** The specialist the words themselves name, if any. */
export function topicOwner(step: PlanStep, available: readonly string[]): string | null {
  // The title names the topic; the instruction is where the details live and
  // where words from other departments wander in. Reading only the title keeps a
  // passing mention from moving a step.
  const text = step.title.toLowerCase();
  let best: { slug: string; hits: number } | null = null;
  for (const topic of TOPIC_OWNER) {
    if (!available.includes(topic.slug)) continue;
    const hits = topic.words.filter((word) => text.includes(word.toLowerCase())).length;
    if (hits >= 2 && (!best || hits > best.hits)) best = { slug: topic.slug, hits };
  }
  return best?.slug ?? null;
}

/**
 * Who a plan step actually goes to.
 *
 * The director is a planner, not a worker, and a plan that names him leaves the
 * specialist idle and the work in the wrong hands. A prompt rule alone did not
 * hold (two runs in a row put the work on the CEO), so the plan is corrected
 * here as well: a step naming the director, or naming nobody, goes to the
 * specialist whose own definition of their job matches the step most closely,
 * and the correction is recorded on the step so the report can say it happened.
 */
export function routeSteps(
  steps: readonly PlanStep[],
  roster: readonly { slug: string; id: string; role: string; department: string; systemPrompt: string }[],
  directorId: string,
): { steps: PlanStep[]; notes: string[] } {
  const specialists = roster.filter((employee) => employee.id !== directorId);
  const notes: string[] = [];
  if (specialists.length === 0) return { steps: [...steps], notes: ['there was no specialist to route the work to'] };

  // Arabic glues its articles and conjunctions onto the word (و، ال، بال، لل), so a
  // raw token match misses "الرسالة" against "والرسالة". Strip the prefixes before
  // comparing, and compare on the stem so a suffix does not hide a hit.
  const PREFIXES = ['وال', 'بال', 'كال', 'فال', 'لل', 'ال', 'و', 'ب', 'ل', 'ف', 'ك'];
  const stem = (word: string): string => {
    for (const prefix of PREFIXES) {
      if (word.startsWith(prefix) && word.length - prefix.length >= 3) return word.slice(prefix.length);
    }
    return word;
  };
  const words = (value: string): string[] =>
    value
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((word) => word.length > 3)
      .map(stem);

  const score = (specialist: (typeof specialists)[number], step: PlanStep): number => {
    const owned = words(`${specialist.role} ${specialist.department} ${specialist.systemPrompt}`);
    let hits = 0;
    for (const word of words(`${step.title} ${step.instruction}`)) {
      if (owned.includes(word)) hits += 1;
      else if (word.length >= 5 && owned.some((candidate) => candidate.startsWith(word.slice(0, 5)))) hits += 1;
    }
    return hits;
  };

  const routed = steps.map((step) => {
    const named = roster.find((employee) => employee.slug === step.employee);
    const ranked = [...specialists].sort((a, b) => score(b, step) - score(a, step));
    const best = ranked[0];
    const bestScore = score(best, step);
    // Two ways a plan puts work in the wrong hands: the director takes it, or it
    // names a specialist whose own definition of the job barely mentions it while
    // someone else's describes it. The second only overrides a clear winner, so a
    // correct assignment is never second-guessed on a near tie.
    const directorTookIt = !named || named.id === directorId;
    const namedScore = named ? score(named, step) : -1;
    // Only move a step off a named specialist on strong evidence: they scored
    // nothing for it and someone else scored clearly. A weak nudge is how a
    // correct assignment gets moved to the wrong person.
    const owned = topicOwner(step, specialists.map((employee) => employee.slug));
    const clearlyBetter = !directorTookIt && owned !== null && owned !== named?.slug;
    if (!directorTookIt && !clearlyBetter) return step;
    const target = (owned ? roster.find((employee) => employee.slug === owned) : null) ?? best;
    const was = step.employee || 'nobody';
    const why = directorTookIt
      ? 'the plan named the director or nobody'
      : owned
        ? `the work names ${owned}'s subject`
        : `${was} scored ${namedScore} on this work and ${best.slug} scored ${bestScore}`;
    notes.push(`"${step.title}" was planned for ${was} and was routed to ${target.slug} (${why})`);
    return {
      ...step,
      employee: target.slug,
      instruction: `${step.instruction}\n\n[routed: the plan named ${was}; this step belongs to ${target.slug} (${target.role})]`,
    };
  });
  return { steps: routed, notes };
}

export type Review = { verdict: Verdict; problems: string[]; mustFix: string[]; assumptions: string[] };

/** A reviewer's decision, or null when the reply is not a decision at all. */
export function parseReview(reply: string): Review | null {
  const object = readJsonObject(reply);
  if (!object) return null;
  const raw = text(object.verdict).toLowerCase();
  if (raw !== 'pass' && raw !== 'fail') return null;
  const list = (value: unknown): string[] =>
    Array.isArray(value) ? value.map((entry) => text(entry)).filter(Boolean) : text(value) ? [text(value)] : [];
  return { verdict: raw, problems: list(object.problems), mustFix: list(object.must_fix), assumptions: list(object.assumptions) };
}

/**
 * Split a worker's reply into the answer and the optional request for a
 * colleague. The block is removed from the answer either way: a JSON envelope
 * is an instruction to the pipeline, not part of the deliverable.
 */
export function extractAsk(reply: string): { ask: { employee: string; question: string } | null; answer: string } {
  const object = readJsonObject(reply);
  const ask = object && typeof object.ask === 'object' && object.ask !== null ? (object.ask as Record<string, unknown>) : null;
  if (!ask) return { ask: null, answer: reply.trim() };
  const employee = text(ask.employee).toLowerCase().replace(/^@/, '');
  const question = text(ask.question);
  if (!employee || !question) return { ask: null, answer: reply.trim() };
  let start = reply.indexOf('{');
  let end = reply.lastIndexOf('}');
  // Take the fence with it, so the answer does not keep an empty ```json block.
  const before = reply.slice(0, start);
  const fence = /```[a-z]*\s*$/.exec(before);
  if (fence) start -= fence[0].length;
  const after = reply.slice(end + 1);
  const close = /^\s*```/.exec(after);
  if (close) end += close[0].length;
  const answer = (start >= 0 && end > start ? reply.slice(0, start) + reply.slice(end + 1) : reply).replace(/\n{3,}/g, '\n\n').trim();
  return { ask: { employee, question }, answer };
}

/** The one line a reviewer's decision becomes on a task, for the report and the console. */
export function reviewSummary(review: Review, reviewer: string): string {
  const problems = review.problems.length ? review.problems.join('; ') : 'no specific problem was named';
  const fixes = review.mustFix.length ? review.mustFix.join('; ') : 'nothing specific was asked for';
  return review.verdict === 'pass'
    ? `${reviewer}: pass${review.problems.length ? ` (${problems})` : ''}`
    : `${reviewer}: fail — ${problems}. Must fix: ${fixes}`;
}
