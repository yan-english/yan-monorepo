import {
  Body,
  Controller,
  Header,
  HttpCode,
  Logger,
  Post,
} from '@nestjs/common';
import { CommandBus } from '@nestjs/cqrs';
import { LoginCommand } from './login.command';
import { BaseResponse } from '../../../../../../commons/application/base-reponse.dto';
import { LoginResponse } from '../../user.types';
import {
  ApiExtraModels,
  ApiOperation,
  ApiResponse,
  ApiTags,
  getSchemaPath,
} from '@nestjs/swagger';
import { LoginRequestDto } from './login.request.dto';

@ApiTags('auth')
@ApiExtraModels(BaseResponse, LoginResponse)
@Controller('auth')
export class LoginHttpController {
  private readonly logger = new Logger(LoginHttpController.name);

  constructor(private readonly commandBus: CommandBus) {}

  @Post('/login')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'User login' })
  @ApiResponse({
    status: 200,
    description: 'User logged in successfully',
    schema: {
      allOf: [
        { $ref: getSchemaPath(BaseResponse) },
        { properties: { data: { $ref: getSchemaPath(LoginResponse) } } },
      ],
    },
  })
  @ApiResponse({ status: 400, description: 'Malformed credentials' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 503, description: 'Session service unavailable' })
  async login(
    @Body() body: LoginRequestDto,
  ): Promise<BaseResponse<LoginResponse>> {
    this.logger.log('Login request received');

    const data: LoginResponse = await this.commandBus.execute(
      new LoginCommand(body),
    );

    this.logger.log('Login command executed successfully');

    return new BaseResponse<LoginResponse>(
      'SUCCESS',
      'User logged in successfully',
      data,
    );
  }
}
