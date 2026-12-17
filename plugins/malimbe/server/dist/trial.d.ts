/** The one place to get a trial code or a plan; every licence message links here. */
export declare const PRODUCT_PAGE = "https://www.beyond-a11y.com/product-page/malimbe-by-beyond-a11y";
export declare const ACTIVATE_COMMAND = "malimbeba-license activate <validation-code>";
export interface LicensePayload {
    product: string;
    licenseId: string;
    issuedAt: number;
    expiresAt?: number;
    subscription?: string;
    plan?: string;
    seats?: number;
    seat?: number;
    computer?: string;
    skillsKey?: string;
}
export interface Entitlement {
    allowed: boolean;
    licensed: boolean;
    remainingDays: number;
    message: string;
    license?: LicensePayload;
    /** A subscription code the license service has not yet tied to this computer. */
    unconfirmed?: boolean;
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
    computer?: string;
}): string | undefined;
export declare const IN_USE_MESSAGE = "this code is already in use on two computers, which is the most one code allows. To use it here, run malimbeba-license release on one of them. If you no longer have them, write to info@beyond-a11y.com. Codes for more computers: https://www.beyond-a11y.com/product-page/malimbe-by-beyond-a11y";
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
    /** This computer's fingerprint; worked out when absent. */
    computer?: string;
}): Entitlement;
/**
 * What a tool, resource or UI route answers when the entitlement does not allow use: the licence
 * message, where to get a code, and how to activate it (enterprise plan decision 3).
 */
export declare function licenceRequiredMessage(entitlement: Entitlement, where?: "mcp" | "ui"): string;
export declare function activateLicenseCode(code: string, options?: {
    directory?: string;
    publicKey?: string;
    now?: number;
}): {
    valid: boolean;
    message: string;
};
