import type { ReactNode } from "react";
import Ribbon from "./Ribbon";

/** The black band with the moving ribbon at the top of a page. It runs the
 *  full width, up behind the navbar, and fades into the grey page below. */
export default function NightHead({ children }: { children: ReactNode }) {
  return (
    <header className="night-head on-night">
      <div className="night-bg" aria-hidden="true">
        <Ribbon />
      </div>
      {children}
    </header>
  );
}
