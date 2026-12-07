import React, { useEffect, useRef, useState } from 'react';
import { SessionState, User } from '../../types';
import { getGameMeta } from '../../icebreaker/games';
import { socket } from '../../services/socket';
import { Bot, Minus, Plus } from 'lucide-react';
import { EndOfGameActions, GameLobby, OpenGameTab } from './shared';
import AirHockeyLogo from './AirHockeyLogo';

interface Props {
  session: SessionState;
  participants: User[];
  isAdmin: boolean;
  isStarting: boolean;
  onStart: () => void;
  onStartRetro: () => void;
  onChangeGame: () => void;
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

const AirHockeyGame: React.FC<Props> = ({
  session, participants, isAdmin, isStarting, onStart, onStartRetro, onChangeGame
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

  // The game is played in a tab of its own: the whole window for the table.
  return (
    <div className="flex flex-col items-center gap-6 w-full">
      <AirHockeyLogo className="w-64 sm:w-80 h-auto" />
      <p className="text-text-muted text-center max-w-md">Tables of 4, three rounds, first to 3 goals. Your mallet follows the mouse or a finger.</p>
      <OpenGameTab
        sessionId={session.id}
        game="airhockey"
        page="/airhockey.html"
        color={META.color}
        hint="It opens in a new tab, the whole window for the table: full screen is one click away there. Come back here when you are done."
      />
      <EndOfGameActions isAdmin={isAdmin} onStartRetro={onStartRetro} onChangeGame={onChangeGame} />
    </div>
  );
};

export default AirHockeyGame;
