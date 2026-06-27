import type { Coordinates } from "@/types/transport";

interface BuildUberDeepLinkParams {
  pickup: Coordinates & { nickname?: string };
  dropoff: Coordinates & { nickname?: string };
}

export function buildUberDeepLink({
  pickup,
  dropoff,
}: BuildUberDeepLinkParams): string {
  const clientId = process.env.UBER_CLIENT_ID ?? "";

  const params = new URLSearchParams({
    action: "setPickup",
    pickup: "my_location",
    "dropoff[latitude]": String(dropoff.lat),
    "dropoff[longitude]": String(dropoff.lng),
  });

  if (dropoff.nickname) {
    params.set("dropoff[nickname]", dropoff.nickname);
  }

  if (clientId) {
    params.set("client_id", clientId);
  }

  // pickup override if not using my_location
  if (pickup.lat && pickup.lng) {
    params.set("pickup", "geo");
    params.set("pickup[latitude]", String(pickup.lat));
    params.set("pickup[longitude]", String(pickup.lng));
    if (pickup.nickname) {
      params.set("pickup[nickname]", pickup.nickname);
    }
  }

  return `https://m.uber.com/looking?${params.toString()}`;
}
