export interface SiteData {
  generatedAt: string;
  sourceSheet: string;
  statuses: string[];
  statusCounts: Record<string, number>;
  goodPotentialFamilyCount?: number;
  familyCount?: number;
  gameRowCount?: number;
  dateCoverage: {
    withRealDate: number;
    exportDateOnly: number;
    total: number;
    gameRowCount?: number;
  };
  games: Game[];
  links: LinkRow[];
  meetings: Meeting[];
  reasonThemes: ReasonTheme[];
  families: Family[];
  people: PersonStats[];
  peopleParseWarnings?: { id: string; name: string; warnings: string[] }[];
  timelineEvents: TimelineEvent[];
  recentTimeline: TimelineEvent[];
  genres: string[];
  mechanics: string[];
  buildTypes: string[];
}

export interface Game {
  id: string;
  name: string;
  pitch: string;
  description: string;
  genre: string;
  mechanic: string;
  genreDerived: boolean;
  mechanicDerived: boolean;
  /** Owners (canonical). Same as madeBy; kept for older call sites. */
  madeBy: string[];
  madeByRaw: string;
  /** Owner people chips — defaults from Made by; optional Owners column overrides. */
  owners: string[];
  ownersRaw?: string;
  /** Additional people who worked on the game (optional Contributors column). */
  contributors: string[];
  contributorsRaw?: string;
  itchAccount?: string;
  teamsPostedBy?: string;
  repoPath?: string | null;
  status: string;
  goodPotential?: boolean;
  statusUpdated: string | null;
  stageDate: string | null;
  stageReason?: string;
  mainDate?: string | null;
  teamsFirstPosted: string | null;
  testNotes: string;
  nextStep: string;
  notes: string;
  primaryUrls: string[];
  otherUrls: string[];
  links: LinkRow[];
  buildTypes: string[];
  familyKey: string;
  nameFamilyKey?: string;
  previousVersionIds?: string[];
  nextVersionIds?: string[];
  versionDepth?: number;
  versionLabel?: string;
  explicitVersionGraph?: boolean;
  history: HistoryEvent[];
  daysInStatus: number | null;
  statusSince: string | null;
  anchorDate: string | null;
  hasRealDate: boolean;
}

export interface LinkRow {
  url: string | null;
  label: string;
  gameId: string | null;
  gameName: string;
  postedBy: string;
  date: string | null;
  buildType: string | null;
  labelOnly?: boolean;
}

export interface HistoryEvent {
  date: string;
  status: string | null;
  reason: string;
  source: string;
}

export interface Meeting {
  date: string;
  title: string;
  docUrl: string | null;
  summary: string;
  decisions: MeetingDecision[];
}

export interface MeetingDecision {
  game: string;
  gameId: string;
  oldStatus: string | null;
  newStatus: string;
  reason: string;
  requiredChanges: string[];
  reasonThemes: string[];
}

export interface ReasonTheme {
  label: string;
  count: number;
  examples: string[];
}

export interface Family {
  familyKey: string;
  gameIds: string[];
  versionOrder?: string[];
  versionRoots?: string[];
  versionChildren?: Record<string, string[]>;
  statuses: {
    id: string;
    name: string;
    status: string;
    statusSince: string | null;
    versionLabel?: string;
    versionDepth?: number;
    depth?: number;
  }[];
  status: string;
  representativeId: string;
  versionCount: number;
  madeBy: string[];
  owners: string[];
  contributors: string[];
  goodPotential?: boolean;
  pitch?: string;
  daysInStatus?: number | null;
  statusSince?: string | null;
  firstVersionDate?: string | null;
}

export interface PersonStats {
  name: string;
  /** Owned + contributed family keys (union). */
  familyKeys: string[];
  gameIds: string[];
  ownedFamilyKeys: string[];
  contributedFamilyKeys: string[];
  ownedGameIds: string[];
  contributedGameIds: string[];
  /** Status rollup for owned families (drives the Team ring). */
  statusCounts: Record<string, number>;
  submitted: number;
  greenLit: number;
  hitRate: number | null;
}

export interface TimelineVersionRef {
  id: string;
  name: string;
  status: string;
}

export interface TimelineEvent {
  date: string;
  gameId: string;
  gameName: string;
  familyKey?: string;
  status: string | null;
  label: string;
  type: string;
  priority: number;
  isExportNoise: boolean;
  versions?: TimelineVersionRef[];
}

export type ViewId =
  | 'dashboard'
  | 'games'
  | 'timeline'
  | 'pipeline'
  | 'meetings'
  | 'families'
  | 'people'
  | 'filters'
  | 'themes'
  | 'days'
  | 'builds'
  | 'search';

export interface AppState {
  view: ViewId;
  status: string | null;
  person: string | null;
  genre: string | null;
  mechanic: string | null;
  buildType: string | null;
  family: string | null;
  theme: string | null;
  gameId: string | null;
  date: string | null;
  from: string | null;
  to: string | null;
  group: 'day' | 'week';
  q: string;
  meetingReplay: number | null;
  meeting: string | null;
  replayStep: number | null;
  goodPotentialOnly: boolean;
}