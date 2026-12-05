import { Cache } from '@nestjs/cache-manager';
import { randomBytes } from 'crypto';
import { createClient } from 'redis';
import { REFRESH_TOKEN_PREFIX } from '../../../commons/application/constants';
import { RefreshSessions } from './refresh-sessions';

const redisUrl = process.env.YAN_AUTH_TEST_REDIS_URL;
const describeRedis = redisUrl ? describe : describe.skip;

describeRedis('device sessions with disposable Redis', () => {
  const first = createClient({ url: redisUrl });
  const second = first.duplicate();
  const service = (client: typeof first) =>
    new RefreshSessions({
      store: { getClient: () => client },
    } as unknown as Cache);
  const sessions = service(first);
  const peer = service(second);
  const keys = new Set<string>();
  const idle = 30 * 24 * 60 * 60 * 1000;
  const absolute = 3 * idle;
  const userId = 'synthetic-redis-test-user';

  function track(token: string) {
    const key = `auth:session:${token.split('.')[1]}`;
    keys.add(key);
    return key;
  }

  async function create() {
    const created = await sessions.create(userId);
    track(created.refreshToken);
    return created;
  }

  beforeAll(async () => {
    sessions.onModuleInit();
    peer.onModuleInit();
    await Promise.all([first.connect(), second.connect()]);
  });

  afterAll(async () => {
    try {
      if (first.isReady && keys.size) await first.del([...keys]);
    } finally {
      await Promise.all(
        [first, second].map((client) =>
          client.isOpen ? client.quit() : undefined,
        ),
      );
    }
  });

  it('sets an explicit idle TTL, caps rotation at the hard deadline, and honors datastore expiry', async () => {
    const session = await create();
    const key = track(session.refreshToken);
    expect(session.expiresAt - Date.now()).toBeGreaterThan(absolute - 5000);
    expect(await first.pTTL(key)).toBeGreaterThan(idle - 5000);
    expect(await first.pTTL(key)).toBeLessThanOrEqual(idle);
    const raw = await first.get(key);
    expect(raw).not.toContain(session.refreshToken);
    expect(raw).not.toContain(session.refreshToken.split('.')[3]);

    const deadline = Date.now() + 3000;
    await first.set(
      key,
      JSON.stringify({ ...JSON.parse(raw), expiresAt: deadline }),
      { KEEPTTL: true },
    );
    const rotated = await sessions.rotate(
      await sessions.find(session.refreshToken),
    );
    expect(rotated).toEqual(expect.any(String));
    expect(await first.pTTL(key)).toBeLessThanOrEqual(3000);
    await first.pExpire(key, 1);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(await sessions.find(rotated)).toBeNull();
    expect(await sessions.isActive(session.id, userId)).toBe(false);
  });

  it('allows exactly one atomic rotation across clients and accepts a consumed credential for revocation', async () => {
    const { refreshToken, id } = await create();
    const [left, right] = await Promise.all([
      sessions.find(refreshToken),
      peer.find(refreshToken),
    ]);
    const results = await Promise.all([
      sessions.rotate(left),
      peer.rotate(right),
    ]);
    const winners = results.filter(Boolean);
    expect(winners).toHaveLength(1);
    expect(await sessions.find(refreshToken)).toBeNull();
    const another = await create();
    const forged = `v1.${id}.${randomBytes(32).toString('hex')}.${randomBytes(32).toString('hex')}`;
    await peer.revoke(forged);
    expect(await sessions.find(winners[0])).not.toBeNull();
    await peer.revoke(refreshToken);
    expect(await sessions.find(winners[0])).toBeNull();
    expect(await sessions.find(another.refreshToken)).not.toBeNull();
  });

  it('does not publish a successor after revocation wins', async () => {
    const { refreshToken } = await create();
    const grant = await sessions.find(refreshToken);
    await peer.revoke(refreshToken);
    expect(await sessions.rotate(grant)).toBeNull();
  });

  it('consumes only expiring legacy credentials and retains their device-scoped revocation proof', async () => {
    const legacy = randomBytes(64).toString('hex');
    const key = `${REFRESH_TOKEN_PREFIX}${legacy}`;
    keys.add(key);
    await first.set(key, JSON.stringify(userId));
    expect(await sessions.find(legacy)).toBeNull();
    await first.pExpire(key, 10000);
    const grant = await sessions.find(legacy);
    const next = await sessions.rotate(grant);
    track(next);
    expect(await first.get(key)).toBeNull();
    expect(await peer.rotate(grant)).toBeNull();
    const again = await sessions.rotate(await sessions.find(next));
    await peer.revoke(legacy);
    expect(await sessions.find(again)).toBeNull();
  });
});
