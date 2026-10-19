import { Injectable } from '@nestjs/common';
import { toDbDate } from '../../common/dates.js';
import { Errors } from '../../common/errors/errors.js';
import { type PaginationQueryDto, skipTake, toPage } from '../../common/pagination.js';
import { uniqueSlug } from '../../common/slug.js';
import type { Offering, OfferingPhoto, Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { AvailabilityService } from '../availability/availability.service.js';
import { SettingsService } from '../settings/settings.service.js';
import type {
  AdminOfferingQueryDto,
  CreateCategoryDto,
  CreateOfferingDto,
  PhotoUpdateDto,
  PublicOfferingQueryDto,
  UpdateCategoryDto,
  UpdateOfferingDto,
} from './catalog.dto.js';
import { detectImage, FileStorage } from './file-storage.js';

export const MAX_PHOTOS_PER_OFFERING = 12;
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

interface Actor {
  adminId: string;
  ipAddress?: string | null;
}

type OfferingWithRelations = Offering & {
  photos: OfferingPhoto[];
  category: { id: string; name: string; slug: string } | null;
};

export function photoUrl(storageKey: string): string {
  return `/api/v1/media/${storageKey}`;
}

/** Vue publique : aucune information interne (stock, capacité, statut d'entretien). */
function toPublicView(offering: OfferingWithRelations) {
  return {
    id: offering.id,
    type: offering.type,
    name: offering.name,
    slug: offering.slug,
    shortDescription: offering.shortDescription,
    description: offering.description,
    category: offering.category
      ? { name: offering.category.name, slug: offering.category.slug }
      : null,
    priceAmount: offering.priceAmount,
    pricingUnit: offering.pricingUnit,
    minQuantity: offering.minQuantity,
    maxQuantityPerRequest: offering.maxQuantityPerRequest,
    bookingConditions: offering.bookingConditions,
    leadTimeDays: offering.leadTimeDays,
    isFeatured: offering.isFeatured,
    photos: offering.photos.map((photo) => ({
      url: photoUrl(photo.storageKey),
      altText: photo.altText,
    })),
  };
}

function toAdminView(offering: OfferingWithRelations, committedToday?: number) {
  return {
    ...offering,
    category: offering.category ? { id: offering.category.id, name: offering.category.name } : null,
    photos: offering.photos.map((photo) => ({
      id: photo.id,
      url: photoUrl(photo.storageKey),
      altText: photo.altText,
      sortOrder: photo.sortOrder,
    })),
    /** Quantité engagée par des réservations confirmées à la date de référence. */
    committedQuantity: committedToday ?? null,
    createdAt: offering.createdAt.toISOString(),
    updatedAt: offering.updatedAt.toISOString(),
  };
}

const withRelations = {
  photos: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] },
  category: { select: { id: true, name: true, slug: true } },
} satisfies Prisma.OfferingInclude;

