#!/usr/bin/env node
import { renewSubscription } from "./renewal.js";
import { activateLicenseCode, getEntitlement } from "./trial.js";
import { unlockSkills } from "./skills.js";
const RENEWAL_MESSAGES = {
    "not-needed": "This code is not a subscription, so there is nothing to renew.",
    renewed: "Subscription confirmed.",
    unpaid: "The last payment for this plan has not gone through. Your current code keeps working until its end date.",
    ended: "This subscription has ended. Your current code keeps working until its end date.",
    unreachable: "The subscription could not be checked online. Your current code keeps working until its end date.",
};
const [command, code] = process.argv.slice(2);
if (command === "activate" && code) {
    const result = activateLicenseCode(code);
    console.log(result.message);
    process.exitCode = result.valid ? 0 : 1;
}
else if (command === "renew") {
    const outcome = await renewSubscription({ force: true });
    console.log(RENEWAL_MESSAGES[outcome]);
    console.log(getEntitlement().message);
    process.exitCode = outcome === "renewed" || outcome === "not-needed" ? 0 : 1;
}
else if (command === "status") {
    const entitlement = getEntitlement();
    console.log(entitlement.message);
    // The Skills are encrypted; say whether this code opens them, so support can tell at a glance.
    const skills = unlockSkills(entitlement.license?.skillsKey, { hasCode: Boolean(entitlement.license) });
    console.log(skills.locked ? `Skills: locked. ${skills.locked}` : "Skills: unlocked by this validation code.");
    process.exitCode = entitlement.allowed ? 0 : 1;
}
else {
    console.error("Usage: malimbeba-license activate <validation-code> | status | renew");
    process.exitCode = 2;
}
