import { ApiProperty } from '@nestjs/swagger';
import { UserEntity } from '../../infrastructure/database/entities/user.entity';

// All properties that a UserEntity has
export interface UserProps {
  role: string;
  username: string;
  password: string;
}

// Properties that are needed for a user creation
export interface CreateUserProps {
  username: string;
  password: string;
}

export class AuthTokens {
  @ApiProperty()
  accessToken: string;

  @ApiProperty()
  refreshToken: string;
}

export class SessionUser {
  @ApiProperty()
  id: string;

  @ApiProperty()
  email: string;

  @ApiProperty({ type: String, nullable: true })
  firstName: string | null;

  @ApiProperty({ type: String, nullable: true })
  lastName: string | null;
}

export class LoginResponse extends AuthTokens {
  @ApiProperty({ type: SessionUser })
  user: SessionUser;
}

export function sessionUser(user: UserEntity): SessionUser {
  return {
    id: user.id,
    email: user.email,
    firstName: user.firstName ?? null,
    lastName: user.lastName ?? null,
  };
}
