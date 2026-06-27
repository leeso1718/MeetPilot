export interface ParticipantProfile {
  id?: string;
  name?: string;
  allergies?: string[];
  foodPreferences?: string[];
  notes?: string;
}

import type { RouteEta } from "@/types/transport";

export interface MeetingPlan {
  when: {
    date: string;
    time: string;
  };
  where?: {
    name: string;
    address: string;
    lat: number;
    lng: number;
  };
  participants: {
    count: number;
    profiles?: ParticipantProfile[];
    preferences?: string[];
  };
  transport?: RouteEta;
  status: "collecting" | "searching" | "confirmed";
}
