import type {
  MailTransport,
  OutgoingMail,
} from '../../src/modules/notifications/mail-transport.js';

/**
 * Serveur de courriel simulé pour les tests : aucun message ne quitte la machine.
 * Il enregistre les messages et peut être mis « en panne » pour tester les réessais.
 */
export class FakeMailTransport implements MailTransport {
  sent: OutgoingMail[] = [];
  down = false;

  async send(mail: OutgoingMail): Promise<void> {
    if (this.down) throw new Error('Connexion SMTP refusée');
    this.sent.push(mail);
  }
}
