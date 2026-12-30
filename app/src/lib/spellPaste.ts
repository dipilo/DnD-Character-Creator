import { readComponents, splitComponents, type SpellDraft } from '@/lib/homebrewSpell';

type Label = 'level' | 'school' | 'castingTime' | 'range' | 'components' | 'duration' | 'classes' | 'ignored';

// Longest first, so "Range/Area" isn't read as "Range".
const LABELS: ReadonlyArray<readonly [string, Label]> = [
  ['available for', 'classes'],
  ['damage/effect', 'ignored'],
  ['casting time', 'castingTime'],
  ['attack/save', 'ignored'],
  ['spell lists', 'classes'],
  ['spell tags', 'ignored'],
  ['range/area', 'range'],
  ['components', 'components'],
  ['component', 'components'],
  ['duration', 'duration'],
  ['classes', 'classes'],
  ['school', 'school'],
  ['level', 'level'],
  ['range', 'range'],
  ['class', 'classes']
];

const HIGHER_LEVELS = /^(?:at higher levels|using a higher[- ]level spell slot)\s*[.:]*\s*/i;

const collapse = (value: string) => value.replaceAll(/\s+/g, ' ').trim();
const stripMarkup = (line: string) => collapse(line.replaceAll(/[*_#>]/g, '')).replace(/^- /, '');
const titleCase = (value: string) => value.replaceAll(/\b[a-z]/g, (letter) => letter.toUpperCase());

/** A caption squeezes the statblock onto one line, so each label starts its own. */
const splitInlineLabels = (text: string) => text
  .replaceAll(/[ \t]+(?=[*_]*(?:Casting Time|Range(?:\/Area)?|Components?|Duration|Classes|Available For)[*_]*:)/g, '\n')
  .replaceAll(/[ \t]+(?=[*_]*(?:At Higher Levels|Using a Higher[- ]Level Spell Slot)[*_]*[.:])/g, '\n');

const readLabel = (line: string): { label: Label; value: string; colon: boolean } | undefined => {
  const lower = line.toLowerCase();
  for (const [text, label] of LABELS) {
    if (!lower.startsWith(text)) continue;
    const rest = line.slice(text.length).trimStart();
    if (rest === '') return { label, value: '', colon: false };
    if (rest.startsWith(':')) return { label, value: rest.slice(1).trim(), colon: true };
    if (line[text.length] === ' ') return { label, value: rest, colon: false };
  }
  return undefined;
};

/** "3rd-level evocation (ritual)", "Level 3 Evocation (Wizard)", "Chronomancy Cantrip". */
const readLevelLine = (line: string): Partial<SpellDraft> | undefined => {
  if (line.length > 120) return undefined;
  const match = /\blevel (\d)\b|\b(\d)(?:st|nd|rd|th)?[- ]level\b|\bcantrip\b/i.exec(line);
  if (!match) return undefined;
  const bracketed = [...line.matchAll(/\(([^)]*)\)/g)].map(([, inner]) => inner).filter((inner) => !/ritual/i.test(inner));
  const school = collapse(line.replaceAll(/\([^)]*\)/g, ' ').replace(match[0], ' ').replaceAll(/\britual\b|[,·|]/gi, ' '));
  // More words than a school's name is a sentence that mentions a level.
  if (school.split(' ').length > 2 || school.endsWith('.')) return undefined;
  return {
    level: match[1] ?? match[2] ?? '0',
    ...(school ? { school: titleCase(school) } : {}),
    ...(bracketed.length > 0 ? { classes: bracketed.join(', ') } : {}),
    ...(/\britual\b/i.test(line) ? { ritual: true } : {})
  };
};

const applyField = (draft: Partial<SpellDraft>, label: Label, value: string) => {
  switch (label) {
    case 'castingTime':
      if (/\britual\b/i.test(value)) draft.ritual = true;
      draft.castingTime = collapse(value.replaceAll(/\(?(?:\bor )?\britual\b\)?/gi, ' '));
      break;
    case 'components':
      Object.assign(draft, readComponents(splitComponents(value).filter((entry) => !/^none$/i.test(entry))));
      break;
    case 'duration':
      if (/\bconcentration\b/i.test(value)) draft.concentration = true;
      draft.duration = value;
      break;
    case 'classes':
      draft.classes = value.replaceAll(/\s*\([^)]*\)/g, '');
      break;
    case 'level':
      draft.level = /\d/.exec(value)?.[0] ?? '0';
      break;
    case 'school':
      draft.school = titleCase(value);
      break;
    case 'range':
      draft.range = value;
      break;
    case 'ignored':
      break;
  }
};

/** "* - (a knucklebone)": the site's footnote for a material, or for a reaction's trigger. */
const applyFootnote = (draft: Partial<SpellDraft>, note: string) => {
  const text = note.replace(/^\(/, '').replace(/\)$/, '').trim();
  if (/^(?:which|when|taken)\b/i.test(text)) draft.castingTime = `${draft.castingTime ?? '1 reaction'}, ${text}`;
  else if (draft.material && !draft.materialText) draft.materialText = text;
};

const tidyProse = (lines: readonly string[]) => lines
  .join('\n')
  .replaceAll('***', '**')
  .replaceAll(/\n{3,}/g, '\n\n')
  .trim();

/** Reads a statblock copied from a post, a site or a homebrew document. Unread fields are absent. */
export function parsePastedSpell(text: string): Partial<SpellDraft> {
  const draft: Partial<SpellDraft> = {};
  const seen = new Set<Label>();
  const description: string[] = [];
  const higherLevels: string[] = [];
  let pending: Label | undefined;
  let prose = description;

  const take = (label: Label, value: string) => {
    seen.add(label);
    applyField(draft, label, value);
  };

  for (const raw of splitInlineLabels(text.replaceAll('\r', '')).split('\n')) {
    const line = stripMarkup(raw);
    const inProse = description.length > 0 || higherLevels.length > 0;
    if (!line || /^[-=\s]+$/.test(line)) {
      if (inProse) prose.push('');
      continue;
    }
    if (pending) {
      take(pending, line);
      pending = undefined;
      continue;
    }

    const footnote = /^\s*\*\s*-\s*(\S.*)$/.exec(raw);
    if (footnote) {
      applyFootnote(draft, footnote[1].trim());
      continue;
    }

    const labelled = readLabel(line);
    if (!draft.name && !inProse && seen.size === 0 && draft.level === undefined && !labelled?.colon && labelled?.value !== '') {
      const level = readLevelLine(line);
      if (level) Object.assign(draft, level);
      else if (/^ritual$/i.test(line)) draft.ritual = true;
      else draft.name = line;
      continue;
    }

    if (!inProse && draft.level === undefined) {
      const level = labelled?.colon ? undefined : readLevelLine(line);
      if (level) {
        Object.assign(draft, level);
        continue;
      }
    }
    if (!inProse && /^ritual$/i.test(line)) {
      draft.ritual = true;
      continue;
    }

    // Prose may open with "Range"; only a colon makes it a label there.
    if (labelled && (labelled.label === 'ignored' || !seen.has(labelled.label)) && (labelled.colon || !inProse)) {
      if (labelled.value) take(labelled.label, labelled.value);
      else pending = labelled.label;
      continue;
    }

    if (HIGHER_LEVELS.test(line)) {
      prose = higherLevels;
      const rest = line.replace(HIGHER_LEVELS, '');
      if (rest) prose.push(rest);
      continue;
    }
    prose.push(raw.trim());
  }

  if (description.length > 0) draft.description = tidyProse(description);
  if (higherLevels.length > 0) draft.higherLevels = tidyProse(higherLevels);
  return draft;
}
