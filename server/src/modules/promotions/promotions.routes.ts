// Admin → Promotions: discounts the owner shares as a link (/booking?promo=<slug>), or public ones
// (isPublic) that apply to every request. The pricing engine (pricing.engine.ts) applies the best
// one the stay qualifies for.
import { Router } from 'express';
import { z } from 'zod';
import type { Promotion } from '@prisma/client';
import { asyncHandler } from '../../lib/async-handler.js';
import { validate } from '../../middleware/validate.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { prisma } from '../../lib/prisma.js';
import { AppError, BadRequest, NotFound } from '../../lib/errors.js';

export const PROMOTION_TYPES = ['PERCENT', 'FIXED'] as const;
export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD');
const weekdaysCsv = z
  .string()
  .regex(/^$|^[0-6](,[0-6]){0,6}$/, 'Expected a comma-separated list of weekday numbers, e.g. "5,6"');

const promotionBody = z.object({
  title: z.string().trim().min(1).max(120),
  titleEn: z.string().trim().min(1).max(120),
  slug: z.string().trim().toLowerCase().min(2).max(60).regex(SLUG_RE, 'Latin letters, digits and dashes only'),
  body: z.string().trim().max(2000).default(''),
  bodyEn: z.string().trim().max(2000).default(''),
  discountType: z.enum(PROMOTION_TYPES),
  // PERCENT: 1–100. FIXED: minor units (kopiyky), up to 1 000 000 UAH.
  discountValue: z.number().int().min(1).max(100_000_000),
  validFrom: dateStr.nullable().optional(),
  validTo: dateStr.nullable().optional(),
  minNights: z.number().int().min(1).max(60).nullable().optional(),
  checkInDays: weekdaysCsv.default(''),
  isPublic: z.boolean().default(false),
  isActive: z.boolean().default(true),
  sortOrder: z.number().int().optional(),
});
type PromotionBody = z.infer<typeof promotionBody>;

// "YYYY-MM-DD" → Date for Prisma; undefined stays undefined so a PATCH leaves the field alone.
const toDate = (v: string | null | undefined) => (v === undefined ? undefined : v ? new Date(v) : null);

function toData<T extends Partial<PromotionBody>>(body: T) {
  return { ...body, validFrom: toDate(body.validFrom), validTo: toDate(body.validTo) };
}

// Rules that span several fields, checked on the record as it will be saved.
function checkConsistency(p: Pick<Promotion, 'discountType' | 'discountValue' | 'validFrom' | 'validTo'>) {
  if (p.discountType === 'PERCENT' && (p.discountValue ?? 0) > 100) {
    throw BadRequest('A percent discount can be at most 100', {
      fieldErrors: { discountValue: ['A percent discount can be at most 100'] },
    });
  }
  if (p.validFrom && p.validTo && p.validFrom > p.validTo) {
    throw BadRequest('The end date is before the start date', {
      fieldErrors: { validTo: ['The end date is before the start date'] },
    });
  }
}

async function ensureSlugFree(slug: string, exceptId?: string) {
  const other = await prisma.promotion.findUnique({ where: { slug }, select: { id: true } });
  if (other && other.id !== exceptId) {
    throw new AppError(409, 'This link name is already used by another promotion', 'SLUG_TAKEN');
  }
}

export const adminPromotionsRouter = Router();
// A promotion changes what guests pay — owner-only, like the rates (see pricing.routes.ts).
adminPromotionsRouter.use(requireAuth, requireRole('OWNER'));

adminPromotionsRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    res.json(
      await prisma.promotion.findMany({
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
        include: { _count: { select: { bookings: true } } },
      }),
    );
  }),
);

adminPromotionsRouter.post(
  '/',
  validate({ body: promotionBody }),
  asyncHandler(async (req, res) => {
    const body = req.body as PromotionBody;
    const data = toData(body);
    checkConsistency({ ...data, validFrom: data.validFrom ?? null, validTo: data.validTo ?? null });
    await ensureSlugFree(body.slug);
    if (data.sortOrder == null) {
      const last = await prisma.promotion.findFirst({ orderBy: { sortOrder: 'desc' } });
      data.sortOrder = (last?.sortOrder ?? -1) + 1;
    }
    res.status(201).json(await prisma.promotion.create({ data }));
  }),
);

adminPromotionsRouter.patch(
  '/:id',
  validate({ body: promotionBody.partial() }),
  asyncHandler(async (req, res) => {
    const id = req.params.id as string;
    const existing = await prisma.promotion.findUnique({ where: { id } });
    if (!existing) throw NotFound('Promotion not found');
    const body = req.body as Partial<PromotionBody>;
    const data = toData(body);
    checkConsistency({
      discountType: data.discountType ?? existing.discountType,
      discountValue: data.discountValue ?? existing.discountValue,
      validFrom: data.validFrom === undefined ? existing.validFrom : data.validFrom,
      validTo: data.validTo === undefined ? existing.validTo : data.validTo,
    });
    if (body.slug) await ensureSlugFree(body.slug, id);
    res.json(await prisma.promotion.update({ where: { id }, data }));
  }),
);

adminPromotionsRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = req.params.id as string;
    const used = await prisma.booking.count({ where: { appliedPromotionId: id } });
    // Bookings keep the promotion they were priced with; switch it off instead.
    if (used > 0) {
      throw new AppError(409, 'Bookings use this promotion; switch it off instead', 'PROMOTION_IN_USE');
    }
    await prisma.promotion.delete({ where: { id } });
    res.json({ ok: true });
  }),
);
