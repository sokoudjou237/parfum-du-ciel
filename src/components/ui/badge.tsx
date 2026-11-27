import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center rounded-[6px] px-2 py-1 text-xs font-bold leading-tight tracking-[0.01em] whitespace-normal',
  {
    variants: {
      variant: {
        default: 'border border-[#71717A] bg-[#FFFFFF] text-[#18181B]',
        blush: 'border border-[#EBD5DA] bg-[#FBF0F2] text-[#6B3541]',
        preorder: 'bg-[#FAF3E1] text-[#6E4F0E]',
        unavailable: 'bg-[#F1F0EE] text-[#52525B]',
        soldout: 'bg-[#18181B] text-[#FFFFFF]',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <span
      data-slot="badge"
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  );
}
