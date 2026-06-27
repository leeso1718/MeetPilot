"use client";

import { useCallback, useState } from "react";
import type { MeetingPlan } from "@/types/plan";
import type { Restaurant } from "@/types/restaurant";
import type { RouteInfo } from "@/types/transport";

export function usePlan() {
  const [plan, setPlan] = useState<Partial<MeetingPlan> | null>(null);
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [route, setRoute] = useState<RouteInfo | null>(null);
  const [uberLink, setUberLink] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const searchRestaurants = useCallback(async (query: string, lat?: number, lng?: number) => {
    setIsLoading(true);
    try {
      const response = await fetch("/api/restaurants", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query, lat, lng }),
      });
      const data = await response.json();
      setRestaurants(data.restaurants ?? []);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const buildPlan = useCallback(async (nextPlan: MeetingPlan) => {
    setIsLoading(true);
    try {
      const response = await fetch("/api/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(nextPlan),
      });
      const data = await response.json();
      setPlan(data.plan ?? nextPlan);
    } finally {
      setIsLoading(false);
    }
  }, []);

  return {
    plan,
    restaurants,
    route,
    uberLink,
    isLoading,
    setPlan,
    setRoute,
    setUberLink,
    searchRestaurants,
    buildPlan,
  };
}
