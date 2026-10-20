import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { Errors } from '../../common/errors/errors.js';
import { requestMeta } from '../../common/http.js';
import { CurrentAdmin, Public } from '../auth/auth.decorators.js';
import type { AuthenticatedAdmin } from '../auth/session.service.js';
import {
  AdminOfferingQueryDto,
  CreateCategoryDto,
  CreateOfferingDto,
  PhotoUpdateDto,
  PhotoUploadDto,
  PhotoUploadSchema,
  PublicOfferingQueryDto,
  UpdateCategoryDto,
  UpdateOfferingDto,
} from './catalog.dto.js';
import { CatalogService, MAX_PHOTO_BYTES } from './catalog.service.js';
import { FileStorage } from './file-storage.js';

/** Fichier reçu par multer (stockage en mémoire). */
interface UploadedPhoto {
  buffer: Buffer;
  size: number;
}

const actorOf = (admin: AuthenticatedAdmin, request: Request) => ({
  adminId: admin.id,
  ipAddress: requestMeta(request).ipAddress,
});

@ApiTags('Site public')
@Controller('catalog')
export class PublicCatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Public()
  @Get('categories')
  @ApiOperation({ summary: 'Catégories visibles sur le site' })
  categories() {
    return this.catalog.listPublicCategories();
  }

  @Public()
  @Get('offerings')
  @ApiOperation({ summary: 'Catalogue : recherche et filtres' })
  offerings(@Query() query: PublicOfferingQueryDto) {
    return this.catalog.listPublicOfferings(query);
  }

  @Public()
  @Get('offerings/:slug')
  @ApiOperation({ summary: 'Fiche détaillée d’une prestation' })
  offering(@Param('slug') slug: string) {
    return this.catalog.getPublicOffering(slug);
  }
}

@ApiTags('Site public')
@Controller('media')
export class MediaController {
  constructor(private readonly storage: FileStorage) {}

  @Public()
  @Get(':key')
  @ApiOperation({ summary: 'Photo du catalogue' })
  async get(@Param('key') key: string, @Res() response: Response): Promise<void> {
    const file = await this.storage.open(key);
    if (!file) throw Errors.notFound('Cette image');
    const extension = key.split('.').pop();
    response.setHeader(
      'Content-Type',
      extension === 'png' ? 'image/png' : extension === 'webp' ? 'image/webp' : 'image/jpeg',
    );
    response.setHeader('Content-Length', String(file.size));
    // Le nom du fichier est aléatoire et ne change jamais : mise en cache longue durée.
    response.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    response.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    file.stream.pipe(response);
  }
}

@ApiTags('Administration — Catalogue')
@ApiCookieAuth('chimi_session')
@Controller('admin')
export class AdminCatalogController {
  constructor(private readonly catalog: CatalogService) {}

  // ───── Catégories ─────

  @Get('categories')
  @ApiOperation({ summary: 'Toutes les catégories (y compris désactivées)' })
  listCategories() {
    return this.catalog.listCategories();
  }

  @Post('categories')
  @ApiOperation({ summary: 'Créer une catégorie' })
  createCategory(
    @Body() body: CreateCategoryDto,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Req() req: Request,
  ) {
    return this.catalog.createCategory(body, actorOf(admin, req));
  }

  @Patch('categories/:id')
  @ApiOperation({ summary: 'Modifier ou désactiver une catégorie' })
  updateCategory(
    @Param('id') id: string,
    @Body() body: UpdateCategoryDto,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Req() req: Request,
  ) {
    return this.catalog.updateCategory(id, body, actorOf(admin, req));
  }

  @Delete('categories/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Supprimer une catégorie vide' })
  deleteCategory(
    @Param('id') id: string,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Req() req: Request,
  ) {
    return this.catalog.deleteCategory(id, actorOf(admin, req));
  }

  // ───── Services et matériel ─────

  @Get('offerings')
  @ApiOperation({ summary: 'Services et matériel, avec quantité engagée à une date' })
  listOfferings(@Query() query: AdminOfferingQueryDto) {
    return this.catalog.listOfferings(query);
  }

  @Get('offerings/:id')
  @ApiOperation({ summary: 'Fiche d’un service ou d’un article' })
  getOffering(@Param('id') id: string) {
    return this.catalog.getOffering(id);
  }

  @Post('offerings')
  @ApiOperation({ summary: 'Ajouter un service ou un article' })
  createOffering(
    @Body() body: CreateOfferingDto,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Req() req: Request,
  ) {
    return this.catalog.createOffering(body, actorOf(admin, req));
  }

  @Patch('offerings/:id')
  @ApiOperation({ summary: 'Modifier, activer ou désactiver un service ou un article' })
  updateOffering(
    @Param('id') id: string,
    @Body() body: UpdateOfferingDto,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Req() req: Request,
  ) {
    return this.catalog.updateOffering(id, body, actorOf(admin, req));
  }

  @Delete('offerings/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Supprimer un élément jamais demandé (sinon : le désactiver)' })
  deleteOffering(
    @Param('id') id: string,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Req() req: Request,
  ) {
    return this.catalog.deleteOffering(id, actorOf(admin, req));
  }

  // ───── Photos ─────

  @Post('offerings/:id/photos')
  @ApiOperation({ summary: 'Ajouter une photo (JPEG, PNG ou WebP, 5 Mo maximum)' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: PhotoUploadSchema })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_PHOTO_BYTES, files: 1 } }))
  addPhoto(
    @Param('id') id: string,
    @UploadedFile() file: UploadedPhoto | undefined,
    @Body() body: PhotoUploadDto,
  ) {
    return this.catalog.addPhoto(id, file, body.altText);
  }

  @Patch('offerings/:id/photos/:photoId')
  @ApiOperation({ summary: 'Modifier la description ou l’ordre d’une photo' })
  updatePhoto(
    @Param('id') id: string,
    @Param('photoId') photoId: string,
    @Body() body: PhotoUpdateDto,
  ) {
    return this.catalog.updatePhoto(id, photoId, body);
  }

  @Delete('offerings/:id/photos/:photoId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Supprimer une photo' })
  deletePhoto(@Param('id') id: string, @Param('photoId') photoId: string) {
    return this.catalog.deletePhoto(id, photoId);
  }
}
