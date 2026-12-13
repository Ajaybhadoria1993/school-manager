import { useEffect, useState } from "react";
import { minutesNowInIndia } from "../utils/students";

/** India's minute of the day, read again twice a minute so "Now" moves on while the page stays open. */
export function useMinutesNow(): number {
  const [now, setNow] = useState(minutesNowInIndia);
  useEffect(() => {
    const timer = setInterval(() => setNow(minutesNowInIndia()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}
