import { Inject, UnauthorizedException } from '@nestjs/common';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { RefreshTokenCommand } from './refresh-token.command';
import { IdentifyDomainService } from '../../../../domain/identify.domain-service';
import { USER_REPOSITORY } from '../../../../infrastructure/di/user.di-tokens';
import { RefreshSessions } from '../../../../infrastructure/refresh-sessions';
import { UserRepositoryPort } from '../../user.repository.port';
import { AuthTokens } from '../../user.types';

@CommandHandler(RefreshTokenCommand)
export class RefreshTokenHandler
  implements ICommandHandler<RefreshTokenCommand>
{
  constructor(
    @Inject(USER_REPOSITORY) private readonly users: UserRepositoryPort,
    private readonly identify: IdentifyDomainService,
    private readonly sessions: RefreshSessions,
  ) {}

  async execute(command: RefreshTokenCommand): Promise<AuthTokens> {
    const grant = await this.sessions.find(command.refreshToken);
    if (!grant) throw new UnauthorizedException('Invalid refresh token');
    const user = await this.users.findOneById(grant.userId);
    if (!user) throw new UnauthorizedException('Invalid refresh token');
    const accessToken = this.identify.generateAccessToken(user, grant);
    const refreshToken = await this.sessions.rotate(grant);
    if (!refreshToken) throw new UnauthorizedException('Invalid refresh token');
    return { accessToken, refreshToken };
  }
}
