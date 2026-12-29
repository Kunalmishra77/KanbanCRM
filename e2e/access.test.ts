// The access rules: npx tsx e2e/access.test.ts
import assert from "node:assert/strict";
import { perms, canDecideRequest, ACCESS_KEYS } from "../shared/roles.js";

const founder = { id: "f", userType: "founder", access: { leadDeskAccess: false } };
const seller = { id: "s", userType: "employee", team: "Sales", leadDeskAccess: false };
for (const k of ACCESS_KEYS) assert.equal((perms as any)[k](founder), true, `founder keeps ${k}`);
assert.equal(perms.leadDeskAccess(seller), false);
assert.equal(perms.leadDeskAccess({ ...seller, access: { leadDeskAccess: true } }), true, "a switch grants");
assert.equal(perms.leadDeskAccess({ ...seller, leadDeskAccess: true, access: { leadDeskAccess: false } }), false, "a switch takes away");
assert.equal(perms.viewAllStories({ userType: "chief_of_staff", access: { viewAllStories: false } }), false);
assert.equal(perms.assignDeskLeads({ ...seller, team: "Marketing", access: { leadDeskAccess: true } }), true, "Marketing with a switched-on desk can assign");
assert.equal(perms.assignDeskLeads({ ...seller, access: { assignDeskLeads: true } }), true);
assert.equal(perms.isFounder({ userType: "employee", access: { isFounder: true } } as any), false, "being a founder cannot be switched on");
const hr = { id: "h", userType: "hr" };
assert.equal(canDecideRequest({ ...seller, access: { approveRequests: true } }, hr), true);
assert.equal(canDecideRequest({ ...seller, access: { approveRequests: true } }, seller), false, "never their own");
assert.equal(canDecideRequest({ ...seller, access: { approveRequests: true } }, { id: "f", userType: "founder" }), false);
assert.equal(canDecideRequest({ id: "c", userType: "chief_of_staff" }, { id: "c2", userType: "chief_of_staff" }), false);
assert.equal(canDecideRequest({ id: "c", userType: "chief_of_staff" }, hr), true);
assert.equal(canDecideRequest({ id: "c", userType: "chief_of_staff", access: { approveRequests: false } }, hr), false);
console.log("access rules: all checks passed");
