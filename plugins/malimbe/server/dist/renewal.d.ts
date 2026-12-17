import { type Entitlement } from "./trial.js";
export type RenewalOutcome = "not-needed" | "renewed" | "unpaid" | "ended" | "unreachable" | "turned-off" | "in-use";
interface RenewalOptions {
    now?: number;
    directory?: string;
    licenseCode?: string;
    publicKey?: string;
    /** This computer's fingerprint; worked out when absent. */
    computer?: string;
    /** Ask even when the paid period is not over (`malimbeba-license renew`). */
    force?: boolean;
    fetcher?: typeof fetch;
}
export declare function renewSubscription(options?: RenewalOptions): Promise<RenewalOutcome>;
/** Frees this computer's seat and removes its license, so the code can be activated on another one. */
export declare function releaseComputer(options?: RenewalOptions): Promise<"released" | "not-needed" | "in-use" | "unreachable">;
/** The code for a computer that cannot connect, fetched from one that can. */
export declare function codeForComputer(code: string, computer: string, fetcher?: typeof fetch): Promise<{
    status: string;
    code?: string;
}>;
/**
 * The entitlement to start with, after the online check where one is due: what the MCP server and
 * malimbeba-ui both use. A code that still covers this computer starts at once and is checked in the
 * background. Otherwise the check runs first, so a paid plan whose stored code has ended is renewed
 * instead of refused, and a code already in use on two other computers is refused with that reason.
 */
export declare function checkEntitlement(options?: RenewalOptions): Promise<Entitlement>;
export {};
