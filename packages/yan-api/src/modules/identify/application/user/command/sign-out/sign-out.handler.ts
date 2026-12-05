import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { RefreshSessions } from '../../../../infrastructure/refresh-sessions';

export class SignOutCommand {
  constructor(public readonly refreshToken: string) {}
}

@CommandHandler(SignOutCommand)
export class SignOutHandler implements ICommandHandler<SignOutCommand> {
  constructor(private readonly sessions: RefreshSessions) {}

  async execute(command: SignOutCommand): Promise<void> {
    await this.sessions.revoke(command.refreshToken);
  }
}
