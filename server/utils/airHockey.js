// Air Hockey ice breaker: one live game per session, hosted in this process, its frames carried
// by Socket.io. The game (air-hockey/room) is authoritative: clients only send their paddle
// target, the room sends back snapshots at 60 Hz. Nothing of it touches the session row or the
// database: the session only records that the game is on (step 'play').
// It is played in a tab of its own, the whole window for the table: the game tab joins with a
// ticket the retro tab asked for (see gameTicket.js), never the retro session itself.
// In-process: every player of a session must reach this instance. One app container today; more
// would need sticky routing by session id.
import { Room } from 'air-hockey/room';
import { signGameTicket, verifyGameTicket } from './gameTicket.js';

/**
 * A short tournament: three rounds, one scene each (ice, sea, desert), first to 3 goals. Past 4
 * players each round deals everyone to tables of 4 played side by side; the team that wins the
 * most tables wins the round. 16 players at most (4 tables): the 17th is told the room is full.
 */
export const AIR_HOCKEY_RULES = { goals: 3, rounds: 3, table: 4, players: 16 };

/** Inputs are 5 bytes, a join or a ping a few dozen: anything bigger is dropped. */
export const MAX_FRAME = 1024;

/** The game pings every 2 s: a socket's pings closer than this are dropped, not answered. */
export const MIN_PING_GAP_MS = 1000;

/** Bots the admin may add: with one player, they fill the room. */
export const MAX_AIR_HOCKEY_BOTS = AIR_HOCKEY_RULES.players - 1;

/** A bot count the admin may pick, or null. */
export const airHockeyBots = (n) => (Number.isInteger(n) && n >= 0 && n <= MAX_AIR_HOCKEY_BOTS ? n : null);

/** The game's cap on a name. */
export const AIR_HOCKEY_NAME_MAX = 16;

/**
 * Whether a session's Air Hockey game is on: the ice breaker phase, this game, started, the session
 * open. A game tab gets in only then, and is sent off as soon as it no longer holds.
 */
export const isAirHockeyOn = (data, status) =>
    status !== 'closed' && data?.phase === 'ICE_BREAKER' && data.iceBreakerState?.game === 'airhockey' && data.iceBreakerState?.step === 'play';

export const signAirHockeyTicket = (ticket, secret) => signGameTicket('airhockey', ticket, AIR_HOCKEY_NAME_MAX, secret);

/** { sessionId, userId, name } or null. */
export const verifyAirHockeyTicket = (ticket, secret) => verifyGameTicket('airhockey', ticket, secret);

/** The admin's pick in the lobby. */
export const setAirHockeyBots = (state, bots) => ({ ...state, airHockeyBots: bots });

/** The lobby's start: the game is on for everyone in the session. */
export const startAirHockeyGame = (state, now = Date.now()) => ({ ...state, step: 'play', roundStartedAt: now });

// Socket.io hands binary over as a Buffer, often a view into a larger pool: copy its exact bytes.
export const toArrayBuffer = (data) => {
    if (data instanceof ArrayBuffer) return data;
    if (ArrayBuffer.isView(data)) return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
    return null;
};

export const createAirHockeyHost = ({ rules = AIR_HOCKEY_RULES, makeRoom = (r) => new Room(r), now = Date.now } = {}) => {
    /** sessionId -> { room, conns } */
    const games = new Map();
    /** socket id -> { sessionId, conn, name, userId, over, lastPing } */
    const peers = new Map();

    const leave = (socketId) => {
        const peer = peers.get(socketId);
        if (!peer) return;
        peers.delete(socketId);
        const game = games.get(peer.sessionId);
        if (!game) return;
        game.room.disconnect(peer.conn);
        game.conns.delete(peer.conn);
        if (game.conns.size === 0) {
            game.room.stop();
            games.delete(peer.sessionId);
        }
    };

    /** Takes a socket out of its game and tells its tab why ('ended', 'elsewhere'). */
    const sendOff = (socketId, reason) => {
        const over = peers.get(socketId)?.over;
        leave(socketId);
        over?.(reason);
    };

    // `send` delivers one frame to that socket, `over(reason)` tells its tab it was sent off. The
    // name is the session's, never the client's. `bots`: the admin's pick, for a game this join
    // opens (the room's bots join with its first player and leave with its last). One player per
    // user and session: a tab that joins again (another tab, or the same one back from a reconnect
    // the server has not noticed yet) takes the place of the older one, which is sent off.
    const join = (socketId, sessionId, name, send, { bots = 0, userId, over } = {}) => {
        leave(socketId);
        if (userId != null) {
            for (const [id, peer] of [...peers]) {
                if (peer.sessionId === sessionId && peer.userId === String(userId)) sendOff(id, 'elsewhere');
            }
        }
        let game = games.get(sessionId);
        if (!game) {
            game = { room: makeRoom({ ...rules, bots }), conns: new Set() };
            games.set(sessionId, game);
            game.room.start();
        }
        const conn = { send };
        game.conns.add(conn);
        peers.set(socketId, {
            sessionId,
            conn,
            name: String(name).slice(0, AIR_HOCKEY_NAME_MAX),
            userId: userId == null ? undefined : String(userId),
            over,
        });
        game.room.connect(conn);
    };

    const receive = (socketId, data) => {
        const peer = peers.get(socketId);
        const game = peer && games.get(peer.sessionId);
        if (!game) return;
        if (typeof data === 'string') {
            if (data.length > MAX_FRAME) return;
            let msg;
            try { msg = JSON.parse(data); } catch { return; }
            // The only texts a client sends: its join, rewritten with the session's name for it, and
            // a ping (its clock, answered with a pong) to measure the round trip, rewritten too.
            if (msg?.t === 'join') game.room.receive(peer.conn, JSON.stringify({ t: 'join', name: peer.name }));
            else if (msg?.t === 'ping' && Number.isFinite(msg.n)) {
                const t = now();
                if (peer.lastPing !== undefined && t - peer.lastPing < MIN_PING_GAP_MS) return;
                peer.lastPing = t;
                game.room.receive(peer.conn, JSON.stringify({ t: 'ping', n: msg.n }));
            }
            return;
        }
        const bytes = toArrayBuffer(data);
        if (bytes && bytes.byteLength <= MAX_FRAME) game.room.receive(peer.conn, bytes);
    };

    /** The session's game is over (the retro moved on, another game, closed): every tab is sent off. */
    const end = (sessionId) => {
        for (const [id, peer] of [...peers]) {
            if (peer.sessionId === sessionId) sendOff(id, 'ended');
        }
    };

    /** Players in a session's game, its bots included. */
    const size = (sessionId) => games.get(sessionId)?.room.size ?? 0;

    return { join, receive, leave, end, size };
};
