import type { ReactNode } from "react";

export default function ServiceCard({ title, icon, description, children }: {
  title: string;
  icon: ReactNode;
  description: string;
  children: ReactNode;
}) {
  return <>
    <article className="service-detail-card service-desktop">
      <div className="step-icon">{icon}</div><h3>{title}</h3><p>{description}</p>{children}
    </article>
    <details className="service-mobile">
      <summary><span className="service-mobile-heading"><span role="heading" aria-level={3}>{title}</span><span className="service-toggle" aria-hidden="true"/></span><span className="service-mobile-description">{description}</span></summary>
      <div className="service-mobile-content">{children}</div>
    </details>
  </>;
}
