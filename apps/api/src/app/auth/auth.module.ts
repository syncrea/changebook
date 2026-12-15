import { Module, type DynamicModule } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';

import { AUTH_CONFIG, type AuthConfig } from './auth.config.js';
import { AuthGuard } from './auth.guard.js';
import { AuthService } from './auth.service.js';
import { LoginCodesController } from './login-codes.controller.js';
import { SessionController } from './session.controller.js';
import { TokensController } from './tokens.controller.js';

/** Sessions, tokens and the global guard (add-api D5). */
@Module({})
export class AuthModule {
  static forRoot(config: AuthConfig): DynamicModule {
    return {
      module: AuthModule,
      global: true,
      controllers: [SessionController, TokensController, LoginCodesController],
      providers: [
        { provide: AUTH_CONFIG, useValue: config },
        { provide: AuthService, useFactory: () => AuthService.open(config) },
        { provide: APP_GUARD, useClass: AuthGuard },
      ],
      exports: [AUTH_CONFIG, AuthService],
    };
  }
}
