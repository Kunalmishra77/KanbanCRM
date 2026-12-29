// Single source of truth for roles and what each one may do. Used by both server and client.
export const ROLES = ["founder", "chief_of_staff", "team_lead", "hr", "accountant", "employee"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  founder: "Founder",
  chief_of_staff: "Chief of Staff",
  team_lead: "Team Lead",
  hr: "HR",
  accountant: "Accountant",
  employee: "Employee",
};

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

// Rows written before the rename store "co-founder"; anything unknown is treated as the least-privileged role.
export function roleOf(user: { userType?: string | null } | null | undefined): Role {
  const t = user?.userType;
  if (t === "co-founder") return "founder";
  return isRole(t) ? t : "employee";
}

type Overrides = { access?: Record<string, boolean> | null };
type U = ({ userType?: string | null } & Overrides) | null | undefined;

const roleRules = {
  // Founders: everything.
  isFounder: (u: U) => roleOf(u) === "founder",
  // Invoices, client revenue figures and the revenue insights.
  viewFinance: (u: U) => ["founder", "accountant"].includes(roleOf(u)),
  // Set the monthly revenue targets.
  setRevenueTargets: (u: U) => roleOf(u) === "founder",
  // Delete a client (removes all its stories, comments, invoices and files).
  deleteClients: (u: U) => roleOf(u) === "founder",
  // Salary and incentive records.
  viewPayroll: (u: U) => ["founder", "chief_of_staff", "accountant"].includes(roleOf(u)),
  // Edit salary and incentive records.
  editPayroll: (u: U) => ["founder", "chief_of_staff", "accountant"].includes(roleOf(u)),
  // Add/edit employees, the audit log, deleting client communication logs.
  manageTeam: (u: U) => ["founder", "chief_of_staff"].includes(roleOf(u)),
  // Employees' contact details (email, phone, shareholding).
  viewContactDetails: (u: U) => ["founder", "chief_of_staff", "accountant"].includes(roleOf(u)),
  // The company overview (every team and every person's tasks) on the dashboard.
  viewOverview: (u: U) => ["founder", "chief_of_staff"].includes(roleOf(u)),
  // A team lead sees the overview, board and activity of their own team (users.team) only.
  isTeamLead: (u: U) => roleOf(u) === "team_lead",
  // The Sales dashboard (revenue and calls reported by the Sales team): founders, chief of staff, accountants,
  // and the team lead of the Sales team.
  viewSales: (u: (U & { team?: string | null }) | null | undefined) => ["founder", "chief_of_staff", "accountant"].includes(roleOf(u)) || (roleOf(u) === "team_lead" && u?.team === "Sales"),
  // The Lead Desk (the Sales calling workspace): founders, chief of staff, the Sales team lead, and anyone a manager switched it on for.
  leadDeskAccess: (u: (U & { team?: string | null; leadDeskAccess?: boolean | null }) | null | undefined) => ["founder", "chief_of_staff"].includes(roleOf(u)) || (roleOf(u) === "team_lead" && u?.team === "Sales") || u?.leadDeskAccess === true,
  // Hand Lead Desk leads to someone on the team (one or many at once): founders, chief of staff, team leads, and the
  // MIS desk and Marketing team members who have Lead Desk access.
  assignDeskLeads: (u: (U & { team?: string | null; leadDeskAccess?: boolean | null }) | null | undefined) => ["founder", "chief_of_staff", "team_lead"].includes(roleOf(u)) || (["MIS", "Marketing"].includes(u?.team ?? "") && perms.leadDeskAccess(u)),
  /** Move leads to the Bin (and bring them back). */
  deleteDeskLeads: (u: (U & { team?: string | null; leadDeskAccess?: boolean | null }) | null | undefined) => ["founder", "chief_of_staff"].includes(roleOf(u)) || (u?.team === "MIS" && perms.leadDeskAccess(u)),
  /** Empty the Bin for good. */
  purgeDeskLeads: (u: U) => roleOf(u) === "founder",
  // Team performance analytics (HR works like an employee here: no team performance, no internal panel).
  viewTeamStats: (u: U) => ["founder", "chief_of_staff"].includes(roleOf(u)),
  // Every story on the boards. Everyone else only sees the stories assigned to them.
  viewAllStories: (u: U) => ["founder", "chief_of_staff"].includes(roleOf(u)),
  // May open the approvals queue for leave / work-from-home / overtime (what they can decide is canDecideRequest below).
  approveRequests: (u: U) => ["founder", "chief_of_staff"].includes(roleOf(u)),
  // Internal documents and founder investments.
  manageInternal: (u: U) => ["founder", "chief_of_staff", "accountant"].includes(roleOf(u)),
  // Post, edit and delete announcements.
  manageAnnouncements: (u: U) => ["founder", "chief_of_staff", "hr"].includes(roleOf(u)),
  // Repeating tasks for anyone or any team. A team lead may set them up for people in their own team;
  // everyone else only for themselves.
  manageAllRepeating: (u: U) => ["founder", "chief_of_staff"].includes(roleOf(u)),
};

