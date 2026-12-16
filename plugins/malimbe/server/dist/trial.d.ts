export interface LicensePayload {
    product: string;
    licenseId: string;
    issuedAt: number;
    expiresAt?: number;
    subscription?: string;
    plan?: string;
    seats?: number;
    skillsKey?: string;
}
export interface Entitlement {
    allowed: boolean;
    licensed: boolean;
    remainingDays: number;
    message: string;
    license?: LicensePayload;
}
export declare function configDir(): string;
/** Keep a renewed subscription code beside the one the user activated, which is never rewritten. */
export declare function saveRenewedCode(directory: string, code: string): void;
/** The code in force: given, from the environment, or activated; with its latest renewal. */
export declare function currentLicenseCode(options?: {
    now?: number;
    licenseCode?: string;
    directory?: string;
    publicKey?: string;
}): string | undefined;
export declare function verifyLicenseCode(code: string, options?: {
    now?: number;
    publicKey?: string;
}): {
    valid: boolean;
    reason?: string;
    license?: LicensePayload;
};
export declare function getEntitlement(options?: {
    now?: number;
    licenseCode?: string;
    publicKey?: string;
    directory?: string;
}): Entitlement;
export declare function activateLicenseCode(code: string, options?: {
    directory?: string;
    publicKey?: string;
    now?: number;
}): {
    valid: boolean;
    message: string;
};
