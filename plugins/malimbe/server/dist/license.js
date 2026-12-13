#!/usr/bin/env node
import { activateLicenseCode, getEntitlement } from "./trial.js";
import { unlockSkills } from "./skills.js";
const [command, code] = process.argv.slice(2);
if (command === "activate" && code) {
    const result = activateLicenseCode(code);
    console.log(result.message);
    process.exitCode = result.valid ? 0 : 1;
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
    console.error("Usage: malimbeba-license activate <validation-code> | status");
    process.exitCode = 2;
}
