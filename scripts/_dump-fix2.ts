import { PROMPT_BY_ID } from "../lib/krillion";
for (const id of ["olahraga","sayuran","negara","hewan-laut","benda-dapur","pakaian","transportasi"]) console.log(id, Object.keys(PROMPT_BY_ID[id].seeds).length+": "+Object.keys(PROMPT_BY_ID[id].seeds).join("|"));
