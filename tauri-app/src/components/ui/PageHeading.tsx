import type { ReactNode } from "react";

export function PageHeading({
  eyebrow,
  title,
  description,
  symbol,
  meta,
  actions,
}: {
  eyebrow: string;
  title: string;
  description: string;
  symbol: string;
  meta?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="page-heading">
      <div className="page-heading-copy">
        <span className="page-heading-symbol" aria-hidden="true">{symbol}</span>
        <div>
          <span className="eyebrow">{eyebrow}</span>
          <h2>{title}</h2>
          <p>{description}</p>
        </div>
      </div>
      {(actions || meta) && (
        <div className="page-heading-aside">
          {actions}
          {meta}
        </div>
      )}
    </header>
  );
}
