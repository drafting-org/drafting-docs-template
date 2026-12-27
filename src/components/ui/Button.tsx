import Link from 'next/link';
import type { ButtonHTMLAttributes, ReactNode } from 'react';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
type ButtonSize = 'sm' | 'md';

interface SharedStyleProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-[#F38020] text-[#1D1F20] hover:bg-[#D96B10] shadow-xs focus-visible:ring-[#F38020]/50 font-semibold',
  secondary:
    'bg-white dark:bg-[#111114] text-[#1D1F20] dark:text-[#F4F4F5] border border-[#E5E7EB] dark:border-[#27272A] hover:border-[#F38020] dark:hover:border-[#F38020] focus-visible:ring-[#F38020]/40 font-semibold',
  ghost:
    'bg-transparent text-[#404041] dark:text-[#A1A1AA] hover:bg-[#F3F4F6] dark:hover:bg-[#18181B] hover:text-[#1D1F20] dark:hover:text-[#F4F4F5] focus-visible:ring-[#9CA3AF]/40 font-medium',
  danger:
    'bg-white dark:bg-[#111114] text-red-700 dark:text-red-400 border border-red-200 dark:border-red-900 hover:bg-red-50 dark:hover:bg-red-950/50 focus-visible:ring-red-400/40 font-semibold',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'h-9 px-3.5 text-[13px] gap-1.5',
  md: 'h-9 px-4 text-[13px] gap-2',
};

function getButtonClasses({ variant = 'secondary', size = 'md', className = '' }: SharedStyleProps): string {
  return `inline-flex items-center justify-center rounded-[10px] whitespace-nowrap shrink-0 transition-all duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 disabled:opacity-50 disabled:pointer-events-none cursor-pointer ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`;
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, SharedStyleProps {
  children: ReactNode;
}

export function Button({
  variant = 'secondary',
  size = 'md',
  className = '',
  type = 'button',
  children,
  ...props
}: ButtonProps) {
  return (
    <button type={type} className={getButtonClasses({ variant, size, className })} {...props}>
      {children}
    </button>
  );
}

export interface LinkButtonProps extends SharedStyleProps {
  href: string;
  children: ReactNode;
}

export function LinkButton({
  href,
  variant = 'secondary',
  size = 'md',
  className = '',
  children,
}: LinkButtonProps) {
  return (
    <Link href={href} className={getButtonClasses({ variant, size, className })}>
      {children}
    </Link>
  );
}
