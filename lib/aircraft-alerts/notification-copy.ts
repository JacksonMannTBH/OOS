import { aircraftVehicleType } from "../aircraft-type";

export function takeoffNotificationCopy(tail: string, model: unknown) {
  const vehicleType = aircraftVehicleType(
    typeof model === "string" ? model : null,
  );

  return {
    title: vehicleType === "Helicopter" ? "Heli Above" : "Plane Above",
    body: `${tail} took flight`,
  };
}
