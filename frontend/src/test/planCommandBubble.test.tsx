import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { PlanCommandBubble } from "../components/workspace/PlanCommandBubble";
import { UiPreferencesProvider } from "../context/UiPreferencesContext";

it("uses the handset to start and end the conversation without intercepting Space", async () => {
  const user = userEvent.setup();
  const onStart = vi.fn();
  const onStop = vi.fn();
  const onSetMicMuted = vi.fn();
  const view = (status: string) => (
    <UiPreferencesProvider>
      <PlanCommandBubble
        status={status}
        isSpeaking={false}
        transcript={[]}
        error={null}
        onStart={onStart}
        onStop={onStop}
        onSetMicMuted={onSetMicMuted}
      />
    </UiPreferencesProvider>
  );
  const { rerender } = render(view("disconnected"));

  expect(screen.getByRole("log")).toHaveTextContent(
    "Naciśnij na telefon, aby rozpocząć rozmowę"
  );
  const handset = screen.getByRole("button", { name: "Rozpocznij rozmowę" });
  await user.click(handset);
  expect(onStart).toHaveBeenCalledOnce();

  rerender(view("connecting"));
  expect(handset).toBeDisabled();

  rerender(view("connected"));
  const hangUp = screen.getByRole("button", { name: "Zakończ rozmowę" });
  hangUp.focus();
  await user.keyboard("[Space]");
  expect(onStop).toHaveBeenCalledOnce();
  expect(onSetMicMuted).not.toHaveBeenCalled();

  fireEvent.keyDown(window, { code: "Space" });
  fireEvent.keyUp(window, { code: "Space" });
  expect(onSetMicMuted.mock.calls).toEqual([[false], [true]]);

  onSetMicMuted.mockClear();
  fireEvent.keyDown(window, { code: "Space" });
  fireEvent.blur(window);
  expect(onSetMicMuted.mock.calls).toEqual([[false], [true]]);

  onSetMicMuted.mockClear();
  rerender(view("disconnected"));
  fireEvent.blur(window);
  expect(onSetMicMuted).not.toHaveBeenCalled();
});
