import { useId, useMemo, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import { ClipboardPaste } from 'lucide-react';
import { toast } from 'sonner';
import { SpellDetail } from '@/components/spells/SpellDetail';
import { formatSpellLevel } from '@/components/spells/spellFormatting';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { ComboboxInput } from '@/components/ui/combobox-input';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useContentLibrary } from '@/data/runtimeContent';
import { createEmptySpellDraft, createSpellDraft, missingSpellFields, previewSpell, type SpellDraft } from '@/lib/homebrewSpell';
import type { useHomebrewSuggestions } from '@/lib/homebrewSuggestions';
import { ABILITY_ABBREVIATIONS } from '@/lib/sheetDerivations';
import { DAMAGE_TYPES } from '@/lib/spellFacets';
import { parsePastedSpell } from '@/lib/spellPaste';
import type { AbilityScores } from '@/types/dnd';

const ABILITIES = Object.keys(ABILITY_ABBREVIATIONS) as Array<keyof AbilityScores>;
const SPELL_LEVELS = Array.from({ length: 10 }, (_, level) => level);

interface SpellFieldsProps {
  readonly draft: SpellDraft;
  readonly setDraft: Dispatch<SetStateAction<SpellDraft>>;
  readonly suggestions: ReturnType<typeof useHomebrewSuggestions>;
}

interface FieldProps {
  readonly label: string;
  readonly hint?: string;
  readonly children: (id: string) => ReactNode;
}

