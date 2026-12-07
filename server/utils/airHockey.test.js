import { describe, it, expect, vi } from 'vitest';
import {
    AIR_HOCKEY_RULES, MAX_FRAME, MIN_PING_GAP_MS, airHockeyBots, createAirHockeyHost, isAirHockeyOn, setAirHockeyBots,
    signAirHockeyTicket, startAirHockeyGame, toArrayBuffer, verifyAirHockeyTicket,
} from './airHockey.js';
import { signFpsTicket } from './tinyFps.js';

const fakeRoom = () => ({
    start: vi.fn(),
    stop: vi.fn(),
    connect: vi.fn(),
    disconnect: vi.fn(),
    receive: vi.fn(),
    size: 0,
});

const host = ({ now } = {}) => {
    const rooms = [];
    const h = createAirHockeyHost({ now, makeRoom: (rules) => { const r = { ...fakeRoom(), rules }; rooms.push(r); return r; } });
    return { h, rooms };
};

describe('air hockey host', () => {
    it('opens one game per session with the short rules, and closes it with its last player', () => {
        const { h, rooms } = host();
        h.join('a', 's1', 'Ana', vi.fn());
        h.join('b', 's1', 'Bob', vi.fn());
        h.join('c', 's2', 'Chloé', vi.fn());
        expect(rooms).toHaveLength(2);
        expect(rooms[0].rules).toEqual({ ...AIR_HOCKEY_RULES, bots: 0 });
        expect(rooms[0].start).toHaveBeenCalledOnce();
        expect(rooms[0].connect).toHaveBeenCalledTimes(2);
        h.leave('a');
        expect(rooms[0].stop).not.toHaveBeenCalled();
        h.leave('b');
        h.leave('b');
        expect(rooms[0].disconnect).toHaveBeenCalledTimes(2);
        expect(rooms[0].stop).toHaveBeenCalledOnce();
        h.join('d', 's1', 'Dan', vi.fn());
        expect(rooms).toHaveLength(3);
    });

    it("joins under the session's name, whatever name the client sends", () => {
        const { h, rooms } = host();
        h.join('a', 's1', 'Ana', vi.fn());
        h.receive('a', JSON.stringify({ t: 'join', name: 'Admin 👑' }));
        expect(rooms[0].receive).toHaveBeenCalledWith(expect.anything(), JSON.stringify({ t: 'join', name: 'Ana' }));
    });

    it('relays a ping with only its clock, drops one without a number', () => {
        const { h, rooms } = host();
        h.join('a', 's1', 'Ana', vi.fn());
        h.receive('a', JSON.stringify({ t: 'ping', n: 1234.5, extra: 'x'.repeat(50) }));
        h.receive('a', JSON.stringify({ t: 'ping', n: 'soon' }));
        h.receive('a', JSON.stringify({ t: 'ping' }));
        expect(rooms[0].receive).toHaveBeenCalledOnce();
        expect(rooms[0].receive).toHaveBeenCalledWith(expect.anything(), JSON.stringify({ t: 'ping', n: 1234.5 }));
    });

    it('answers at most one ping per socket a second, each socket on its own clock', () => {
        let t = 10_000;
        const { h, rooms } = host({ now: () => t });
        h.join('a', 's1', 'Ana', vi.fn());
        h.join('b', 's1', 'Bob', vi.fn());
        const ping = (id, n) => h.receive(id, JSON.stringify({ t: 'ping', n }));
        ping('a', 1);
        ping('a', 2);
        ping('b', 3);
        t += MIN_PING_GAP_MS - 1;
        ping('a', 4);
        t += 1;
        ping('a', 5);
        const sent = rooms[0].receive.mock.calls.map(([, data]) => JSON.parse(data).n);
        expect(sent).toEqual([1, 3, 5]);
    });

    it('passes inputs as their exact bytes, drops oversized and stray frames', () => {
        const { h, rooms } = host();
        h.receive('nobody', new ArrayBuffer(5));
        h.join('a', 's1', 'Ana', vi.fn());
        // A Buffer is a view into a larger pool.
        const pool = new Uint8Array(64).fill(9);
        h.receive('a', Buffer.from(pool.buffer, 10, 5));
        const [, bytes] = rooms[0].receive.mock.calls[0];
        expect(bytes).toBeInstanceOf(ArrayBuffer);
        expect(bytes.byteLength).toBe(5);
        h.receive('a', new ArrayBuffer(MAX_FRAME + 1));
        h.receive('a', 'x'.repeat(MAX_FRAME + 1));
        h.receive('a', 'not json');
        h.receive('a', JSON.stringify({ t: 'other' }));
        expect(rooms[0].receive).toHaveBeenCalledOnce();
    });

    it('moves a socket that joins again to its new game', () => {
        const { h, rooms } = host();
        h.join('a', 's1', 'Ana', vi.fn());
        h.join('a', 's2', 'Ana', vi.fn());
        expect(rooms[0].stop).toHaveBeenCalledOnce();
        expect(rooms[1].connect).toHaveBeenCalledOnce();
    });

    it("opens a game with the admin's bots, which only the game's first join decides", () => {
        const { h, rooms } = host();
        h.join('a', 's1', 'Ana', vi.fn(), { bots: 3 });
        h.join('b', 's1', 'Bob', vi.fn(), { bots: 7 });
        expect(rooms).toHaveLength(1);
        expect(rooms[0].rules).toEqual({ ...AIR_HOCKEY_RULES, bots: 3 });
    });

    it('takes 0 to 15 bots, nothing else', () => {
        expect([0, 15].map(airHockeyBots)).toEqual([0, 15]);
        expect([-1, 16, 2.5, '3', null].map(airHockeyBots)).toEqual([null, null, null, null, null]);
        expect(setAirHockeyBots({ game: 'airhockey', step: 'lobby' }, 4)).toEqual({ game: 'airhockey', step: 'lobby', airHockeyBots: 4 });
    });

    it('starts the game for the whole session', () => {
        expect(startAirHockeyGame({ game: 'airhockey', step: 'lobby' }, 42)).toEqual({ game: 'airhockey', step: 'play', roundStartedAt: 42 });
    });

    it('copies the bytes of a view, keeps an ArrayBuffer, refuses the rest', () => {
        const b = new ArrayBuffer(3);
        expect(toArrayBuffer(b)).toBe(b);
        expect(toArrayBuffer(new Uint8Array([1, 2, 3]).subarray(1)).byteLength).toBe(2);
        expect(toArrayBuffer('x')).toBeNull();
    });

    it('deals a session of 16 to four tables of 4 with the real game, and turns the 17th away', () => {
        const h = createAirHockeyHost();
        const inbox = Array.from({ length: 17 }, () => []);
        inbox.forEach((box, i) => {
            h.join(`s${i}`, 'session', `P${i}`, (frame) => typeof frame === 'string' && box.push(JSON.parse(frame)));
            h.receive(`s${i}`, JSON.stringify({ t: 'join', name: 'ignored' }));
        });
        try {
            const roster = inbox[0].filter((m) => m.t === 'roster').at(-1);
            // No Object.groupBy: CI still runs Node 18 and 20.
            const tables = {};
            roster.players.forEach((p) => (tables[p.table] ??= []).push(p));
            expect(Object.values(tables).map((t) => t.length)).toEqual([4, 4, 4, 4]);
            Object.values(tables).forEach((t) => expect(new Set(t.map((p) => p.team)).size).toBe(2));
            expect(inbox[0].filter((m) => m.t === 'match').at(-1)).toMatchObject({ phase: 'ready', round: 1, goals: 3 });
            expect(inbox[16]).toEqual([{ t: 'full' }]);
            expect(h.size('session')).toBe(16);
        } finally {
            inbox.forEach((_, i) => h.leave(`s${i}`));
        }
    });
});

