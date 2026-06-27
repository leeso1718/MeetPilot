import type { Restaurant } from "@/types/restaurant";

interface RestaurantCardProps {
  restaurant: Restaurant;
  onSelect?: (restaurant: Restaurant) => void;
}

export function RestaurantCard({ restaurant, onSelect }: RestaurantCardProps) {
  return (
    <button
      type="button"
      onClick={() => onSelect?.(restaurant)}
      style={{
        width: "100%",
        textAlign: "left",
        padding: "0.875rem 1rem",
        borderRadius: "0.5rem",
        border: "1px solid #2a2d35",
        background: "#1a1d24",
        color: "#e8eaed",
      }}
    >
      <p style={{ fontWeight: 600 }}>{restaurant.name}</p>
      <p style={{ fontSize: "0.8125rem", color: "#9aa0a6", marginTop: "0.25rem" }}>
        {restaurant.address}
      </p>
      {restaurant.category && (
        <p style={{ fontSize: "0.75rem", color: "#6b7280", marginTop: "0.25rem" }}>
          {restaurant.category}
        </p>
      )}
    </button>
  );
}