@Injectable()
export class CatalogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: FileStorage,
    private readonly audit: AuditService,
    private readonly availability: AvailabilityService,
    private readonly settings: SettingsService,
  ) {}

  // ───────────── Site public ─────────────

  async listPublicCategories() {
    return this.prisma.category.findMany({
      where: { isActive: true, offerings: { some: { isActive: true } } },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      select: { name: true, slug: true, description: true },
    });
  }

  async listPublicOfferings(query: PublicOfferingQueryDto) {
    const where: Prisma.OfferingWhereInput = {
      ...this.searchFilter(query),
      isActive: true,
      // Une catégorie désactivée masque ses offres sur le site.
      OR: [{ categoryId: null }, { category: { isActive: true } }],
    };
    const [rows, total] = await Promise.all([
      this.prisma.offering.findMany({
        where,
        include: withRelations,
        orderBy: [{ isFeatured: 'desc' }, { name: 'asc' }],
        ...skipTake(query),
      }),
      this.prisma.offering.count({ where }),
    ]);
    return toPage(rows.map(toPublicView), total, query);
  }

  async getPublicOffering(slug: string) {
    const offering = await this.prisma.offering.findFirst({
      where: { slug, isActive: true, OR: [{ categoryId: null }, { category: { isActive: true } }] },
      include: withRelations,
    });
    if (!offering) throw Errors.notFound('Cette prestation');
    return toPublicView(offering);
  }

  // ───────────── Administration : catégories ─────────────

  async listCategories() {
    const rows = await this.prisma.category.findMany({
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: { _count: { select: { offerings: true } } },
    });
    return rows.map(({ _count, ...category }) => ({
      ...category,
      offeringCount: _count.offerings,
    }));
  }

  async createCategory(dto: CreateCategoryDto, actor: Actor) {
    const slug = await uniqueSlug(dto.name, async (s) =>
      Boolean(await this.prisma.category.findUnique({ where: { slug: s }, select: { id: true } })),
    );
    const category = await this.prisma.category.create({ data: { ...dto, slug } });
    await this.audit.log({
      adminId: actor.adminId,
      action: 'category.create',
      entityType: 'Category',
      entityId: category.id,
      details: { name: category.name },
      ipAddress: actor.ipAddress,
    });
    return category;
  }

  async updateCategory(id: string, dto: UpdateCategoryDto, actor: Actor) {
    await this.findCategoryOrThrow(id);
    const category = await this.prisma.category.update({ where: { id }, data: dto });
    await this.audit.log({
      adminId: actor.adminId,
      action: 'category.update',
      entityType: 'Category',
      entityId: id,
      details: { fields: Object.keys(dto) },
      ipAddress: actor.ipAddress,
    });
    return category;
  }

  /** Une catégorie qui contient des offres ne peut pas être supprimée : on la désactive. */
  async deleteCategory(id: string, actor: Actor): Promise<void> {
    await this.findCategoryOrThrow(id);
    const count = await this.prisma.offering.count({ where: { categoryId: id } });
    if (count > 0) {
      throw Errors.conflict(
        'CATEGORY_NOT_EMPTY',
        `Cette catégorie contient ${count} élément${count > 1 ? 's' : ''}. Déplacez-les ou désactivez la catégorie plutôt que de la supprimer.`,
      );
    }
    await this.prisma.category.delete({ where: { id } });
    await this.audit.log({
      adminId: actor.adminId,
      action: 'category.delete',
      entityType: 'Category',
      entityId: id,
      ipAddress: actor.ipAddress,
    });
  }

  // ───────────── Administration : offres ─────────────

  async listOfferings(query: AdminOfferingQueryDto) {
    const where: Prisma.OfferingWhereInput = {
      ...this.searchFilter(query),
      ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
      ...(query.itemStatus ? { itemStatus: query.itemStatus } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.offering.findMany({
        where,
        include: withRelations,
        orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
        ...skipTake(query),
      }),
      this.prisma.offering.count({ where }),
    ]);
    const date = query.date ?? (await this.settings.today());
    const committed = await this.availability.committedOn(
      rows.map((row) => row.id),
      date,
    );
    return {
      ...toPage(
        rows.map((row) => toAdminView(row, committed.get(row.id))),
        total,
        query,
      ),
      date,
    };
  }

  async getOffering(id: string) {
    const offering = await this.prisma.offering.findUnique({
      where: { id },
      include: withRelations,
    });
    if (!offering) throw Errors.notFound('Cet élément du catalogue');
    const today = await this.settings.today();
    const committed = await this.availability.committedOn([id], today);
    const upcomingConfirmedBookings = await this.prisma.bookingItem.count({
      where: {
        offeringId: id,
        bookingRequest: { status: 'CONFIRMED' },
        endDate: { gte: toDbDate(today) },
      },
    });
    return { ...toAdminView(offering, committed.get(id)), upcomingConfirmedBookings };
  }

  async createOffering(dto: CreateOfferingDto, actor: Actor) {
    await this.validateCategory(dto.categoryId);
    const data = this.normalizeOfferingData(dto);
    const slug = await uniqueSlug(dto.name, async (s) =>
      Boolean(await this.prisma.offering.findUnique({ where: { slug: s }, select: { id: true } })),
    );
    const offering = await this.prisma.offering.create({
      data: { ...data, type: dto.type, slug } as Prisma.OfferingUncheckedCreateInput,
      include: withRelations,
    });
    await this.audit.log({
      adminId: actor.adminId,
      action: 'offering.create',
      entityType: 'Offering',
      entityId: offering.id,
      details: { name: offering.name, type: offering.type, priceAmount: offering.priceAmount },
      ipAddress: actor.ipAddress,
    });
    return toAdminView(offering);
  }

  async updateOffering(id: string, dto: UpdateOfferingDto, actor: Actor) {
    const existing = await this.prisma.offering.findUnique({ where: { id } });
    if (!existing) throw Errors.notFound('Cet élément du catalogue');
    if (dto.type && dto.type !== existing.type) {
      const used = await this.prisma.bookingItem.count({ where: { offeringId: id } });
      if (used > 0) {
        throw Errors.conflict(
          'TYPE_LOCKED',
          'Cet élément figure déjà dans des demandes : on ne peut plus changer s’il s’agit de matériel ou d’une prestation. Créez plutôt un nouvel élément.',
        );
      }
    }
    if (dto.categoryId !== undefined) await this.validateCategory(dto.categoryId);
    const merged = { ...existing, ...dto };
    const data = this.normalizeOfferingData(merged as CreateOfferingDto, Object.keys(dto));

    const offering = await this.prisma.offering.update({
      where: { id },
      data: data as Prisma.OfferingUncheckedUpdateInput,
      include: withRelations,
    });
    // Les changements de prix et de stock sont journalisés avec l'ancienne et la nouvelle valeur.
    const tracked = [
      'priceAmount',
      'pricingUnit',
      'stockQuantity',
      'dailyCapacity',
      'isActive',
      'itemStatus',
    ] as const;
    const changes = Object.fromEntries(
      tracked
        .filter((key) => existing[key] !== offering[key])
        .map((key) => [key, { before: existing[key], after: offering[key] }]),
    );
    await this.audit.log({
      adminId: actor.adminId,
      action: 'offering.update',
      entityType: 'Offering',
      entityId: id,
      details: { fields: Object.keys(dto), changes },
      ipAddress: actor.ipAddress,
    });
    return toAdminView(offering);
  }

  /** Suppression définitive possible seulement si l'élément n'a jamais été demandé ni chiffré. */
  async deleteOffering(id: string, actor: Actor): Promise<void> {
    const offering = await this.prisma.offering.findUnique({
      where: { id },
      include: { photos: true },
    });
    if (!offering) throw Errors.notFound('Cet élément du catalogue');
    const used = await this.prisma.bookingItem.count({ where: { offeringId: id } });
    if (used > 0) {
      throw Errors.conflict(
        'OFFERING_IN_USE',
        'Cet élément figure dans des demandes existantes : il ne peut pas être supprimé. Désactivez-le pour qu’il n’apparaisse plus sur le site.',
      );
    }
    await this.prisma.offering.delete({ where: { id } });
    await Promise.all(offering.photos.map((photo) => this.storage.remove(photo.storageKey)));
    await this.audit.log({
      adminId: actor.adminId,
      action: 'offering.delete',
      entityType: 'Offering',
      entityId: id,
      details: { name: offering.name },
      ipAddress: actor.ipAddress,
    });
  }

  // ───────────── Photos ─────────────

  async addPhoto(
    offeringId: string,
    file: { buffer: Buffer; size: number } | undefined,
    altText: string,
  ) {
    if (!file) throw Errors.badRequest('FILE_MISSING', 'Choisissez une photo à ajouter.');
    if (file.size > MAX_PHOTO_BYTES) {
      throw Errors.badRequest('FILE_TOO_LARGE', 'La photo est trop lourde (5 Mo maximum).');
    }
    const image = detectImage(file.buffer);
    if (!image) {
      throw Errors.badRequest(
        'FILE_TYPE',
        'Format non accepté. Utilisez une photo JPEG, PNG ou WebP.',
      );
    }
    const offering = await this.prisma.offering.findUnique({
      where: { id: offeringId },
      include: { _count: { select: { photos: true } } },
    });
    if (!offering) throw Errors.notFound('Cet élément du catalogue');
    if (offering._count.photos >= MAX_PHOTOS_PER_OFFERING) {
      throw Errors.conflict(
        'TOO_MANY_PHOTOS',
        `Un élément peut avoir au maximum ${MAX_PHOTOS_PER_OFFERING} photos. Supprimez-en une avant d’en ajouter.`,
      );
    }
    const storageKey = await this.storage.save(file.buffer, image.extension);
    try {
      const photo = await this.prisma.offeringPhoto.create({
        data: {
          offeringId,
          storageKey,
          altText,
          contentType: image.contentType,
          sizeBytes: file.size,
          sortOrder: offering._count.photos,
        },
      });
      return { id: photo.id, url: photoUrl(storageKey), altText, sortOrder: photo.sortOrder };
    } catch (error) {
      await this.storage.remove(storageKey);
      throw error;
    }
  }

  async updatePhoto(offeringId: string, photoId: string, dto: PhotoUpdateDto) {
    const photo = await this.prisma.offeringPhoto.findFirst({ where: { id: photoId, offeringId } });
    if (!photo) throw Errors.notFound('Cette photo');
    const updated = await this.prisma.offeringPhoto.update({ where: { id: photoId }, data: dto });
    return {
      id: updated.id,
      url: photoUrl(updated.storageKey),
      altText: updated.altText,
      sortOrder: updated.sortOrder,
    };
  }

  async deletePhoto(offeringId: string, photoId: string): Promise<void> {
    const photo = await this.prisma.offeringPhoto.findFirst({ where: { id: photoId, offeringId } });
    if (!photo) throw Errors.notFound('Cette photo');
    await this.prisma.offeringPhoto.delete({ where: { id: photoId } });
    await this.storage.remove(photo.storageKey);
  }

  // ───────────── Outils internes ─────────────

  private searchFilter(
    query: PublicOfferingQueryDto & PaginationQueryDto,
  ): Prisma.OfferingWhereInput {
    return {
      ...(query.type ? { type: query.type } : {}),
      ...(query.featured !== undefined ? { isFeatured: query.featured } : {}),
      ...(query.category ? { category: { slug: query.category } } : {}),
      ...(query.q
        ? {
            AND: [
              {
                OR: [
                  { name: { contains: query.q, mode: 'insensitive' } },
                  { shortDescription: { contains: query.q, mode: 'insensitive' } },
                  { description: { contains: query.q, mode: 'insensitive' } },
                ],
              },
            ],
          }
        : {}),
    };
  }

  private async findCategoryOrThrow(id: string) {
    const category = await this.prisma.category.findUnique({ where: { id } });
    if (!category) throw Errors.notFound('Cette catégorie');
    return category;
  }

  private async validateCategory(categoryId: string | null | undefined): Promise<void> {
    if (categoryId) await this.findCategoryOrThrow(categoryId);
  }

  /**
   * Cohérence selon le type : le matériel a un stock, une prestation une capacité.
   * Les champs qui ne concernent pas le type choisi sont neutralisés.
   */
  private normalizeOfferingData(dto: CreateOfferingDto, changedKeys?: string[]) {
    if (dto.type === 'RENTAL' && (dto.stockQuantity === undefined || dto.stockQuantity === null)) {
      throw Errors.badRequest('STOCK_REQUIRED', 'Indiquez la quantité totale en stock.');
    }
    if (dto.type === 'SERVICE' && (dto.dailyCapacity === undefined || dto.dailyCapacity === null)) {
      throw Errors.badRequest(
        'CAPACITY_REQUIRED',
        'Indiquez combien d’événements peuvent être servis le même jour.',
      );
    }
    if (
      dto.pricingUnit !== 'ON_QUOTE' &&
      (dto.priceAmount === undefined || dto.priceAmount === null)
    ) {
      throw Errors.badRequest('PRICE_REQUIRED', 'Indiquez un prix ou choisissez « sur devis ».');
    }
    if (
      dto.maxQuantityPerRequest !== undefined &&
      dto.maxQuantityPerRequest !== null &&
      dto.maxQuantityPerRequest < (dto.minQuantity ?? 1)
    ) {
      throw Errors.badRequest(
        'QUANTITY_RANGE',
        'La quantité maximale par demande doit être supérieure ou égale à la quantité minimale.',
      );
    }
    const isRental = dto.type === 'RENTAL';
    const data: Record<string, unknown> = {
      name: dto.name,
      shortDescription: dto.shortDescription,
      description: dto.description,
      categoryId: dto.categoryId ?? null,
      priceAmount: dto.pricingUnit === 'ON_QUOTE' ? null : dto.priceAmount,
      pricingUnit: dto.pricingUnit,
      minQuantity: dto.minQuantity ?? 1,
      maxQuantityPerRequest: dto.maxQuantityPerRequest ?? null,
      bookingConditions: dto.bookingConditions ?? null,
      isActive: dto.isActive ?? true,
      isFeatured: dto.isFeatured ?? false,
      type: dto.type,
      stockQuantity: isRental ? dto.stockQuantity : null,
      itemStatus: isRental ? (dto.itemStatus ?? 'AVAILABLE') : 'AVAILABLE',
      turnaroundDays: isRental ? (dto.turnaroundDays ?? 0) : 0,
      dailyCapacity: isRental ? null : dto.dailyCapacity,
      setupDays: isRental ? 0 : (dto.setupDays ?? 0),
      teardownDays: isRental ? 0 : (dto.teardownDays ?? 0),
      leadTimeDays: dto.leadTimeDays ?? 0,
    };
    if (!changedKeys) return data;
    // En modification, on n'écrit que les champs envoyés et ceux qui en dépendent.
    const dependents = new Set(changedKeys);
    if (dependents.has('type')) {
      [
        'stockQuantity',
        'itemStatus',
        'turnaroundDays',
        'dailyCapacity',
        'setupDays',
        'teardownDays',
      ].forEach((key) => dependents.add(key));
    }
    if (dependents.has('pricingUnit')) dependents.add('priceAmount');
    return Object.fromEntries(Object.entries(data).filter(([key]) => dependents.has(key)));
  }
}
