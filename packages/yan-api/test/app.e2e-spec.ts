import { Cache, CACHE_MANAGER } from '@nestjs/cache-manager';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { RedisStore } from 'cache-manager-redis-store';
import request from 'supertest';
import { AppModule } from '../src/app.module';

describe('AppController (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.listen(0, '127.0.0.1');
  });

  afterAll(async () => {
    if (!app) return;

    try {
      const caches = app.get<Cache, Cache[]>(CACHE_MANAGER, { each: true });
      await Promise.all(
        caches.map(({ store }) => {
          const client = (store as RedisStore).getClient();
          return client.isOpen ? client.quit() : undefined;
        }),
      );
    } finally {
      await app.close();
    }
  });

  it('/ (GET)', () => {
    return request(app.getHttpServer())
      .get('/')
      .expect(200)
      .expect('Hello World!');
  });
});
