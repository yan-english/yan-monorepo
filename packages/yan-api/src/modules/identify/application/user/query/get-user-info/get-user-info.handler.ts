import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import { GetUserInfoQuery } from './get-user-info.query';
import { Inject, Logger, NotFoundException } from '@nestjs/common';
import { UserRepositoryPort } from '../../user.repository.port';
import { USER_REPOSITORY } from '../../../../infrastructure/di/user.di-tokens';
import { UserMapper } from '../../../../mapper/user.mapper';
import { GetUserInfoResponseDto } from './get-user-info.response.dto';

@QueryHandler(GetUserInfoQuery)
export class GetUserInfoHandler implements IQueryHandler<GetUserInfoQuery> {
  private readonly logger = new Logger(GetUserInfoHandler.name);

  constructor(
    @Inject(USER_REPOSITORY)
    private readonly userRepository: UserRepositoryPort,
  ) {}

  async execute(query: GetUserInfoQuery): Promise<GetUserInfoResponseDto> {
    const userEntity = await this.userRepository.findOneById(query.id);

    if (!userEntity) {
      this.logger.warn('User not found');
      throw new NotFoundException(`User with ID ${query.id} not found`);
    }

    const userMapper = new UserMapper();
    return userMapper.toResponseUserInfo(userEntity);
  }
}
