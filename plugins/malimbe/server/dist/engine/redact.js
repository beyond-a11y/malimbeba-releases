/** Finds redacted names as a reader would: through HTML entities, percent-escapes, case and line breaks. */
import he from "he"; // CommonJS: default import only
const decodePercent = (text) => text.replace(/(?:%[0-9a-f]{2})+/gi, (run) => {
    try {
        return decodeURIComponent(run);
    }
    catch {
        return run;
    }
});
const readable = (text) => decodePercent(he.decode(text)).replace(/\s+/g, " ").toLowerCase();
/** The first redacted term found, and the label of the place it was found in. */
export function findRedacted(terms, places) {
    const texts = places.map(([where, text]) => [where, readable(text)]);
    for (const term of terms ?? []) {
        const wanted = readable(term).trim();
        if (!wanted)
            continue;
        // Web addresses also write a space as "+".
        const hit = texts.find(([, text]) => text.includes(wanted) || text.replace(/\+/g, " ").includes(wanted));
        if (hit)
            return { term: term.trim(), where: hit[0] };
    }
    return undefined;
}
