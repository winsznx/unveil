import Link from "next/link";
import type { ReactElement, ReactNode } from "react";

import { buttonClasses, type ButtonSize, type ButtonVariant } from "./button-styles";

export interface ButtonLinkProps {
  href: string;
  children: ReactNode;
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  icon?: ReactNode;
  /** Opens with rel="noopener noreferrer" and a plain anchor instead of next/link. */
  external?: boolean;
  className?: string;
}

export function ButtonLink({
  href,
  children,
  variant,
  size,
  fullWidth,
  icon,
  external = false,
  className,
}: ButtonLinkProps): ReactElement {
  const classes = buttonClasses({ variant, size, fullWidth, className });
  const content = (
    <>
      {icon && <span className="inline-flex shrink-0 [&>svg]:size-4">{icon}</span>}
      <span>{children}</span>
    </>
  );

  if (external) {
    return (
      <a href={href} className={classes} rel="noopener noreferrer">
        {content}
      </a>
    );
  }

  return (
    <Link href={href} className={classes}>
      {content}
    </Link>
  );
}
