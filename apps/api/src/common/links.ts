import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from '../config/env.js';

/** Liens absolus vers le site, insérés dans les courriels. */
@Injectable()
export class Links {
  private readonly base: string;

  constructor(config: ConfigService<EnvironmentVariables, true>) {
    const explicit = config.get('PUBLIC_WEB_URL', { infer: true });
    const firstOrigin = config.get('WEB_ORIGIN', { infer: true }).split(',')[0]?.trim();
    this.base = (explicit ?? firstOrigin ?? 'http://localhost:5173').replace(/\/+$/, '');
  }

  tracking(token: string): string {
    return `${this.base}/suivi/${encodeURIComponent(token)}`;
  }

  /** Page de suivi avec la référence préremplie (le client confirme avec son adresse e-mail). */
  trackingLookup(reference: string): string {
    return `${this.base}/suivi?reference=${encodeURIComponent(reference)}`;
  }

  adminBookingRequest(id: string): string {
    return `${this.base}/admin/demandes/${encodeURIComponent(id)}`;
  }
}
