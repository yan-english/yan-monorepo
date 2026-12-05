import { LoginRequestDto } from './login.request.dto';
import { readCredentials } from '../../auth-request';

export class LoginCommand {
  readonly email: string;
  readonly password: string;

  constructor(props: LoginRequestDto) {
    const { email, password } = readCredentials(props);
    this.email = email;
    this.password = password;
  }
}
