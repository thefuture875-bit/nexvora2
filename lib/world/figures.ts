/**
 * The structural check on a deliverable: every figure has a basis, or it is
 * declared.
 *
 * The review contract asks a person-shaped reader to notice an invented number.
 * It usually does, and it missed one. This is the mechanical version that cannot
 * miss: pull every figure out of what was written, and require each one to be in
 * the record the author was given, or inside the assumptions block at the end of
 * the deliverable where the owner will read it.
 *
 * The hard part is not catching numbers, it is not failing good work, so the
 * exemptions are explicit and narrow:
 *
 *   labels       a list or section ordinal at the start of a line ("1.", "2)")
 *   names        digits glued to letters, such as a version or a product id
 *   stated       a figure the record itself contains, however it was written
 *   declared     a figure inside the assumptions block
 *
 * Everything else is unsourced: a price, a cost, a rate, a margin, a percentage,
 * a duration the brief did not give, a count the brief did not give.
 */

/** The heading that opens the block, in either working language. */
const ASSUMPTION_HEADING = /(?:^|\n)[ \t#*_>-]*(?:افتراضات تحتاج تأكيد|الافتراضات التي تحتاج تأكيد|assumptions that need confirming|assumptions needing confirmation)[^\n]*/i;

const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const toLatin = (value: string): string =>
  value.replace(/[٠-٩]/g, (digit) => String(ARABIC_DIGITS.indexOf(digit))).replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)));

/** The deliverable without its assumptions block, and the block itself. */
export function splitAssumptions(text: string): { body: string; assumptions: string } {
  const match = ASSUMPTION_HEADING.exec(text);
  if (!match) return { body: text, assumptions: '' };
  const at = match.index;
  return { body: text.slice(0, at), assumptions: text.slice(at) };
}

/**
 * Number words, so "خمس صفحات" in the brief excuses "5 صفحات" in the deliverable.
 *
 * Without this the check calls a page count the owner wrote himself an invented
 * figure, which is the false positive that would make the gate useless in
 * Arabic. Only the words that appear in ordinary business writing are listed,
 * and they map to the plain value: the check is asking whether a number has a
 * basis, not parsing a sentence.
 */
// "one" and "واحد" are left out on purpose: in business writing they are far more
// often a label or a pronoun ("tier one", "الخطوة واحد") than a quantity, and a
// false figure is what makes a gate unusable.
const NUMBER_WORDS: Record<string, number> = {
  'صفر': 0, 'اثنان': 2, 'اثنين': 2, 'اثنتان': 2, 'اثنتين': 2,
  'ثلاثة': 3, 'ثلاث': 3, 'أربعة': 4, 'أربع': 4, 'خمسة': 5, 'خمس': 5, 'ستة': 6, 'ست': 6,
  'سبعة': 7, 'سبع': 7, 'ثمانية': 8, 'ثمان': 8, 'تسعة': 9, 'تسع': 9, 'عشرة': 10, 'عشر': 10,
  'عشرون': 20, 'عشرين': 20, 'ثلاثون': 30, 'ثلاثين': 30, 'أربعون': 40, 'أربعين': 40,
  'خمسون': 50, 'خمسين': 50, 'ستون': 60, 'ستين': 60, 'سبعون': 70, 'سبعين': 70,
  'ثمانون': 80, 'ثمانين': 80, 'تسعون': 90, 'تسعين': 90, 'مئة': 100, 'مائة': 100,
  'مئتان': 200, 'مئتين': 200, 'ألف': 1000, 'الف': 1000, 'ألفان': 2000, 'ألفين': 2000,
  'مليون': 1_000_000, 'نصف': 0.5, 'ربع': 0.25,
  two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60,
  seventy: 70, eighty: 80, ninety: 90, hundred: 100, thousand: 1000, million: 1_000_000,
  half: 0.5, dozen: 12,
};

