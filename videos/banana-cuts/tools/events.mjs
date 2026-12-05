// Export the sound cue list from the shared plan: node tools/events.mjs short > assets/audio/events-short.json
import { buildEvents } from "../assets/plan.js";
console.log(JSON.stringify(buildEvents(process.argv[2] || "short"), null, 1));
