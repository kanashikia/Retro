import { IceBreakerGameId, IceBreakerState, RetroPhase, SessionState } from '../types';

// Client game registry. Keep ids and availability in sync with
// server/utils/iceBreaker.js — the server is the one that validates picks.
export interface IceBreakerGameMeta {
  id: IceBreakerGameId;
  name: string;
  emoji: string;
  tagline: string;
  /** Accent color used on the wheel segment, the pick card and the game header. */
  color: string;
  available: boolean;
  /** Shows a "New" sticker on the pick card. */
  isNew?: boolean;
  /** While it is played, the board header and phase stepper step aside: the game takes the page. */
  fullHeight?: boolean;
}

export const ICE_BREAKER_GAMES: IceBreakerGameMeta[] = [
  {
    id: 'questions',
    name: 'Question Roulette',
    emoji: '🎰',
    tagline: 'The wheel picks a name, Gemini picks the question.',
    color: '#6366f1',
    available: true,
  },
  {
    id: 'emoji',
    name: 'Emoji Charades',
    emoji: '🎬',
    tagline: 'Three emojis, one movie. Fastest guess wins.',
    color: '#f59e0b',
    available: true,
    isNew: true,
  },
  {
    id: 'justone',
    name: 'Just One',
    emoji: '💡',
    tagline: 'One secret word, one clue each. Duplicates burn.',
    color: '#10b981',
    available: true,
    isNew: true,
  },
  {
    id: 'wyr',
    name: 'Would You Rather',
    emoji: '🤔',
    tagline: 'Two options, one pick. Where does the team stand?',
    color: '#ec4899',
    available: true,
    isNew: true,
  },
  {
    id: 'fakedef',
    name: 'Fake Definition',
    emoji: '📖',
    tagline: 'Invent a definition, spot the real one.',
    color: '#0ea5e9',
    available: true,
    isNew: true,
  },
  {
    id: 'airhockey',
    name: 'Air Hockey',
    emoji: '🏒',
    tagline: 'Two teams, live, up to 16. Tables of 4, three rounds: ice, sea, desert.',
    color: '#06b6d4',
    available: true,
    isNew: true,
    fullHeight: true,
  },
  {
    id: 'tinyfps',
    name: 'Tiny FPS',
    emoji: '🚩',
    tagline: 'Capture the flag in 3D, two teams, in a tab of its own.',
    color: '#f97316',
    available: true,
    isNew: true,
  },
];

export const RANDOM_GAME = 'random' as const;
export type GamePick = IceBreakerGameId | typeof RANDOM_GAME;

/** How long after the server stamped a spin a freshly loaded client still plays the wheel. */
export const SPIN_REPLAY_WINDOW_MS = 8000;

export const getGameMeta = (id: IceBreakerGameId | null | undefined): IceBreakerGameMeta | undefined =>
  ICE_BREAKER_GAMES.find(g => g.id === id);

/** A full-height game is being played: the page is the game's, no board header nor stepper. */
export const isFullHeightGame = (session: Pick<SessionState, 'phase' | 'iceBreakerState'>): boolean =>
  session.phase === RetroPhase.ICE_BREAKER
  && !!getGameMeta(session.iceBreakerState?.game)?.fullHeight
  && session.iceBreakerState?.step === 'play';

export const availableGames = (): IceBreakerGameMeta[] => ICE_BREAKER_GAMES.filter(g => g.available);

/** Games the random wheel can land on: playable ones minus what the admin switched off. */
export const wheelGames = (excluded: IceBreakerGameId[] = []): IceBreakerGameMeta[] =>
  availableGames().filter(g => !excluded.includes(g.id));

/** Legacy sessions had no `game` field: questions present means the questions game. */
export const resolveGame = (state: IceBreakerState | undefined | null): IceBreakerGameId | null => {
  if (!state) return null;
  if (state.game && getGameMeta(state.game)) return state.game;
  if (state.game === undefined && (state.questions?.length ?? 0) > 0) return 'questions';
  return null;
};

/**
 * Tiny FPS maps, in the order the admin sees them. Keep the keys in sync with the game's MAPS
 * (server/utils/tinyFps.js checks them): the game itself stays out of the main bundle.
 */
export const FPS_MAPS = [
  { id: 'highline', name: 'Highline', tag: 'Rooftops', blurb: 'Rooftops over a city: three routes, wall-runs and dashes.' },
  { id: 'tranquility', name: 'Tranquility', tag: 'Moon · half gravity', blurb: 'A moon base in a crater: half gravity, rovers and ships.' },
  { id: 'landfall', name: 'Landfall', tag: 'Beach · wreck', blurb: 'A ship wrecked across a Caribbean beach, two camps at either end.' },
] as const;
export const DEFAULT_FPS_MAP = 'highline';
