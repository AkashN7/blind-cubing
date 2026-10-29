import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  SPEFFZ_LETTERS,
  formatStickerLabel,
  type PieceType,
  type SpeffzLetter,
} from "@/lib/cube/speffz";

interface BufferSelectProps {
  pieceType: PieceType;
  value: SpeffzLetter;
  onChange: (letter: SpeffzLetter) => void;
  ariaLabel?: string;
}

export function BufferSelect({
  pieceType,
  value,
  onChange,
  ariaLabel,
}: BufferSelectProps) {
  return (
    <Select
      value={value}
      onValueChange={(next) => onChange(next as SpeffzLetter)}
    >
      <SelectTrigger aria-label={ariaLabel}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {SPEFFZ_LETTERS.map((letter) => (
          <SelectItem key={letter} value={letter}>
            {formatStickerLabel(pieceType, letter)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
