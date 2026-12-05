import { Cache, CACHE_MANAGER } from '@nestjs/cache-manager';
import {
  Inject,
  Injectable,
  Logger,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHash, randomBytes } from 'crypto';
import type { RedisClientType } from 'redis';
import { REFRESH_TOKEN_PREFIX } from '../../../commons/application/constants';

const idleMilliseconds = 30 * 24 * 60 * 60 * 1000;
const absoluteMilliseconds = 90 * 24 * 60 * 60 * 1000;
const sessionPrefix = 'auth:session:';
const legacyPattern = /^[0-9a-f]{128}$/;
const refreshPattern = /^v1\.([0-9a-f]{64})\.([0-9a-f]{64})\.([0-9a-f]{64})$/;
const redisTimeoutMilliseconds = 3000;

// Compare and update the original record in one Redis operation. A legacy
// exchange also consumes the old key in this operation.
const storeSession = `
local clock = redis.call('TIME')
local now = clock[1] * 1000 + math.floor(clock[2] / 1000)
local ttl = math.min(tonumber(ARGV[3]) - now, tonumber(ARGV[4]))
if ttl <= 0 then return 0 end
if #KEYS == 2 then
  if redis.call('GET', KEYS[2]) ~= ARGV[1] or redis.call('PTTL', KEYS[2]) <= 0 then return 0 end
  if not redis.call('SET', KEYS[1], ARGV[2], 'PX', ttl, 'NX') then return 0 end
  redis.call('DEL', KEYS[2])
elseif ARGV[1] == '' then
  if not redis.call('SET', KEYS[1], ARGV[2], 'PX', ttl, 'NX') then return 0 end
else
  if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
  redis.call('SET', KEYS[1], ARGV[2], 'PX', ttl)
end
return 1
`;

const revokeSession = `
local record = redis.call('GET', KEYS[1])
if record then
  local session = cjson.decode(record)
  local proof = session.revokeDigest
  if #KEYS == 2 then proof = session.legacyDigest end
  if proof == ARGV[1] then redis.call('DEL', KEYS[1]) end
end
if #KEYS == 2 then redis.call('DEL', KEYS[2]) end
return 1
`;

interface DeviceSession {
  userId: string;
  expiresAt: number;
  currentDigest: string;
  revokeDigest: string;
  legacyDigest?: string;
}

interface RefreshCredential {
  id: string;
  proof: string;
  legacyKey?: string;
}

export interface RefreshGrant {
  id: string;
  userId: string;
  expiresAt: number;
  source: string;
  credential: RefreshCredential;
  record?: DeviceSession;
}

export function isRefreshCredential(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    (legacyPattern.test(value) || refreshPattern.test(value))
  );
}

const digest = (value: string) =>
  createHash('sha256').update(value).digest('hex');
const randomSecret = () => randomBytes(32).toString('hex');

function parseCredential(token: string): RefreshCredential | null {
  const match = refreshPattern.exec(token);
  if (match) return { id: match[1], proof: match[3] };
  if (!legacyPattern.test(token)) return null;
  return {
    id: digest(`legacy-session:${token}`),
    proof: token,
    legacyKey: `${REFRESH_TOKEN_PREFIX}${token}`,
  };
}

function makeToken(id: string, proof: string) {
  return `v1.${id}.${randomSecret()}.${proof}`;
}

function parseSession(raw: string): DeviceSession {
  const session: DeviceSession = JSON.parse(raw);
  if (
    !session ||
    typeof session.userId !== 'string' ||
    !Number.isSafeInteger(session.expiresAt) ||
    typeof session.currentDigest !== 'string' ||
    typeof session.revokeDigest !== 'string'
  ) {
    throw new ServiceUnavailableException('Session service is unavailable');
  }
  return session;
}

@Injectable()
export class RefreshSessions implements OnModuleInit {
  private readonly logger = new Logger(RefreshSessions.name);

  constructor(@Inject(CACHE_MANAGER) private readonly cache: Cache) {}

