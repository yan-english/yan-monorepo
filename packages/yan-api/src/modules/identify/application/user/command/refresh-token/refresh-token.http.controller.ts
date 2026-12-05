import { Body, Controller, Header, HttpCode, Post } from '@nestjs/common';
import { CommandBus } from '@nestjs/cqrs';
import {
  ApiExtraModels,
  ApiOperation,
  ApiResponse,
  ApiTags,
  getSchemaPath,
} from '@nestjs/swagger';
import { RefreshTokenCommand } from './refresh-token.command';
import {
  RefreshTokenRequestDto,
  readRefreshToken,
} from './refresh-token.request.dto';
import { BaseResponse } from '../../../../../../commons/application/base-reponse.dto';
import { AuthTokens } from '../../user.types';

@ApiTags('auth')
@ApiExtraModels(BaseResponse, AuthTokens)
@Controller('auth')
export class RefreshTokenHttpController {
  constructor(private readonly commandBus: CommandBus) {}

  @Post('refresh-token')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Rotate the refresh token and issue an access token',
  })
  @ApiResponse({
    status: 200,
    schema: {
      allOf: [
        { $ref: getSchemaPath(BaseResponse) },
        { properties: { data: { $ref: getSchemaPath(AuthTokens) } } },
      ],
    },
  })
  @ApiResponse({ status: 400, description: 'Malformed refresh credential' })
  @ApiResponse({ status: 401, description: 'Invalid refresh token' })
  @ApiResponse({ status: 503, description: 'Session service unavailable' })
  async refreshToken(
    @Body() body: RefreshTokenRequestDto,
  ): Promise<BaseResponse<AuthTokens>> {
    const tokens = await this.commandBus.execute(
      new RefreshTokenCommand(readRefreshToken(body)),
    );
    return new BaseResponse('SUCCESS', 'Tokens refreshed successfully', tokens);
  }
}
