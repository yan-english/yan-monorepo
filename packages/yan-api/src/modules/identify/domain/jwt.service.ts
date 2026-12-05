import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService as NestJwtService } from '@nestjs/jwt';

@Injectable()
export class JwtService {
  constructor(private readonly jwtService: NestJwtService) {}

  sign(payload: object, expiresAt?: number): string {
    const token = this.jwtService.sign(payload);
    if (expiresAt === undefined) return token;
    const claims = this.jwtService.decode<{ iat: number; exp: number }>(token);
    const deadline = Math.floor(expiresAt / 1000);
    if (deadline <= claims.iat)
      throw new UnauthorizedException('Session expired');
    return claims.exp <= deadline
      ? token
      : this.jwtService.sign(
          { ...payload, iat: claims.iat },
          { expiresIn: deadline - claims.iat },
        );
  }

  verify(token: string): any {
    return this.jwtService.verify(token);
  }

  decode(token: string): any {
    return this.jwtService.decode(token);
  }
}
