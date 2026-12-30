export type Coordinate = { latitude: number; longitude: number };
export type TrackingContext = {
  orderId: string;
  assignmentId: string;
  sessionId: string;
  riderId: string;
  generation: number;
  destination: Coordinate | null;
  shop?: (Coordinate & { name: string }) | null;
  phase?: "nearby" | "arrived" | null;
  snapshot: (Coordinate & { captured_at: string }) | null;
};
export type TrackingPacket = {
  type: "location";
  assignmentId: string;
  bookingId: string;
  sessionId: string;
  partnerId: string;
  sequence: number;
  ts: number;
  lat: number;
  lng: number;
  accuracy: number;
  heading: number;
  speed: number;
};

export const trackingTopic = (sessionId: string) =>
  "tracking:session:" + sessionId;

export function acceptTrackingPacket(
  value: unknown,
  context: TrackingContext,
  now: number,
): TrackingPacket | undefined {
  const fix = value as Partial<TrackingPacket> | null;
  if (
    !fix ||
    fix.type !== "location" ||
    fix.assignmentId !== context.assignmentId ||
    fix.bookingId !== context.orderId ||
    fix.sessionId !== context.sessionId ||
    fix.partnerId !== context.riderId ||
    !Number.isSafeInteger(fix.sequence) ||
    fix.sequence! < 1 ||
    !Number.isFinite(fix.ts) ||
    fix.ts! < Math.max(now - 10_000, context.generation - 3000) ||
    fix.ts! > now + 15_000 ||
    !Number.isFinite(fix.lat) ||
    !Number.isFinite(fix.lng) ||
    Math.abs(fix.lat!) > 90 ||
    Math.abs(fix.lng!) > 180 ||
    (fix.lat === 0 && fix.lng === 0) ||
    !Number.isFinite(fix.accuracy) ||
    fix.accuracy! <= 0 ||
    fix.accuracy! > 60 ||
    !Number.isFinite(fix.speed) ||
    fix.speed! < 0 ||
    fix.speed! > 45 ||
    !Number.isFinite(fix.heading) ||
    fix.heading! < 0 ||
    fix.heading! > 360
  )
    return undefined;
  return fix as TrackingPacket;
}

