import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import AirHockeyGame from './AirHockeyGame';
import { RetroPhase } from '../../types';

const game = vi.hoisted(() => ({ airHockey: vi.fn(), destroy: vi.fn() }));
vi.mock('air-hockey', () => ({
  airHockey: game.airHockey.mockImplementation(() => ({ destroy: game.destroy, on: vi.fn() })),
}));
vi.mock('../../services/socket', () => ({
  socket: { on: vi.fn(), off: vi.fn(), emit: vi.fn() },
}));

const ana = { id: 'u1', name: 'Ana', isAdmin: false, votesRemaining: 5 };
const session = (iceBreakerState: any) => ({
  id: 's1', phase: RetroPhase.ICE_BREAKER, tickets: [], themes: [], currentThemeIndex: 0, adminId: 'u2', hasIceBreaker: true,
  iceBreakerState: { game: 'airhockey', questions: [], currentIndex: 0, ...iceBreakerState },
});

const renderGame = (state: any, { isAdmin = false, error = null as string | null } = {}) => {
  const props = {
    session: session(state) as any, currentUser: ana as any, participants: [ana] as any, isAdmin, isStarting: false,
    onStart: vi.fn(), onStartRetro: vi.fn(), onChangeGame: vi.fn(), onLeave: vi.fn(), error,
  };
  return { props, ...render(<AirHockeyGame {...props} />) };
};

describe('AirHockeyGame', () => {
  it('waits in the lobby, without loading the game', () => {
    renderGame({ step: 'lobby' }, { isAdmin: true });
    // The logo stands for the name, kept as a heading for screen readers; then the three rounds.
    expect(screen.getByRole('heading', { name: 'Air Hockey' })).toBeInTheDocument();
    expect(screen.getAllByRole('listitem').map(li => li.textContent)).toEqual(
      expect.arrayContaining([expect.stringMatching(/Round 1Ice/), expect.stringMatching(/Round 3Desert/)]),
    );
    expect(screen.getByRole('button', { name: /Start the game/ })).toBeInTheDocument();
    expect(game.airHockey).not.toHaveBeenCalled();
  });

  it('lets the admin add bots, up to the seats the players leave', async () => {
    const { socket } = await import('../../services/socket');
    const { props, rerender } = renderGame({ step: 'lobby', airHockeyBots: 2 }, { isAdmin: true });
    const emit = vi.mocked(socket.emit);
    emit.mockClear();
    const answer = () => (emit.mock.calls.at(-1)!.at(-1) as () => void)();
    fireEvent.click(screen.getByRole('button', { name: 'One bot more' }));
    expect(emit).toHaveBeenLastCalledWith('airhockey:bots', { sessionId: 's1', bots: 3 }, expect.any(Function));
    // Quick clicks add up before the server answers; only their last count goes, once it answers,
    // so the updates reach the session in click order.
    fireEvent.click(screen.getByRole('button', { name: 'One bot more' }));
    fireEvent.click(screen.getByRole('button', { name: 'One bot more' }));
    expect(emit).toHaveBeenCalledTimes(1);
    rerender(<AirHockeyGame {...props} session={session({ step: 'lobby', airHockeyBots: 3 }) as any} />);
    expect(screen.getByText('5')).toBeInTheDocument();
    answer();
    expect(emit).toHaveBeenCalledTimes(2);
    expect(emit).toHaveBeenLastCalledWith('airhockey:bots', { sessionId: 's1', bots: 5 }, expect.any(Function));
    answer();
    rerender(<AirHockeyGame {...props} session={session({ step: 'lobby', airHockeyBots: 5 }) as any} />);
    fireEvent.click(screen.getByRole('button', { name: 'One bot less' }));
    expect(emit).toHaveBeenLastCalledWith('airhockey:bots', { sessionId: 's1', bots: 4 }, expect.any(Function));
    // One player here: 15 bots fill the room.
    renderGame({ step: 'lobby', airHockeyBots: 15 }, { isAdmin: true });
    expect(screen.getAllByRole('button', { name: 'One bot more' }).at(-1)).toBeDisabled();
  });

  it('lowers the bots to the seats left when people arrive, and tells the server', async () => {
    const { socket } = await import('../../services/socket');
    const emit = vi.mocked(socket.emit);
    const { props, rerender } = renderGame({ step: 'lobby', airHockeyBots: 12 }, { isAdmin: true });
    emit.mockClear();
    // 4 players and 12 bots fill the 16 seats: 3 more people arrive, 3 bots go.
    const people = (n: number) => Array.from({ length: n }, (_, i) => ({ ...ana, id: `u${i}` }));
    rerender(<AirHockeyGame {...props} participants={people(4) as any} />);
    expect(screen.getByText('12')).toBeInTheDocument();
    rerender(<AirHockeyGame {...props} participants={people(7) as any} />);
    expect(screen.getByText('9')).toBeInTheDocument();
    expect(emit).toHaveBeenLastCalledWith('airhockey:bots', { sessionId: 's1', bots: 9 }, expect.any(Function));
    expect(screen.getByRole('button', { name: 'One bot more' })).toBeDisabled();
  });

  it("shows a player the admin's bots", () => {
    renderGame({ step: 'lobby', airHockeyBots: 3 });
    expect(screen.getByText(/3 bots play too/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'One bot more' })).not.toBeInTheDocument();
  });

  it('loads the game once it is on, under the player name, and destroys it on leave', async () => {
    const { unmount } = renderGame({ step: 'play' });
    await waitFor(() => expect(game.airHockey).toHaveBeenCalledOnce());
    const [el, opts] = game.airHockey.mock.calls[0];
    expect(el).toBeInstanceOf(HTMLDivElement);
    expect(opts.name).toBe('Ana');
    expect(opts.socket.binaryType).toBe('arraybuffer');
    // The rink fills the room the page gives it.
    expect(opts.fill).toBe(true);
    expect(screen.getByText('Waiting for the admin to start the retro...')).toBeInTheDocument();
    unmount();
    expect(game.destroy).toHaveBeenCalledOnce();
  });

  it("gives the admin Start Retro, Play another game and Leave in the game's bar", () => {
    const { props } = renderGame({ step: 'play' }, { isAdmin: true });
    fireEvent.click(screen.getByRole('button', { name: /Start Retro/ }));
    fireEvent.click(screen.getByRole('button', { name: /Play another game/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Leave session' }));
    expect(props.onStartRetro).toHaveBeenCalledOnce();
    expect(props.onChangeGame).toHaveBeenCalledOnce();
    expect(props.onLeave).toHaveBeenCalledOnce();
    expect(screen.queryByText('Waiting for the admin to start the retro...')).not.toBeInTheDocument();
  });

  it('gives a player Leave but not the admin buttons', () => {
    const { props } = renderGame({ step: 'play' });
    expect(screen.queryByRole('button', { name: /Start Retro/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Play another game/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Leave session' }));
    expect(props.onLeave).toHaveBeenCalledOnce();
  });

  it("shows the board's error in the bar, the board header being hidden", () => {
    renderGame({ step: 'play' }, { isAdmin: true, error: 'Could not change the game.' });
    expect(screen.getByRole('alert')).toHaveTextContent('Could not change the game.');
  });
});
