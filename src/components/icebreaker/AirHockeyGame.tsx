import React, { useEffect, useRef, useState } from 'react';
import { SessionState, User } from '../../types';
import { getGameMeta } from '../../icebreaker/games';
import { airHockeySocket } from '../../icebreaker/airHockeySocket';
import { socket } from '../../services/socket';
import { AlertCircle, Bot, LogOut, Minus, Plus, Shuffle, Trophy } from 'lucide-react';
import { GameLobby } from './shared';
import AirHockeyLogo from './AirHockeyLogo';

interface Props {
  session: SessionState;
  currentUser: User;
  participants: User[];
  isAdmin: boolean;
  isStarting: boolean;
  onStart: () => void;
  onStartRetro: () => void;
  onChangeGame: () => void;
  /** The board's last error: the board header, which shows it otherwise, is hidden while the game is on. */
  error?: string | null;
  /** Leave the session (the admin closes it): the board header's Leave is hidden while the game is on. */
  onLeave?: () => void;
}

const META = getGameMeta('airhockey')!;

/** The three rounds, one scene each, with what stands in the way. */
const SCENES = [
  { name: 'Ice', what: 'Icebergs, a penguin', bg: 'linear-gradient(135deg, #5ab8f0, #2a7de1)' },
  { name: 'Sea', what: 'Vortices, a shark', bg: 'linear-gradient(135deg, #1f8a9e, #0d4f7a)' },
  { name: 'Desert', what: 'Whirlwinds, a genie', bg: 'linear-gradient(135deg, #f0a040, #c8642a)' },
];

/** A room holds 16: bots fill what the players leave, one player at least. */
const SEATS = 16;

/**
 * The admin adds bots, played by the server on top of the players and balanced across the teams;
 * everyone else sees how many will play.
 */