/** Everything a founder can switch on or off for one person on the Internal page. `needs` = useless without that one. */
export const ACCESS_ITEMS = [
  { key: "leadDeskAccess", group: "Lead Desk", label: "Open the Lead Desk", help: "See leads, call them and log what happened." },
  { key: "assignDeskLeads", group: "Lead Desk", label: "Assign and reassign leads", help: "Also gives the manager view of the desk.", needs: "leadDeskAccess" },
  { key: "deleteDeskLeads", group: "Lead Desk", label: "Delete leads to the Bin", help: "And bring them back.", needs: "leadDeskAccess" },
  { key: "purgeDeskLeads", group: "Lead Desk", label: "Empty the Bin", help: "Deletes leads for good. Cannot be undone.", needs: "deleteDeskLeads" },
  { key: "viewSales", group: "Sales and money", label: "Sales dashboard", help: "Revenue and calls reported by the Sales team." },
  { key: "viewFinance", group: "Sales and money", label: "Invoices and client revenue", help: "Revenue figures and revenue insights." },
  { key: "setRevenueTargets", group: "Sales and money", label: "Set revenue targets", help: "The monthly targets." },
  { key: "viewPayroll", group: "Sales and money", label: "See salary and incentives", help: "Everyone's pay records." },
  { key: "editPayroll", group: "Sales and money", label: "Edit salary and incentives", help: "Add and change pay records.", needs: "viewPayroll" },
  { key: "viewAllStories", group: "Work", label: "See everyone's stories", help: "Every story on the boards, not only their own." },
  { key: "viewOverview", group: "Work", label: "Company overview on the dashboard", help: "Every team's and person's tasks." },
  { key: "viewTeamStats", group: "Work", label: "Team Performance", help: "Performance figures for the team." },
  { key: "manageAllRepeating", group: "Work", label: "Repeating tasks for anyone", help: "Not only for themselves." },
  { key: "deleteClients", group: "Work", label: "Delete clients", help: "Removes the client's stories, invoices and files too." },
  { key: "approveRequests", group: "People and company", label: "Approve leave and requests", help: "Leave, work from home and overtime (not founders' or their own)." },
  { key: "manageAnnouncements", group: "People and company", label: "Post announcements", help: "Post, edit and delete." },
  { key: "viewContactDetails", group: "People and company", label: "See contact details", help: "Emails, phones and shareholding." },
  { key: "manageTeam", group: "People and company", label: "Manage team members", help: "Add, edit (including role) and remove people, and the Audit Log." },
  { key: "manageInternal", group: "People and company", label: "Internal page", help: "Documents, investments and shareholding." },
] as const;
export type AccessKey = (typeof ACCESS_ITEMS)[number]["key"];
export const ACCESS_KEYS = ACCESS_ITEMS.map((i) => i.key) as AccessKey[];

