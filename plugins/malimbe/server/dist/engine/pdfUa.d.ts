export interface PdfUaProblem {
    /** veraPDF's PDF/UA-1 rule, e.g. "7.1-8". */
    rule: string;
    detail: string;
}
export interface LinkName {
    /** The link's href as the page resolved it (absolute), or "#id" for a link within the document. */
    href: string;
    name: string;
}
/** Counts of each structure type, as written (before the RoleMap). */
export declare function structureCounts(bytes: Uint8Array): Promise<Record<string, number>>;
interface Op {
    op: string;
    /** Offset of the operation's first operand (or of the operator when it has none). */
    start: number;
    /** Offset just after the operator. */
    end: number;
    operands: string[];
}
/** Split a content stream into operations, keeping byte offsets so the stream can be edited without re-writing it. */
export declare function contentOps(src: string): Op[];
/** The [start, end) spans of painting done outside any marked-content sequence (PDF/UA-1 7.1-3). */
export declare function untaggedPaint(src: string): [number, number][];
/** The PDF/UA-1 rules Chrome's tagged PDF failed, checked from the file's own objects. Empty when none is broken. */
export declare function pdfUaProblems(bytes: Uint8Array): Promise<PdfUaProblem[]>;
export interface FinishOptions {
    /** Link text from the page that was printed, so each link annotation can carry it as Contents. */
    links?: LinkName[];
    /** Used when the PDF has no /Title or /Lang of its own. */
    title?: string;
    lang?: string;
}
/** Make Chrome's tagged PDF meet the PDF/UA-1 rules it fails. Running it again on its own output changes nothing that matters. */
export declare function finishTaggedPdf(bytes: Uint8Array, opts?: FinishOptions): Promise<Uint8Array>;
export {};
