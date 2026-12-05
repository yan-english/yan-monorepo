import { CreateUserRequestDto } from './create-user.request.dto';
import { BadRequestException } from '@nestjs/common';
import { readCredentials } from '../../auth-request';

export class CreateUserCommand {
  readonly email: string;
  readonly password: string;
  readonly firstName: string | null;
  readonly lastName: string | null;

  constructor(props: CreateUserRequestDto) {
    const { email, password } = readCredentials(props);
    this.email = email;
    this.password = password;
    this.firstName = null;
    this.lastName = null;
    if (props.firstName !== undefined || props.lastName !== undefined) {
      this.firstName = readName(props.firstName);
      this.lastName = readName(props.lastName);
    }
  }
}

function readName(value: unknown): string {
  if (typeof value === 'string') {
    const name = value.trim();
    if (name && [...name].length <= 100 && !/\p{Cc}/u.test(value)) {
      return name;
    }
  }
  throw new BadRequestException('Provide a valid first and last name');
}
