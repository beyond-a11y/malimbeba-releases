type Env = Record<string, string | undefined>;
/** A proxy address safe to show: any user name and password removed. */
export declare function withoutCredentials(address: string): string;
/**
 * A plain message for a failed request: what failed and which setting fixes it.
 * Never just "fetch failed".
 */
export declare function explainNetworkError(error: unknown, url: string, env?: Env): string;
export {};
