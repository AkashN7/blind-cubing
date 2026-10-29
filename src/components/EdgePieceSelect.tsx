import { PIECE_STICKER_LETTERS } from "@/lib/cube/letter-state";
import {
  formatStickerLabel,
  letterToPiece,
  type SpeffzLetter,
} from "@/lib/cube/speffz";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface EdgePieceSelectProps {
  value: SpeffzLetter;
  onChange: (letter: SpeffzLetter) => void;
  excludeLetters?: SpeffzLetter[];
  ariaLabel?: string;
}

export function EdgePieceSelect({
  value,
  onChange,
  excludeLetters = [],
  ariaLabel,
}: EdgePieceSelectProps) {
  const excludedPieces = new Set(
    excludeLetters.map((letter) => letterToPiece("edge", letter)),
  );

  const options = PIECE_STICKER_LETTERS.edge
    .map((letters) => letters[0])
    .filter((letter) => !excludedPieces.has(letterToPiece("edge", letter)));

  return (
    <Select
      value={value}
      onValueChange={(next) => onChange(next as SpeffzLetter)}
    >
      <SelectTrigger aria-label={ariaLabel}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((letter) => (
          <SelectItem key={letter} value={letter}>
            {formatStickerLabel("edge", letter)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
