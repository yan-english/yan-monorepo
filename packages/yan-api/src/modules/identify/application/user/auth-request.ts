import { BadRequestException } from '@nestjs/common';
import { Email } from '../../domain/value-objects/email.vo';

export function readCredentials(body: { email: unknown; password: unknown }) {
  if (
    typeof body?.email !== 'string' ||
    typeof body.password !== 'string' ||
    !body.password
  ) {
    throw new BadRequestException('Provide a valid email and password');
  }
  return { email: new Email(body.email).getValue(), password: body.password };
}
