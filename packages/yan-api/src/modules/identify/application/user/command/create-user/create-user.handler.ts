import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { CreateUserCommand } from './create-user.command';
import { User } from '../../../../domain/entities/user';
import { UserRepositoryPort } from '../../user.repository.port';
import {
  ConflictException,
  Inject,
  InternalServerErrorException,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Id } from '../../../../domain/value-objects/id.vo';
import { USER_REPOSITORY } from '../../../../infrastructure/di/user.di-tokens';
import { ROLE_REPOSITORY } from '../../../../infrastructure/di/role.di-tokens';
import { RoleRepositoryPort } from '../../../role/role.repository.port';
import { STANDARD_USER_ROLE } from '../../../../domain/standard-role';

@CommandHandler(CreateUserCommand)
export class CreateUserHandler implements ICommandHandler<CreateUserCommand> {
  private readonly logger = new Logger(CreateUserHandler.name);

  constructor(
    @Inject(USER_REPOSITORY)
    private readonly userRepository: UserRepositoryPort,
    @Inject(ROLE_REPOSITORY)
    private readonly roleRepository: RoleRepositoryPort,
  ) {}

  async execute(command: CreateUserCommand): Promise<Id> {
    const user: User = User.create(command);

    try {
      if (await this.userRepository.findByEmail(command.email)) {
        throw new ConflictException('User already exists');
      }

      const role = await this.roleRepository.findByName(STANDARD_USER_ROLE);
      if (!role || role.getPermissions().length !== 0) {
        this.logger.error('Standard registration role is unavailable');
        throw new ServiceUnavailableException(
          'Registration is temporarily unavailable',
        );
      }

      await this.userRepository.createUser(user, role.getId());
      return user.getId();
    } catch (error) {
      if (
        error instanceof ConflictException ||
        error instanceof ServiceUnavailableException
      ) {
        throw error;
      }
      this.logger.error('Error creating user');
      throw new InternalServerErrorException('Unable to create user');
    }
  }
}
