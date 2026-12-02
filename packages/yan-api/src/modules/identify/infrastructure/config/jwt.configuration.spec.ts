/// <reference types="jest" />

import { randomBytes } from 'crypto';
import { validateJwtEnvironment } from './jwt.configuration';

describe('JWT environment configuration', () => {
  const secret = randomBytes(32).toString('hex');

  it.each([
    undefined,
    '',
    ' '.repeat(32),
    'yan-flashcards',
    'x'.repeat(32),
    'abcd1234'.repeat(4),
    'replace-me-with-your-actual-jwt-key',
    'this-is-a-super-secret-key-for-jwt',
    'provide_your_secret_here_for_production',
    `${secret}\n`,
  ])('rejects an unsafe key with a static startup error', (unsafeSecret) => {
    expect(() => validateJwtEnvironment({ JWT_SECRET: unsafeSecret })).toThrow(
      'JWT_SECRET must be set to a securely generated signing key of at least 32 bytes without whitespace.',
    );
  });

  it.each(['', 'invalid-duration', '0s', '-1h', '500ms', '1e99h'])(
    'rejects an unusable lifetime with a static startup error',
    (lifetime) => {
      expect(() =>
        validateJwtEnvironment({
          JWT_SECRET: secret,
          JWT_EXPIRES_IN: lifetime,
        }),
      ).toThrow(
        'JWT_EXPIRES_IN must be a valid duration of at least one second, such as 10h.',
      );
    },
  );

  it('uses the default lifetime and preserves the configured key and other settings', () => {
    expect(
      validateJwtEnvironment({ JWT_SECRET: secret, PORT: '3000' }),
    ).toEqual({ JWT_SECRET: secret, JWT_EXPIRES_IN: '10h', PORT: '3000' });
  });

  it.each(['1s', '30m', '100h', '7 days', '60000'])(
    'preserves a supported JWT lifetime',
    (lifetime) => {
      expect(
        validateJwtEnvironment({ JWT_SECRET: secret, JWT_EXPIRES_IN: lifetime })
          .JWT_EXPIRES_IN,
      ).toBe(lifetime);
    },
  );
});
