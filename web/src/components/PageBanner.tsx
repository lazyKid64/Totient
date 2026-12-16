import type { ReactNode } from "react";
import NightHead from "./NightHead";

type PageBannerProps = {
  eyebrow?: string;
  title: ReactNode;
  children: ReactNode;
  marginBottom?: number;
};

/** Page title over the ribbon, shared by every app page. */
export default function PageBanner({ eyebrow, title, children, marginBottom = 32 }: PageBannerProps) {
  return (
    <NightHead>
      <div className="page-banner" style={{ marginBottom }}>
        {eyebrow && (
          <div className="page-banner__eyebrow">
            <span className="page-banner__dot" aria-hidden="true" />
            <span>{eyebrow}</span>
          </div>
        )}
        <h1 className="hd page-banner__title">{title}</h1>
        <p className="muted page-banner__desc">{children}</p>
      </div>
    </NightHead>
  );
}
