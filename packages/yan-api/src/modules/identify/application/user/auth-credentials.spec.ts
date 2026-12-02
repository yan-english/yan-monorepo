/// <reference types="jest" />

import { randomBytes } from 'crypto';
import { Cache } from '@nestjs/cache-manager';
import { Logger } from '@nestjs/common';
import { CommandBus } from '@nestjs/cqrs';
import { JwtService as NestJwtService } from '@nestjs/jwt';
import { Request, Response } from 'express';
import { Repository } from 'typeorm';
import { REFRESH_TOKEN_PREFIX } from '../../../../commons/application/constants';
import { IdentifyMiddleware } from '../../../../commons/application/identify.middleware';
import { IdentifyDomainService } from '../../domain/identify.domain-service';
import { JwtService } from '../../domain/jwt.service';
import { Role } from '../../domain/entities/role';
import { STANDARD_USER_ROLE } from '../../domain/standard-role';
import { Id } from '../../domain/value-objects/id.vo';
import { Password } from '../../domain/value-objects/password.vo';
import { RoleDescription } from '../../domain/value-objects/role-description.vo';
import { RoleName } from '../../domain/value-objects/role-name.vo';
import { UserEntity } from '../../infrastructure/database/entities/user.entity';
import { RoleRepository } from '../../infrastructure/database/repositories/role.repository';
import { UserRepository } from '../../infrastructure/database/repositories/user.repository';
import { CreateUserHandler } from './command/create-user/create-user.handler';
import { CreateUserHttpController } from './command/create-user/create-user.http.controller';
import { LoginHandler } from './command/login/login.handler';
import { LoginHttpController } from './command/login/login.http.controller';
import { RefreshTokenHandler } from './command/refresh-token/refresh-token.handler';
import { RefreshTokenHttpController } from './command/refresh-token/refresh-token.http.controller';
import { GetListUsersHandler } from './query/get-list-users/get-list-users.handler';
import { GetListUsersQuery } from './query/get-list-users/get-list-users.query';
import { GetUserInfoHandler } from './query/get-user-info/get-user-info.handler';
import { GetUserInfoQuery } from './query/get-user-info/get-user-info.query';

