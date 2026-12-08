import type { RecordedRide } from "@/lib/ride-recording";
import { rideDateRange, rideDateTime, rideTimeRange } from "@/lib/ride-history-format";
import { RideRouteMap } from "./RideRouteMap";
import { RideStatistics } from "./RideStatistics";

export function RideSummaryContent({ ride, showAngles, includeRoute = true, includeTopSpeed = true, capture = false }: {
  ride: RecordedRide;
  showAngles: boolean;
  includeRoute?: boolean;
  includeTopSpeed?: boolean;
  capture?: boolean;
}) {
  const route = includeRoute ? ride.route : undefined;
  return <>
    <p className="ss-ride-summary-meta" aria-label={rideDateTime(ride)}>
      <span>{rideTimeRange(ride)}</span>
      <span>{rideDateRange(ride)}</span>
    </p>
    <div className="ss-ride-summary-content" data-has-route={route?.length ? "true" : undefined}>
      <RideRouteMap route={route} capture={capture} />
      <div className="ss-ride-summary-details" role="region" aria-label="Ride details" tabIndex={capture ? undefined : 0}>
        <RideStatistics ride={ride} showAngles={showAngles} includeTopSpeed={includeTopSpeed} />
      </div>
    </div>
  </>;
}
