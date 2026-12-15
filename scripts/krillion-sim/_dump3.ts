import { PROMPT_BY_ID } from "../../lib/krillion";
for (const id of ["bagian-tubuh","minuman","tanaman-bunga","benda-sekolah","pahlawan","hewan-terbang","bumbu-dapur"]) {
  console.log("## "+id+" "+Object.keys(PROMPT_BY_ID[id].seeds).length);
  console.log(Object.keys(PROMPT_BY_ID[id].seeds).join("|"));
}
