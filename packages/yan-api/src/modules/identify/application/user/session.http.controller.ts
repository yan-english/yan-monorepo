import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Post,
  Req,
} from '@nestjs/common';
import { CommandBus, QueryBus } from '@nestjs/cqrs';
import {
  ApiBearerAuth,
  ApiExtraModels,
  ApiOperation,
  ApiResponse,
  ApiTags,
  getSchemaPath,
} from '@nestjs/swagger';
import { Request } from 'express';
import { BaseResponse } from '../../../../commons/application/base-reponse.dto';
import type { AuthenticatedIdentity } from '../../../../commons/application/identify.middleware';
import {
  RefreshTokenRequestDto,
  readRefreshToken,
} from './command/refresh-token/refresh-token.request.dto';
import { SignOutCommand } from './command/sign-out/sign-out.handler';
import { GetSessionQuery } from './query/get-session/get-session.handler';
import { SessionUser } from './user.types';

@ApiTags('auth')
@ApiExtraModels(BaseResponse, SessionUser)
@Controller('auth')
export class SessionHttpController {
  constructor(
    private readonly commandBus: CommandBus,
    private readonly queryBus: QueryBus,
  ) {}

  @Get('session')
  @Header('Cache-Control', 'no-store')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get the signed-in device session' })
  @ApiResponse({
    status: 200,
    schema: {
      allOf: [
        { $ref: getSchemaPath(BaseResponse) },
        { properties: { data: { $ref: getSchemaPath(SessionUser) } } },
      ],
    },
  })
  @ApiResponse({ status: 401, description: 'Session expired' })
  @ApiResponse({ status: 503, description: 'Session service unavailable' })
  async getSession(
    @Req() request: Request & { user: AuthenticatedIdentity },
  ): Promise<BaseResponse<SessionUser>> {
    const { id, sessionId } = request.user;
    const user = await this.queryBus.execute(
      new GetSessionQuery(id, sessionId),
    );
    return new BaseResponse('SUCCESS', 'Session verified', user);
  }

  @Post('sign-out')
  @HttpCode(204)
  @ApiOperation({ summary: 'Revoke the supplied device refresh session' })
  @ApiResponse({ status: 204, description: 'Signed out' })
  @ApiResponse({ status: 400, description: 'Malformed refresh credential' })
  @ApiResponse({ status: 503, description: 'Session service unavailable' })
  async signOut(@Body() body: RefreshTokenRequestDto): Promise<void> {
    await this.commandBus.execute(new SignOutCommand(readRefreshToken(body)));
  }
}
