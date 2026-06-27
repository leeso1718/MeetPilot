export interface Restaurant {
  id: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  category?: string;
  phone?: string;
  reservationUrl?: string;
}

export interface ReservationStatus {
  restaurantId: string;
  available: boolean;
  message?: string;
  checkedAt: string;
}
