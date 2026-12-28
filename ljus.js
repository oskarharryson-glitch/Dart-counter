// Räknar ut var lampan sitter, i en egen tråd (en "worker"). Det tar några sekunder,
// och utan egen tråd skulle hela sidan stå still under tiden.

import { larLjus } from "./detektering.js";

onmessage = ({ data }) => {
    postMessage(larLjus(data.minnen, data.H, data.bredd, data.hojd, data.start));
};
