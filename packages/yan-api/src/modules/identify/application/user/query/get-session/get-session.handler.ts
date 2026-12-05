import { Inject, UnauthorizedException } from '@nestjs/common';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import { USER_REPOSITORY } from '../../../../infrastructure/di/user.di-tokens';
import { RefreshSessions } from '../../../../infrastructure/refresh-sessions';
import { UserRepositoryPort } from '../../user.repository.port';
import { SessionUser, sessionUser } from '../../user.types';

export class GetSessionQuery {
  constructor(
    public readonly userId: string,
    public readonly sessionId?: string,
  ) {}
}

@QueryHandler(GetSessionQuery)
export class GetSessionHandler implements IQueryHandler<GetSessionQuery> {
  constructor(
    @Inject(USER_REPOSITORY) private readonly users: UserRepositoryPort,
    private readonly sessions: RefreshSessions,
  ) {}

  async execute({ userId, sessionId }: GetSessionQuery): Promise<SessionUser> {
    if (!sessionId || !(await this.sessions.isActive(sessionId, userId))) {
      throw new UnauthorizedException('Session expired');
    }
    const user = await this.users.findOneById(userId);
    if (!user) throw new UnauthorizedException('Session expired');
    return sessionUser(user);
  }
}
