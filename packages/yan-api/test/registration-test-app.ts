/// <reference types="jest" />

import { randomBytes } from 'crypto';
import { Cache, CACHE_MANAGER } from '@nestjs/cache-manager';
import { ConfigModule } from '@nestjs/config';
import { getDataSourceToken } from '@nestjs/typeorm';
import { Test } from '@nestjs/testing';
import dotenv from 'dotenv';
import { HttpExceptionFilter } from '../src/commons/application/http.exception.filter';
import { RoleRepositoryPort } from '../src/modules/identify/application/role/role.repository.port';
import { UserRepositoryPort } from '../src/modules/identify/application/user/user.repository.port';
import { ROLE_REPOSITORY } from '../src/modules/identify/infrastructure/di/role.di-tokens';
import { USER_REPOSITORY } from '../src/modules/identify/infrastructure/di/user.di-tokens';
import { RefreshSessions } from '../src/modules/identify/infrastructure/refresh-sessions';

async function loadAppModule() {
  const env = jest.replaceProperty(process, 'env', {
    NODE_ENV: 'test',
    JWT_SECRET: randomBytes(32).toString('hex'),
  });
  const forRoot = ConfigModule.forRoot.bind(ConfigModule);
  const nestConfig = jest
    .spyOn(ConfigModule, 'forRoot')
    .mockImplementationOnce((options) =>
      forRoot({ ...options, ignoreEnvFile: true }),
    );
  const dotenvConfig = jest.spyOn(dotenv, 'config').mockReturnValue({});
  try {
    return (await import('../src/app.module')).AppModule;
  } finally {
    dotenvConfig.mockRestore();
    nestConfig.mockRestore();
    env.restore();
  }
}

export async function createRegistrationTestApp(
  users: UserRepositoryPort,
  roles: RoleRepositoryPort,
  cache: Cache,
  sessions: Partial<RefreshSessions> = {},
) {
  const appModule = await loadAppModule();
  const module = await Test.createTestingModule({ imports: [appModule] })
    .overrideProvider(getDataSourceToken())
    .useValue({
      entityMetadatas: [],
      options: { type: 'postgres' },
      getRepository: () => ({}),
    })
    .overrideProvider(CACHE_MANAGER)
    .useValue(cache)
    .overrideProvider(USER_REPOSITORY)
    .useValue(users)
    .overrideProvider(ROLE_REPOSITORY)
    .useValue(roles)
    .overrideProvider(RefreshSessions)
    .useValue(sessions)
    .compile();

  const app = module.createNestApplication({ logger: false });
  app.setGlobalPrefix('api');
  app.useGlobalFilters(new HttpExceptionFilter());
  try {
    await app.listen(0, '127.0.0.1');
    return app;
  } catch (error) {
    await app.close();
    throw error;
  }
}
