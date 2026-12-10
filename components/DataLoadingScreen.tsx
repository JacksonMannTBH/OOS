import { LogoMark } from "./brand/Logo";

export function LoadingRadar({ className }: { className?: string }) {
  return (
    <span className={className ? `ss-data-loading__visual ${className}` : "ss-data-loading__visual"} aria-hidden="true">
      <span className="ss-data-loading__orbit ss-data-loading__orbit--outer" />
      <span className="ss-data-loading__orbit ss-data-loading__orbit--inner" />
      <span className="ss-data-loading__sweep" />
      <span className="ss-data-loading__ping" />
      <LogoMark height="auto" width="57%" className="ss-data-loading__logo" />
    </span>
  );
}

export function DataLoadingScreen({
  asOverlay = false,
}: {
  asOverlay?: boolean;
}) {
  const RootElement = asOverlay ? "div" : "main";

  return (
    <RootElement
      className="ss-data-loading"
      aria-busy="true"
      aria-live="polite"
      aria-label="Updating aircraft data"
      role={asOverlay ? "status" : undefined}
    >
      <LoadingRadar />
    </RootElement>
  );
}
