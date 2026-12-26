// The last CRM screen open before the chat, so Anant knows what "this client" or "this lead" means.
const KEY = "crm-last-screen";
export function rememberScreen(path: string) {
  if (["/update", "/alarm", "/auth"].includes(path)) return;
  sessionStorage.setItem(KEY, path);
}
export function lastScreen(): { path: string } | undefined {
  const path = sessionStorage.getItem(KEY);
  return path ? { path } : undefined;
}
