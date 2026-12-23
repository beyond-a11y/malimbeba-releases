export interface EnRow {
    /** Clause number, e.g. "9.1.4.3" or "6.2.3 item a)". */
    clause: string;
    title: string;
    /** The table's condition, or null when the table marks the clause unconditional. */
    when: string | null;
    /** Annex A table the row comes from. */
    table: string;
    /** The WCAG success criterion a 9.x.x.x clause takes its requirement from. */
    wcag?: string;
}
export interface EnEditionData {
    document: string;
    /** WCAG version its chapter 9 clauses take their text from. */
    wcagVersion: string;
    url: string;
    tables: Array<{
        id: string;
        title: string;
    }>;
    rows: EnRow[];
}
export declare const EN_DATA: Record<"4.1.1" | "3.2.1", EnEditionData>;
