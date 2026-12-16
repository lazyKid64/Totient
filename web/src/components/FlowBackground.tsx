import Ribbon from "./Ribbon";

/** The ribbon, quiet, behind the top of every app page. */
export default function FlowBackground() {
  return (
    <div className="page-ribbon" aria-hidden="true">
      <Ribbon tone="page" />
    </div>
  );
}