/** Each rule, with the person's own switch (if a founder set one) taking the place of the role's answer. Founders always keep everything. */
export const perms: typeof roleRules = Object.fromEntries(
  Object.entries(roleRules).map(([key, rule]) => [key, !(ACCESS_KEYS as string[]).includes(key) ? rule : (u: U) => {
    const own = roleOf(u) === "founder" ? undefined : u?.access?.[key];
    return typeof own === "boolean" ? own : (rule as (x: U) => boolean)(u);
  }]),
) as typeof roleRules;

type P = ({ id?: string | null; userType?: string | null } & Overrides) | null | undefined;
/**
 * Who may approve or reject whose request:
 *  - founder: anyone
 *  - chief of staff, and anyone given "Approve leave and requests": everyone but founders (not themselves)
 */
export function canDecideRequest(approver: P, requester: P): boolean {
  if (!approver || !requester) return false;
  const a = roleOf(approver);
  const r = roleOf(requester);
  if (a === "founder") return true;
  if (approver.id && approver.id === requester.id) return false;
  return perms.approveRequests(approver) && r !== "founder" && (r !== "chief_of_staff" || a !== "chief_of_staff");
}

type StoryOwner = { id?: string | null; firstName?: string | null; lastName?: string | null };
type OwnedStory = { assignedTo?: string | null; person?: string | null; assignedBy?: string | null };
const normName = (s: string | null | undefined) => (s || "").toLowerCase().replace(/\s+/g, " ").trim();
/** Is this story assigned to this person? `assignedTo` wins; the legacy `person` text only counts when it is empty. */
export function ownsStory(story: OwnedStory, user: StoryOwner | null | undefined): boolean {
  if (!user?.id) return false;
  if (story.assignedTo) return story.assignedTo === user.id;
  const person = normName(story.person);
  return !!person && person !== "unassigned" && person === normName(`${user.firstName || ""} ${user.lastName || ""}`);
}
type Viewer = (StoryOwner & { userType?: string | null; team?: string | null }) | null | undefined;
/** The people whose stories a team lead also sees: everyone in the lead's team. Empty for every other role. */
export function teamMatesOf<T extends StoryOwner & { team?: string | null }>(user: Viewer, allUsers: T[]): T[] {
  if (!perms.isTeamLead(user) || !user?.team) return [];
  return allUsers.filter((u) => !!u.team && u.team === user.team);
}
/**
 * May this person see (and work on) this story? Founders and the chief of staff see everything,
 * a team lead also sees the stories of the people in `teamMates` (from teamMatesOf), everyone else only their own.
 */
export function canSeeStory(user: Viewer, story: OwnedStory, teamMates: StoryOwner[] = []): boolean {
  return perms.viewAllStories(user) || ownsStory(story, user) || givenBy(story, user) || teamMates.some((m) => ownsStory(story, m));
}
/** Did this person give the story to someone else? (They keep seeing it under "Assigned by me".) */
export function givenBy(story: OwnedStory, user: StoryOwner | null | undefined): boolean {
  return !!user?.id && !!story.assignedBy && story.assignedBy === user.id && story.assignedTo !== user.id;
}
/** Was the story given to its assignee by somebody else? (Self-made and old unrecorded stories are not.) */
export function isAssignedByOther(story: OwnedStory): boolean {
  return !!story.assignedBy && !!story.assignedTo && story.assignedBy !== story.assignedTo;
}
/**
 * Delete a story: founders any story; whoever assigned it; the assignee only their own stories
 * (work somebody else gave them can only be removed by that person or a founder).
 */
export function canDeleteStory(user: (StoryOwner & { userType?: string | null }) | null | undefined, story: OwnedStory): boolean {
  if (perms.isFounder(user)) return true;
  if (givenBy(story, user)) return true;
  return ownsStory(story, user) && !isAssignedByOther(story);
}
