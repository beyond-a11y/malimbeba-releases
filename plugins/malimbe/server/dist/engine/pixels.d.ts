/**
 * Screenshot helpers for the rendered checks. Elements are found by
 * reference in window.__a11yMarks (see inpage.ts MARKS_FN), so marks inside
 * shadow roots work; the pixel maths runs in the page on a canvas, so no
 * image library is needed on the Node side.
 */
export interface Clip {
    x: number;
    y: number;
    width: number;
    height: number;
}
/** Data URL of a PNG screenshot of one area of the page. */
export type Shot = string;
export interface MarkedClip {
    clip: Clip;
    text: Array<{
        x: number;
        y: number;
        w: number;
        h: number;
    }>;
}
export declare function clipForMark(page: any, kind: string, index: number, margin: number, opts?: {
    marginY?: number;
    blur?: boolean;
}): Promise<MarkedClip | null>;
export declare function shot(page: any, clip: Clip): Promise<Shot>;
export interface PixelChange {
    changed: number;
    strong: number;
}
export declare function compareShots(page: any, a: Shot, b: Shot, mask?: MarkedClip["text"]): Promise<PixelChange>;
export interface GraphicContrast {
    strong: number;
    best: number;
}
export declare function graphicContrast(page: any, s: Shot): Promise<GraphicContrast>;
