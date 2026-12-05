import { Inject, Injectable, Logger, NestMiddleware } from '@nestjs/common';
import { NextFunction, Request, Response } from 'express';
import { JwtService } from '../../modules/identify/domain/jwt.service';
import { Cache, CACHE_MANAGER } from '@nestjs/cache-manager';
import { PERMISSIONS_PREFIX } from './constants';
import { PermissionEntity } from '../../modules/identify/infrastructure/database/entities/permission.entity';
import { parse } from 'url';
import { BaseResponse } from './base-reponse.dto';

export interface AuthenticatedIdentity {
  id: string;
  roles: string[];
  sessionId?: string;
}

function routeMatches(endpoint: string, pattern: string): boolean {
  const expected = pattern.split('/');
  const actual = endpoint.split('/');
  return (
    expected.length === actual.length &&
    expected.every((segment, index) =>
      segment.startsWith(':')
        ? Boolean(actual[index])
        : segment === actual[index],
    )
  );
}

@Injectable()
export class IdentifyMiddleware implements NestMiddleware {
  private readonly logger = new Logger(IdentifyMiddleware.name);

  constructor(
    private readonly jwt: JwtService,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
  ) {}

  async use(req: Request, res: Response, next: NextFunction) {
    const identity = this.authenticate(req.headers.authorization);
    if (!identity) {
      this.logger.warn('Request authentication failed');
      res.setHeader('WWW-Authenticate', 'Bearer');
      return res
        .status(401)
        .json(new BaseResponse('401', 'Unauthorized', null));
    }
    req.user = identity;
    const endpoint = (parse(req.originalUrl).pathname ?? '')
      .replace(/^\/api(?=\/|$)/, '')
      .replace(/\/$/, '');
    if (req.method === 'GET' && endpoint === '/auth/session') return next();

    try {
      const rolePermissions = await Promise.all(
        identity.roles.map((role) =>
          this.cache.get<PermissionEntity[]>(`${PERMISSIONS_PREFIX}${role}`),
        ),
      );
      const allowed = rolePermissions.some((permissions) =>
        permissions?.some((permission) =>
          permission.server?.some(
            ({ action, routes }) =>
              action === req.method &&
              routes?.some((route) => routeMatches(endpoint, route)),
          ),
        ),
      );
      if (!allowed)
        return res.status(403).json(new BaseResponse('403', 'Forbidden', null));
      return next();
    } catch {
      return res
        .status(503)
        .json(
          new BaseResponse('503', 'Authorization service is unavailable', null),
        );
    }
  }

  private authenticate(header?: string): AuthenticatedIdentity | null {
    const token = /^Bearer (\S+)$/i.exec(header ?? '')?.[1];
    if (!token) return null;
    try {
      const { sub, roles, sid } = this.jwt.verify(token);
      if (
        typeof sub !== 'string' ||
        !sub ||
        !Array.isArray(roles) ||
        !roles.every((role) => typeof role === 'string') ||
        (sid !== undefined &&
          (typeof sid !== 'string' || !/^[0-9a-f]{64}$/.test(sid)))
      )
        return null;
      return { id: sub, roles, sessionId: sid };
    } catch {
      return null;
    }
  }
}
