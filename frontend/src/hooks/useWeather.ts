import { useCallback, useEffect, useState } from "react";
import type { WeatherSummary } from "../types/api";
import { fetchGdanskWeather } from "../services/apiClient";

export interface UseWeatherState {
  weather: WeatherSummary | null;
  isLoading: boolean;
  error: string | null;
  refresh: () => void;
}

export function useWeather(
  startTime = "12:00",
  endTime = "20:00",
  date?: string
): UseWeatherState {
  const [weather, setWeather] = useState<WeatherSummary | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState<number>(0);

  const refresh = useCallback(() => {
    setReloadTick((prev) => prev + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setIsLoading(true);
    setError(null);

    fetchGdanskWeather(
      { date, start_time: startTime, end_time: endTime },
      controller.signal
    )
      .then((data) => {
        setWeather(data);
        setIsLoading(false);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        setWeather(null);
        setError(
          err instanceof Error ? err.message : "Brak połączenia z pogodą"
        );
        setIsLoading(false);
      });

    return () => {
      controller.abort();
    };
  }, [date, startTime, endTime, reloadTick]);

  return { weather, isLoading, error, refresh };
}
