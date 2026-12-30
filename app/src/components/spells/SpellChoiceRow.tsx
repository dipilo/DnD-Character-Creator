import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { SheetCatalogPicker } from '@/components/character/SheetCatalogPicker';
import { formatSpellLevel } from '@/components/spells/spellFormatting';
import type { Spell } from '@/types/dnd';

interface SpellChoiceRowProps {
  readonly label: string;
  readonly count: number;
  readonly candidates: readonly Spell[];
  readonly selected: readonly string[];
  /** Names a pick the candidates no longer hold. */
  readonly spells: readonly Spell[];
  readonly onToggle: (spellId: string) => void;
}

/** One line a feat or subclass leaves open, with what was picked for it. */
export function SpellChoiceRow({ label, count, candidates, selected, spells, onToggle }: SpellChoiceRowProps) {
  const chosen = new Set(selected);
  const remaining = Math.max(0, count - selected.length);
  const pickLabel = remaining === 1 ? 'a spell' : `${remaining} spells`;

  return (
    <div className="space-y-2">
      <Separator />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium">{label}</p>
        {remaining > 0 ? (
          <SheetCatalogPicker
            triggerLabel={`Choose ${pickLabel}`}
            title="Choose a spell"
            description={label}
            items={candidates
              .filter((spell) => !chosen.has(spell.id))
              .map((spell) => ({
                id: spell.id,
                name: spell.name,
                detail: `${formatSpellLevel(spell.level)} · ${spell.school} · ${spell.source}`,
                keywords: spell.school
              }))}
            onPick={onToggle}
          />
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2">
        {selected.map((spellId) => (
          <Button
            key={spellId}
            type="button"
            size="sm"
            variant="secondary"
            className="min-h-11"
            onClick={() => onToggle(spellId)}
          >
            {spells.find((entry) => entry.id === spellId)?.name ?? spellId}
            <X className="ml-2 h-3 w-3" />
          </Button>
        ))}
        {selected.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {candidates.length === 0
              ? 'No spells in the enabled sources match this line.'
              : 'Nothing chosen yet.'}
          </p>
        ) : null}
      </div>
    </div>
  );
}
