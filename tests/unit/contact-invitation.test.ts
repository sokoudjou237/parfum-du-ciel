import fs from 'node:fs';
import path from 'node:path';
import postgres from 'postgres';
import { describe, expect, it } from 'vitest';
import {
  composeContactMessage,
  contactFormInputSchema,
  CONTACT_SUBJECT_LABELS,
  DEFAULT_EDITORIAL_PAGES,
  resolveInitialContactSubject,
} from '@/modules/editorial';

const base = {
  name: 'Claire Dupont',
  email: 'claire@exemple.fr',
  message: 'Nous souhaitons vous inviter à notre conférence.',
};

describe('contact subjects and invitation sheet', () => {
  it('keeps legacy subjects and adds the three ministry ones', () => {
    for (const key of ['commande', 'creation', 'rgpd', 'autre', 'invitation', 'question', 'priere']) {
      expect(resolveInitialContactSubject(key)).toBe(key);
    }
    expect(resolveInitialContactSubject('inconnu')).toBe('commande');
    expect(CONTACT_SUBJECT_LABELS.invitation).toBe('Inviter la servante Déborah Giroux');
    expect(CONTACT_SUBJECT_LABELS.question).toBe('Poser une question au ministère');
    expect(CONTACT_SUBJECT_LABELS.priere).toBe('Confier un sujet de prière');
  });

  it('requires event name, date and place for an invitation, with per-field errors', () => {
    const res = contactFormInputSchema.safeParse({ ...base, subject: 'invitation' });
    expect(res.success).toBe(false);
    const paths = res.success ? [] : res.error.issues.map((i) => i.path[0]);
    expect(paths).toEqual(expect.arrayContaining(['eventName', 'eventDate', 'eventLocation']));
  });

  it('bounds invitation fields and rejects bad attendee counts', () => {
    const invalid = contactFormInputSchema.safeParse({
      ...base,
      subject: 'invitation',
      eventName: 'x'.repeat(161),
      eventDate: '2027-05-01',
      eventLocation: 'Paris',
      eventAttendees: 'beaucoup',
    });
    expect(invalid.success).toBe(false);
    const paths = invalid.success ? [] : invalid.error.issues.map((i) => i.path[0]);
    expect(paths).toEqual(expect.arrayContaining(['eventName', 'eventAttendees']));
  });

  it('validates attendees (>= 1) and event date (real YYYY-MM-DD)', () => {
    const make = (extra: Record<string, string>) =>
      contactFormInputSchema.safeParse({
        ...base,
        subject: 'invitation',
        eventName: 'Rencontre',
        eventDate: '2027-03-14',
        eventLocation: 'Lyon',
        ...extra,
      }).success;
    expect(make({ eventAttendees: '0' })).toBe(false);
    expect(make({ eventAttendees: '3' })).toBe(true);
    expect(make({ eventAttendees: '' })).toBe(true);
    expect(make({ eventDate: "n'importe quoi" })).toBe(false);
    expect(make({ eventDate: '2026-02-31' })).toBe(false);
    expect(make({ eventDate: '2027-03-14' })).toBe(true);
  });

  it('composes labelled lines for an invitation and leaves other subjects untouched', () => {
    const inv = contactFormInputSchema.parse({
      ...base,
      subject: 'invitation',
      eventName: 'Conférence des femmes',
      eventDate: '2027-05-01',
      eventLocation: 'Lyon',
      eventAttendees: '120',
    });
    const message = composeContactMessage(inv);
    expect(message).toContain(base.message);
    expect(message).toContain('Nom de l’événement : Conférence des femmes');
    expect(message).toContain('Date souhaitée : 2027-05-01');
    expect(message).toContain('Lieu : Lyon');
    expect(message).toContain('Nombre approximatif de participants : 120');

    for (const subject of ['question', 'priere', 'rgpd', 'commande'] as const) {
      const parsed = contactFormInputSchema.parse({ ...base, subject });
      expect(composeContactMessage(parsed)).toBe(base.message);
    }
  });

  it('ships the ministry content as default for /a-propos', () => {
    const page = DEFAULT_EDITORIAL_PAGES['a-propos'];
    expect(page.subtitle).toBe('Un ministère de femmes ouvert aux hommes');
    expect(page.bodyMarkdown).toContain('## Notre vision');
    expect(page.bodyMarkdown).toContain('Psaumes 68:11');
    expect(page.bodyMarkdown).toContain('## Notre mission');
    expect(page.bodyMarkdown).toContain('(/boutique)');
    expect(page.bodyMarkdown).not.toContain('ereven');
    expect(page.bodyMarkdown).not.toContain('Toulouse');
  });
});

