import type { Socket } from 'socket.io-client';
import { gameSocket, joinGame } from '../gameTab/gameSocket';

export interface FpsJoin {
  name: string;
  map: string;
}

/** Joins the session's running game with the ticket the retro tab handed over. */
export const joinFps = (io: Socket, ticket: string): Promise<FpsJoin> =>
  joinGame<FpsJoin>(io, 'tinyfps', ticket).then(({ name, map }) => ({ name, map }));

/** The game's socket over Socket.io, frames on 'tinyfps:frame' (see gameSocket). */
export const fpsSocket = (io: Socket) => gameSocket(io, 'tinyfps');
