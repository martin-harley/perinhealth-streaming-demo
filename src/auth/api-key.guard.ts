import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/**
 * Simple API key guard for the demo repo.
 *
 * Pass the key in the Authorization header:
 *   Authorization: demo-api-key
 *
 * In production this is replaced by Cognito JWT authentication + permission-based
 * role guards. The guard is intentionally simplified here to keep the demo runnable
 * without a Cognito user pool.
 *
 * Set DEMO_API_KEY in .env to require a specific key, or leave it unset to allow
 * all requests through (useful for local Swagger exploration).
 */
@Injectable()
export class ApiKeyGuard implements CanActivate {
  private readonly apiKey: string | undefined;

  constructor(private readonly configService: ConfigService) {
    this.apiKey = this.configService.get<string>('app.demoApiKey');
  }

  canActivate(context: ExecutionContext): boolean {
    if (!this.apiKey) {
      // No key configured — open access for local demo
      return true;
    }
    const request = context.switchToHttp().getRequest<{ headers: Record<string, string> }>();
    const provided = request.headers['authorization'];
    if (provided !== this.apiKey) {
      throw new UnauthorizedException('Invalid API key');
    }
    return true;
  }
}