  private get client() {
    const store = this.cache.store;
    if (!('getClient' in store) || typeof store.getClient !== 'function') {
      throw new Error('The session cache requires Redis');
    }
    return store.getClient() as RedisClientType;
  }

  onModuleInit() {
    this.client.on('error', () =>
      this.logger.warn('Session cache unavailable'),
    );
  }

  async create(userId: string) {
    const id = randomSecret();
    const proof = randomSecret();
    const refreshToken = makeToken(id, proof);
    const expiresAt = Date.now() + absoluteMilliseconds;
    const stored = await this.store(id, '', {
      userId,
      expiresAt,
      currentDigest: digest(refreshToken),
      revokeDigest: digest(proof),
    });
    if (!stored) {
      throw new ServiceUnavailableException('Session service is unavailable');
    }
    return { id, expiresAt, refreshToken };
  }

  async find(token: string): Promise<RefreshGrant | null> {
    const credential = parseCredential(token);
    if (!credential) return null;
    const { id, legacyKey } = credential;
    const source = await this.redis((client) =>
      client.get(legacyKey ?? `${sessionPrefix}${id}`),
    );
    if (source === null) return null;
    if (legacyKey) {
      const userId = await this.redis(async (client) => {
        if ((await client.pTTL(legacyKey)) <= 0) return null;
        const value: unknown = JSON.parse(source);
        return typeof value === 'string' && value ? value : null;
      });
      return userId
        ? {
            id,
            userId,
            expiresAt: Date.now() + absoluteMilliseconds,
            source,
            credential,
          }
        : null;
    }
    const record = await this.redis(async () => parseSession(source));
    if (
      record.expiresAt <= Date.now() ||
      record.currentDigest !== digest(token)
    ) {
      return null;
    }
    return {
      id,
      userId: record.userId,
      expiresAt: record.expiresAt,
      source,
      credential,
      record,
    };
  }

  async rotate(grant: RefreshGrant): Promise<string | null> {
    const { id, userId, expiresAt, source, record, credential } = grant;
    const proof = credential.legacyKey ? randomSecret() : credential.proof;
    const token = makeToken(id, proof);
    const updated = await this.store(
      id,
      source,
      {
        userId,
        expiresAt,
        currentDigest: digest(token),
        revokeDigest: digest(proof),
        legacyDigest:
          record?.legacyDigest ??
          (credential.legacyKey ? digest(credential.proof) : undefined),
      },
      credential.legacyKey,
    );
    return updated ? token : null;
  }

  async isActive(id: string, userId: string): Promise<boolean> {
    return this.redis(async (client) => {
      const raw = await client.get(`${sessionPrefix}${id}`);
      if (raw === null) return false;
      const session = parseSession(raw);
      return session.userId === userId && session.expiresAt > Date.now();
    });
  }

  async revoke(token: string): Promise<void> {
    const credential = parseCredential(token);
    if (!credential) return;
    const keys = [`${sessionPrefix}${credential.id}`];
    if (credential.legacyKey) keys.push(credential.legacyKey);
    await this.redis((client) =>
      client.eval(revokeSession, {
        keys,
        arguments: [digest(credential.proof)],
      }),
    );
  }

  private async store(
    id: string,
    source: string,
    record: DeviceSession,
    legacyKey?: string,
  ) {
    const keys = [`${sessionPrefix}${id}`];
    if (legacyKey) keys.push(legacyKey);
    const stored = await this.redis((client) =>
      client.eval(storeSession, {
        keys,
        arguments: [
          source,
          JSON.stringify(record),
          String(record.expiresAt),
          String(idleMilliseconds),
        ],
      }),
    );
    return stored === 1;
  }

  private async redis<T>(operation: (client: RedisClientType) => Promise<T>) {
    let timer: ReturnType<typeof setTimeout>;
    try {
      const client = this.client;
      if (!client.isReady) throw new Error('Session cache unavailable');
      return await Promise.race([
        operation(client),
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error('Session cache timed out')),
            redisTimeoutMilliseconds,
          );
        }),
      ]);
    } catch {
      throw new ServiceUnavailableException('Session service is unavailable');
    } finally {
      clearTimeout(timer);
    }
  }
}
