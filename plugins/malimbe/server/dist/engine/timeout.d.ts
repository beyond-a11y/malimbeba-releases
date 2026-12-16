/** Reject if a promise doesn't settle in time, so no browser step hangs unbounded. */
export declare function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T>;
