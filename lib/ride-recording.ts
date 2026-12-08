import { assertPro } from "./pro-access";
import { Capacitor, registerPlugin } from "@capacitor/core";
import { assignLiveTrackingToRide, stopRideLiveTracking } from "./live-tracking";
import { readRideAnglesEnabled } from "./ride-motion-settings";
import { waitForRideCalibration } from "./ride-calibration";

export type RideMotionSummary = {
  calibratedAt: number;
  maxLeftRollDegrees: number;
  maxRightRollDegrees: number;
  maxPitchDegrees: number;
  sampleCount: number;
};
export type RideMotionStatus = {
  supported: boolean;
  enabled: boolean;
  calibrated: boolean;
  gForceCalibrated?: boolean;
  message: string;
};

export type RideGForceSummary = {
  calibratedAt: number;
  maxAccelerationG: number;
  maxBrakingG: number;
  // Outward load direction, matching the meter's dot and L/R labels.
  maxLeftG: number;
  maxRightG: number;
  sampleCount: number;
};
export type RideGForceReading = {
  timestamp: number;
  longitudinalG: number;
  // Horizontal device acceleration; negate for rightward load on the meter.
  lateralG: number;
  combinedG: number;
};
export type RideGForceStatus = {
  supported: boolean;
  calibrated: boolean;
  receiving: boolean;
  reading: RideGForceReading | null;
  peaks: RideGForceSummary | null;
  message: string;
};

// One fresh, calibrated orientation feeds both the lean arc and pitch horizon.
export type RideLeanReading = { timestamp: number; rollDegrees: number; pitchDegrees: number };
export type RideLeanStatus = {
  supported: boolean;
  calibrated: boolean;
  receiving: boolean;
  reading: RideLeanReading | null;
  peaks: RideMotionSummary | null;
  recordingPeaks: boolean;
  message: string;
};

export type RideRoutePoint = { latitude: number; longitude: number; startsSegment: boolean };
export type RecordedRide = {
  id: string;
  startedAt: number;
  updatedAt: number;
  endedAt: number | null;
  distanceMeters: number;
  topSpeedMps: number | null;
  durationSeconds: number;
  sampleCount: number;
  hasGaps: boolean;
  interrupted: boolean;
  route?: RideRoutePoint[];
  motion?: RideMotionSummary | null;
  gForce?: RideGForceSummary | null;
};
export type RideLifetimeStats = {
  rideCount: number;
  topSpeedMps: number | null;
  longestDistanceMeters: number | null;
  longestDurationSeconds: number;
};
export type RecordedRideSummary = Omit<RecordedRide, "route">;
export type RideHistoryStatus = { supported: boolean; rides: RecordedRideSummary[] };
export type RideRecorderStatus = {
  supported: boolean;
  consentRequired: boolean;
  active: RecordedRideSummary | null;
  receivingLocation: boolean;
  message: string;
  motion?: RideMotionStatus;
  lifetimeStats?: RideLifetimeStats;
};
export const RIDE_RECORDING_CHANGED = "oos:ride-recording";
const recorder = registerPlugin<{
  status(): Promise<RideRecorderStatus>;
  history(): Promise<RideHistoryStatus>;
  ride(options: { id: string }): Promise<{ ride: RecordedRide }>;
  gForceStatus(): Promise<RideGForceStatus>;
  leanStatus(): Promise<RideLeanStatus>;
  start(options: { consent: boolean; recordAngles: boolean }): Promise<RideRecorderStatus>;
  configureMotion(options: { enabled: boolean }): Promise<RideMotionStatus>;
  calibrateMotion(options: { rideId: string }): Promise<RideMotionStatus>;
  resetMotionPeaks(options: { rideId: string }): Promise<RideRecorderStatus>;
  resetGForcePeaks(options: { rideId: string }): Promise<RideRecorderStatus>;
  finish(options: { id: string }): Promise<{ ride: RecordedRideSummary }>;
  delete(options: { id: string }): Promise<RideRecorderStatus>;
}>("OOSRideRecorder");

export function hasRideRecorder(): boolean {
  return Capacitor.getPlatform() === "ios" && Capacitor.isPluginAvailable("OOSRideRecorder");
}
function changed() { window.dispatchEvent(new Event(RIDE_RECORDING_CHANGED)); }
export async function getRideRecorderStatus(): Promise<RideRecorderStatus> {
  if (hasRideRecorder()) return recorder.status();
  return { supported: false, consentRequired: false, active: null, receivingLocation: false, message: "" };
}

export async function getRideHistory(): Promise<RideHistoryStatus> {
  return hasRideRecorder() ? recorder.history() : { supported: false, rides: [] };
}

export async function getRecordedRide(id: string): Promise<RecordedRide> {
  if (!hasRideRecorder()) throw new Error("Ride summaries are available in the OOS iPhone app.");
  return (await recorder.ride({ id })).ride;
}

export async function getRideGForceStatus(): Promise<RideGForceStatus> {
  if (hasRideRecorder()) return recorder.gForceStatus();
  return { supported: false, calibrated: false, receiving: false, reading: null, peaks: null, message: "" };
}
export async function getRideLeanStatus(): Promise<RideLeanStatus> {
  if (hasRideRecorder()) return recorder.leanStatus();
  return { supported: false, calibrated: false, receiving: false, reading: null, peaks: null, recordingPeaks: false, message: "" };
}
export async function startRideRecording(consent = false, startedLiveTracking = false): Promise<RideRecorderStatus> {
  await assertPro("ride");
  const status = await recorder.start({ consent, recordAngles: readRideAnglesEnabled() });
  if (startedLiveTracking && status.active) await assignLiveTrackingToRide(status.active.id);
  changed();
  return status;
}
export async function finishRideRecording(id: string): Promise<RecordedRideSummary> {
  await stopRideLiveTracking(id);
  const { ride } = await recorder.finish({ id });
  changed();
  return ride;
}
export async function deleteRecordedRide(id: string): Promise<void> {
  await recorder.delete({ id });
  changed();
}

export async function configureRideMotion(enabled: boolean): Promise<RideMotionStatus | null> {
  if (!hasRideRecorder()) return null;
  const status = await recorder.configureMotion({ enabled });
  changed();
  return status;
}

export async function calibrateRideMotion({ rideId, signal }: { rideId: string; signal: AbortSignal }): Promise<RideMotionStatus> {
  const status = await waitForRideCalibration(() => recorder.calibrateMotion({ rideId }), signal);
  changed();
  return status;
}

export async function resetRideMotionPeaks(rideId: string): Promise<void> {
  await recorder.resetMotionPeaks({ rideId });
  changed();
}

export async function resetRideGForcePeaks(rideId: string): Promise<void> {
  await recorder.resetGForcePeaks({ rideId });
  changed();
}
