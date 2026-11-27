import type { ReactNode } from 'react';
import Link from 'next/link';

export function PageEditorialeShell({
  title,
  subtitle,
  leading,
  children,
}: {
  title: string;
  subtitle?: string | null;
  leading?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="bg-[#FFFFFF]">
      <header className="border-b border-[#E4E2DD] bg-[#FAF9F7]">
        <div className="mx-auto max-w-[820px] px-4 py-10 sm:px-8 sm:py-14">
          <nav aria-label="Fil d'Ariane" className="mb-4 text-xs text-[#52525B]">
            <Link
              href="/"
              className="focus-ring-light inline-flex min-h-[44px] items-center underline underline-offset-4 hover:text-[#18181B]"
            >
              Accueil
            </Link>
            <span aria-hidden="true" className="mx-2">
              /
            </span>
            <span className="font-semibold text-[#18181B]">{title}</span>
          </nav>

          <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
            {leading ? <div className="shrink-0">{leading}</div> : null}
            <div className="space-y-3">
              <div aria-hidden="true" className="h-px w-12 bg-[#C5A049]" />
              <h1 className="font-serif text-[1.5rem] font-semibold leading-[1.16] tracking-[-0.015em] text-[#18181B] sm:text-[2rem]">
                {title}
              </h1>
              {subtitle ? (
                <p className="max-w-[60ch] text-[0.9375rem] leading-[1.55] text-[#52525B]">
                  {subtitle}
                </p>
              ) : null}
            </div>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-[820px] px-4 py-8 sm:px-8 sm:py-12">{children}</div>
    </div>
  );
}
