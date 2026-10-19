import { Injectable, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createReadStream, type ReadStream } from 'node:fs';
import { mkdir, rm, stat, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import type { EnvironmentVariables } from '../../config/env.js';

export interface DetectedImage {
  contentType: 'image/jpeg' | 'image/png' | 'image/webp';
  extension: 'jpg' | 'png' | 'webp';
}

/**
 * Identifie le type réel d'une image par sa signature binaire (et non par le nom
 * du fichier ou le type annoncé par le navigateur, qui peuvent être falsifiés).
 */
export function detectImage(buffer: Buffer): DetectedImage | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { contentType: 'image/jpeg', extension: 'jpg' };
  }
  if (
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return { contentType: 'image/png', extension: 'png' };
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { contentType: 'image/webp', extension: 'webp' };
  }
  return null;
}

const STORAGE_KEY = /^[a-z0-9]{32}\.(jpg|png|webp)$/;

export function isValidStorageKey(key: string): boolean {
  return STORAGE_KEY.test(key);
}

/**
 * Stockage des fichiers téléversés. Implémentation locale (dossier sur disque) ;
 * l'interface permet de la remplacer par un stockage objet (S3…) sans toucher au reste.
 */
@Injectable()
export class FileStorage implements OnModuleInit {
  private readonly root: string;

  constructor(config: ConfigService<EnvironmentVariables, true>) {
    this.root = resolve(config.get('UPLOAD_DIR', { infer: true }) ?? 'storage/uploads');
  }

  async onModuleInit(): Promise<void> {
    await mkdir(this.root, { recursive: true });
  }

  /** Enregistre le fichier sous un nom aléatoire (jamais le nom fourni par l'utilisateur). */
  async save(buffer: Buffer, extension: string): Promise<string> {
    const key = `${randomBytes(16).toString('hex')}.${extension}`;
    await writeFile(this.path(key), buffer, { flag: 'wx' });
    return key;
  }

  async open(key: string): Promise<{ stream: ReadStream; size: number } | null> {
    if (!isValidStorageKey(key)) return null;
    try {
      const info = await stat(this.path(key));
      return { stream: createReadStream(this.path(key)), size: info.size };
    } catch {
      return null;
    }
  }

  async remove(key: string): Promise<void> {
    if (isValidStorageKey(key)) await rm(this.path(key), { force: true });
  }

  private path(key: string): string {
    if (!isValidStorageKey(key)) throw new Error('Clé de fichier invalide');
    return resolve(this.root, key);
  }
}
