import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";

/** While Anant's alarm is ringing, any page the person is on turns into the call screen. Opening the CRM from there,
 *  or by tapping the phone notification (which opens /?alarm=open), answers it for the day. */
export default function AlarmGate() {
  const [location, setLocation] = useLocation();
  const [answering, setAnswering] = useState(() => new URLSearchParams(window.location.search).get("alarm") === "open");
  const { data, refetch } = useQuery<{ ringing: boolean }>({ queryKey: ["/api/alarm/status"], refetchInterval: 30_000, staleTime: 0 });
  useEffect(() => {
    if (!answering) return;
    window.history.replaceState(null, "", window.location.pathname);
    apiRequest("POST", "/api/alarm/done").catch(() => { /* it simply rings again */ }).then(() => refetch()).finally(() => setAnswering(false));
  }, [answering, refetch]);
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === "visible") void refetch(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [refetch]);
  useEffect(() => {
    if (!answering && data?.ringing && location !== "/alarm") setLocation("/alarm");
  }, [answering, data, location, setLocation]);
  return null;
}
