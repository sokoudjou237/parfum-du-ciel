import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { Slot } from 'radix-ui';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  [
    'inline-flex items-center justify-center gap-2 whitespace-nowrap text-sm font-semibold',
    'transition-[background-color,border-color,color,transform] duration-200 ease-out',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#18181B] focus-visible:ring-offset-2 focus-visible:ring-offset-white',
    'cursor-pointer disabled:cursor-not-allowed aria-[disabled=true]:cursor-not-allowed',
    'disabled:bg-[#F1F0EE] disabled:text-[#52525B] disabled:border-[#71717A] disabled:opacity-100',
    'aria-[disabled=true]:bg-[#F1F0EE] aria-[disabled=true]:text-[#52525B] aria-[disabled=true]:border-[#71717A] aria-[disabled=true]:opacity-100',
    '[&_svg]:pointer-events-none [&_svg]:shrink-0',
  ].join(' '),
  {
    variants: {
      variant: {
        default:
          'rounded-full bg-[#7E5E16] text-[#FFFFFF] border border-transparent hover:bg-[#6E4F0E]',
        card:
          'rounded-[8px] bg-[#7E5E16] text-[#FFFFFF] border border-transparent hover:bg-[#6E4F0E]',
        outline:
          'rounded-full border border-[#71717A] bg-[#FFFFFF] text-[#18181B] hover:bg-[#FAF9F7] hover:border-[#18181B]',
        ghost:
          'rounded-[8px] bg-transparent text-[#18181B] hover:bg-[#FAF9F7]',
        destructive:
          'rounded-[8px] bg-[#B91C1C] text-[#FFFFFF] border border-transparent hover:bg-[#991B1B]',
        link:
          'rounded-[4px] bg-transparent text-[#18181B] underline underline-offset-4 hover:text-[#7E5E16]',
      },
      size: {
        default: 'min-h-[44px] px-5 py-2.5',
        sm: 'min-h-[44px] px-4 py-2 text-xs',
        lg: 'min-h-[48px] px-6 py-3 text-base',
        icon: 'min-h-[44px] min-w-[44px] h-11 w-11 p-0',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot.Root : 'button';
    return (
      <Comp
        ref={ref}
        data-slot="button"
        className={cn(buttonVariants({ variant, size, className }))}
        {...props}
      />
    );
  },
);
Button.displayName = 'Button';

export { Button, buttonVariants };
