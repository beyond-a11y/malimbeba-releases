import { z } from "zod";
/** The standards arguments every audit tool takes, so each one names them the same way. */
export const standardsArgs = {
    wcag: z
        .boolean()
        .default(true)
        .describe("Report against WCAG 2.2 A and AA (default true). Set false, with en_301_549, to report only what has a clause in EN 301 549."),
    en_301_549: z
        .enum(["off", "4.1.1", "3.2.1"])
        .default("off")
        .describe("Also report against ETSI EN 301 549: '4.1.1' (2026-09, web clauses from WCAG 2.2) or '3.2.1' (2021-03, web clauses from WCAG 2.1). Each finding then names its clause, and the report lists the clauses Malimbe has no check for, for a person to assess. With wcag false, findings whose criteria have no clause in that edition are left out and counted. Default 'off'."),
};
