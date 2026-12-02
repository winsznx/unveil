import { ChevronDown } from "lucide-react";
import type { ReactElement, Ref, SelectHTMLAttributes } from "react";

import { controlClasses } from "./controls";

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  invalid?: boolean;
  /** Convenience for simple lists. `children` <option> elements also work. */
  options?: readonly SelectOption[];
  /** Renders a first, empty option, e.g. "Choose a research office". */
  placeholder?: string;
  ref?: Ref<HTMLSelectElement>;
}

export function Select({
  invalid,
  className,
  options,
  placeholder,
  children,
  ref,
  ...rest
}: SelectProps): ReactElement {
  return (
    <div className="relative">
      <select
        ref={ref}
        aria-invalid={invalid || undefined}
        className={controlClasses(invalid, `min-h-11 appearance-none py-2 pr-10 ${className ?? ""}`)}
        {...rest}
      >
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options?.map((option) => (
          <option key={option.value} value={option.value} disabled={option.disabled}>
            {option.label}
          </option>
        ))}
        {children}
      </select>
      <ChevronDown
        aria-hidden
        className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted"
      />
    </div>
  );
}
