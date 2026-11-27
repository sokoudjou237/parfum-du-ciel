import * as React from 'react';
import { cn } from '@/lib/utils';

export type InputProps = React.InputHTMLAttributes<HTMLInputElement>;

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type = 'text', ...props }, ref) => {
    return (
      <input
        ref={ref}
        type={type}
        data-slot="input"
        className={cn(
          'flex min-h-[44px] w-full rounded-[8px] border border-[#71717A] bg-[#FFFFFF] px-3 py-2 text-sm text-[#18181B]',
          'placeholder:text-[#52525B]',
          'transition-colors duration-200 ease-out',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#18181B] focus-visible:ring-offset-2 focus-visible:ring-offset-white',
          'aria-[invalid=true]:border-[#B91C1C]',
          'disabled:bg-[#F1F0EE] disabled:text-[#52525B] disabled:cursor-not-allowed',
          className,
        )}
        {...props}
      />
    );
  },
);
Input.displayName = 'Input';

export { Input };
