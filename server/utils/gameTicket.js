// A ticket for a game played in a tab of its own (Tiny FPS, Air Hockey). The game tab does not join
// the retro session ('join-session'): its socket going away would take the player out of the
// participants while the retro tab is still open. The retro tab asks for a ticket under its session
// name instead, hands it to the game tab in the URL hash, and the game tab joins the game with it.
import jwt from 'jsonwebtoken';

/** A ticket only lets its holder into a running game of its session, so it can outlive a match. */
export const GAME_TICKET_TTL = '4h';

/** A ticket of that game (its type), for the session and the player, the name cut to max. */
export const signGameTicket = (type, { sessionId, user }, max, secret = process.env.JWT_SECRET) =>
    jwt.sign(
        { type, sessionId: String(sessionId), userId: String(user.id), name: String(user.name ?? 'Player').trim().slice(0, max) || 'Player' },
        secret,
        { expiresIn: GAME_TICKET_TTL },
    );

/** { sessionId, userId, name } of a valid ticket of that game, or null. */
export const verifyGameTicket = (type, ticket, secret = process.env.JWT_SECRET) => {
    if (typeof ticket !== 'string' || ticket.length > 2048) return null;
    try {
        const t = jwt.verify(ticket, secret);
        if (t?.type !== type || !t.sessionId || !t.userId) return null;
        return { sessionId: String(t.sessionId), userId: String(t.userId), name: String(t.name ?? 'Player') };
    } catch {
        return null;
    }
};
