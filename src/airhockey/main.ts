// The Air Hockey tab, opened from the retro's ice breaker (AirHockeyGame.tsx): the whole window for
// the table. No React, no app shell: the socket, the game loaded on demand, and a line of text when
// something goes wrong.
import { socket } from '../services/socket';
import { gameSocket, joinGame } from '../gameTab/gameSocket';
import { readTicket } from '../gameTab/ticket';

const el = document.getElementById('game')!;
const msg = document.getElementById('msg')!;
const say = (text: string | null) => {
  msg.hidden = text === null;
  msg.textContent = text ?? '';
};

const ticket = readTicket('retro_airhockey_ticket');
let game: { destroy(): void } | undefined;
/** Sent off by the server: the game is over for this tab, no rejoining on reconnect. */
let off = false;

/** Why the server sent this tab off: the retro moved on, or the player joined from another tab. */
const OVER: Record<string, string> = {
  ended: 'The game is over. Go back to the retro.',
  elsewhere: 'You joined the game from another tab. You can close this one.',
};

const mount = async () => {
  if (off) return;
  try {
    const [{ name }, { airHockey }] = await Promise.all([
      joinGame<{ name: string }>(socket, 'airhockey', ticket!),
      import('air-hockey'),
    ]);
    // Sent off while the game loaded.
    if (off) return;
    game?.destroy();
    game = airHockey(el, { name, socket: gameSocket(socket, 'airhockey'), fill: true });
    say(null);
  } catch (e) {
    say(
      (e as Error).message === 'No game running'
        ? 'The game is over or has not started. Go back to the retro.'
        : 'The game did not load. Go back to the retro and open it again.',
    );
  }
};

if (!ticket) {
  say('Open Air Hockey from your retro.');
} else {
  void mount();
  // The server drops a socket's player when it goes: back in on reconnect.
  socket.on('disconnect', () => off || say('Connection lost, reconnecting...'));
  socket.io.on('reconnect', () => void mount());
  socket.on('airhockey:over', ({ reason }: { reason?: string } = {}) => {
    off = true;
    game?.destroy();
    game = undefined;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    say(OVER[reason ?? ''] ?? OVER.ended);
  });
}