function Field({ label, hint, children }: FieldProps) {
  const id = useId();
  return (
    <div className="min-w-0 space-y-2">
      <Label htmlFor={id}>{label}</Label>
      {children(id)}
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

interface CheckProps {
  readonly label: string;
  readonly checked: boolean;
  readonly onChange: (next: boolean) => void;
}

function Check({ label, checked, onChange }: CheckProps) {
  return (
    <label className="flex items-center gap-2 text-sm font-medium coarse:min-h-11">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      {label}
    </label>
  );
}

function SpellStarter({ setDraft }: Pick<SpellFieldsProps, 'setDraft'>) {
  const { spells } = useContentLibrary();
  const [query, setQuery] = useState('');
  const [pasted, setPasted] = useState('');
  const [open, setOpen] = useState(false);

  const options = useMemo(
    () => spells.map((spell) => ({ value: spell.id, label: spell.name, description: spell.source })),
    [spells]
  );

  const copySpell = (spellId: string) => {
    const spell = spells.find((entry) => entry.id === spellId);
    setQuery('');
    if (spell) setDraft((current) => ({ ...createSpellDraft(spell), id: current.id }));
  };

  const fillFromPaste = () => {
    const parsed = parsePastedSpell(pasted);
    const filled = { ...createEmptySpellDraft(), castingTime: '', duration: '', ...parsed };
    setDraft((current) => ({ ...filled, id: current.id }));
    setPasted('');
    setOpen(false);
    const missing = [...missingSpellFields(filled), ...(parsed.level === undefined ? ['Level'] : [])];
    if (missing.length > 0) toast.warning(`Couldn't read: ${missing.join(', ')}.`);
    else toast.success('Spell filled in. Check it before saving.');
  };

  return (
    <Collapsible open={open} onOpenChange={setOpen} className="space-y-3 rounded-lg border bg-muted/20 p-3">
      <div className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
        <Field label="Start from an existing spell">
          {(id) => (
            <ComboboxInput id={id} value={query} onChange={setQuery} suggestions={options} multiValue={false} onSelect={copySpell} placeholder="Search spells" />
          )}
        </Field>
        <CollapsibleTrigger asChild>
          <Button type="button" variant="outline" className="gap-2 coarse:min-h-11">
            <ClipboardPaste className="h-4 w-4" />
            Paste a spell
          </Button>
        </CollapsibleTrigger>
      </div>
      <CollapsibleContent className="space-y-3">
        <Field label="Spell text" hint="Name, level and school, casting time, range, components, duration, then the description.">
          {(id) => <Textarea id={id} rows={8} value={pasted} onChange={(event) => setPasted(event.target.value)} />}
        </Field>
        <Button type="button" className="coarse:min-h-11" disabled={!pasted.trim()} onClick={fillFromPaste}>Fill in the form</Button>
      </CollapsibleContent>
    </Collapsible>
  );
}

export function SpellFields({ draft, setDraft, suggestions }: SpellFieldsProps) {
  const set = (patch: Partial<SpellDraft>) => setDraft((current) => ({ ...current, ...patch }));
  const isCantrip = draft.level === '0';
  const spellLists = useMemo(
    () => [...new Set([...suggestions.classNames, ...suggestions.subclassNames])],
    [suggestions.classNames, suggestions.subclassNames]
  );
  const toggleSave = (ability: keyof AbilityScores, next: boolean) =>
    set({ saves: ABILITIES.filter((entry) => (entry === ability ? next : draft.saves.includes(entry))) });

  return (
    <>
      <SpellStarter setDraft={setDraft} />

      <Field label="Name">
        {(id) => <Input id={id} value={draft.name} onChange={(event) => set({ name: event.target.value })} />}
      </Field>

      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Level">
          {(id) => (
            <Select value={draft.level} onValueChange={(level) => set({ level })}>
              <SelectTrigger id={id} className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                {SPELL_LEVELS.map((level) => <SelectItem key={level} value={String(level)}>{formatSpellLevel(level)}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label="School">
          {(id) => <ComboboxInput id={id} value={draft.school} onChange={(school) => set({ school })} suggestions={suggestions.spellSchools} multiValue={false} placeholder="Evocation, or your own" />}
        </Field>
        <Field label="Casting Time">
          {(id) => <ComboboxInput id={id} value={draft.castingTime} onChange={(castingTime) => set({ castingTime })} suggestions={suggestions.castingTimes} multiValue={false} placeholder="1 reaction, which you take when..." />}
        </Field>
        <Field label="Range">
          {(id) => <ComboboxInput id={id} value={draft.range} onChange={(range) => set({ range })} suggestions={suggestions.spellRanges} multiValue={false} placeholder="Self (15-foot cone)" />}
        </Field>
        <Field label="Duration">
          {(id) => <ComboboxInput id={id} value={draft.duration} onChange={(duration) => set({ duration })} suggestions={suggestions.spellDurations} multiValue={false} placeholder="Up to 1 minute" />}
        </Field>
        <Field label="Spell Lists" hint="Classes or subclasses. Left empty, it can only be added from the character sheet.">
          {(id) => <ComboboxInput id={id} value={draft.classes} onChange={(classes) => set({ classes })} suggestions={spellLists} placeholder="Wizard, Bard" />}
        </Field>
      </div>

      <div className="flex flex-wrap gap-x-6 gap-y-2">
        <Check label="Verbal" checked={draft.verbal} onChange={(verbal) => set({ verbal })} />
        <Check label="Somatic" checked={draft.somatic} onChange={(somatic) => set({ somatic })} />
        <Check label="Material" checked={draft.material} onChange={(material) => set({ material })} />
        <Check label="Ritual" checked={draft.ritual} onChange={(ritual) => set({ ritual })} />
        <Check label="Concentration" checked={draft.concentration} onChange={(concentration) => set({ concentration })} />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {draft.material ? (
          <Field label="Materials">
            {(id) => <Input id={id} value={draft.materialText} onChange={(event) => set({ materialText: event.target.value })} placeholder="a ruby worth 50 gp, which the spell consumes" />}
          </Field>
        ) : null}
        <Field label="Other Cost">
          {(id) => <Input id={id} value={draft.otherComponents} onChange={(event) => set({ otherComponents: event.target.value })} placeholder="one Hit Die" />}
        </Field>
      </div>

      <Field label="Description" hint="Leave a blank line between paragraphs. For a table, write each row on its own line as: 1 | Red | Fire">
        {(id) => <Textarea id={id} rows={8} value={draft.description} onChange={(event) => set({ description: event.target.value })} />}
      </Field>
      <Field label="At Higher Levels">
        {(id) => <Textarea id={id} value={draft.higherLevels} onChange={(event) => set({ higherLevels: event.target.value })} />}
      </Field>

      <fieldset className="space-y-4 rounded-lg border p-3">
        <legend className="px-1 text-sm font-medium">Rolls</legend>
        <p className="text-xs text-muted-foreground">
          Optional. The sheet reads rolls from the description, and anything set here replaces what it read.
        </p>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Spell Attack">
            {(id) => (
              <Select value={draft.attack || 'none'} onValueChange={(value) => set({ attack: value === 'none' ? '' : value as SpellDraft['attack'] })}>
                <SelectTrigger id={id} className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">From the description</SelectItem>
                  <SelectItem value="melee">Melee</SelectItem>
                  <SelectItem value="ranged">Ranged</SelectItem>
                </SelectContent>
              </Select>
            )}
          </Field>
          <Field label="Damage Types">
            {(id) => <ComboboxInput id={id} value={draft.damageTypes} onChange={(damageTypes) => set({ damageTypes })} suggestions={DAMAGE_TYPES} placeholder="fire, or your own" />}
          </Field>
          <Field label="Dice">
            {(id) => <Input id={id} value={draft.dice} onChange={(event) => set({ dice: event.target.value })} placeholder="2d6" />}
          </Field>
          {isCantrip ? (
            <Field label="Dice at 5th, 11th and 17th level">
              {(id) => <Input id={id} value={draft.tierDice} onChange={(event) => set({ tierDice: event.target.value })} placeholder="2d10, 3d10, 4d10" />}
            </Field>
          ) : (
            <Field label="Extra dice per slot level">
              {(id) => <Input id={id} value={draft.upcastDice} onChange={(event) => set({ upcastDice: event.target.value })} placeholder="1d6" />}
            </Field>
          )}
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          {ABILITIES.map((ability) => (
            <Check key={ability} label={`${ABILITY_ABBREVIATIONS[ability]} save`} checked={draft.saves.includes(ability)} onChange={(next) => toggleSave(ability, next)} />
          ))}
          <Check label="Heals" checked={draft.healing} onChange={(healing) => set({ healing })} />
        </div>
      </fieldset>

      <section className="space-y-2" aria-label="Preview">
        <h3 className="text-sm font-medium">{draft.name.trim() || 'Preview'}</h3>
        <SpellDetail spell={previewSpell(draft)} />
      </section>
    </>
  );
}
