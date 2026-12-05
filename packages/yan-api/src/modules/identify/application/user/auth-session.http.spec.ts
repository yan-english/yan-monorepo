import { randomBytes } from 'crypto';
import { Cache } from '@nestjs/cache-manager';
import { INestApplication, ServiceUnavailableException } from '@nestjs/common';
import request from 'supertest';
import { createRegistrationTestApp } from '../../../../../test/registration-test-app';
import { refreshSessionStub } from '../../../../../test/refresh-session-stub';
import { Password } from '../../domain/value-objects/password.vo';
import { JwtService } from '../../domain/jwt.service';
import { RoleRepositoryPort } from '../role/role.repository.port';
import { UserRepositoryPort } from './user.repository.port';
import { UserEntity } from '../../infrastructure/database/entities/user.entity';

describe('HTTP authentication and device sessions', () => {
  const email = 'device-session@example.test';
  const password = 'SyntheticPassword9!';
  const hashed = new Password(password);
  const user = {
    id: 'session-user',
    email,
    firstName: 'Mai',
    lastName: 'Nguyễn',
    password: hashed.getHashedPassword(),
    salt: hashed.getSalt(),
    userRoles: [{ role: { name: 'User', rolePermissions: [] } }],
  } as UserEntity;
  const users = {
    findByEmail: jest.fn(async (address: string) =>
      address === email ? user : null,
    ),
    findOneById: jest.fn(async (id: string) => (id === user.id ? user : null)),
  };
  const sessions = refreshSessionStub();
  let app: INestApplication;

  beforeAll(async () => {
    const cache = {
      get: async (key: string) =>
        key === 'permissions:Reader'
          ? [{ server: [{ action: 'GET', routes: ['/users/:id'] }] }]
          : [],
    };
    app = await createRegistrationTestApp(
      users as unknown as UserRepositoryPort,
      {} as RoleRepositoryPort,
      cache as Cache,
      sessions,
    );
  });

  afterAll(async () => app?.close());

  it('does not echo fragments of malformed credential-bearing JSON', async () => {
    const syntheticValue = 'synthetic-private-input';
    for (const path of [
      '/api/users',
      '/api/auth/login',
      '/api/auth/refresh-token',
      '/api/auth/sign-out',
    ]) {
      await request(app.getHttpServer())
        .post(path)
        .type('json')
        .send(`{"password": ${syntheticValue}}`)
        .expect(400, {
          code: '400',
          message: 'Invalid authentication request',
          data: null,
        });
    }
  });

  const login = () =>
    request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email, password })
      .expect(200);

  it('issues tokens in the envelope and verifies only the bearer identity', async () => {
    const response = await login();
    expect(response.headers['cache-control']).toBe('no-store');
    const tokens = response.body.data;
    const publicUser = {
      id: user.id,
      email,
      firstName: 'Mai',
      lastName: 'Nguyễn',
    };
    expect(tokens).toEqual({
      accessToken: expect.any(String),
      refreshToken: expect.any(String),
      user: publicUser,
    });
    await request(app.getHttpServer())
      .get('/api/auth/session?userId=another-user')
      .set('Authorization', `Bearer ${tokens.accessToken}`)
      .expect('Cache-Control', 'no-store')
      .expect(200, {
        code: 'SUCCESS',
        message: 'Session verified',
        data: publicUser,
      });
    await request(app.getHttpServer())
      .get('/api/users')
      .set('Authorization', `Bearer ${tokens.accessToken}`)
      .expect(403);
  });

  it('distinguishes bad request shape from invalid credentials without revealing account existence', async () => {
    const http = request(app.getHttpServer());
    await http
      .post('/api/auth/login')
      .send({ email: {}, password })
      .expect(400);
    const wrong = await http
      .post('/api/auth/login')
      .send({ email, password: 'wrong' })
      .expect(401);
    const missing = await http
      .post('/api/auth/login')
      .send({ email: 'missing@example.test', password })
      .expect(401);
    expect(wrong.body).toEqual(missing.body);
    expect(wrong.body.message).toBe('Invalid email or password');
    await http
      .post('/api/auth/refresh-token')
      .send({ refreshToken: {} })
      .expect(400);
    await http
      .post('/api/auth/sign-out')
      .send({ refreshToken: 'invalid' })
      .expect(400);
  });

  it('requires valid bearer identity and exact permissions for protected endpoints', async () => {
    const http = request(app.getHttpServer());
    await http.get('/api/auth/session').expect(401);
    await http
      .get('/api/auth/session')
      .set('Authorization', 'Bearer invalid')
      .expect(401);
    const jwt = app.get(JwtService).sign({ sub: user.id, roles: ['Reader'] });
    const auth = `Bearer ${jwt}`;
    await http
      .get('/api/users/session-user')
      .set('Authorization', auth)
      .expect(200);
    await http
      .get('/api/users/session-user/extra')
      .set('Authorization', auth)
      .expect(403);
    await http
      .post('/api/roles')
      .set('Authorization', auth)
      .send({ name: 'Editor' })
      .expect(403);
    await http.get('/api/auth/session').set('Authorization', auth).expect(401);
  });

  it('revokes a rotated device using its consumed credential and preserves the other device', async () => {
    const device = (await login()).body.data;
    const other = (await login()).body.data;
    const http = request(app.getHttpServer());
    const refresh = (token: string) =>
      http.post('/api/auth/refresh-token').send({ refreshToken: token });
    const renewed = (
      await refresh(device.refreshToken)
        .expect('Cache-Control', 'no-store')
        .expect(200)
    ).body.data;
    await refresh(device.refreshToken).expect(401);
    await http
      .post('/api/auth/sign-out')
      .send({ refreshToken: device.refreshToken })
      .expect(204);
    await http
      .post('/api/auth/sign-out')
      .send({ refreshToken: device.refreshToken })
      .expect(204);
    await refresh(renewed.refreshToken).expect(401);
    await http
      .get('/api/auth/session')
      .set('Authorization', `Bearer ${renewed.accessToken}`)
      .expect(401);
    expect(app.get(JwtService).verify(renewed.accessToken).sub).toBe(user.id);
    await refresh(other.refreshToken).expect(200);
  });

  it('maps service errors and unexpected failures to safe messages', async () => {
    const refreshToken = randomBytes(64).toString('hex');
    const find = jest.spyOn(sessions, 'find');
    const revoke = jest.spyOn(sessions, 'revoke');
    const http = request(app.getHttpServer());
    try {
      find.mockRejectedValueOnce(new Error(`private detail ${refreshToken}`));
      await http
        .post('/api/auth/refresh-token')
        .send({ refreshToken })
        .expect(500, {
          code: '500',
          message: 'Internal server error',
          data: null,
        });
      revoke.mockRejectedValueOnce(
        new ServiceUnavailableException('Session service is unavailable'),
      );
      await http.post('/api/auth/sign-out').send({ refreshToken }).expect(503, {
        code: '503',
        message: 'Session service is unavailable',
        data: null,
      });
    } finally {
      find.mockRestore();
      revoke.mockRestore();
    }
  });
});
