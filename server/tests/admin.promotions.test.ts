// Admin → Promotions CRUD, and the promotion link applied to a public quote / booking request.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { bookingRequest, call, createUser, day, prisma, resetDb, startServer, type TestServer } from './helpers.js';

let srv: TestServer;
let owner: string;

beforeAll(async () => {
  srv = await startServer();
});
afterAll(async () => {
  await srv.close();
});
beforeEach(async () => {
  await resetDb();
  owner = (await createUser('OWNER')).token;
});

const promo = (over: Record<string, unknown> = {}) => ({
  title: 'Довгий відпочинок',
  titleEn: 'Long stay',
  slug: 'long-stay',
  body: 'Від трьох ночей',
  bodyEn: 'Three nights or more',
  discountType: 'PERCENT',
  discountValue: 10,
  ...over,
});
const create = (body: unknown, token = owner) => call(srv, 'POST', '/admin/promotions', { token, body });

describe('admin promotions', () => {
  it('is owner-only', async () => {
    const manager = (await createUser('MANAGER', 'm@test.local')).token;
    expect((await call(srv, 'GET', '/admin/promotions', { token: manager })).status).toBe(403);
    expect((await create(promo(), manager)).status).toBe(403);
  });

  it('creates, lists with usage count, edits and deletes', async () => {
    const a = await create(promo({ slug: ' Long-Stay ', validFrom: day(1), validTo: day(30), checkInDays: '1,2' }));
    expect(a.status).toBe(201);
    expect(a.body).toMatchObject({ slug: 'long-stay', titleEn: 'Long stay', checkInDays: '1,2', sortOrder: 0 });
    expect((await create(promo({ slug: 'second' }))).body.sortOrder).toBe(1);

    const list = await call(srv, 'GET', '/admin/promotions', { token: owner });
    expect(list.body.map((p: { slug: string }) => p.slug)).toEqual(['long-stay', 'second']);
    expect(list.body[0]._count.bookings).toBe(0);

    const edited = await call(srv, 'PATCH', `/admin/promotions/${a.body.id}`, {
      token: owner,
      body: { isActive: false, validFrom: null },
    });
    expect(edited.body).toMatchObject({ isActive: false, validFrom: null, discountValue: 10 });

    expect((await call(srv, 'DELETE', `/admin/promotions/${a.body.id}`, { token: owner })).status).toBe(200);
    expect(await prisma.promotion.count()).toBe(1);
  });

  it('rejects bad input', async () => {
    expect((await create(promo({ titleEn: '' }))).status).toBe(400);
    expect((await create(promo({ slug: 'знижка' }))).status).toBe(400);
    expect((await create(promo({ discountValue: 0 }))).status).toBe(400);
    expect((await create(promo({ discountType: 'PACKAGE' }))).status).toBe(400);
    expect((await create(promo({ discountValue: 150 }))).status).toBe(400); // percent over 100
    expect((await create(promo({ validFrom: day(10), validTo: day(5) }))).status).toBe(400);
    expect((await create(promo({ checkInDays: '7' }))).status).toBe(400);

    const a = await create(promo());
    const dup = await create(promo());
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('SLUG_TAKEN');
    // Switching an existing FIXED discount to percent re-checks the stored value.
    const fixed = await create(promo({ slug: 'fixed', discountType: 'FIXED', discountValue: 50_000 }));
    const toPercent = await call(srv, 'PATCH', `/admin/promotions/${fixed.body.id}`, {
      token: owner,
      body: { discountType: 'PERCENT' },
    });
    expect(toPercent.status).toBe(400);
    // Renaming to its own slug is fine.
    const same = await call(srv, 'PATCH', `/admin/promotions/${a.body.id}`, { token: owner, body: { slug: 'long-stay' } });
    expect(same.status).toBe(200);
  });
});

