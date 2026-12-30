import { Link } from 'react-router-dom';
import { ArrowRight, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useLeftoverChoices } from '@/hooks/useLeftoverChoices';
import { removeLeftoverChoices, type LeftoverChoice } from '@/lib/leftoverChoices';
import type { Character } from '@/types/dnd';

interface LeftoverChoicesProps {
  readonly character: Partial<Character>;
  readonly onChange: (patch: Partial<Character>) => void;
}

function StepLink({ to, label }: Readonly<{ to: string; label: string }>) {
  return (
    <Button asChild variant="outline" size="sm" className="min-h-11 gap-2">
      <Link to={to}>
        {label}
        <ArrowRight className="h-4 w-4" />
      </Link>
    </Button>
  );
}

const counted = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`;

export function LeftoverChoices({ character, onChange }: LeftoverChoicesProps) {
  const { choices, spellCount, equipmentCount } = useLeftoverChoices(character);
  if (choices.length + spellCount + equipmentCount === 0) return null;

  const remove = (removed: readonly LeftoverChoice[]) => {
    onChange(removeLeftoverChoices(character, removed));
    toast.success(removed.length === 1 ? `${removed[0].name} removed` : `${removed.length} choices removed`);
  };

  return (
    <Card className="border-amber-500/60 bg-amber-500/5">
      <CardHeader>
        <CardTitle className="text-base">Leftover choices</CardTitle>
        <CardDescription>
          Your current class, species and background don&apos;t give you these. Remove them, or keep any your DM allows.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {choices.length > 0 ? (
          <ul className="grid gap-2 md:grid-cols-2">
            {choices.map((choice) => (
              <li
                key={`${choice.kind}-${choice.value}`}
                className="flex min-w-0 items-center justify-between gap-2 rounded-lg border bg-background py-1 pl-3 pr-1"
              >
                <div className="min-w-0">
                  <p className="break-words text-sm font-medium">{choice.name}</p>
                  <p className="text-xs text-muted-foreground">{choice.detail}</p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-11 w-11 shrink-0"
                  aria-label={`Remove ${choice.name}`}
                  onClick={() => remove([choice])}
                >
                  <X className="h-4 w-4" />
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="flex flex-wrap gap-2">
          {/* Too many feats is a choice of which to drop, so this never takes them all. */}
          {choices.filter((choice) => choice.kind !== 'feats').length > 1 ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-11"
              onClick={() => remove(choices.filter((choice) => choice.kind !== 'feats'))}
            >
              Remove all{choices.some((choice) => choice.kind === 'feats') ? ' but feats' : ''}
            </Button>
          ) : null}
          {spellCount > 0 ? <StepLink to="/builder/spells" label={`Review ${counted(spellCount, 'spell')}`} /> : null}
          {equipmentCount > 0 ? <StepLink to="/builder/equipment" label={`Review ${counted(equipmentCount, 'item')}`} /> : null}
        </div>
      </CardContent>
    </Card>
  );
}
