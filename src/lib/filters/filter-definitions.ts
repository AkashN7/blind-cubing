export type FilterType = 'text' | 'select' | 'single-letter';

export interface FilterOption {
  value: string;
  label: string;
}

export interface FilterDefinition {
  key: string;
  label: string;
  type: FilterType;
  placeholder?: string;
  options?: FilterOption[];
  appliesTo: ('memo' | 'algorithm')[];
}

export interface ActiveFilter {
  key: string;
  value: string;
  groupId?: string;
}

export const STATUS_OPTIONS: FilterOption[] = [
  { value: '', label: 'All statuses' },
  { value: 'new', label: 'New' },
  { value: 'learning', label: 'Learning' },
  { value: 'reviewing', label: 'Reviewing' },
  { value: 'mastered', label: 'Mastered' },
];

export const METHOD_OPTIONS: FilterOption[] = [
  { value: '', label: 'All methods' },
  { value: 'op', label: 'Old Pochmann' },
  { value: 'm2', label: 'M2' },
  { value: '3style', label: '3-Style' },
];

export const PIECE_TYPE_OPTIONS: FilterOption[] = [
  { value: '', label: 'All pieces' },
  { value: 'corner', label: 'Corners' },
  { value: 'edge', label: 'Edges' },
];

export const FILTER_DEFINITIONS: FilterDefinition[] = [
  {
    key: 'pair',
    label: 'Pair',
    type: 'text',
    placeholder: 'e.g. AB',
    appliesTo: ['memo'],
  },
  {
    key: 'target',
    label: 'Target',
    type: 'text',
    placeholder: 'e.g. AB',
    appliesTo: ['algorithm'],
  },
  {
    key: 'firstLetter',
    label: 'First letter',
    type: 'single-letter',
    placeholder: 'A–X',
    appliesTo: ['memo'],
  },
  {
    key: 'secondLetter',
    label: 'Second letter',
    type: 'single-letter',
    placeholder: 'A–X',
    appliesTo: ['memo'],
  },
  {
    key: 'targetFirstLetter',
    label: 'First letter',
    type: 'single-letter',
    placeholder: 'A–X',
    appliesTo: ['algorithm'],
  },
  {
    key: 'targetSecondLetter',
    label: 'Second letter',
    type: 'single-letter',
    placeholder: 'A–X',
    appliesTo: ['algorithm'],
  },
  {
    key: 'buffer',
    label: 'Buffer',
    type: 'text',
    placeholder: 'e.g. A',
    appliesTo: ['algorithm'],
  },
  {
    key: 'algorithm',
    label: 'Algorithm',
    type: 'text',
    placeholder: 'Search algorithm',
    appliesTo: ['algorithm'],
  },
  {
    key: 'word',
    label: 'Memo word',
    type: 'text',
    placeholder: 'Search words',
    appliesTo: ['memo'],
  },
  {
    key: 'notes',
    label: 'Notes',
    type: 'text',
    placeholder: 'Search notes',
    appliesTo: ['memo', 'algorithm'],
  },
  {
    key: 'status',
    label: 'Status',
    type: 'select',
    placeholder: 'Status',
    options: STATUS_OPTIONS,
    appliesTo: ['memo', 'algorithm'],
  },
  {
    key: 'method',
    label: 'Method',
    type: 'select',
    placeholder: 'Method',
    options: METHOD_OPTIONS,
    appliesTo: ['algorithm'],
  },
  {
    key: 'pieceType',
    label: 'Piece type',
    type: 'select',
    placeholder: 'Piece type',
    options: PIECE_TYPE_OPTIONS,
    appliesTo: ['algorithm'],
  },
];

export function getFiltersForType(pageType: 'memo' | 'algorithm'): FilterDefinition[] {
  return FILTER_DEFINITIONS.filter((f) => f.appliesTo.includes(pageType));
}

export function activeFiltersToMemoFilters(filters: ActiveFilter[]): {
  pair?: string;
  firstLetter?: string;
  secondLetter?: string;
  word?: string;
  notes?: string;
  status?: string;
} {
  const result: Record<string, string> = {};
  for (const filter of filters) {
    if (filter.value) {
      result[filter.key] = filter.value;
    }
  }
  return result as {
    pair?: string;
    firstLetter?: string;
    secondLetter?: string;
    word?: string;
    notes?: string;
    status?: string;
  };
}

export function activeFiltersToAlgorithmFilters(filters: ActiveFilter[]): {
  target?: string;
  targetFirstLetter?: string;
  targetSecondLetter?: string;
  buffer?: string;
  algorithm?: string;
  notes?: string;
  status?: string;
  method?: string;
  pieceType?: string;
} {
  const result: Record<string, string> = {};
  for (const filter of filters) {
    if (filter.value) {
      result[filter.key] = filter.value;
    }
  }
  return result as {
    target?: string;
    targetFirstLetter?: string;
    targetSecondLetter?: string;
    buffer?: string;
    algorithm?: string;
    notes?: string;
    status?: string;
    method?: string;
    pieceType?: string;
  };
}

export function getFilterDefinition(key: string): FilterDefinition | undefined {
  return FILTER_DEFINITIONS.find((f) => f.key === key);
}