describe('promotion link on the booking form', () => {
  it('discounts a qualifying stay and records it on the request', async () => {
    await create(promo({ minNights: 3 }));

    const short = await call(srv, 'POST', '/quote', { body: { checkIn: day(10), checkOut: day(12), promotionSlug: 'long-stay' } });
    expect(short.body).toMatchObject({ discountMinor: 0, totalMinor: 20_000, promotion: { slug: 'long-stay', issue: 'MIN_NIGHTS' } });

    const long = await call(srv, 'POST', '/quote', { body: { checkIn: day(10), checkOut: day(13), promotionSlug: 'long-stay' } });
    expect(long.body).toMatchObject({ discountMinor: 3_000, totalMinor: 27_000, promotion: { issue: null } });

    const req = await call(srv, 'POST', '/bookings', {
      body: bookingRequest(day(10), day(13), { promotionSlug: 'long-stay' }),
    });
    expect(req.status).toBe(201);
    const booking = await prisma.booking.findFirstOrThrow();
    expect(booking.priceQuoteMinor).toBe(27_000);
    expect(booking.appliedPromotionId).not.toBeNull();

    // A promotion used by a booking can't be deleted (only switched off).
    const del = await call(srv, 'DELETE', `/admin/promotions/${booking.appliedPromotionId}`, { token: owner });
    expect(del.status).toBe(409);
    expect(del.body.error.code).toBe('PROMOTION_IN_USE');
  });

  it('does not record a promotion the stay did not qualify for', async () => {
    await create(promo({ minNights: 5 }));
    await call(srv, 'POST', '/bookings', { body: bookingRequest(day(10), day(12), { promotionSlug: 'long-stay' }) });
    const booking = await prisma.booking.findFirstOrThrow();
    expect(booking.appliedPromotionId).toBeNull();
    expect(booking.priceQuoteMinor).toBe(20_000);
  });

  it('ignores a switched-off promotion', async () => {
    await create(promo({ isActive: false }));
    const q = await call(srv, 'POST', '/quote', { body: { checkIn: day(10), checkOut: day(13), promotionSlug: 'long-stay' } });
    expect(q.body).toMatchObject({ discountMinor: 0, promotion: null });
  });
});

describe('promotions for everyone', () => {
  it('discounts a qualifying request without a link and records it', async () => {
    const res = await create(promo({ slug: 'for-all', isPublic: true, discountValue: 5 }));
    expect(res.body.isPublic).toBe(true);
    await create(promo({ slug: 'link-only', discountValue: 30 })); // not public: needs its link

    const q = await call(srv, 'POST', '/quote', { body: { checkIn: day(10), checkOut: day(12) } });
    expect(q.body).toMatchObject({ discountMinor: 1_000, totalMinor: 19_000, promotion: { slug: 'for-all', issue: null } });

    await call(srv, 'POST', '/bookings', { body: bookingRequest(day(10), day(12)) });
    const booking = await prisma.booking.findFirstOrThrow({ include: { appliedPromotion: true } });
    expect(booking.appliedPromotion?.slug).toBe('for-all');
    expect(booking.priceQuoteMinor).toBe(19_000);
  });

  it('gives the link promotion when it is bigger, and ignores switched-off public ones', async () => {
    await create(promo({ slug: 'for-all', isPublic: true, discountValue: 5 }));
    await create(promo({ slug: 'off', isPublic: true, isActive: false, discountValue: 50 }));
    await create(promo({ slug: 'link', discountValue: 20 }));
    const q = await call(srv, 'POST', '/quote', { body: { checkIn: day(10), checkOut: day(12), promotionSlug: 'link' } });
    expect(q.body).toMatchObject({ discountMinor: 4_000, promotion: { slug: 'link', issue: null } });
  });
});

describe('home page promotions list', () => {
  it('lists only switched-on promotions for everyone whose window is not over, public fields only', async () => {
    await create(promo({ slug: 'b-all', isPublic: true }));
    await create(promo({ slug: 'a-link-only' }));
    await create(promo({ slug: 'c-off', isPublic: true, isActive: false }));
    await prisma.promotion.create({ data: { ...promo({ slug: 'd-over' }), isPublic: true, validTo: new Date(day(-1)) } as never });
    const res = await call(srv, 'GET', '/promotions');
    expect(res.body.map((p: { slug: string }) => p.slug)).toEqual(['b-all']);
    expect(res.body[0].id).toBeUndefined();
    expect(res.body[0].isPublic).toBeUndefined();
  });
});

describe('public promotion lookup', () => {
  it('returns an active promotion by slug, public fields only', async () => {
    await create(promo({ validTo: day(30) }));
    const res = await call(srv, 'GET', '/promotions/long-stay');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ slug: 'long-stay', titleEn: 'Long stay', discountValue: 10 });
    expect(res.body.id).toBeUndefined();
    expect(res.body.isActive).toBeUndefined();
  });

  it('404s for an unknown, switched-off or finished promotion', async () => {
    await create(promo({ slug: 'off', isActive: false }));
    await prisma.promotion.create({
      data: { ...promo({ slug: 'over' }), validTo: new Date(day(-1)) } as never,
    });
    for (const slug of ['nope', 'off', 'over']) {
      expect((await call(srv, 'GET', `/promotions/${slug}`)).status).toBe(404);
    }
  });
});
