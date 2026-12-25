import { useEffect } from "react";
import { useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";

/** While Anant's alarm is ringing, any page the person is on turns into the call screen (except the chat where they answer it). */
export default function AlarmGate() {
  const [location, setLocation] = useLocation();
  const { data, refetch } = useQuery<{ ringing: boolean }>({ queryKey: ["/api/alarm/status"], refetchInterval: 30_000, staleTime: 0 });
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === "visible") void refetch(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [refetch]);
  useEffect(() => {
    if (data?.ringing && location !== "/alarm" && location !== "/update") setLocation("/alarm");
  }, [data, location, setLocation]);
  return null;
}