const BotPicker: React.FC<{ sessionId: string; bots: number; players: number; isAdmin: boolean; disabled: boolean }> = ({
  sessionId, bots, players, isAdmin, disabled,
}) => {
  const max = Math.max(0, SEATS - Math.max(1, players));
  // Its own count, so quick clicks add up: the session's updates for older clicks are ignored
  // until the one for the last click comes back.
  const [count, setCount] = useState(bots);
  const sent = useRef<number | null>(null);
  useEffect(() => {
    if (sent.current === null || sent.current === bots) {
      sent.current = null;
      setCount(bots);
    }
  }, [bots]);
  // One update in flight at a time: concurrent ones can reach the session in any order (15 quick
  // clicks once left 11 bots). Clicks made meanwhile send only their last count, once the server
  // answers (or after 3 s without an answer).
  const queued = useRef<number | null>(null);
  const busy = useRef(false);
  const send = (n: number) => {
    busy.current = true;
    let over = false;
    const done = () => {
      if (over) return;
      over = true;
      busy.current = false;
      const next = queued.current;
      queued.current = null;
      if (next !== null) send(next);
    };
    setTimeout(done, 3000);
    socket.emit('airhockey:bots', { sessionId, bots: n }, done);
  };
  const set = (n: number) => {
    const next = Math.min(max, Math.max(0, n));
    sent.current = next;
    setCount(next);
    if (busy.current) queued.current = next;
    else send(next);
  };
  // People who arrive take seats: the count drops to the seats left, and goes to the server.
  // The game gives a bot's seat to anyone who comes in once it is on (air-hockey 2.0.1).
  useEffect(() => {
    if (isAdmin && !disabled && count > max) set(max);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [max]);
  if (!isAdmin) {
    return bots > 0 ? (
      <p className="flex items-center gap-2 text-text-muted text-sm"><Bot className="w-4 h-4" /> {bots} {bots === 1 ? 'bot plays' : 'bots play'} too</p>
    ) : null;
  }
  const step = 'w-9 h-9 flex items-center justify-center rounded-xl border border-border text-text hover:bg-primary/10 transition-colors disabled:opacity-40';
  return (
    <div className="flex items-center gap-3 bg-surface border border-border rounded-2xl px-4 py-3">
      <Bot className="w-5 h-5 text-primary" />
      <span className="font-bold text-text">Bots</span>
      <button type="button" className={step} aria-label="One bot less" disabled={disabled || count <= 0} onClick={() => set(count - 1)}>
        <Minus className="w-4 h-4" />
      </button>
      <span className="w-6 text-center font-black text-lg tabular-nums" aria-live="polite">{count}</span>
      <button type="button" className={step} aria-label="One bot more" disabled={disabled || count >= max} onClick={() => set(count + 1)}>
        <Plus className="w-4 h-4" />
      </button>
      <span className="text-xs text-text-muted max-w-40 text-left">On top of the players, split across the teams.</span>
    </div>
  );
};

/**
 * The rink: the game is loaded on demand, in its own chunk, and mounted in its own Shadow DOM.
 * Remounted after a reconnect, since the server drops a socket's game when it goes.
 */
const Rink: React.FC<{ sessionId: string; name: string }> = ({ sessionId, name }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [epoch, setEpoch] = useState(0);

  useEffect(() => {
    const again = () => setEpoch(e => e + 1);
    socket.on('connect', again);
    return () => { socket.off('connect', again); };
  }, []);

  useEffect(() => {
    let game: { destroy(): void } | undefined;
    let gone = false;
    import('air-hockey')
      .then(({ airHockey }) => {
        if (gone || !ref.current) return;
        game = airHockey(ref.current, { name, socket: airHockeySocket(socket, sessionId), fill: true });
        setStatus('ready');
      })
      .catch(() => !gone && setStatus('failed'));
    return () => {
      gone = true;
      game?.destroy();
    };
  }, [sessionId, name, epoch]);

  return (
    <div className="ah-rink">
      {status === 'loading' && <p className="absolute inset-0 flex items-center justify-center text-text-muted italic text-center px-4">Flooding the rink...</p>}
      {status === 'failed' && <p className="absolute inset-0 flex items-center justify-center text-text-muted text-center px-4">The game did not load. Check your connection and reload the page.</p>}
      <div ref={ref} className="h-full" />
    </div>
  );
};

const AirHockeyGame: React.FC<Props> = ({
  session, currentUser, participants, isAdmin, isStarting, onStart, onStartRetro, onChangeGame, error, onLeave
}) => {
  if (session.iceBreakerState?.step !== 'play') {
    return (
      <GameLobby
        meta={META}
        logo={<AirHockeyLogo className="w-72 sm:w-96 h-auto mx-auto" />}
        description="Two teams, up to 16 players, at tables of 4 played side by side. Three short rounds, first to 3 goals: the team that wins the most tables takes the round, and one podium ranks everyone. Steer your paddle with the mouse or a finger."
        startingLabel="Opening the rink..."
        participants={participants}
        isAdmin={isAdmin}
        isStarting={isStarting}
        onStart={onStart}
        onChangeGame={onChangeGame}
      >
        <ol className="grid grid-cols-3 gap-2 w-full max-w-md ib-fade-up" aria-label="The three rounds">
          {SCENES.map((s, i) => (
            <li key={s.name} className="rounded-2xl px-2 py-3 text-white shadow-md" style={{ background: s.bg }}>
              <span className="block text-[10px] font-black uppercase tracking-[0.2em] opacity-80">Round {i + 1}</span>
              <span className="block font-black text-lg">{s.name}</span>
              <span className="block text-xs opacity-90">{s.what}</span>
            </li>
          ))}
        </ol>
        <BotPicker
          sessionId={session.id}
          bots={session.iceBreakerState?.airHockeyBots ?? 0}
          players={participants.length}
          isAdmin={isAdmin}
          disabled={isStarting}
        />
      </GameLobby>
    );
  }

  // 44 px tall on a phone, the touch target size; slimmer from `sm` up.
  const tap = 'min-h-11 sm:min-h-9';
  return (
    // A bar above the rink, one line when it fits and wrapping when it does not (a phone, a big
    // zoom): the admin's buttons and Leave stay reachable. The rink gets every other pixel of height.
    <div className="ah-play flex flex-col gap-2 w-full">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 w-full min-h-10">
        <div className="flex items-center gap-3 min-w-0">
          <AirHockeyLogo className="shrink-0 h-9 w-auto" />
          <span className="hidden sm:block text-text-muted text-sm truncate">Tables of 4, three rounds, first to 3 goals. Your paddle follows the mouse or a finger. 🔊 on the first click.</span>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2 ml-auto">
          {isAdmin ? (
            <>
              <button onClick={onChangeGame} className={`${tap} flex items-center gap-1.5 px-2 text-sm font-bold text-text-muted hover:text-text transition-colors`}>
                <Shuffle className="w-4 h-4" /> Play another game
              </button>
              <button onClick={onStartRetro} className={`${tap} flex items-center gap-2 px-3 bg-primary text-white font-bold rounded-xl hover:bg-primary-hover transition-all shadow-lg shadow-primary/20 active:scale-[0.98]`}>
                <Trophy className="w-4 h-4" /> Start Retro
              </button>
            </>
          ) : (
            <p className="text-text-muted italic text-sm">Waiting for the admin to start the retro...</p>
          )}
          {onLeave && (
            <button onClick={onLeave} title="Leave session" aria-label="Leave session" className={`${tap} min-w-11 sm:min-w-9 flex items-center justify-center rounded-xl text-red-600 hover:bg-red-50 transition-colors`}>
              <LogOut className="w-5 h-5" />
            </button>
          )}
        </div>
        {error && (
          <p role="alert" className="w-full flex items-center gap-2 text-red-600 text-sm font-bold">
            <AlertCircle className="w-4 h-4 shrink-0" /> {error}
          </p>
        )}
      </div>
      <Rink sessionId={session.id} name={currentUser.name} />
    </div>
  );
};

export default AirHockeyGame;
