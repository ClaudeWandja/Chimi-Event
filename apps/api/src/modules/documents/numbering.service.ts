import { Injectable } from '@nestjs/common';
import type { DocumentScope } from '../../generated/prisma/client.js';
import type { Db } from '../../prisma/prisma.types.js';

const PREFIX: Record<DocumentScope, string> = {
  QUOTE: 'DEV',
  INVOICE: 'FAC',
  CREDIT_NOTE: 'AVO',
};

/**
 * Numérotation continue par année (FAC-2026-0001, FAC-2026-0002…).
 * L'incrément est atomique et verrouille le compteur jusqu'à la fin de la transaction :
 * deux émissions simultanées ne peuvent pas obtenir le même numéro, et un numéro
 * n'est consommé que si la transaction aboutit (pas de trou dans la séquence).
 */
@Injectable()
export class NumberingService {
  async next(tx: Db, scope: DocumentScope, year: number): Promise<string> {
    const [row] = await tx.$queryRaw<Array<{ lastValue: number }>>`
      INSERT INTO "DocumentCounter" ("scope", "year", "lastValue")
      VALUES (${scope}::"DocumentScope", ${year}, 1)
      ON CONFLICT ("scope", "year")
      DO UPDATE SET "lastValue" = "DocumentCounter"."lastValue" + 1
      RETURNING "lastValue"`;
    return `${PREFIX[scope]}-${year}-${String(row!.lastValue).padStart(4, '0')}`;
  }
}
