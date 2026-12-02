import type { ReactElement, Ref, TextareaHTMLAttributes } from "react";

import { controlClasses } from "./controls";

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  invalid?: boolean;
  ref?: Ref<HTMLTextAreaElement>;
}

export function Textarea({ invalid, className, rows = 5, ref, ...rest }: TextareaProps): ReactElement {
  return (
    <textarea
      ref={ref}
      rows={rows}
      aria-invalid={invalid || undefined}
      className={controlClasses(invalid, `min-h-24 py-2.5 leading-relaxed ${className ?? ""}`)}
      {...rest}
    />
  );
}
