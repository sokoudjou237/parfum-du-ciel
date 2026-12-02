import Link from 'next/link';
import { cn } from '@/lib/utils';

interface CarteKpiAdminProps {
  id: string;
  label: string;
  value: string | number;
  detail: string;
  href: string;
  tone?: 'default' | 'alert';
}

export function CarteKpiAdmin({
  id,
  label,
  value,
  detail,
  href,
  tone = 'default',
}: CarteKpiAdminProps) {
  const isAlert = tone === 'alert';

  return (
    <Link
      href={href}
      data-admin-kpi={id}
      className={cn(
        'focus-ring-light flex min-h-[44px] flex-col justify-between gap-2 rounded-[12px] border p-5 transition-colors duration-200 ease-out',
        isAlert
          ? 'border-[#C5A049] bg-[#FAF3E1] text-[#6E4F0E] hover:border-[#7E5E16]'
          : 'border-[#E4E2DD] bg-[#FAF9F7] text-[#18181B] hover:border-[#71717A]',
      )}
    >
      <span
        className={cn(
          'text-xs font-semibold uppercase tracking-[0.06em]',
          isAlert ? 'text-[#6E4F0E]' : 'text-[#52525B]',
        )}
      >
        {label}
      </span>
      <span className="tabular-nums font-serif text-3xl font-semibold leading-none">{value}</span>
      <span className={cn('text-sm', isAlert ? 'text-[#6E4F0E]' : 'text-[#52525B]')}>{detail}</span>
    </Link>
  );
}
