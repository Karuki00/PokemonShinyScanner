import type { Page } from "../../types";

export interface FeatureMenuItem {
  id: Page;
  label: string;
  icon: string;
  description: string;
  status: string;
}

export function FeatureMenu({
  items,
  activePage,
  onNavigate,
}: {
  items: FeatureMenuItem[];
  activePage: Page;
  onNavigate: (page: Page) => void;
}) {
  return (
    <nav className="feature-menu" aria-label="Main menu">
      {items.map((item) => (
        <button
          type="button"
          key={item.id}
          className={`feature-menu-item feature-menu-${item.id}${activePage === item.id ? " active" : ""}`}
          aria-current={activePage === item.id ? "page" : undefined}
          onClick={() => onNavigate(item.id)}
        >
          <span className="feature-menu-icon" aria-hidden="true">{item.icon}</span>
          <span className="feature-menu-copy">
            <strong>{item.label}</strong>
            <small>{item.description}</small>
            <em>{item.status}</em>
          </span>
          <span className="feature-menu-arrow" aria-hidden="true">↗</span>
        </button>
      ))}
    </nav>
  );
}
