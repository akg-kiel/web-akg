// Adapted from https://ui.shadcn.com/r/styles/new-york-v4/{button,input,native-select}.json
// MIT, © 2023 shadcn (see LICENSE.md). Only the native elements and variants used here.
import type { ComponentProps } from 'react';
import { cva, cx, type VariantProps } from 'class-variance-authority';
import { ChevronDown } from 'lucide-react';

const buttonVariants = cva(
  'inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-md text-sm font-semibold transition-colors disabled:pointer-events-none disabled:opacity-50 aria-disabled:cursor-default aria-disabled:opacity-40 [&_svg]:pointer-events-none [&_svg]:size-4.5',
  {
    variants: {
      variant: {
        default: 'bg-[#006c9e] text-white hover:bg-[#173b50] active:bg-[#173b50]',
        outline: 'border border-[#96acb7] bg-white hover:bg-[#eaf3f7] active:bg-[#dae9ef]',
        ghost:
          'hover:bg-[#eaf3f7] active:bg-[#dae9ef] aria-pressed:bg-[#006c9e] aria-pressed:text-white'
      },
      size: {
        default: 'min-h-11 px-4 py-2',
        icon: 'size-11 sm:size-9'
      }
    },
    defaultVariants: {
      variant: 'default',
      size: 'default'
    }
  }
);

export function Button({
  className,
  variant = 'default',
  size = 'default',
  ...props
}: ComponentProps<'button'> & VariantProps<typeof buttonVariants>) {
  return (
    <button
      type="button"
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={buttonVariants({ variant, size, className })}
      {...props}
    />
  );
}

const field =
  'h-11 w-full min-w-0 rounded-md border border-[#788e9a] bg-white px-3 py-1 text-base shadow-xs placeholder:text-[#50616c] hover:border-[#006c9e] disabled:opacity-50 sm:text-sm';

export function Input({ className, type, ...props }: ComponentProps<'input'>) {
  return <input type={type} data-slot="input" className={cx(field, className)} {...props} />;
}

export function NativeSelect({ className, ...props }: ComponentProps<'select'>) {
  return (
    <div className="relative min-w-0" data-slot="native-select-wrapper">
      <select
        data-slot="native-select"
        className={cx(
          field,
          'cursor-pointer appearance-none pr-9 forced-colors:appearance-auto',
          className
        )}
        {...props}
      />
      <ChevronDown
        className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 forced-colors:hidden"
        aria-hidden="true"
      />
    </div>
  );
}
