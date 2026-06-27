import type { HTMLAttributes } from "react";

interface CardProps extends HTMLAttributes<HTMLDivElement> {}

export function Card({ children, style, ...props }: CardProps) {
  return (
    <div
      style={{
        padding: "1rem",
        borderRadius: "0.5rem",
        border: "1px solid #2a2d35",
        background: "#1a1d24",
        ...style,
      }}
      {...props}
    >
      {children}
    </div>
  );
}