async function canConnectPg(): Promise<boolean> {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    if (process.env.CI === 'true') {
      throw new Error('CI requires DATABASE_URL for PostgreSQL tests');
    }
    return false;
  }
  const client = postgres(url, { max: 1, connect_timeout: 2 });
  try {
    await client`select 1`;
    return true;
  } catch (error) {
    if (process.env.CI === 'true') {
      throw new Error(
        `CI requires PostgreSQL connectivity: ${error instanceof Error ? error.message : 'unknown'}`,
      );
    }
    return false;
  } finally {
    await client.end({ timeout: 1 }).catch(() => {});
  }
}

const pgReachable = await canConnectPg();
const migrationSql = fs.readFileSync(
  path.resolve(__dirname, '../../drizzle/0011_a_propos_ministere.sql'),
  'utf8',
);
const whereLiterals = [
  ...migrationSql.slice(migrationSql.indexOf('WHERE')).matchAll(/\$ap\$([\s\S]*?)\$ap\$/g),
].map((m) => m[1]!);

describe.skipIf(!pgReachable)('migration 0011 a-propos (PostgreSQL)', () => {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });

  async function inRolledBackTx<T>(fn: (tx: postgres.TransactionSql) => Promise<T>): Promise<T> {
    const marker = new Error('rollback');
    let result!: T;
    try {
      await sql.begin(async (tx) => {
        result = await fn(tx);
        throw marker;
      });
    } catch (error) {
      if (error !== marker) throw error;
    }
    return result;
  }

  async function seed(tx: postgres.TransactionSql, row: string[] | null) {
    await tx`delete from editorial_pages where slug = 'a-propos'`;
    if (row) {
      await tx`insert into editorial_pages (slug, title, subtitle, seo_description, body_markdown)
        values ('a-propos', ${row[0]!}, ${row[1]!}, ${row[2]!}, ${row[3]!})`;
    }
  }

  it('extracts the four legacy literals', () => {
    expect(whereLiterals).toHaveLength(4);
  });

  it('replaces an untouched legacy row, idempotently', async () => {
    const out = await inRolledBackTx(async (tx) => {
      await seed(tx, whereLiterals);
      await tx.unsafe(migrationSql);
      const first = await tx`select title, subtitle, body_markdown from editorial_pages where slug = 'a-propos'`;
      await tx.unsafe(migrationSql);
      const second = await tx`select body_markdown from editorial_pages where slug = 'a-propos'`;
      return { first, second };
    });
    expect(out.first[0]!.subtitle).toBe('Un ministère de femmes ouvert aux hommes');
    expect(out.first[0]!.body_markdown).toBe(DEFAULT_EDITORIAL_PAGES['a-propos'].bodyMarkdown);
    expect(out.second[0]!.body_markdown).toBe(DEFAULT_EDITORIAL_PAGES['a-propos'].bodyMarkdown);
  });

  it('leaves an edited row intact and is a no-op when the row is absent', async () => {
    const out = await inRolledBackTx(async (tx) => {
      await seed(tx, [whereLiterals[0]!, whereLiterals[1]!, whereLiterals[2]!, `${whereLiterals[3]!}\nModifié.`]);
      await tx.unsafe(migrationSql);
      const edited = await tx`select body_markdown from editorial_pages where slug = 'a-propos'`;
      await seed(tx, null);
      await tx.unsafe(migrationSql);
      const absent = await tx`select 1 from editorial_pages where slug = 'a-propos'`;
      return { edited, absent };
    });
    expect(out.edited[0]!.body_markdown.endsWith('Modifié.')).toBe(true);
    expect(out.absent).toHaveLength(0);
  });
});
