import {
  MiddlewareConsumer,
  Module,
  NestModule,
  RequestMethod,
} from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { IdentifyModule } from './modules/identify/identify.module';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { DatabaseModule } from './modules/identify/infrastructure/database/config/db/database.module';
import { redisStore } from 'cache-manager-redis-store';
import { CacheModule, CacheStoreFactory } from '@nestjs/cache-manager';
import { IdentifyMiddleware } from './commons/application/identify.middleware';
import { RoleCacheService } from './commons/third-party/redis/redis.service';
import { validateJwtEnvironment } from './modules/identify/infrastructure/config/jwt.configuration';

const modules = [IdentifyModule, DatabaseModule];

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateJwtEnvironment,
    }),
    ...modules,
    CacheModule.registerAsync({
      isGlobal: true,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        store: redisStore as unknown as CacheStoreFactory,
        url: config.get<string>('REDIS_URL') ?? 'redis://localhost:6379',
      }),
    }),
  ],
  controllers: [AppController],
  providers: [AppService, RoleCacheService],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(IdentifyMiddleware)
      .exclude(
        {
          path: 'auth/login',
          method: RequestMethod.POST,
        },
        {
          path: 'auth/refresh-token',
          method: RequestMethod.POST,
        },
        {
          path: 'auth/sign-out',
          method: RequestMethod.POST,
        },
        {
          path: '/docs',
          method: RequestMethod.GET,
        },
        {
          path: '/',
          method: RequestMethod.GET,
        },
        {
          path: '/users',
          method: RequestMethod.POST,
        },
      )
      .forRoutes({
        path: '*',
        method: RequestMethod.ALL,
      });
  }
}
