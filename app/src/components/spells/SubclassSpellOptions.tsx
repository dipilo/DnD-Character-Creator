import { SpellChoiceRow } from '@/components/spells/SpellChoiceRow';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { getRulesEdition } from '@/lib/builderRules';
import {
  isSameSpell,
  resolveFeatSpellChoiceCandidates,
  resolveSubclassSpellEntries,
  updateFeatSpellSelection
} from '@/lib/featGrants';
import {
  describeSubclassSpellChoice,
  getActiveSubclassSpellChoices,
  getPendingSubclassSpellLists
} from '@/lib/subclassSpells';
import type { Character, Spell } from '@/types/dnd';

type SubclassSpellPicks = Pick<Character, 'subclassSpellOptions' | 'subclassSpellSelections'>;

interface SubclassSpellOptionsProps {
  resolvedClasses: Parameters<typeof resolveSubclassSpellEntries>[0];
  character: SubclassSpellPicks;
  spells: readonly Spell[];
  /** The sheet lists finished picks among its spells, so it asks only for what is missing. */
  pendingOnly?: boolean;
  /** Omitted on a read-only sheet, which still says which list is in use. */
  onChange?: (patch: SubclassSpellPicks) => void;
}

/** What a subclass leaves open: which list, for one that prints several, and which spells. */
export function SubclassSpellOptions({ resolvedClasses, character, spells, pendingOnly, onChange }: Readonly<SubclassSpellOptionsProps>) {
  const { subclassSpellOptions, subclassSpellSelections } = character;
  const held = resolveSubclassSpellEntries(resolvedClasses, character, spells);

  return (
    <>
      {getPendingSubclassSpellLists(resolvedClasses).map(({ subclassId, subclassName, options }) => (
        <div key={subclassId} className="space-y-1.5">
          <Label htmlFor={`spell-list-${subclassId}`}>{subclassName} spells</Label>
          <Select
            value={subclassSpellOptions?.[subclassId] ?? ''}
            disabled={!onChange}
            onValueChange={(option) => onChange?.({ subclassSpellOptions: { ...subclassSpellOptions, [subclassId]: option } })}
          >
            <SelectTrigger id={`spell-list-${subclassId}`} className="w-full coarse:min-h-11 sm:max-w-xs">
              <SelectValue placeholder="Choose a list" />
            </SelectTrigger>
            <SelectContent>
              {options.map((option) => (
                <SelectItem key={option} value={option}>{option}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      ))}
      {onChange ? resolvedClasses.flatMap((resolved) => getActiveSubclassSpellChoices(resolved, subclassSpellOptions)
        .map((choice) => ({ choice, selected: subclassSpellSelections?.[choice.id] ?? [] }))
        .filter(({ choice, selected }) => !pendingOnly || selected.length < choice.count)
        .map(({ choice, selected }) => (
          <SpellChoiceRow
            key={choice.id}
            label={`${resolved.subclass?.name}: ${describeSubclassSpellChoice(choice)}`}
            count={choice.count}
            candidates={resolveFeatSpellChoiceCandidates(
              { ...choice, level: choice.spellLevels },
              spells,
              getRulesEdition(resolved.cls.sourceId, resolved.cls.source)
            ).filter((spell) => !held.some((entry) => isSameSpell(entry, spell.name)))}
            selected={selected}
            spells={spells}
            onToggle={(spellId) => onChange({
              subclassSpellSelections: updateFeatSpellSelection(subclassSpellSelections, choice, spellId)
            })}
          />
        ))) : null}
    </>
  );
}
