/**
 * Reads one VPAT file in a thread of its own, so that `parseVendorAcr` can stop a file that takes
 * too long or too much memory without holding up the server. Nothing here writes to stdout.
 */
import { parentPort, workerData } from "node:worker_threads";
import { readVendorAcrHere } from "./vendorAcr.js";
function messageOf(error) {
    // A file nested deeper than the stack allows: an HTML page of unclosed tags, for one.
    if (error instanceof RangeError)
        return "The VPAT file could not be read: part of it is too large or nested too deeply.";
    return error instanceof Error ? error.message : "The VPAT file could not be read.";
}
async function answer(source) {
    try {
        const data = source.data ? Buffer.from(source.data.buffer, source.data.byteOffset, source.data.byteLength) : undefined;
        return { ok: true, parsed: await readVendorAcrHere({ path: source.path, data, name: source.name, format: source.format }) };
    }
    catch (error) {
        return { ok: false, message: messageOf(error) };
    }
}
parentPort?.postMessage(await answer(workerData));
