interface RideButtonProps {
  deepLink?: string | null;
  label?: string;
}

export function RideButton({ deepLink, label = "Uber 호출" }: RideButtonProps) {
  if (!deepLink) {
    return (
      <button
        type="button"
        disabled
        style={{
          padding: "0.75rem 1.25rem",
          borderRadius: "0.5rem",
          border: "none",
          background: "#2a2d35",
          color: "#9aa0a6",
        }}
      >
        {label}
      </button>
    );
  }

  return (
    <a
      href={deepLink}
      target="_blank"
      rel="noopener noreferrer"
      style={{
        display: "inline-block",
        padding: "0.75rem 1.25rem",
        borderRadius: "0.5rem",
        background: "#111827",
        color: "#fff",
        fontWeight: 600,
      }}
    >
      {label}
    </a>
  );
}
