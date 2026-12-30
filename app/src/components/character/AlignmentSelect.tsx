import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

const NONE = '__none__';

/** The nine both printings list. */
const ALIGNMENTS = [
  'Lawful Good', 'Neutral Good', 'Chaotic Good',
  'Lawful Neutral', 'Neutral', 'Chaotic Neutral',
  'Lawful Evil', 'Neutral Evil', 'Chaotic Evil'
];

interface AlignmentSelectProps {
  id: string;
  value: string | undefined;
  labelClassName?: string;
  onChange: (alignment: string | undefined) => void;
}

export function AlignmentSelect({ id, value, labelClassName, onChange }: Readonly<AlignmentSelectProps>) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id} className={labelClassName}>Alignment</Label>
      <Select value={value ?? NONE} onValueChange={(next) => onChange(next === NONE ? undefined : next)}>
        <SelectTrigger id={id} className="w-full coarse:min-h-11 sm:max-w-xs">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>Not chosen</SelectItem>
          {ALIGNMENTS.map((alignment) => (
            <SelectItem key={alignment} value={alignment}>{alignment}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
