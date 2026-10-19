import type { Prisma } from '../generated/prisma/client.js';
import type { PrismaService } from './prisma.service.js';

/** Client utilisable hors transaction ou à l'intérieur d'une transaction interactive. */
export type Db = PrismaService | Prisma.TransactionClient;
