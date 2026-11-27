import type { ContactRequestRow, EditorialBannerRow, EditorialPageRow } from '@/db/schema';
import type {
  RateLimitConsumeInput,
  RateLimitConsumeResult,
  RateLimitStore,
} from '@/ports';
import type { EditorialPageSlug } from './defaults';
import type { ContactSubject } from './schema';

export type {
  RateLimitConsumeInput,
  RateLimitConsumeResult,
  RateLimitStore,
};

export interface CreateContactRequestRecordInput {
  name: string;
  email: string;
  subject: ContactSubject;
  orderReference: string | null;
  message: string;
}

export interface EditorialRepository {
  findActiveBanners(now: Date): Promise<EditorialBannerRow[]>;
  findPageBySlug(slug: EditorialPageSlug): Promise<EditorialPageRow | null>;
  createContactRequest(input: CreateContactRequestRecordInput): Promise<ContactRequestRow>;
}
