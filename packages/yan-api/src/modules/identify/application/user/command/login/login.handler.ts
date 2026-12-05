import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { Inject, UnauthorizedException } from '@nestjs/common';
import { LoginCommand } from './login.command';
import { USER_REPOSITORY } from '../../../../infrastructure/di/user.di-tokens';
import { UserRepositoryPort } from '../../user.repository.port';
import { IdentifyDomainService } from '../../../../domain/identify.domain-service';
import { LoginResponse, sessionUser } from '../../user.types';
import { RefreshSessions } from '../../../../infrastructure/refresh-sessions';

@CommandHandler(LoginCommand)
export class LoginHandler implements ICommandHandler<LoginCommand> {
  constructor(
    @Inject(USER_REPOSITORY)
    private readonly userRepository: UserRepositoryPort,
    private readonly identifyService: IdentifyDomainService,
    private readonly sessions: RefreshSessions,
  ) {}

  async execute(command: LoginCommand): Promise<LoginResponse> {
    const user = await this.userRepository.findByEmail(command.email);
    const validPassword = this.identifyService.verifyPassword(
      command.password,
      user?.salt ?? 'unknown-account-salt',
      user?.password ?? '0'.repeat(128),
    );
    if (!user || !validPassword) {
      throw new UnauthorizedException('Invalid email or password');
    }
    const session = await this.sessions.create(user.id);
    return {
      accessToken: this.identifyService.generateAccessToken(user, session),
      refreshToken: session.refreshToken,
      user: sessionUser(user),
    };
  }
}
