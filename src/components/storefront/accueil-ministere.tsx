import Link from 'next/link';
import { BanniereHero } from '@/components/storefront/banniere-hero';
import { getContainer } from '@/lib/container';
import { readRuntimeEnv } from '@/lib/runtime-env';
import {
  MINISTRY_ACTIVITIES,
  MINISTRY_QUOTE,
} from '@/lib/ministry-content';

const linkClass =
  'focus-ring-light inline-flex min-h-[44px] items-center text-sm font-semibold text-[#18181B] underline underline-offset-4 hover:text-[#7E5E16]';

const YOUTUBE_ENV_KEY = 'NEXT_PUBLIC_YOUTUBE_URL';
const YOUTUBE_HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be']);

export function resolveYoutubeUrl(raw: string | undefined): string | null {
  const value = raw?.trim();
  if (!value) {
    return null;
  }
  try {
    const url = new URL(value);
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      !YOUTUBE_HOSTS.has(url.hostname.toLowerCase())
    ) {
      return null;
    }
    return url.toString();
  } catch {
    return null;
  }
}

export async function AccueilMinistere() {
  const container = getContainer();
  const [storeSettings, showcase] = await Promise.all([
    container.settings.getStoreSettings(),
    container.editorial.getHomeShowcase(),
  ]);
  const youtubeUrl = resolveYoutubeUrl(readRuntimeEnv(YOUTUBE_ENV_KEY));

  return (
    <div className="bg-[#FFFFFF]">
      <BanniereHero
        slides={showcase.heroSlides}
        storeSettings={storeSettings}
        fallback="ministere"
      />

      <section
        aria-label="Citation"
        data-ministere-citation="true"
        className="bg-[#F8EDEA]"
      >
        <div className="mx-auto max-w-[720px] px-4 py-12 text-center sm:px-8 sm:py-16">
          <div aria-hidden="true" className="mx-auto mb-5 h-px w-16 bg-[#C5A049]" />
          <blockquote className="font-serif text-[1.25rem] leading-[1.4] text-[#18181B] sm:text-[1.5rem]">
            <p>« {MINISTRY_QUOTE.text} »</p>
            <footer className="mt-4 font-sans text-sm font-semibold tracking-[0.08em] text-[#52525B] uppercase">
              {MINISTRY_QUOTE.reference}
            </footer>
          </blockquote>
        </div>
      </section>

      <section
        aria-labelledby="ministere-activites-title"
        data-ministere-activites="true"
        className="mx-auto max-w-[1200px] px-4 py-12 sm:px-8 sm:py-16"
      >
        <h2
          id="ministere-activites-title"
          className="mb-6 text-center font-serif text-[1.25rem] font-semibold leading-tight text-[#18181B] sm:text-[1.5rem]"
        >
          Nos activités
        </h2>
        <ul className="grid grid-cols-1 gap-4 sm:gap-5 md:grid-cols-3">
          {MINISTRY_ACTIVITIES.map((activity) => (
            <li
              key={activity.id}
              data-activite={activity.id}
              className="overflow-hidden rounded-lg border border-[#E4E2DD] bg-[#FFFFFF]"
            >
              <div
                aria-hidden="true"
                className={`h-32 w-full ${
                  activity.tone === 'gold'
                    ? 'bg-gradient-to-br from-[#C5A049] to-[#F1E3B8]'
                    : 'bg-gradient-to-br from-[#F4D9D4] to-[#FAF9F7]'
                }`}
              />
              <div className="space-y-2 p-5">
                <h3 className="font-serif text-lg font-semibold text-[#18181B]">
                  {activity.title}
                </h3>
                <p className="text-[0.9375rem] leading-[1.55] text-[#52525B]">
                  {activity.description}
                </p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section
        aria-labelledby="ministere-boutique-title"
        data-ministere-boutique="true"
        className="border-t border-[#E4E2DD] bg-[#FAF9F7]"
      >
        <div className="mx-auto max-w-[720px] space-y-3 px-4 py-12 text-center sm:px-8">
          <h2
            id="ministere-boutique-title"
            className="font-serif text-[1.25rem] font-semibold leading-tight text-[#18181B] sm:text-[1.5rem]"
          >
            La boutique du ministère
          </h2>
          <p className="text-[0.9375rem] leading-[1.55] text-[#52525B]">
            Agendas, calendriers et créations illustrées à la main pour accompagner votre année.
          </p>
          <div className="flex flex-col items-center justify-center gap-1 pt-2">
            <Link href="/boutique" className={linkClass}>
              Visiter la boutique
            </Link>
            {youtubeUrl ? (
              <a
                href={youtubeUrl}
                target="_blank"
                rel="noopener noreferrer"
                data-ministere-youtube="true"
                className={linkClass}
              >
                Suivre la chaîne YouTube (nouvel onglet)
              </a>
            ) : null}
          </div>
        </div>
      </section>
    </div>
  );
}
