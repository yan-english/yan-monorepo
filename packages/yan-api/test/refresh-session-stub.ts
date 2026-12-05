import { randomBytes } from 'crypto';
import {
  RefreshGrant,
  RefreshSessions,
} from '../src/modules/identify/infrastructure/refresh-sessions';

const random = () => randomBytes(32).toString('hex');

export function refreshSessionStub(): Partial<RefreshSessions> {
  const sessions = new Map<
    string,
    { token: string; userId: string; expiresAt: number; proof: string }
  >();
  return {
    async create(userId) {
      const id = random();
      const proof = random();
      const token = `v1.${id}.${random()}.${proof}`;
      const expiresAt = Date.now() + 60 * 60 * 1000;
      sessions.set(id, { userId, token, expiresAt, proof });
      return { id, refreshToken: token, expiresAt };
    },
    async find(token) {
      const [, id] = token.split('.');
      const session = sessions.get(id);
      if (!session || session.token !== token) return null;
      return {
        id,
        userId: session.userId,
        expiresAt: session.expiresAt,
        source: token,
        credential: { id, proof: session.proof },
      } satisfies RefreshGrant;
    },
    async rotate(grant) {
      const session = sessions.get(grant.id);
      if (!session || session.token !== grant.source) return null;
      session.token = `v1.${grant.id}.${random()}.${session.proof}`;
      return session.token;
    },
    async isActive(id, userId) {
      return sessions.get(id)?.userId === userId;
    },
    async revoke(token) {
      const [, id, , proof] = token.split('.');
      if (sessions.get(id)?.proof === proof) sessions.delete(id);
    },
  };
}
