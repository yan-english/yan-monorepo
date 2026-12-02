import {
  BadRequestException,
  Body,
  Controller,
  Logger,
  Post,
} from '@nestjs/common';
import { CommandBus } from '@nestjs/cqrs';
import { CreateUserRequestDto } from './create-user.request.dto';
import { CreateUserCommand } from './create-user.command';
import { Id } from '../../../../domain/value-objects/id.vo';
import { BaseResponse } from '../../../../../../commons/application/base-reponse.dto';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';

@ApiTags('users')
@Controller('users')
export class CreateUserHttpController {
  private readonly logger = new Logger(CreateUserHttpController.name);

  constructor(private readonly commandBus: CommandBus) {}

  @Post()
  @ApiOperation({
    summary: 'Register a new user with the standard role',
    description:
      'Send intent "register". A roles array is accepted for legacy registration requests without intent. The server assigns the role.',
  })
  @ApiResponse({ status: 201, description: 'User created successfully' })
  @ApiResponse({ status: 400, description: 'Registration intent required' })
  @ApiResponse({ status: 409, description: 'User already exists' })
  @ApiResponse({ status: 503, description: 'Registration unavailable' })
  async createUser(
    @Body() createUserRequestDto: CreateUserRequestDto,
    @Body('roles') legacyRoles?: unknown,
  ): Promise<BaseResponse<Id>> {
    this.logger.log('CreateUser request received');

    const intent = createUserRequestDto?.intent;
    if (
      intent !== 'register' &&
      (intent !== undefined || !Array.isArray(legacyRoles))
    ) {
      throw new BadRequestException('Registration intent required');
    }

    const id: Id = await this.commandBus.execute(
      new CreateUserCommand(createUserRequestDto),
    );

    this.logger.log('CreateUser command executed');

    return new BaseResponse<Id>('', 'User created successfully', id);
  }
}
