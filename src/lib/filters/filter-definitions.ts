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

export const VERIFICATION_OPTIONS: FilterOption[] = [
  { value: '', label: 'All verification states' },
  { value: 'valid', label: 'Valid' },
  { value: 'invalid', label: 'Invalid' },
  { value: 'unverified', label: 'Unverified' },
  { value: 'unsupported', label: 'Unsupported' },
];

export const KIND_OPTIONS: FilterOption[] = [
  { value: '', label: 'All types' },
  { value: 'edge', label: 'Edge' },
  { value: 'corner', label: 'Corner' },
  { value: 'both', label: 'Edge + corner' },
  { value: 'other', label: 'Other' },
];

export const DUE_OPTIONS: FilterOption[] = [
  { value: '', label: 'All' },
  { value: 'due', label: 'Due' },
  { value: 'scheduled', label: 'Scheduled' },
  { value: 'unscheduled', label: 'Unscheduled' },
];

export const HINT_OPTIONS: FilterOption[] = [
  { value: '', label: 'All attempts' },
  { value: 'clean', label: 'Unassisted' },
  { value: 'hint', label: 'Hint used' },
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
    placeholder: 'A, X, D',
    appliesTo: ['memo'],
  },
  {
    key: 'secondLetter',
    label: 'Second letter',
    type: 'single-letter',
    placeholder: 'A, X, D',
    appliesTo: ['memo'],
  },
  {
    key: 'targetFirstLetter',
    label: 'First letter',
    type: 'single-letter',
    placeholder: 'A, X, D',
    appliesTo: ['algorithm'],
  },
  {
    key: 'targetSecondLetter',
    label: 'Second letter',
    type: 'single-letter',
    placeholder: 'A, X, D',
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
  {
    key: 'verification',
    label: 'Verification',
    type: 'select',
    placeholder: 'Verification',
    options: VERIFICATION_OPTIONS,
    appliesTo: ['algorithm'],
  },
  // Stats-page specific filter definitions (not used in memo/algorithm managers)
  {
    key: 'stats_pair',
    label: 'Pair',
    type: 'text',
    placeholder: 'e.g. AB',
    appliesTo: [],
  },
  {
    key: 'stats_word',
    label: 'Memo word',
    type: 'text',
    placeholder: 'Search words',
    appliesTo: [],
  },
  {
    key: 'stats_kind',
    label: 'Type',
    type: 'select',
    placeholder: 'Type',
    options: KIND_OPTIONS,
    appliesTo: [],
  },
  {
    key: 'stats_status',
    label: 'Status',
    type: 'select',
    placeholder: 'Status',
    options: STATUS_OPTIONS,
    appliesTo: [],
  },
  {
    key: 'stats_due',
    label: 'Due',
    type: 'select',
    placeholder: 'Due',
    options: DUE_OPTIONS,
    appliesTo: [],
  },
  {
    key: 'stats_target',
    label: 'Target',
    type: 'text',
    placeholder: 'e.g. AB',
    appliesTo: [],
  },
  {
    key: 'stats_algorithm',
    label: 'Algorithm',
    type: 'text',
    placeholder: 'Search algorithm text',
    appliesTo: [],
  },
  {
    key: 'stats_method',
    label: 'Method',
    type: 'select',
    placeholder: 'Method',
    options: METHOD_OPTIONS,
    appliesTo: [],
  },
  {
    key: 'stats_pieceType',
    label: 'Piece type',
    type: 'select',
    placeholder: 'Piece type',
    options: PIECE_TYPE_OPTIONS,
    appliesTo: [],
  },
  {
    key: 'stats_verification',
    label: 'Verification',
    type: 'select',
    placeholder: 'Verification',
    options: VERIFICATION_OPTIONS,
    appliesTo: [],
  },
  {
    key: 'stats_hint',
    label: 'Hint',
    type: 'select',
    placeholder: 'Hint',
    options: HINT_OPTIONS,
    appliesTo: [],
  },
  {
    key: 'stats_session',
    label: 'Session',
    type: 'text',
    placeholder: 'Search session name',
    appliesTo: [],
  },
];

function pickFilters(keys: readonly string[]): FilterDefinition[] {
  return keys.flatMap((key) => {
    const definition = FILTER_DEFINITIONS.find((filter) => filter.key === key);
    return definition ? [definition] : [];
  });
}

export const STATS_MEMO_FILTERS = pickFilters([
  'stats_pair',
  'stats_word',
  'stats_kind',
  'stats_status',
  'stats_due',
]);

export const STATS_ALGORITHM_PERFORMANCE_FILTERS = pickFilters([
  'stats_target',
  'stats_algorithm',
  'stats_method',
  'stats_pieceType',
  'stats_verification',
  'stats_hint',
]);

export const STATS_ALGORITHM_ATTEMPT_FILTERS = pickFilters([
  'stats_target',
  'stats_algorithm',
  'stats_method',
  'stats_pieceType',
  'stats_hint',
]);

export const STATS_ALGORITHM_LOG_FILTERS = pickFilters([
  'stats_target',
  'stats_algorithm',
  'stats_method',
  'stats_pieceType',
  'stats_verification',
  'stats_hint',
  'stats_session',
]);

export const STATS_TIMER_SESSION_FILTERS = pickFilters(['stats_session']);

export const STATS_TIMER_SOLVE_FILTERS = pickFilters(['stats_session']);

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
  verification?: string;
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
    verification?: string;
  };
}

export function getFilterDefinition(key: string): FilterDefinition | undefined {
  return FILTER_DEFINITIONS.find((f) => f.key === key);
}