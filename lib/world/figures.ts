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

/** The figures in a piece of text, normalized: commas removed, Arabic digits read as Latin. */
export function figures(text: string): string[] {
  const cleaned = toLatin(text)
    // A list or section marker is a label, not a quantity.
    .replace(/^[ \t]*\(?\d{1,2}[.)\-][ \t]/gm, ' ')
    // Digits glued to letters are a name or a version, not a quantity.
    .replace(/[\p{L}]\d+(?:\.\d+)*|\d+[\p{L}]/gu, ' ');
  const found = cleaned.match(/\d[\d,]*(?:\.\d+)?/g) ?? [];
  return found.map((value) => value.replace(/,/g, '').replace(/\.$/, '')).filter((value) => value.length > 0);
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
  const known = new Set([...figures(record), ...figures(assumptions), ...derivedFigures(record)]);
  const seen = new Set<string>();
  const missing: string[] = [];
  for (const figure of figures(body)) {
    if (known.has(figure) || seen.has(figure)) continue;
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
