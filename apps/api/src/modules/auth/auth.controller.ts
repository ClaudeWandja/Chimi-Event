import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ApiCookieAuth,
  ApiOperation,
  ApiProperty,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';
import type { CookieOptions, Request, Response } from 'express';
import { requestMeta } from '../../common/http.js';
import { Trim } from '../../common/validation/decorators.js';
import type { EnvironmentVariables } from '../../config/env.js';
import { CurrentAdmin, Public } from './auth.decorators.js';
import { AuthService } from './auth.service.js';
import { PASSWORD_MAX_LENGTH } from './password.service.js';
import { type AuthenticatedAdmin, SESSION_COOKIE } from './session.service.js';

export class LoginDto {
  @ApiProperty({ example: 'gerante@example.com' })
  @Trim()
  @IsEmail({}, { message: 'Saisissez une adresse e-mail valide.' })
  @MaxLength(254)
  email!: string;

  @ApiProperty({ format: 'password' })
  @IsString({ message: 'Saisissez votre mot de passe.' })
  @MinLength(1, { message: 'Saisissez votre mot de passe.' })
  @MaxLength(PASSWORD_MAX_LENGTH)
  password!: string;
}

export class ChangePasswordDto {
  @ApiProperty({ format: 'password' })
  @IsString()
  @MinLength(1, { message: 'Saisissez votre mot de passe actuel.' })
  @MaxLength(PASSWORD_MAX_LENGTH)
  currentPassword!: string;

  @ApiProperty({ format: 'password', minLength: 12 })
  @IsString()
  @MaxLength(PASSWORD_MAX_LENGTH)
  newPassword!: string;
}

@ApiTags('Connexion')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  private cookieOptions(expires?: Date): CookieOptions {
    return {
      httpOnly: true,
      sameSite: 'strict',
      secure: this.config.get('NODE_ENV', { infer: true }) === 'production',
      path: '/api',
      ...(expires ? { expires } : {}),
    };
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  // 5 tentatives par minute et par adresse IP, en plus du verrouillage du compte.
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Connexion administrateur (ouvre une session par cookie sécurisé)' })
  @ApiUnauthorizedResponse({ description: 'Adresse e-mail ou mot de passe incorrect' })
  @ApiTooManyRequestsResponse({ description: 'Trop de tentatives' })
  async login(
    @Body() body: LoginDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.auth.login(body.email, body.password, requestMeta(request));
    response.cookie(SESSION_COOKIE, result.token, this.cookieOptions(result.expiresAt));
    return { admin: result.admin };
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiCookieAuth('chimi_session')
  @ApiOperation({ summary: 'Déconnexion (la session est révoquée côté serveur)' })
  async logout(
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.auth.logout(admin, requestMeta(request));
    response.clearCookie(SESSION_COOKIE, this.cookieOptions());
  }

  @Get('me')
  @ApiCookieAuth('chimi_session')
  @ApiOperation({ summary: 'Administrateur actuellement connecté' })
  me(@CurrentAdmin() admin: AuthenticatedAdmin) {
    return { admin: { id: admin.id, email: admin.email, name: admin.name, role: admin.role } };
  }

  @Post('change-password')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiCookieAuth('chimi_session')
  @ApiOperation({ summary: 'Changer son mot de passe (ferme les autres sessions)' })
  async changePassword(
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Body() body: ChangePasswordDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const session = await this.auth.changePassword(
      admin,
      body.currentPassword,
      body.newPassword,
      requestMeta(request),
    );
    response.cookie(SESSION_COOKIE, session.token, this.cookieOptions(session.expiresAt));
  }
}
