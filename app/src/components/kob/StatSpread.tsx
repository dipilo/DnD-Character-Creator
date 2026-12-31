import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  DIE_DESCRIPTIONS,
  DIE_FACES,
  KOB_STAT_IDS,
  difficultyBandFor,
  getStatName,
  kob,
  outcomeBandFor,
  statBonusesForAge,
} from '@/data/gameSystems/kidsOnBikes/rules';
import { modifierNotation } from '@/lib/diceNotation';
import { rollOnScreen } from '@/store/diceTrayStore';
import type { KobDie, KobStatId } from '@/data/gameSystems/kidsOnBikes/types';
import { cn } from '@/lib/utils';

interface StatSpreadProps {
  statDice: Record<KobStatId, KobDie>;
  age: string | null;
  /** Omitted on the sheet, where the spread is fixed. */
  onChange?: (statId: KobStatId, die: KobDie) => void;
  /** Turns each fixed die into a Stat Check button. Only meaningful when `onChange` is omitted. */
  rollable?: boolean;
  /** The difficulty the GM set, when known; the roll's line then reads the outcome table. */
  target?: number | null;
  className?: string;
}

/** The line under the total is read off the imported table, not a scale written here. */
function rollStatCheck(statId: KobStatId, die: KobDie, bonus: number, target: number | null) {
  const faces = DIE_FACES[die];
  if (!faces) return;

  const dieDetail = bonus > 0 ? `${die} +${bonus} from age` : die;
  void rollOnScreen({
    notation: modifierNotation(faces, bonus),
    label: `${getStatName(statId)} check`,
    detail: target === null ? dieDetail : `${dieDetail} against ${target}`,
    explodeOnMax: true,
    describeOutcome: (outcome) => describeStatCheck(outcome.total, target),
  });
}

/** With a target it is the outcome verdict; without one, the band the total would beat. */
function describeStatCheck(total: number, target: number | null): string | null {
  if (target === null) {
    const band = difficultyBandFor(total);
    return band ? `Beats a difficulty of ${band.range}.` : null;
  }
  const margin = total - target;
  const band = outcomeBandFor(margin);
  if (!band) return null;
  const verdict = /^[^.!?]*[.!?]/.exec(band.explanation)?.[0] ?? band.explanation;
  return `${margin >= 0 ? '+' : ''}${margin}: ${verdict}`;
}

/** The +1s show against the stat, not folded into the die: the die is what you roll. */
export function StatSpread({ statDice, age, onChange, rollable, target = null, className }: Readonly<StatSpreadProps>) {
  const bonuses = statBonusesForAge(age);
  const editable = typeof onChange === 'function';

  return (
    <div className={cn('grid gap-3 sm:grid-cols-2 lg:grid-cols-3', className)}>
      {KOB_STAT_IDS.map((statId) => {
        const die = statDice[statId];
        const bonus = bonuses[statId] ?? 0;
        const controlId = `kob-stat-${statId}`;
        return (
          <div key={statId} className="rounded-lg border bg-card p-3">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor={controlId} className="shrink-0 whitespace-nowrap text-sm font-semibold">
                {getStatName(statId)}
              </Label>
              {editable && bonus > 0 ? (
                <Badge variant="secondary" className="shrink-0">
                  +{bonus} from age
                </Badge>
              ) : null}
            </div>
            {editable ? (
              <Select value={die} onValueChange={(value) => onChange(statId, value as KobDie)}>
                <SelectTrigger id={controlId} className="mt-2 h-11 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {kob.diceOrder.map((option) => (
                    <SelectItem key={option} value={option}>
                      {option}: {DIE_DESCRIPTIONS[option]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : null}
            {!editable && rollable ? (
              <button
                type="button"
                className="mt-2 min-h-11 w-full rounded-md border text-2xl font-bold text-brand transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                onClick={() => rollStatCheck(statId, die, bonus, target)}
              >
                {die}
                {bonus > 0 ? <span className="ml-1 text-base text-muted-foreground">+{bonus}</span> : null}
              </button>
            ) : null}
            {!editable && !rollable ? (
              <p className="mt-2 text-2xl font-bold text-brand">
                {die}
                {bonus > 0 ? <span className="ml-1 text-base text-muted-foreground">+{bonus}</span> : null}
              </p>
            ) : null}
            <p className="mt-1 text-xs text-muted-foreground">{DIE_DESCRIPTIONS[die]}</p>
            {/* A sheet card is half of a 19rem rail: beside the name, this broke the name mid-word. */}
            {!editable && bonus > 0 ? (
              <p className="mt-1 text-xs font-medium">+{bonus} from age</p>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
