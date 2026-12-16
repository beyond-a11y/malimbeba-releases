export type RenewalOutcome = "not-needed" | "renewed" | "unpaid" | "ended" | "unreachable";
interface RenewalOptions {
    now?: number;
    directory?: string;
    licenseCode?: string;
    publicKey?: string;
    /** Ask even when the paid period is not over (`malimbeba-license renew`). */
    force?: boolean;
    fetcher?: typeof fetch;
}
export declare function renewSubscription(options?: RenewalOptions): Promise<RenewalOutcome>;
export {};