describe('air hockey in a tab of its own', () => {
    it("ends a session's game when it moves on: every tab told, the room stopped, other sessions kept", () => {
        const { h, rooms } = host();
        const over = { a: vi.fn(), b: vi.fn(), c: vi.fn() };
        h.join('a', 's1', 'Ana', vi.fn(), { userId: 'u1', over: over.a });
        h.join('b', 's1', 'Bob', vi.fn(), { userId: 'u2', over: over.b });
        h.join('c', 's2', 'Chloé', vi.fn(), { userId: 'u3', over: over.c });
        h.end('s1');
        expect(over.a).toHaveBeenCalledWith('ended');
        expect(over.b).toHaveBeenCalledWith('ended');
        expect(over.c).not.toHaveBeenCalled();
        expect(rooms[0].stop).toHaveBeenCalledOnce();
        expect(rooms[1].stop).not.toHaveBeenCalled();
        expect(h.size('s1')).toBe(0);
        // Gone from the host: their frames do nothing, a second end neither.
        h.receive('a', JSON.stringify({ t: 'ping' }));
        expect(rooms[0].receive).not.toHaveBeenCalled();
        h.end('s1');
        expect(over.a).toHaveBeenCalledOnce();
    });

    it('keeps one player per user in a session: a new tab takes the place, the older one is sent off', () => {
        const { h, rooms } = host();
        const first = vi.fn();
        const second = vi.fn();
        h.join('tab1', 's1', 'Ana', vi.fn(), { userId: 'u1', over: first });
        h.join('bob', 's1', 'Bob', vi.fn(), { userId: 'u2', over: vi.fn() });
        h.join('tab2', 's1', 'Ana', vi.fn(), { userId: 'u1', over: second });
        expect(first).toHaveBeenCalledWith('elsewhere');
        expect(second).not.toHaveBeenCalled();
        expect(rooms).toHaveLength(1);
        expect(rooms[0].disconnect).toHaveBeenCalledOnce();
        expect(rooms[0].stop).not.toHaveBeenCalled();
        // Another session of the same user is another game.
        h.join('tab3', 's2', 'Ana', vi.fn(), { userId: 'u1', over: vi.fn() });
        expect(second).not.toHaveBeenCalled();
    });

    it('lets a tab in only while the game is on, in an open session', () => {
        const on = { phase: 'ICE_BREAKER', iceBreakerState: { game: 'airhockey', step: 'play' } };
        expect(isAirHockeyOn(on, 'active')).toBe(true);
        expect(isAirHockeyOn(on, undefined)).toBe(true);
        expect(isAirHockeyOn(on, 'closed')).toBe(false);
        expect(isAirHockeyOn({ ...on, phase: 'BRAINSTORM' }, 'active')).toBe(false);
        expect(isAirHockeyOn({ ...on, iceBreakerState: { game: 'tinyfps', step: 'play' } }, 'active')).toBe(false);
        expect(isAirHockeyOn({ ...on, iceBreakerState: { game: 'airhockey', step: 'lobby' } }, 'active')).toBe(false);
        expect(isAirHockeyOn(undefined, 'active')).toBe(false);
    });

    it("signs a ticket for the session and a capped name, refused with another secret or another game's ticket", () => {
        const ticket = signAirHockeyTicket({ sessionId: 's1', user: { id: 7, name: '  Ana-Maria Lopez-Garcia  ' } }, 'secret');
        const got = verifyAirHockeyTicket(ticket, 'secret');
        expect(got).toMatchObject({ sessionId: 's1', userId: '7' });
        expect(got.name.length).toBeLessThanOrEqual(16);
        expect(got.name.startsWith('Ana-Maria')).toBe(true);
        expect(verifyAirHockeyTicket(ticket, 'other')).toBeNull();
        expect(verifyAirHockeyTicket(undefined, 'secret')).toBeNull();
        expect(verifyAirHockeyTicket(signFpsTicket({ sessionId: 's1', user: { id: 7, name: 'Ana' } }, 'secret'), 'secret')).toBeNull();
    });
});
