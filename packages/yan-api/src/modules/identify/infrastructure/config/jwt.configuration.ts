import { JwtService } from '@nestjs/jwt';

const defaultAccessTokenLifetime = '10h';
const placeholderKey =
  /change[-_]?me|replace[-_]?me|(?:your|super|default|example|insecure)[-_]?(?:jwt[-_]?)?secret|yan-flashcards/i;
const sequentialKey = /^(0123456789|1234567890|abcdefghijklmnopqrstuvwxyz)/i;

export function validateJwtEnvironment(environment: Record<string, unknown>) {
  const secret = environment.JWT_SECRET;
  if (
    typeof secret !== 'string' ||
    Buffer.byteLength(secret, 'utf8') < 32 ||
    /\s/u.test(secret) ||
    /^(.{1,16})\1+$/iu.test(secret) ||
    new Set(secret.toLowerCase()).size < 8 ||
    placeholderKey.test(secret) ||
    sequentialKey.test(secret)
  ) {
    throw new Error(
      'JWT_SECRET must be set to a securely generated signing key of at least 32 bytes without whitespace.',
    );
  }

  const expiresIn = environment.JWT_EXPIRES_IN ?? defaultAccessTokenLifetime;
  const expirationError =
    'JWT_EXPIRES_IN must be a valid duration of at least one second, such as 10h.';
  if (typeof expiresIn !== 'string') {
    throw new Error(expirationError);
  }

  // Use the signer's duration parsing so existing valid settings keep their meaning.
  const jwt = new JwtService({ secret, signOptions: { expiresIn } });
  let lifetime: number;
  try {
    const { exp, iat } = jwt.decode<{ exp: number; iat: number }>(jwt.sign({}));
    lifetime = exp - iat;
  } catch {
    throw new Error(expirationError);
  }
  if (!Number.isSafeInteger(lifetime) || lifetime < 1) {
    throw new Error(expirationError);
  }

  return { ...environment, JWT_EXPIRES_IN: expiresIn };
}
