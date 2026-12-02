import { FindManyOptions, Like, QueryFailedError, Repository } from 'typeorm';
import { UserRepositoryPort } from '../../../application/user/user.repository.port';
import { User } from '../../../domain/entities/user';
import { UserEntity } from '../entities/user.entity';
import { UserMapper } from '../../../mapper/user.mapper';
import { InjectRepository } from '@nestjs/typeorm';
import {
  ConflictException,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { UserRoleEntity } from '../entities/user-role.entity';
import { RoleEntity } from '../entities/role.entity';
import { GetListUsersQuery } from '../../../application/user/query/get-list-users/get-list-users.query';
import { Id } from '../../../domain/value-objects/id.vo';

export class UserRepository implements UserRepositoryPort {
  private readonly logger = new Logger(UserRepository.name);

  constructor(
    @InjectRepository(UserEntity as any)
    private readonly userRepository: Repository<UserEntity>,
  ) {}

  async createUser(entity: User, roleId: Id): Promise<void> {
    this.logger.log('Creating user');
    const mapper = new UserMapper();
    const user: UserEntity = mapper.toPersistence(entity);
    const userRole = new UserRoleEntity();
    userRole.role = new RoleEntity({ id: roleId.getValue() });
    userRole.user = user;
    user.userRoles = [userRole];

    try {
      await this.userRepository.save(user);
    } catch (error) {
      if (error instanceof QueryFailedError) {
        const { code, constraint } = error.driverError as Error & {
          code?: string;
          constraint?: string;
        };
        if (code === '23505' && constraint === 'users_email_key') {
          throw new ConflictException('User already exists');
        }
        if (code === '23503' && constraint === 'user_roles_role_id_fkey') {
          this.logger.error('Standard registration role is unavailable');
          throw new ServiceUnavailableException(
            'Registration is temporarily unavailable',
          );
        }
      }
      throw error;
    }
    this.logger.log('User created successfully with ID: ', user.id);
  }

  async findByEmail(email: string): Promise<UserEntity> {
    this.logger.debug('Finding user by email');
    return this.userRepository.findOne({
      where: { email },
      relations: ['userRoles', 'userRoles.role'],
    });
  }

  async findOneById(id: string): Promise<UserEntity> {
    this.logger.debug('Finding user by ID');
    return this.userRepository.findOne({
      where: { id: id },
      relations: [
        'userRoles',
        'userRoles.role',
        'userRoles.role.rolePermissions',
        'userRoles.role.rolePermissions.permission',
      ],
    });
  }

  async findAll(query: GetListUsersQuery): Promise<any> {
    this.logger.debug('Finding users');
    const { page, limit, sort, text } = query;
    const skip = (page - 1) * limit;

    // Build the query options
    const options: FindManyOptions<UserEntity> = {
      where: text
        ? [{ username: Like(`%${text}%`) }, { email: Like(`%${text}%`) }]
        : {},
      order: sort,
      skip: skip,
      take: limit,
    };

    const [data, count] = await this.userRepository.findAndCount(options);
    this.logger.log('Users found', { count });
    return { data, count };
  }
}
