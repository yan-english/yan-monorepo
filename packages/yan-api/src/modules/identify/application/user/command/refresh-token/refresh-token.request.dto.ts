import { BadRequestException } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';
import { isRefreshCredential } from '../../../../infrastructure/refresh-sessions';

export class RefreshTokenRequestDto {
  @ApiProperty({ description: 'Refresh token issued for this login' })
  refreshToken: string;
}

export function readRefreshToken(body: RefreshTokenRequestDto): string {
  if (!isRefreshCredential(body?.refreshToken)) {
    throw new BadRequestException('Invalid refresh credential');
  }
  return body.refreshToken;
}
