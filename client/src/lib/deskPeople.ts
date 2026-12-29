import { perms, roleOf } from "@shared/roles";

/** May this person open the Lead Desk? The server says so for people whose details we are not sent. */
const canOpen = (u: any): boolean => (typeof u?.deskAccess === "boolean" ? u.deskAccess : perms.leadDeskAccess(u));
export const noDesk = (u: any) => !canOpen(u);
/** Given the desk on purpose (founders and the Chief of Staff are not listed as sellers just for having it). */
export const hasDesk = (u: any) => canOpen(u) && !["founder", "chief_of_staff"].includes(roleOf(u));
