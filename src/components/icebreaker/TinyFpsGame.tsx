import React from 'react';
import { SessionState, User } from '../../types';
import { DEFAULT_FPS_MAP, FPS_MAPS, getGameMeta } from '../../icebreaker/games';
import { socket } from '../../services/socket';
import { EndOfGameActions, GameHeader, GameLobby, OpenGameTab } from './shared';

interface Props {
  session: SessionState;
  participants: User[];
  isAdmin: boolean;
  isStarting: boolean;
  onStart: () => void;
  onStartRetro: () => void;
  onChangeGame: () => void;
}

const META = getGameMeta('tinyfps')!;
const mapOf = (id: string | undefined) => FPS_MAPS.find(m => m.id === id) ?? FPS_MAPS.find(m => m.id === DEFAULT_FPS_MAP)!;

/** The admin picks the map; everyone else sees the pick. */
const MapPicker: React.FC<{ sessionId: string; picked: string; isAdmin: boolean; disabled: boolean }> = ({ sessionId, picked, isAdmin, disabled }) => (
  <div className="w-full max-w-2xl space-y-2">
    <p className="text-xs font-bold uppercase tracking-wider text-text-muted">{isAdmin ? 'Pick the map' : 'Map'}</p>
    <div role="radiogroup" aria-label="Map" className="grid gap-2 sm:grid-cols-3">
      {FPS_MAPS.map(m => {
        const on = m.id === picked;
        return (
          <button
            key={m.id}
            role="radio"
            aria-checked={on}
            disabled={!isAdmin || disabled}
            onClick={() => !on && socket.emit('tinyfps:map', { sessionId, map: m.id })}
            className={`min-h-[44px] rounded-2xl border-2 p-3 text-left transition-all ${on ? '' : 'border-border'} ${isAdmin ? 'hover:border-text-muted' : 'cursor-default'} disabled:opacity-100 ${!on && !isAdmin ? 'opacity-50' : ''}`}
            style={on ? { borderColor: META.color, background: `${META.color}14` } : undefined}
          >
            <span className="block font-bold text-text">{m.name}</span>
            <span className="block text-xs font-semibold" style={{ color: META.color }}>{m.tag}</span>
            <span className="block text-xs text-text-muted mt-1">{m.blurb}</span>
          </button>
        );
      })}
    </div>
  </div>
);

const TinyFpsGame: React.FC<Props> = ({ session, participants, isAdmin, isStarting, onStart, onStartRetro, onChangeGame }) => {
  const state = session.iceBreakerState;
  const map = mapOf(state?.fpsMap);

  if (state?.step !== 'play') {
    return (
      <GameLobby
        meta={META}
        description="Two teams, one flag each: take theirs home, keep yours. Played with mouse and keyboard, full screen in a new tab, everyone in the same match."
        startingLabel="Opening the game..."
        participants={participants}
        isAdmin={isAdmin}
        isStarting={isStarting}
        onStart={onStart}
        onChangeGame={onChangeGame}
      >
        <MapPicker sessionId={session.id} picked={map.id} isAdmin={isAdmin} disabled={isStarting} />
      </GameLobby>
    );
  }

  return (
    <div className="flex flex-col items-center gap-6 w-full">
      <GameHeader emoji={META.emoji} name={META.name} color={META.color} subtitle={`${map.name}: capture the flag, up to 16 players. Mouse and keyboard.`} />
      <OpenGameTab
        sessionId={session.id}
        game="tinyfps"
        page="/fps.html"
        color={META.color}
        hint="It opens full screen in a new tab: pick your character, then Start. Come back here when you are done."
      />
      <EndOfGameActions isAdmin={isAdmin} onStartRetro={onStartRetro} onChangeGame={onChangeGame} />
    </div>
  );
};

export default TinyFpsGame;