describe('authentication credential handling', () => {
  const email = 'auth-credential-test@example.com';
  const rawPassword = 'SyntheticPassword123';
  const password = new Password(rawPassword);
  const role = { name: 'CallerSelectedRoleForTest', rolePermissions: [] };
  const standardRole = new Role(
    new Id('standard-role-for-test'),
    new RoleName(STANDARD_USER_ROLE),
    new RoleDescription('Standard registration role'),
    [],
  );
  const user = {
    id: 'user-for-test',
    email,
    password: password.getHashedPassword(),
    salt: password.getSalt(),
    userRoles: [{ role }],
  };
  const dependencyError = new Error('Synthetic credential-bearing error');
  const secret = randomBytes(32).toString('hex');
  const signOptions = { expiresIn: '30m' };

  let logs: unknown[][];
  let storedSessions: Map<string, string>;
  let cache: Cache;
  let userRepository: UserRepository;
  let roleRepository: RoleRepository;
  let findOne: jest.Mock;
  let save: jest.Mock;

  function commandBus(execute: CommandBus['execute']): CommandBus {
    return { execute } as CommandBus;
  }

  function expectCredentialFreeLogs(...extraValues: string[]) {
    expect(logs.length).toBeGreaterThan(0);
    expect(logs.flat().every((value) => !(value instanceof Error))).toBe(true);
    const output = JSON.stringify(logs);
    for (const value of [
      email,
      rawPassword,
      user.password,
      user.salt,
      dependencyError.message,
      secret,
      ...extraValues,
    ]) {
      expect(output).not.toContain(value);
    }
  }

  beforeEach(() => {
    logs = [];
    for (const level of ['log', 'debug', 'warn', 'error'] as const) {
      jest.spyOn(Logger.prototype, level).mockImplementation((...args) => {
        logs.push(args);
      });
    }

    storedSessions = new Map();
    cache = {
      get: jest.fn(async (key: string) => storedSessions.get(key)),
      set: jest.fn(async (key: string, value: string) => {
        storedSessions.set(key, value);
      }),
      del: jest.fn(async (key: string) => {
        storedSessions.delete(key);
      }),
    } as unknown as Cache;

    findOne = jest.fn().mockResolvedValue(user);
    save = jest.fn().mockResolvedValue(user);
    const data = {
      findOne,
      save,
      findAndCount: jest.fn().mockResolvedValue([[user], 1]),
    } as unknown as Repository<UserEntity>;
    roleRepository = {
      findByName: jest.fn().mockResolvedValue(standardRole),
    } as unknown as RoleRepository;
    userRepository = new UserRepository(data);
  });

  afterEach(() => jest.restoreAllMocks());

  it('returns login and rotated refresh tokens without logging either credential', async () => {
    const jwt = new JwtService(new NestJwtService({ secret, signOptions }));
    const identifyService = new IdentifyDomainService(jwt);
    const loginHandler = new LoginHandler(
      userRepository,
      identifyService,
      cache,
    );
    const login = new LoginHttpController(
      commandBus(loginHandler.execute.bind(loginHandler)),
    );
    const response = await login.login({ email, password: rawPassword });
    const { accessToken, refreshToken } = response.data;
    expect(response).toEqual({
      code: 'SUCCESS',
      message: 'User logged in successfully',
      data: { accessToken, refreshToken },
    });
    expect(storedSessions.get(`${REFRESH_TOKEN_PREFIX}${refreshToken}`)).toBe(
      user.id,
    );

    const secondJwt = new JwtService(
      new NestJwtService({ secret, signOptions }),
    );
    const claims = secondJwt.verify(accessToken);
    expect(claims).toMatchObject({ sub: user.id, roles: [role.name] });
    expect(claims.exp - claims.iat).toBe(30 * 60);

    const refreshHandler = new RefreshTokenHandler(
      cache,
      userRepository,
      identifyService,
    );
    const refresh = new RefreshTokenHttpController(
      commandBus(refreshHandler.execute.bind(refreshHandler)),
    );
    const renewedResponse = await refresh.refreshToken({ refreshToken });
    const renewed = renewedResponse.data;
    expect(renewedResponse).toEqual({
      code: '',
      message: 'Tokens refreshed successfully',
      data: renewed,
    });
    expect(secondJwt.verify(renewed.accessToken)).toMatchObject({
      sub: user.id,
      roles: [role.name],
    });
    expect(renewed.refreshToken).not.toBe(refreshToken);
    expect(storedSessions.has(`${REFRESH_TOKEN_PREFIX}${refreshToken}`)).toBe(
      false,
    );
    expect(
      storedSessions.get(`${REFRESH_TOKEN_PREFIX}${renewed.refreshToken}`),
    ).toBe(user.id);
    await expect(refresh.refreshToken({ refreshToken })).rejects.toThrow(
      'Invalid refresh token',
    );

    const wrongPassword = 'SyntheticWrongPassword123';
    await expect(
      login.login({ email, password: wrongPassword }),
    ).rejects.toThrow('Password is incorrect');
    expectCredentialFreeLogs(
      accessToken,
      refreshToken,
      renewed.accessToken,
      renewed.refreshToken,
      wrongPassword,
    );
  });

  it('preserves registration and keeps its payload, saved credentials and database failures out of logs', async () => {
    findOne.mockResolvedValue(null);
    const handler = new CreateUserHandler(userRepository, roleRepository);
    const registration = new CreateUserHttpController(
      commandBus(handler.execute.bind(handler)),
    );
    const request = { email, password: rawPassword, roles: [role.name] };

    const created = await registration.createUser(request, request.roles);
    expect(created.message).toBe('User created successfully');
    expect(roleRepository.findByName).toHaveBeenCalledWith(STANDARD_USER_ROLE);
    const record: UserEntity = save.mock.calls[0][0];
    expect(record.userRoles.map((entry) => entry.role.id)).toEqual([
      standardRole.getId().getValue(),
    ]);

    save.mockRejectedValueOnce(dependencyError);
    await expect(
      registration.createUser(request, request.roles),
    ).rejects.toThrow('Unable to create user');
    expectCredentialFreeLogs(role.name, record.password, record.salt);
  });

  it('keeps user rows and lookup inputs out of logs', async () => {
    const info = await new GetUserInfoHandler(userRepository).execute(
      new GetUserInfoQuery(user.id),
    );
    const list = await new GetListUsersHandler(userRepository).execute(
      new GetListUsersQuery({ text: rawPassword }),
    );

    expect(info).toMatchObject({ id: user.id });
    expect(list.data.count).toBe(1);
    expectCredentialFreeLogs();
  });

  it('does not log an error carrying a submitted refresh token', async () => {
    const refreshToken = 'synthetic-failed-refresh-token';
    const error = Object.assign(new Error(dependencyError.message), {
      refreshToken,
    });
    const controller = new RefreshTokenHttpController(
      commandBus(jest.fn().mockRejectedValue(error)),
    );

    await expect(controller.refreshToken({ refreshToken })).rejects.toThrow(
      'Invalid refresh token',
    );
    expectCredentialFreeLogs(refreshToken);
  });

  it('does not log a rejected bearer credential or raw verification error', async () => {
    const bearerToken = 'synthetic-rejected-bearer-token';
    const error = Object.assign(new Error(dependencyError.message), {
      bearerToken,
    });
    const jwt = new JwtService(new NestJwtService({ secret }));
    jest.spyOn(jwt, 'verify').mockImplementation(() => {
      throw error;
    });
    const middleware = new IdentifyMiddleware(jwt, cache);
    const request = {
      headers: { authorization: `Bearer ${bearerToken}` },
    } as Request;
    const response = { status: jest.fn().mockReturnThis(), send: jest.fn() };
    const next = jest.fn();

    await middleware.use(request, response as unknown as Response, next);

    expect(response.status).toHaveBeenCalledWith(401);
    expect(response.send).toHaveBeenCalledWith('Unauthorized');
    expect(next).not.toHaveBeenCalled();
    expectCredentialFreeLogs(bearerToken);
  });
});
