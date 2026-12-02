import type { InputHTMLAttributes, ReactElement, Ref } from "react";

import { controlClasses } from "./controls";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  /** Sets aria-invalid and the danger border. Pair with Field for the message. */
  invalid?: boolean;
  ref?: Ref<HTMLInputElement>;
}

export function Input({ invalid, className, type = "text", ref, ...rest }: InputProps): ReactElement {
  return (
    <input
      ref={ref}
      type={type}
      aria-invalid={invalid || undefined}
      className={controlClasses(invalid, `min-h-11 py-2 ${className ?? ""}`)}
      {...rest}
    />
  );
}
