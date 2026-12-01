import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

class MemoryStorage implements Storage {
  private store = new Map<string, string>();

  get length(): number {
    return this.store.size;
  }

  clear(): void {
    this.store.clear();
  }

  getItem(key: string): string | null {
    return this.store.has(key) ? (this.store.get(key) ?? null) : null;
  }

  key(index: number): string | null {
    return Array.from(this.store.keys())[index] ?? null;
  }

  removeItem(key: string): void {
    this.store.delete(key);
  }

  setItem(key: string, value: string): void {
    this.store.set(key, String(value));
  }
}

if (
  typeof window !== "undefined" &&
  (!window.localStorage || typeof window.localStorage.clear !== "function")
) {
  const storage = new MemoryStorage();
  Object.defineProperty(window, "localStorage", {
    value: storage,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, "localStorage", {
    value: storage,
    configurable: true,
    writable: true,
  });
}

// Enable Leaflet's real SVG vector renderer inside jsdom (jsdom omits SVGSVGElement.createSVGRect)
if (
  typeof SVGElement !== "undefined" &&
  !("createSVGRect" in SVGElement.prototype)
) {
  Object.defineProperty(SVGElement.prototype, "createSVGRect", {
    value: () => ({ x: 0, y: 0, width: 0, height: 0 }),
    configurable: true,
    writable: true,
  });
}

afterEach(() => {
  cleanup();
});
