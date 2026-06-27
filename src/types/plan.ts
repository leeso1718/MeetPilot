export interface ParticipantProfile {
  id?: string;
  name?: string;
  allergies?: string[];
  foodPreferences?: string[];
  notes?: string;
}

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
  status: "collecting" | "searching" | "confirmed";
}
