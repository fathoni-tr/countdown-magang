import { ALIAS_ERRORS, SEED_DUPES } from "../../lib/krillion";
const ids = ["bagian-tubuh","minuman","tanaman-bunga","benda-sekolah","pahlawan","hewan-terbang","bumbu-dapur"];
console.log("ALIAS_ERRORS", ALIAS_ERRORS.filter(e=>ids.some(i=>e.startsWith(i+":"))));
console.log("SEED_DUPES", SEED_DUPES.filter(e=>ids.some(i=>e.startsWith(i+":"))), SEED_DUPES.length, ALIAS_ERRORS.length);
