import type { ReactNode } from "react";
import { useUiPreferences } from "../../context/UiPreferencesContext";

export interface DeskBackdropProps {
  children: ReactNode;
}

export function DeskBackdrop({ children }: DeskBackdropProps) {
  const { highContrast } = useUiPreferences();

  return (
    <div className="w-screen h-screen min-w-[1180px] overflow-hidden flex flex-col desk-wood-surface relative">
      {/* Decorative skeuomorphic desk items (hidden in High Contrast C3 mode) */}
      {!highContrast && (
        <div
          className="pointer-events-none select-none absolute inset-0 overflow-hidden z-0"
          aria-hidden="true"
        >
          {/* Brass ruler along bottom-left desk edge */}
          <svg
            className="absolute bottom-3 left-6 w-64 h-7 opacity-35"
            viewBox="0 0 260 28"
            fill="none"
          >
            <rect
              x="1"
              y="4"
              width="258"
              height="20"
              rx="2"
              fill="#b5842f"
              stroke="#6d4c16"
              strokeWidth="1.5"
            />
            {Array.from({ length: 25 }).map((_, idx) => (
              <line
                key={idx}
                x1={10 + idx * 10}
                y1="4"
                x2={10 + idx * 10}
                y2={idx % 5 === 0 ? "14" : "10"}
                stroke="#3d2808"
                strokeWidth="1.2"
              />
            ))}
          </svg>

          {/* Subtle nautical compass watermark on top-left wood grain */}
          <svg
            className="absolute top-20 left-8 w-28 h-28 opacity-15 text-[#f2dfb8]"
            viewBox="0 0 120 120"
            fill="none"
          >
            <circle
              cx="60"
              cy="60"
              r="50"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeDasharray="4 3"
            />
            <circle
              cx="60"
              cy="60"
              r="38"
              stroke="currentColor"
              strokeWidth="1"
            />
            <polygon
              points="60,14 66,54 60,48 54,54"
              fill="currentColor"
            />
            <polygon
              points="60,106 66,66 60,72 54,66"
              stroke="currentColor"
              strokeWidth="1"
            />
            <line
              x1="14"
              y1="60"
              x2="106"
              y2="60"
              stroke="currentColor"
              strokeWidth="1"
            />
          </svg>
        </div>
      )}

      {children}
    </div>
  );
}
