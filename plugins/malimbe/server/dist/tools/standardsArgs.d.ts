import { z } from "zod";
/** The standards arguments every audit tool takes, so each one names them the same way. */
export declare const standardsArgs: {
    wcag: z.ZodDefault<z.ZodBoolean>;
    en_301_549: z.ZodDefault<z.ZodEnum<{
        "3.2.1": "3.2.1";
        "4.1.1": "4.1.1";
        off: "off";
    }>>;
};
