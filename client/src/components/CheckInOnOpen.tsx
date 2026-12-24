import { useEffect } from "react";
import { istDate } from "@shared/istDate";
import { apiRequest, queryClient } from "@/lib/queryClient";

/** First open of the app each day: send the phone's GPS position (or that it was refused). The server marks the day present when it is the office. */
export default function CheckInOnOpen({ userId, role }: { userId: string; role: string }) {
  useEffect(() => {
    if (role === "founder") return;
    const key = `crm-checkin:${userId}`;
    const today = istDate();
    if (localStorage.getItem(key) === today) return;
    const send = async (body: object, remember: boolean) => {
      try {
        await apiRequest("POST", "/api/checkin", body);
        if (remember) localStorage.setItem(key, today);
        queryClient.invalidateQueries({ queryKey: ["/api/checkin/today"] });
      } catch { /* tried again at the next open */ }
    };
    if (!("geolocation" in navigator)) { void send({ unavailable: true }, true); return; }
    navigator.geolocation.getCurrentPosition(
      (p) => void send({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }, true),
      (err) => void send(err.code === 1 ? { denied: true } : { unavailable: true }, err.code === 1),
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 60_000 },
    );
  }, [userId, role]);
  return null;
}
