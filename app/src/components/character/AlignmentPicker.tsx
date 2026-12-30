import type { KeyboardEvent } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const COLUMNS = 3;

/** Law to chaos across, good to evil down. */
const ALIGNMENTS = [
  'Lawful Good', 'Neutral Good', 'Chaotic Good',
  'Lawful Neutral', 'Neutral', 'Chaotic Neutral',
  'Lawful Evil', 'Neutral Evil', 'Chaotic Evil'
];

const VERTICAL_STEP: Record<string, number> = { ArrowUp: -COLUMNS, ArrowDown: COLUMNS };

interface AlignmentPickerProps {
  id: string;
  value: string | undefined;
  labelClassName?: string;
  onChange: (alignment: string | undefined) => void;
}

export function AlignmentPicker({ id, value, labelClassName, onChange }: Readonly<AlignmentPickerProps>) {
  // A native radio group walks its list; up and down have to move a whole row here.
  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>, index: number) => {
    const step = VERTICAL_STEP[event.key];
    if (!step) return;
    event.preventDefault();
    const next = ALIGNMENTS[index + step];
    if (!next) return;
    onChange(next);
    document.getElementById(`${id}-${index + step}`)?.focus();
  };

  return (
    <fieldset className="max-w-md space-y-2">
      <legend className={cn('text-sm font-medium leading-none', labelClassName)}>Alignment</legend>
      <div className="grid grid-cols-3 gap-1.5">
        {ALIGNMENTS.map((alignment, index) => (
          <label
            key={alignment}
            className="flex min-h-11 cursor-pointer items-center justify-center rounded-md border px-1.5 py-2 text-center text-sm leading-tight transition-colors hover:bg-accent has-[:checked]:border-primary has-[:checked]:bg-primary has-[:checked]:text-primary-foreground has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-background"
          >
            <input
              id={`${id}-${index}`}
              type="radio"
              name={id}
              value={alignment}
              checked={value === alignment}
              onChange={() => onChange(alignment)}
              onKeyDown={(event) => handleKeyDown(event, index)}
              className="sr-only"
            />
            {alignment}
          </label>
        ))}
      </div>
      {value ? (
        <Button type="button" variant="ghost" size="sm" className="-ml-3 coarse:min-h-11" onClick={() => onChange(undefined)}>
          Clear {value}
        </Button>
      ) : null}
    </fieldset>
  );
}
