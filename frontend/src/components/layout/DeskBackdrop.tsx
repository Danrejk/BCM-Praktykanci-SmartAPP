import type { ReactNode } from "react";
import { useUiPreferences } from "../../context/UiPreferencesContext";

export interface DeskBackdropProps {
  children: ReactNode;
}

type DeskCorner = "top-left" | "top-right" | "bottom-left" | "bottom-right";

const CORNER_POSITION_CLASSES: Record<DeskCorner, string> = {
  "top-left": "top-2.5 left-2.5",
  "top-right": "top-2.5 right-2.5 -scale-x-100",
  "bottom-left": "bottom-2.5 left-2.5 -scale-y-100",
  "bottom-right": "bottom-2.5 right-2.5 -scale-x-100 -scale-y-100",
};

function BaroqueCornerBracket({ corner }: { corner: DeskCorner }) {
  return (
    <svg
      className={`absolute w-12 h-12 opacity-60 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)] ${CORNER_POSITION_CLASSES[corner]}`}
      viewBox="0 0 64 64"
      fill="none"
    >
      {/* Outer L-plate */}
      <path
        d="M4 54 V12 C4 7.5 7.5 4 12 4 H54 L48 10 H14 C11.5 10 10 11.5 10 14 V48 Z"
        fill="#b5842f"
        stroke="#4f330b"
        strokeWidth="1.2"
      />
      {/* Baroque acanthus scroll flourish */}
      <path
        d="M12 36 C12 22 22 12 36 12 C30 15 26 20 26 26 C26 29 28.5 31 31 30 C33 29 33.5 26.5 32 25 C28 22 22 25 21 31 C19 36 15 39 12 36 Z"
        fill="#cfa048"
        stroke="#4f330b"
        strokeWidth="1"
      />
      <circle cx="15" cy="15" r="2.2" fill="#4f330b" />
      <circle cx="44" cy="7" r="1.4" fill="#4f330b" />
      <circle cx="7" cy="44" r="1.4" fill="#4f330b" />
    </svg>
  );
}

export function DeskBackdrop({ children }: DeskBackdropProps) {
  const { highContrast } = useUiPreferences();

  return (
    <div
      className={`flex-1 min-h-0 flex flex-col overflow-hidden relative ${
        highContrast ? "bg-[#0f172a]" : "desk-floor-surface py-5"
      }`}
    >
      {/* Top-down baroque desk slab rendered as an independent background layer */}
      {!highContrast && (
        <div
          className="pointer-events-none select-none absolute inset-y-2.5 left-1/2 -translate-x-1/2 w-[calc(100%-6rem)] max-w-[1260px] rounded-md desk-wood-surface baroque-desk-slab overflow-hidden z-0"
          aria-hidden="true"
        >
          <BaroqueCornerBracket corner="top-left" />
          <BaroqueCornerBracket corner="top-right" />
          <BaroqueCornerBracket corner="bottom-left" />
          <BaroqueCornerBracket corner="bottom-right" />

          {/* Brass ruler along bottom-left desk edge */}
          <svg
            className="absolute bottom-3.5 left-14 w-64 h-7 opacity-40"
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
        </div>
      )}

      {children}
    </div>
  );
}
