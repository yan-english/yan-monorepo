import { JwtService } from './jwt.service';
import * as crypto from 'crypto';
import { UserEntity } from '../infrastructure/database/entities/user.entity';
import { Injectable } from '@nestjs/common';

/**
 * @description This is a domain service class for Identify domain
 */
@Injectable()
export class IdentifyDomainService {
  constructor(private readonly jwtService: JwtService) {}

  generateAccessToken(
    user: UserEntity,
    session?: { id: string; expiresAt: number },
  ): string {
    const payload = {
      sub: user.id,
      roles: user.userRoles.map((role) => role.role.name),
      sid: session?.id,
      jti: session ? crypto.randomUUID() : undefined,
    };
    return this.jwtService.sign(payload, session?.expiresAt);
  }

  verifyPassword(
    rawPassword: string,
    salt: string,
    hashedPassword: string,
  ): boolean {
    const hashed = crypto.pbkdf2Sync(rawPassword, salt, 1000, 64, 'sha512');
    const expected = Buffer.from(hashedPassword, 'hex');
    return (
      expected.length === hashed.length &&
      crypto.timingSafeEqual(hashed, expected)
    );
  }
}
