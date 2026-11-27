import { and, asc, eq, gte, isNull, lte, or } from 'drizzle-orm';
import {
  contactRequests,
  editorialBanners,
  editorialPages,
  type ContactRequestRow,
  type EditorialBannerRow,
  type EditorialPageRow,
} from '@/db/schema';
import type {
  CreateContactRequestRecordInput,
  EditorialPageSlug,
  EditorialRepository,
} from '@/modules/editorial';
import { getDb } from './index';

export function createPgEditorialRepository(): EditorialRepository {
  return {
    async findActiveBanners(now: Date): Promise<EditorialBannerRow[]> {
      const db = getDb();
      if (!db) {
        return [];
      }

      return db
        .select()
        .from(editorialBanners)
        .where(
          and(
            eq(editorialBanners.isActive, true),
            or(isNull(editorialBanners.startsAt), lte(editorialBanners.startsAt, now)),
            or(isNull(editorialBanners.endsAt), gte(editorialBanners.endsAt, now)),
          ),
        )
        .orderBy(asc(editorialBanners.sortOrder), asc(editorialBanners.createdAt));
    },

    async findPageBySlug(slug: EditorialPageSlug): Promise<EditorialPageRow | null> {
      const db = getDb();
      if (!db) {
        return null;
      }

      const rows = await db
        .select()
        .from(editorialPages)
        .where(eq(editorialPages.slug, slug))
        .limit(1);

      return rows[0] ?? null;
    },

    async createContactRequest(
      input: CreateContactRequestRecordInput,
    ): Promise<ContactRequestRow> {
      const db = getDb();
      if (!db) {
        throw new Error('DATABASE_URL is not configured');
      }

      const rows = await db
        .insert(contactRequests)
        .values({
          name: input.name,
          email: input.email,
          subject: input.subject,
          orderReference: input.orderReference,
          message: input.message,
        })
        .returning();

      const created = rows[0];
      if (!created) {
        throw new Error('Failed to insert contact request');
      }
      return created;
    },
  };
}
