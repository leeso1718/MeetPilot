import type { ButtonHTMLAttributes } from "react";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary";
}

export function Button({
  variant = "primary",
  children,
  style,
  ...props
}: ButtonProps) {
  const baseStyle: React.CSSProperties = {
    padding: "0.75rem 1.25rem",
    borderRadius: "0.5rem",
    border: "none",
    fontWeight: 600,
    ...(variant === "primary"
      ? { background: "#4f8cff", color: "#fff" }
      : { background: "#2a2d35", color: "#e8eaed" }),
    ...style,
  };

  return (
    <button type="button" style={baseStyle} {...props}>
      {children}
    </button>
  );
}
