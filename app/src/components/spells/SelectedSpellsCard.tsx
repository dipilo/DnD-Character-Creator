import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { formatSpellLevel } from '@/components/spells/spellFormatting';
import type { Spell } from '@/types/dnd';

interface SelectedSpell {
  id: string;
  spell?: Spell;
  /** Why it can't be picked now, when it can't. */
  problem?: string;
}

interface SelectedSpellsCardProps {
  readonly picks: readonly SelectedSpell[];
  readonly onRemove: (spellIds: readonly string[]) => void;
}

const humanizeId = (value: string) => value.split('-').filter(Boolean).join(' ');

/** Lists every pick, because the browser below only shows what the current class can take. */
export function SelectedSpellsCard({ picks, onRemove }: SelectedSpellsCardProps) {
  if (picks.length === 0) return null;
  const unavailable = picks.filter((pick) => pick.problem);
  const ordered = [...picks].sort((left, right) =>
    Number(Boolean(right.problem)) - Number(Boolean(left.problem))
    || (left.spell?.level ?? 0) - (right.spell?.level ?? 0)
    || (left.spell?.name ?? left.id).localeCompare(right.spell?.name ?? right.id));

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Your Spells</CardTitle>
        {unavailable.length > 0 ? (
          <CardDescription>
            Your current classes can&apos;t pick the marked spells. Remove them, or keep them if your DM allows it.
          </CardDescription>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-3">
        <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {ordered.map(({ id, spell, problem }) => {
            const name = spell?.name ?? humanizeId(id);
            return (
              <li key={id} className="flex min-w-0 items-center justify-between gap-2 rounded-lg border py-1 pl-3 pr-1">
                <div className="min-w-0">
                  <p className="break-words text-sm font-medium">{name}</p>
                  <p className="text-xs text-muted-foreground">
                    {spell ? formatSpellLevel(spell.level) : null}
                    {problem ? (
                      <span className="text-amber-600 dark:text-amber-400">{spell ? ' · ' : ''}{problem}</span>
                    ) : null}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-11 w-11 shrink-0"
                  aria-label={`Remove ${name}`}
                  onClick={() => onRemove([id])}
                >
                  <X className="h-4 w-4" />
                </Button>
              </li>
            );
          })}
        </ul>
        {unavailable.length > 1 ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-11"
            onClick={() => onRemove(unavailable.map((pick) => pick.id))}
          >
            Remove {unavailable.length} marked spells
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}
