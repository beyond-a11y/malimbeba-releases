#!/usr/bin/env node
import { computerFingerprint } from "./computer.js";
import { codeForComputer, releaseComputer, renewSubscription } from "./renewal.js";
import { activateLicenseCode, getEntitlement, IN_USE_MESSAGE, verifyLicenseCode } from "./trial.js";
import { unlockSkills } from "./skills.js";
const USAGE = `Usage:
  malimbeba-license activate <code>              use a code on this computer
  malimbeba-license status                       show what this computer has
  malimbeba-license renew                        check the subscription now
  malimbeba-license release                      stop using the code here, to use it on another computer
  malimbeba-license computer <code>              this computer's id, when it cannot connect
  malimbeba-license offline-code <code> <id>     on a connected computer: the code for that id`;
const RENEWAL_MESSAGES = {
    "not-needed": "This code is not a subscription, so there is nothing to renew.",
    renewed: "Subscription confirmed for this computer.",
    unpaid: "The last payment for this plan has not gone through. Your current code keeps working until its end date.",
    ended: "This subscription has ended. Your current code keeps working until its end date.",
    "turned-off": "The online check is turned off on this computer (MALIMBEBA_NO_RENEWAL=1). Run malimbeba-license computer <code> to get a code that needs no connection.",
    unreachable: "The subscription could not be checked online. Your current code keeps working until its end date. If a company proxy or firewall is in the way, allow HTTPS to malimbeba-licensing-webhook.vercel.app (port 443); Malimbe uses HTTPS_PROXY and NO_PROXY.",
    "in-use": `Not possible: ${IN_USE_MESSAGE}`,
};
const RELEASE_MESSAGES = {
    released: "Released. This computer no longer has a license, and the code can be activated on another one.",
    "not-needed": "There is no subscription code on this computer to release.",
    "in-use": `Not released: ${IN_USE_MESSAGE}`,
    unreachable: "Not released: Beyond-A11y could not be reached. This computer still has its license. Try again when connected.",
};
async function activate(code) {
    const license = verifyLicenseCode(code).license;
    // Asked before saving, so a code in use elsewhere never replaces one that works here.
    if (license?.subscription && !license.computer && (await renewSubscription({ licenseCode: code, force: true })) === "in-use") {
        console.log(RENEWAL_MESSAGES["in-use"]);
        return false;
    }
    const result = activateLicenseCode(code);
    console.log(result.message);
    if (!result.valid || !license?.subscription)
        return result.valid;
    const entitlement = getEntitlement();
    console.log(entitlement.unconfirmed ? "It could not be confirmed online yet. It works for 7 days; Malimbe tries again each time it starts." : entitlement.message);
    return entitlement.allowed;
}
function showStatus() {
    const entitlement = getEntitlement();
    console.log(entitlement.message);
    // The Skills are encrypted; say whether this code opens them, so support can tell at a glance.
    const skills = unlockSkills(entitlement.license?.skillsKey, { hasCode: Boolean(entitlement.license) });
    console.log(skills.locked ? `Skills: locked. ${skills.locked}` : "Skills: unlocked by this validation code.");
    return entitlement.allowed;
}
function showComputer(code) {
    const { license, reason } = verifyLicenseCode(code);
    if (!license) {
        console.log(reason);
        return false;
    }
    console.log(`This computer's id for that code:\n\n  ${computerFingerprint(license.licenseId)}\n\nOn a computer that can connect, run:\n\n  malimbeba-license offline-code <code> <id>\n\nThen activate the code it prints here.`);
    return true;
}
async function showOfflineCode(code, id) {
    const answer = await codeForComputer(code, id);
    console.log(answer.code ?? RENEWAL_MESSAGES[answer.status] ?? RENEWAL_MESSAGES.unreachable);
    return answer.code !== undefined;
}
async function main([command, code, id]) {
    if (command === "activate" && code)
        return (await activate(code)) ? 0 : 1;
    if (command === "status")
        return showStatus() ? 0 : 1;
    if (command === "computer" && code)
        return showComputer(code) ? 0 : 1;
    if (command === "offline-code" && code && id)
        return (await showOfflineCode(code, id)) ? 0 : 1;
    if (command === "renew") {
        const outcome = await renewSubscription({ force: true });
        console.log(RENEWAL_MESSAGES[outcome]);
        console.log(getEntitlement().message);
        return outcome === "renewed" || outcome === "not-needed" ? 0 : 1;
    }
    if (command === "release") {
        const outcome = await releaseComputer();
        console.log(RELEASE_MESSAGES[outcome]);
        if (outcome === "released" && process.env["MALIMBEBA_LICENSE_KEY"])
            console.log("Also remove MALIMBEBA_LICENSE_KEY here, or Malimbe will claim the code again at its next start.");
        return outcome === "released" ? 0 : 1;
    }
    console.error(USAGE);
    return 2;
}
process.exitCode = await main(process.argv.slice(2));
