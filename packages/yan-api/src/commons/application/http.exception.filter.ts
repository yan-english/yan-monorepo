import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { BaseResponse } from './base-reponse.dto';

const credentialPaths =
  /^\/(?:api\/)?(?:users|auth\/(?:login|refresh-token|sign-out))\/?$/i;
const publicAuthInputMessages = new Set([
  'Registration intent required',
  'Provide a valid email and password',
  'Invalid email',
  'Password does not meet registration requirements',
  'Provide a valid first and last name',
  'Invalid refresh credential',
]);

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();
    const status =
      exception instanceof HttpException ? exception.getStatus() : 500;
    let message =
      exception instanceof HttpException
        ? exception.message
        : 'Internal server error';
    if (
      status === 400 &&
      request.method === 'POST' &&
      credentialPaths.test(request.path) &&
      !publicAuthInputMessages.has(message)
    ) {
      message = 'Invalid authentication request';
    }

    response.status(status).json(new BaseResponse(`${status}`, message, null));
  }
}
