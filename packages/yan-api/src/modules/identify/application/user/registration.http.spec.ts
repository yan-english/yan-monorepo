/// <reference types="jest" />

import { Cache } from '@nestjs/cache-manager';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { QueryFailedError, Repository } from 'typeorm';
import { createRegistrationTestApp } from '../../../../../test/registration-test-app';
import { PERMISSIONS_PREFIX } from '../../../../commons/application/constants';
import { Role } from '../../domain/entities/role';
import { JwtService } from '../../domain/jwt.service';
import { STANDARD_USER_ROLE } from '../../domain/standard-role';
import { Id } from '../../domain/value-objects/id.vo';
import { RoleDescription } from '../../domain/value-objects/role-description.vo';
import { RoleName } from '../../domain/value-objects/role-name.vo';
import { UserEntity } from '../../infrastructure/database/entities/user.entity';
import { UserRepository } from '../../infrastructure/database/repositories/user.repository';
import { RoleRepositoryPort } from '../role/role.repository.port';

describe('public registration and role administration', () => {
  const credentials = {
    email: 'register@example.test',
    password: 'SyntheticPassword123',
  };
  const roleId = new Id('standard-role-id');
  const standardRole = (permissions: string[]) =>
    new Role(
      roleId,
      new RoleName(STANDARD_USER_ROLE),
      new RoleDescription('Standard registration role'),
      permissions,
    );
  const findUser = jest.fn();
  const saveUser = jest.fn();
  const findRole = jest.fn();
  const createRole = jest.fn();
  const getPermissions = jest.fn();
  const setPermissions = jest.fn();
  const users = new UserRepository({
    findOne: findUser,
    save: saveUser,
  } as unknown as Repository<UserEntity>);
  const roles = {
    findByName: findRole,
    createRole,
  } as unknown as RoleRepositoryPort;
  const cache = {
    get: getPermissions,
    set: setPermissions,
  } as unknown as Cache;
  let app: INestApplication;

  beforeAll(async () => {
    app = await createRegistrationTestApp(users, roles, cache);
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(() => {
    jest.resetAllMocks();
    findUser.mockResolvedValue(null);
    findRole.mockImplementation(async (name: string) =>
      name === STANDARD_USER_ROLE ? standardRole([]) : null,
    );
    createRole.mockResolvedValue({
      id: 'created-role',
      name: 'Editor',
      rolePermissions: [{ permission: { id: 'example-permission' } }],
    });
    getPermissions.mockImplementation(async (key: string) =>
      key === `${PERMISSIONS_PREFIX}Admin`
        ? [{ server: [{ action: 'POST', routes: ['/roles'] }] }]
        : [],
    );
  });

  it.each([
    [
      'marked requests without roles',
      { intent: 'register', firstName: 'Test', lastName: 'Registrant' },
    ],
    [
      'marked requests with malformed role fields',
      { intent: 'register', roles: { name: 'Admin' }, roleId: 'client-role' },
    ],
    ['legacy registration requests', { roles: ['Admin'] }],
  ])('assigns only the standard role for %s', async (_format, fields) => {
    const response = await request(app.getHttpServer())
      .post('/api/users')
      .send({ ...credentials, ...fields })
      .expect(201);

    expect(findRole).toHaveBeenCalledTimes(1);
    expect(findRole).toHaveBeenCalledWith(STANDARD_USER_ROLE);
    expect(saveUser).toHaveBeenCalledTimes(1);
    const account: UserEntity = saveUser.mock.calls[0][0];
    expect(account.firstName).toBe(
      'firstName' in fields ? fields.firstName : null,
    );
    expect(account.lastName).toBe(
      'lastName' in fields ? fields.lastName : null,
    );
    expect(account.userRoles.map((link) => link.role.id)).toEqual([
      roleId.getValue(),
    ]);
    expect(response.body).toEqual({
      code: '',
      message: 'User created successfully',
      data: { value: account.id },
    });
  });

  it.each([
    ['the cached sign-in request', {}],
    ['a legacy role value that is not an array', { roles: 'OtherRole' }],
    ['an unknown intent', { intent: 'signin', roles: ['OtherRole'] }],
  ])(
    'rejects %s before looking up or creating an account',
    async (_format, fields) => {
      await request(app.getHttpServer())
        .post('/api/users')
        .send({ ...credentials, ...fields })
        .expect(400);
      expect(findUser).not.toHaveBeenCalled();
      expect(saveUser).not.toHaveBeenCalled();
    },
  );

  it('returns the existing duplicate-email status and response', async () => {
    findUser.mockResolvedValue({ id: 'existing-account' });
    await request(app.getHttpServer())
      .post('/api/users')
      .send({ ...credentials, intent: 'register' })
      .expect(409, { code: '409', message: 'User already exists', data: null });
    expect(saveUser).not.toHaveBeenCalled();
  });

  it.each([
    { firstName: 'Ada' },
    { firstName: null, lastName: 'Lovelace' },
    { firstName: ' ', lastName: 'Lovelace' },
    { firstName: 'a'.repeat(101), lastName: 'Lovelace' },
    { firstName: 'Ada\n', lastName: 'Lovelace' },
  ])('rejects invalid names before writing an account', async (names) => {
    await request(app.getHttpServer())
      .post('/api/users')
      .send({ ...credentials, intent: 'register', ...names })
      .expect(400);
    expect(saveUser).not.toHaveBeenCalled();
  });

  it.each([
    ['missing', null],
    ['configured with permissions', standardRole(['management-permission'])],
  ])('returns 503 with zero writes when User is %s', async (_state, role) => {
    findRole.mockResolvedValue(role);
    await request(app.getHttpServer())
      .post('/api/users')
      .send({ ...credentials, intent: 'register' })
      .expect(503, {
        code: '503',
        message: 'Registration is temporarily unavailable',
        data: null,
      });
    expect(saveUser).not.toHaveBeenCalled();
  });

  it('returns a generic error on an unexpected database failure', async () => {
    saveUser.mockRejectedValue(new Error('synthetic driver detail'));
    await request(app.getHttpServer())
      .post('/api/users')
      .send({ ...credentials, intent: 'register' })
      .expect(500, {
        code: '500',
        message: 'Unable to create user',
        data: null,
      });
  });

  it.each([
    ['23505', 'users_email_key', 409, 'User already exists'],
    [
      '23503',
      'user_roles_role_id_fkey',
      503,
      'Registration is temporarily unavailable',
    ],
    ['23505', 'users_pkey', 500, 'Unable to create user'],
  ])(
    'maps a database failure on %s %s to a safe response',
    async (code, constraint, status, message) => {
      const driverError = Object.assign(new Error('synthetic driver detail'), {
        code,
        constraint,
      });
      saveUser.mockRejectedValue(
        new QueryFailedError('synthetic SQL', [], driverError),
      );
      await request(app.getHttpServer())
        .post('/api/users')
        .send({ ...credentials, intent: 'register' })
        .expect(status, { code: String(status), message, data: null });
    },
  );

  function authorize(role: string) {
    return `Bearer ${app.get(JwtService).sign({ sub: 'role-management-test', roles: [role] })}`;
  }

  const editor = {
    name: 'Editor',
    description: 'Test role',
    permissions: ['Manage Roles'],
  };

  it('requires both authentication and permission to create roles', async () => {
    await request(app.getHttpServer())
      .post('/api/roles')
      .send(editor)
      .expect(401);
    await request(app.getHttpServer())
      .post('/api/roles')
      .set('Authorization', authorize(STANDARD_USER_ROLE))
      .send(editor)
      .expect(403);
    expect(createRole).not.toHaveBeenCalled();
    await request(app.getHttpServer())
      .post('/api/roles')
      .set('Authorization', authorize('Admin'))
      .send(editor)
      .expect(201);
    expect(createRole).toHaveBeenCalledTimes(1);
    expect(setPermissions).toHaveBeenCalledWith(
      `${PERMISSIONS_PREFIX}Editor`,
      [{ id: 'example-permission' }],
      expect.any(Number),
    );
  });

  it('reserves User even if the role has not been provisioned', async () => {
    findRole.mockResolvedValue(null);
    await request(app.getHttpServer())
      .post('/api/roles')
      .set('Authorization', authorize('Admin'))
      .send({ ...editor, name: STANDARD_USER_ROLE })
      .expect(400);
    expect(createRole).not.toHaveBeenCalled();
    expect(setPermissions).not.toHaveBeenCalled();
  });

  it('rejects malformed role names before writing a role or cache entry', async () => {
    await request(app.getHttpServer())
      .post('/api/roles')
      .set('Authorization', authorize('Admin'))
      .send({ ...editor, name: [STANDARD_USER_ROLE] })
      .expect(400);
    expect(createRole).not.toHaveBeenCalled();
    expect(setPermissions).not.toHaveBeenCalled();
  });
});