/** Arabic letters that are written several ways in the wild, folded to one. */
const fold = (word: string): string =>
  word.replace(/[\u064B-\u0652\u0670]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه');

const wordsAsFigures = (text: string): string[] => {
  const found: string[] = [];
  for (const raw of text.split(/[^\p{L}]+/u)) {
    if (!raw) continue;
    const value = NUMBER_WORDS[raw] ?? NUMBER_WORDS[fold(raw)];
    if (value !== undefined) found.push(String(value));
  }
  return found;
};

/** The figures in a piece of text, normalized: commas removed, Arabic digits read as Latin. */
export function figures(text: string): string[] {
  const cleaned = toLatin(text)
    // A list or section marker is a label, not a quantity, including when the
    // line opens with markdown furniture: "#### 1. Screen" is a heading.
    .replace(/^[ \t]*(?:[#>*_\-]+[ \t]+)*\(?\d{1,2}[.)\-][ \t]/gm, ' ')
    // A cell or a line that holds nothing but a number is structure, not a figure:
    // a numbered table row, a step marker, an index column.
    .replace(/\|[ \t]*\d{1,2}[ \t]*(?=\|)/g, '| ')
    .replace(/^[ \t]*\d{1,2}[ \t]*$/gm, ' ')
    // So is a number used as an index after the word for the thing it indexes:
    // "الأسبوع 2", "week 3", "tier 2". It names a row, it does not count anything.
    // A chain of them is the same label: "phase 2 and 3" names two rows, and
    // leaving the 3 behind failed a scope document over a heading.
    .replace(
      /(?:الأسبوع|الاسبوع|الشهر|اليوم|المرحلة|البند|الخطوة|السيناريو|الشاشة|شاشة|الصفحة|صفحة|القسم|قسم|خطوة|خطوات|أسبوع|شهر|يوم|week|month|day|phase|step|item|scenario|tier|part|section|screen|page)\s+\d{1,2}\b(?:\s*(?:and|or|&|و|أو|,|،|\/|-)\s*\d{1,2}\b)*/giu,
      ' ',
    )
    // Digits glued to letters are a name or a version, not a quantity.
    .replace(/[\p{L}]\d+(?:\.\d+)*|\d+[\p{L}]/gu, ' ');
  const found = cleaned.match(/\d[\d,]*(?:\.\d+)?/g) ?? [];
  return [...found.map((value) => value.replace(/,/g, '').replace(/\.$/, '')).filter((value) => value.length > 0), ...wordsAsFigures(text)];
}

/**
 * Figures that are plain arithmetic on two figures the record does contain.
 *
 * A brief that gives a day rate and a number of days expects a total. Requiring
 * that total to be declared would fail honest work, which is the one thing this
 * check must not do, so a figure that is exactly a sum, difference, product or
 * quotient of two record figures is accepted. It is a deliberate loosening: a
 * coincidence can excuse an invented number that happens to equal one of those
 * combinations, and that is a better failure than a gate that punishes the
 * arithmetic the brief asked for.
 */
export function derivedFigures(record: string, limit = 40): Set<string> {
  const base = [...new Set(figures(record))]
    .map((value) => Number(value))
    .filter((value) => Number.isFinite(value))
    .slice(0, limit);
  const derived = new Set<string>();
  const add = (value: number): void => {
    if (!Number.isFinite(value)) return;
    const rounded = Math.round(value * 100) / 100;
    derived.add(String(rounded));
    if (Number.isInteger(rounded)) derived.add(String(rounded));
  };
  const combine = (left: readonly number[], right: readonly number[]): number[] => {
    const next: number[] = [];
    for (const a of left) {
      for (const b of right) {
        // Two different figures, never one doubled: a number that only equals
        // twice itself is not evidence that it came from the record.
        if (a === b) continue;
        for (const value of [a + b, a - b, a * b, b === 0 ? Number.NaN : a / b]) {
          if (!Number.isFinite(value)) continue;
          add(value);
          next.push(value);
        }
      }
    }
    return next;
  };
  // Two rounds, not one: a brief that gives a day rate and a day count expects a
  // total, and the total is often the sum of a derived line and a given one.
  const first = combine(base, base);
  combine([...base, ...first.slice(0, limit * 2)], base);
  return derived;
}

/**
 * Every figure in the deliverable that has no basis in the record and is not
 * declared in the assumptions block. Empty means the deliverable may stand.
 */
export function unsourcedFigures(deliverable: string, record: string): string[] {
  const { body, assumptions } = splitAssumptions(deliverable);
  const known = new Set([...figures(record), ...figures(assumptions)]);
  const derived = [...derivedFigures(record)].map(Number).filter((value) => Number.isFinite(value));
  // A rounded division is still the division: 4,000 over 6 weeks is written
  // 666.66, 666.67 or 666.68 depending on where the author rounded. One percent
  // is wider than any rounding of a figure this size and far narrower than the
  // gap to a number that came from somewhere else.
  const nearDerived = (value: number): boolean =>
    derived.some((candidate) => Math.abs(value - candidate) <= Math.max(0.01, Math.abs(candidate) * 0.01));
  const seen = new Set<string>();
  const missing: string[] = [];
  for (const figure of figures(body)) {
    if (known.has(figure) || seen.has(figure)) continue;
    if (nearDerived(Number(figure))) continue;
    seen.add(figure);
    missing.push(figure);
  }
  return missing;
}

const LINK = /\bhttps?:\/\/[^\s)"'<>]+/gi;
const DOMAIN = /\b(?:[a-z0-9-]+\.)+(?:com|net|org|io|dev|ai|eg|co|uk|de|fr|app)\b/gi;

/**
 * Links and domains the deliverable cites that the record does not contain.
 *
 * Only citations are checked, not every quoted phrase: a paraphrase of a source
 * cannot be matched mechanically without failing honest work, and a gate that
 * fails good work is worse than no gate. A link is either in the material the
 * author was given, or it is invented, and there is no third case.
 */
export function unsourcedLinks(deliverable: string, record: string): string[] {
  const { body, assumptions } = splitAssumptions(deliverable);
  const given = `${record}\n${assumptions}`.toLowerCase();
  const found = new Set<string>();
  for (const match of `${body}`.matchAll(LINK)) {
    const url = match[0].replace(/[.,;:]+$/, '');
    if (!given.includes(url.toLowerCase())) found.add(url);
  }
  for (const match of body.matchAll(DOMAIN)) {
    const domain = match[0].toLowerCase();
    // A domain already reported as part of a cited link is the same finding.
    if (given.includes(domain) || [...found].some((entry) => entry.toLowerCase().includes(domain))) continue;
    found.add(domain);
  }
  return [...found];
}

/**
 * One line for a revision or a report: what has to change, and the three ways out
 * that the work contract already allows.
 */
export function unsourcedNote(figuresMissing: readonly string[], linksMissing: readonly string[], language: 'ar' | 'en'): string {
  const parts: string[] = [];
  if (figuresMissing.length) parts.push(figuresMissing.join('، ').replace(/، /g, ', '));
  if (linksMissing.length) parts.push(linksMissing.join(', '));
  const list = parts.join(' | ');
  return language === 'ar'
    ? `أرقام أو مصادر بلا أساس في السجل: ${list}. لكل واحد ثلاثة مخارج فقط: أن يكون أساسه في السجل مع ذكره، أو أن يُطرح على المالك كسؤال، أو أن يُذكر في كتلة "افتراضات تحتاج تأكيد" في آخر المُخرَج.`
    : `Figures or sources with no basis in the record: ${list}. Each has exactly three ways out: its basis is in the record and cited, it is put to the owner as a question, or it is stated in the "Assumptions that need confirming" block at the end of the deliverable.`;
}
