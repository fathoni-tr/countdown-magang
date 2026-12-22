// Krillion: sebutkan jawaban langka, makin sedikit pemain yang menjawab sama, makin besar poinnya.
// Berkas ini murni data + logika (aman dipakai klien dan server). Penyimpanan: lib/krillion-store.ts.

import { EXTRA as EXTRA_1 } from "./krillion-data/part1";
import { EXTRA as EXTRA_2 } from "./krillion-data/part2";
import { EXTRA as EXTRA_3 } from "./krillion-data/part3";
import { EXTRA as FIX_1 } from "./krillion-data/fix-1";
import { EXTRA as FIX_2 } from "./krillion-data/fix-2";
import { EXTRA as FIX_3 } from "./krillion-data/fix-3";
import { EXTRA as FIX_4 } from "./krillion-data/fix-4";
import { NEW as NEW_1 } from "./krillion-data/new-1";
import { NEW as NEW_2 } from "./krillion-data/new-2";
import { NEW as NEW_3 } from "./krillion-data/new-3";
import { NEW as NEW_4 } from "./krillion-data/new-4";
import { NEW as NEW_5 } from "./krillion-data/new-5";
import { NEW as NEW_6 } from "./krillion-data/new-6";
import { NEW as NEW_7 } from "./krillion-data/new-7";
import { NEW as NEW_8 } from "./krillion-data/new-8";

/** Batas lama jumlah jawaban per prompt (dipertahankan untuk kompatibilitas). */
export const MAX_ANSWERS = 10;
export const MAX_POINTS = 100;
/** Satu ronde = sekian prompt acak berbeda, satu jawaban per prompt. */
export const ROUND_PROMPTS = 7;
/** Skor ronde tertinggi yang mungkin (7 x 100 = 700). */
export const MAX_ROUND_SCORE = ROUND_PROMPTS * MAX_POINTS;

/* ---------------------------------------------------------------- penyelaman */

/** Meter per poin: 5 poin -> 50 m, 100 poin -> 1000 m (tambahan kedalaman per jawaban). */
export const METERS_PER_POINT = 10;
export const MAX_DEPTH = MAX_POINTS * METERS_PER_POINT;
/** Kedalaman terdalam satu ronde: tiap jawaban menambah kedalaman, tidak kembali ke permukaan. */
export const MAX_DIVE = ROUND_PROMPTS * MAX_DEPTH;

/** Kedalaman (m) untuk sejumlah poin. Monoton naik, dijepit 0..MAX_DEPTH. */
export const depthOf = (pts: number): number =>
  Math.round(Math.min(MAX_POINTS, Math.max(0, Number.isFinite(pts) ? pts : 0)) * METERS_PER_POINT);

/** Tekanan air dalam kelipatan tekanan permukaan (1 atm tiap 10 m). */
export const pressureAt = (m: number): number => Math.round(Math.max(0, m) / 10 + 1);

export type Tier = { name: string; from: number; color: string };

/** Tingkat kelangkaan satu jawaban menurut tambahan kedalamannya (m), urut naik. */
export const TIERS: Tier[] = [
  { name: "PERMUKAAN", from: 0, color: "#7dd3fc" },
  { name: "PERENANG", from: 100, color: "#34d399" },
  { name: "PENYELAM", from: 250, color: "#facc15" },
  { name: "PEMBURU DALAM", from: 500, color: "#fb923c" },
  { name: "LEGENDA PALUNG", from: 750, color: "#f43f5e" },
];

export function tierOf(depth: number): Tier {
  let t = TIERS[0];
  for (const x of TIERS) if (depth >= x.from) t = x;
  return t;
}

/** Zona laut sungguhan menurut kedalaman total ronde (m), digambar sebagai garis di laut. */
export const ZONES: Tier[] = [
  { name: "ZONA SENJA", from: 200, color: "#38bdf8" },
  { name: "ZONA TENGAH MALAM", from: 1000, color: "#818cf8" },
  { name: "ZONA ABISAL", from: 4000, color: "#c084fc" },
  { name: "ZONA HADAL", from: 6000, color: "#f43f5e" },
];

/** Catatan kecil yang muncul di laut pada kedalaman total tertentu (m), urut naik. */
export const DEPTH_FACTS: { m: number; text: string }[] = [
  { m: 10, text: "Tekanan sudah 2× permukaan" },
  { m: 40, text: "Batas penyelam rekreasi" },
  { m: 100, text: "Cahaya matahari mulai redup" },
  { m: 200, text: "Zona senja — tumbuhan tak bisa berfotosintesis" },
  { m: 332, text: "Rekor selam scuba manusia" },
  { m: 500, text: "Penguin kaisar menyelam sedalam ini" },
  { m: 600, text: "Kapal selam militer jarang turun lebih dalam" },
  { m: 800, text: "Ikan lentera memancarkan cahayanya sendiri" },
  { m: 1000, text: "Zona tengah malam — tanpa cahaya matahari" },
  { m: 1500, text: "Cumi-cumi vampir hidup di kegelapan ini" },
  { m: 2250, text: "Paus sperma menyelam memburu cumi raksasa" },
  { m: 2992, text: "Rekor selam paus paruh Cuvier" },
  { m: 3800, text: "Bangkai kapal Titanic beristirahat di sini" },
  { m: 4000, text: "Zona abisal — air nyaris membeku" },
  { m: 5000, text: "Ikan tripod berdiri di atas lumpur dasar laut" },
  { m: 6000, text: "Zona hadal — palung terdalam di Bumi" },
  { m: 7000, text: "Palung Jawa, titik terdalam Samudra Hindia" },
];

/** Pilih n prompt acak berbeda (Fisher-Yates parsial). */
export function pickRound(rand: () => number = Math.random, n = ROUND_PROMPTS): Prompt[] {
  const a = PROMPTS.slice();
  const k = Math.min(n, a.length);
  for (let i = 0; i < k; i++) {
    const j = i + Math.floor(rand() * (a.length - i));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a.slice(0, k);
}

/** Bentuk baku jawaban: huruf kecil, hanya huruf + spasi tunggal, maks 30 karakter. */
export function normalize(answer: string): string {
  return answer
    .normalize("NFKC")
    .toLowerCase()
    // Penulisan ulang ala chat: "kupu2" -> "kupu kupu".
    .replace(/(\p{L}+)2(?!\p{L}|\d)/gu, "$1 $1")
    .replace(/[^\p{L} ]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 30)
    .trim();
}

/** Jawaban sah: 2-30 karakter, huruf/spasi. */
export const validKey = (k: string) => /^[\p{L}]+( [\p{L}]+)*$/u.test(k) && k.length >= 2 && k.length <= 30;

/**
 * Poin berbasis porsi (share = count/total) pada skala logaritmik:
 * share >= 5% -> 5 poin, share <= 0,02% (sekitar 1 dari 5000) -> 100 poin, di antaranya naik
 * menurut log. Skala lama (0,625 / share) memberi 100 poin ke semua jawaban di bawah ~0,6%,
 * jadi begitu daftar jawaban panjang, puluhan jawaban biasa langsung dapat nilai maksimal.
 * Monoton: share lebih kecil tidak pernah memberi poin lebih sedikit.
 */
const COMMON_SHARE = 0.05;
const RARE_SHARE = 0.0002;
export function points(count: number, total: number): number {
  if (!(count > 0) || !(total > 0)) return MAX_POINTS;
  const share = Math.min(1, count / total);
  if (share >= COMMON_SHARE) return 5;
  const t = Math.log(COMMON_SHARE / share) / Math.log(COMMON_SHARE / RARE_SHARE);
  return Math.min(MAX_POINTS, Math.max(5, Math.round(5 + 95 * t)));
}

/** Label kelangkaan untuk UI. */
export const rarity = (pts: number): "Langka" | "Umum" => (pts >= 20 ? "Langka" : "Umum");

export type Prompt = { id: string; text: string; seeds: Record<string, number> };

// "jawaban:jumlah|jawaban:jumlah" -> Record. Dibuat ringkas supaya data mudah ditulis tangan.
/** Jawaban ganda hasil normalisasi saat parse (harus kosong; dicek tests/test-krillion.ts). */
export const SEED_DUPES: string[] = [];
const parse = (s: string): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const part of s.split("|")) {
    const [k, n] = part.split(":");
    const key = normalize(k);
    if (key in out) SEED_DUPES.push(key);
    out[key] = Number(n);
  }
  return out;
};

const P = (id: string, text: string, seeds: string): Prompt => ({ id, text, seeds: parse(seeds) });

export const PROMPTS: Prompt[] = [
  P("hewan-kaki-empat", "Sebutkan nama hewan berkaki empat",
    "kucing:400|anjing:380|sapi:300|kambing:260|kuda:250|harimau:210|singa:200|gajah:190|kerbau:150|domba:140|babi:120|jerapah:110|zebra:100|kelinci:95|rusa:80|beruang:75|badak:60|macan tutul:40|serigala:38|monyet:35|buaya:30|kadal:26|tupai:22|landak:14|musang:9|tapir:7|badak jawa:5|trenggiling:3|kancil:12|luwak:6"),
  P("buah", "Sebutkan nama buah",
    "apel:420|pisang:400|jeruk:380|mangga:360|anggur:300|semangka:280|melon:240|nanas:220|pepaya:200|durian:190|jambu:170|rambutan:160|salak:130|manggis:120|stroberi:110|alpukat:105|lemon:80|kelengkeng:70|nangka:65|sirsak:55|markisa:40|delima:35|kiwi:34|pir:30|belimbing:28|duku:20|sawo:14|kedondong:11|jeruk bali:8|lontar:3"),
  P("warna", "Sebutkan nama warna",
    "merah:450|biru:430|hijau:420|kuning:400|hitam:350|putih:340|ungu:300|oranye:280|jingga:150|abu abu:230|cokelat:240|merah muda:200|pink:180|emas:90|perak:80|krem:60|tosca:50|biru tua:40|hijau muda:38|nila:25|magenta:20|cyan:18|maroon:16|turkis:14|lavender:12|perunggu:9|salem:6|nila biru:3|marun:5"),
  P("kota-indonesia", "Sebutkan nama kota di Indonesia",
    "jakarta:420|bandung:380|surabaya:370|medan:330|semarang:300|yogyakarta:290|malang:260|makassar:240|palembang:230|denpasar:200|bogor:190|bekasi:170|depok:160|tangerang:150|balikpapan:110|manado:100|padang:95|pontianak:85|pekanbaru:75|batam:70|solo:65|jayapura:50|ambon:45|kupang:40|mataram:35|samarinda:30|banjarmasin:28|cirebon:24|sukabumi:14|salatiga:8|tarakan:5|sabang:3"),
  P("makanan-indonesia", "Sebutkan makanan khas Indonesia",
    "nasi goreng:420|rendang:400|sate:380|bakso:350|soto:300|gado gado:270|mie goreng:250|pecel:200|rawon:160|gudeg:150|ayam goreng:140|nasi uduk:120|tempe:110|tahu:105|bakwan:90|pempek:85|siomay:80|batagor:70|coto makassar:50|rujak:48|lontong:45|opor ayam:42|sambal:40|ketoprak:30|papeda:20|empal gentong:12|tengkleng:8|asinan:7|serabi:5|karedok:3"),
  P("profesi", "Sebutkan nama pekerjaan atau profesi",
    "dokter:430|guru:420|polisi:380|petani:340|pilot:300|tentara:290|perawat:260|insinyur:240|pengacara:210|nelayan:200|koki:180|sopir:170|pedagang:160|arsitek:150|programmer:140|penyanyi:130|pelukis:110|penulis:100|hakim:95|jaksa:80|montir:70|tukang kayu:55|apoteker:50|astronot:45|fotografer:40|dalang:20|penerjemah:18|pemadam kebakaran:17|geolog:8|kurator:4"),
  P("alat-musik", "Sebutkan nama alat musik",
    "gitar:450|piano:430|drum:380|biola:340|seruling:300|angklung:280|bass:210|saksofon:150|terompet:140|harmonika:120|kecapi:100|gamelan:95|ukulele:90|kendang:85|keyboard:80|cello:60|harpa:55|akordeon:45|sasando:40|rebana:38|kolintang:30|sitar:20|tifa:14|tarawangsa:3|oboe:6|klarinet:18|trombon:10|suling:25|marakas:12|gong:35"),
  P("olahraga", "Sebutkan nama cabang olahraga",
    "sepak bola:450|basket:400|voli:380|bulu tangkis:370|renang:330|tenis:300|lari:260|bola voli:120|golf:150|tinju:140|karate:120|silat:100|senam:90|catur:60|panahan:70|angkat besi:65|bersepeda:80|balap:50|futsal:130|tenis meja:140|judo:50|anggar:20|polo air:14|rugbi:30|baseball:35|hoki:28|selancar:24|panjat tebing:22|sepak takraw:18|dayung:16|biliar:12|skeet:3"),
  P("sayuran", "Sebutkan nama sayuran",
    "wortel:420|bayam:410|kangkung:380|brokoli:340|tomat:330|kentang:300|kol:260|sawi:250|timun:240|terong:230|buncis:200|kacang panjang:190|jagung:180|labu:140|bawang:130|cabai:125|seledri:90|kembang kol:85|paprika:70|jamur:60|labu siam:55|tauge:50|lobak:40|selada:38|pare:36|asparagus:20|bit:15|rebung:12|genjer:5|oyong:3"),
  P("negara", "Sebutkan nama negara",
    "indonesia:300|jepang:380|amerika:360|malaysia:340|singapura:320|thailand:300|korea selatan:290|china:280|india:260|inggris:250|prancis:240|jerman:230|australia:220|brasil:200|italia:190|spanyol:180|mesir:160|arab saudi:150|rusia:140|kanada:120|filipina:110|vietnam:100|turki:90|meksiko:80|argentina:70|belanda:60|swiss:50|kolombia:20|bhutan:8|nauru:3"),
  P("hewan-laut", "Sebutkan hewan yang hidup di laut",
    "ikan:420|hiu:400|paus:380|lumba lumba:370|gurita:330|cumi cumi:300|kepiting:280|udang:270|penyu:250|ubur ubur:230|bintang laut:210|kuda laut:180|pari:160|singa laut:130|anjing laut:120|lobster:110|tiram:90|kerang:85|teripang:60|ikan todak:40|duyung:30|walrus:25|dugong:24|bulu babi:22|moray:10|narwhal:8|nautilus:5|krill:3|paus orca:45|ikan badut:100"),
  P("benda-dapur", "Sebutkan benda yang ada di dapur",
    "kompor:420|panci:400|wajan:380|piring:350|sendok:340|garpu:320|pisau:300|gelas:290|kulkas:280|talenan:200|sutil:150|rice cooker:140|blender:130|oven:120|spatula:100|saringan:90|parutan:80|mangkuk:75|cobek:70|ulekan:60|teko:55|dandang:40|kukusan:36|termos:30|microwave:28|panggangan:20|pemotong pizza:8|pengocok telur:12|lumpang:5|sendok sayur:60"),
  P("pakaian", "Sebutkan nama pakaian atau busana",
    "baju:300|kaos:420|celana:400|kemeja:380|jaket:350|rok:330|gaun:300|sweater:260|topi:220|jas:200|sarung:170|kebaya:150|batik:140|piyama:130|hoodie:120|dasi:100|mukena:90|kerudung:85|syal:60|seragam:55|blazer:50|celana pendek:45|jubah:35|jeans:34|kimono:20|peci:18|toga:12|korset:8|lurik:5|rompi:40"),
  P("transportasi", "Sebutkan alat transportasi",
    "mobil:440|motor:430|sepeda:380|bus:360|kereta:340|pesawat:330|kapal:300|truk:240|taksi:220|ojek:200|becak:160|angkot:150|helikopter:140|bajaj:100|perahu:95|kereta api:90|mrt:60|lrt:50|delman:40|skuter:35|andong:30|sepeda motor:28|kapal selam:24|roket:20|gerobak:18|kano:12|balon udara:10|monorel:6|kereta gantung:5|hovercraft:3"),
  P("bagian-tubuh", "Sebutkan nama bagian tubuh",
    "kepala:420|tangan:410|kaki:400|mata:390|hidung:380|mulut:370|telinga:360|jari:300|rambut:280|perut:250|dada:230|leher:220|punggung:200|lutut:180|bahu:160|siku:150|gigi:140|lidah:130|pinggang:110|jantung:100|paru paru:70|usus:50|alis:45|ketiak:35|pergelangan:20|tumit:25|betis:30|pusar:22|tulang selangkangan:3|rahang:15"),
  P("minuman", "Sebutkan nama minuman",
    "air:380|teh:420|kopi:410|susu:380|jus:330|es teh:300|soda:200|air mineral:250|cokelat:150|sirup:130|es jeruk:120|boba:110|limun:90|bir:40|wedang jahe:60|es kelapa:75|cendol:55|bandrek:35|jus alpukat:70|sari kedelai:30|bajigur:12|es campur:50|kopi susu:80|lemon tea:70|sekoteng:14|dawet:20|tuak:6|legen:3|tape:8|air kelapa:100"),
  P("tanaman-bunga", "Sebutkan nama bunga",
    "mawar:430|melati:400|anggrek:380|matahari:350|tulip:330|teratai:260|kamboja:240|dahlia:200|lily:150|sakura:140|kenanga:120|lavender:110|bakung:70|sedap malam:50|kantong semar:40|bougenvil:35|cempaka:34|krisan:60|daisy:80|lotus:70|edelweis:90|rafflesia:100|bunga bangkai:55|asoka:20|kembang sepatu:45|aster:16|geranium:8|kenikir:4|flamboyan:22|petunia:12"),
  P("benda-sekolah", "Sebutkan benda yang ada di sekolah",
    "buku:440|pensil:420|pulpen:410|papan tulis:380|meja:360|kursi:350|penghapus:330|penggaris:300|tas:280|spidol:250|kapur:200|bangku:190|rautan:150|lemari:120|bendera:100|lapangan:90|kantin:80|perpustakaan:70|globe:50|peta:45|jangka:40|busur:30|kalkulator:28|laboratorium:25|bel:22|lonceng:12|mikroskop:8|abakus:4|stensil:3|map:35"),
  P("pahlawan", "Sebutkan nama pahlawan nasional Indonesia",
    "soekarno:420|hatta:380|kartini:370|diponegoro:340|pattimura:320|sudirman:300|cut nyak dien:260|ki hajar dewantara:250|imam bonjol:220|hasanuddin:210|jenderal sudirman:100|sultan agung:70|teuku umar:90|gajah mada:80|ahmad yani:60|tan malaka:50|dewi sartika:48|martha tiahahu:40|sisingamangaraja:38|antasari:30|sutomo:28|thamrin:20|ahmad dahlan:35|hos cokroaminoto:12|supriyadi:8|slamet riyadi:6|opu daeng risadju:3|jenderal ahmad yani:2|wahidin:4|ki bagus hadikusumo:2"),
  P("hewan-terbang", "Sebutkan hewan yang bisa terbang",
    "burung:440|elang:400|kupu kupu:380|lebah:360|nyamuk:350|lalat:330|kelelawar:300|capung:260|merpati:240|belalang:200|kumbang:180|burung hantu:170|kunang kunang:150|camar:120|gagak:110|bebek:60|parkit:80|kakatua:70|bangau:50|kolibri:45|jalak:35|tawon:90|ngengat:30|walet:25|cenderawasih:20|rajawali:55|pipit:18|tupai terbang:14|bekicot:2|kalong:10"),
  P("bumbu-dapur", "Sebutkan bumbu atau rempah dapur",
    "garam:430|gula:420|bawang putih:400|bawang merah:390|cabai:350|merica:300|jahe:280|kunyit:270|lengkuas:240|serai:220|kemiri:200|ketumbar:180|jintan:150|kayu manis:140|cengkeh:130|pala:120|kecap:110|daun salam:100|daun jeruk:95|asam jawa:60|terasi:55|kapulaga:50|lada:45|vanili:30|adas:14|kluwek:10|kencur:30|andaliman:6|bunga lawang:8|kecombrang:3"),
  P("superhero-kartun", "Sebutkan nama tokoh kartun atau pahlawan super",
    "superman:430|batman:420|spiderman:410|doraemon:400|mickey mouse:300|iron man:290|upin:250|ipin:240|naruto:230|spongebob:220|hulk:210|thor:190|captain america:180|nobita:160|tom:140|jerry:135|pikachu:120|wonder woman:100|shizuka:70|donald bebek:60|sinchan:55|goku:150|popeye:40|boboiboy:35|flash:34|ultraman:28|aquaman:20|gundala:15|si unyil:12|tokoh jenaka:3"),
  P("bahasa-daerah", "Sebutkan nama suku atau bahasa daerah di Indonesia",
    "jawa:430|sunda:420|batak:380|minang:340|bugis:300|bali:290|betawi:280|madura:260|aceh:240|dayak:220|banjar:150|melayu:140|ambon:90|papua:85|toraja:70|sasak:60|minahasa:55|flores:40|gayo:30|asmat:25|nias:20|sumba:18|baduy:14|lampung:50|palembang:45|komering:6|kaili:4|tolaki:3|mentawai:10|osing:8"),
  P("planet-angkasa", "Sebutkan benda langit atau hal di luar angkasa",
    "bulan:420|matahari:410|bintang:400|bumi:380|mars:350|jupiter:330|saturnus:320|venus:300|merkurius:280|uranus:240|neptunus:230|pluto:200|komet:150|meteor:120|galaksi:110|asteroid:100|bima sakti:90|satelit:70|nebula:55|lubang hitam:50|supernova:30|bintang jatuh:25|aurora:12|quasar:8|pulsar:5|ceres:4|titan:6|europa:3|planet kerdil:9|gerhana:20"),
  P("hewan-peliharaan", "Sebutkan hewan peliharaan",
    "kucing:450|anjing:440|kelinci:300|ikan:280|burung:270|hamster:250|kura kura:200|ayam:130|bebek:60|marmut:110|ular:70|kadal:40|iguana:60|ikan koi:80|ikan cupang:90|burung beo:70|kenari:40|monyet:30|musang:12|landak mini:8|tarantula:15|kuda:25|domba:14|sugar glider:10|kambing:35|merpati:50|berang berang:6|axolotl:4|kakatua:22|ferret:5"),
  P("pelajaran", "Sebutkan mata pelajaran di sekolah",
    "matematika:450|bahasa indonesia:420|bahasa inggris:410|ipa:350|ips:330|fisika:300|kimia:290|biologi:280|sejarah:260|geografi:240|olahraga:230|seni budaya:200|pkn:190|agama:180|ekonomi:150|sosiologi:120|informatika:110|prakarya:80|bahasa arab:70|bahasa jawa:60|bahasa mandarin:35|musik:50|akuntansi:45|logika:25|antropologi:15|astronomi:8|filsafat:12|pramuka:20|tata boga:6|kewirausahaan:10"),
  P("barang-di-tas", "Sebutkan barang yang biasa ada di dalam tas",
    "buku:430|dompet:420|hp:400|pulpen:350|botol minum:330|kunci:300|payung:270|charger:260|headset:240|tisu:230|power bank:220|laptop:210|sisir:150|kaca:120|obat:100|masker:95|parfum:80|jas hujan:70|permen:60|bekal:90|kartu:50|uang:110|pensil:130|earphone:140|lipstik:75|kotak pensil:55|sapu tangan:30|peluit:6|kompas:3|tespen:2"),
  P("kata-sifat", "Sebutkan kata sifat untuk manusia",
    "baik:430|jahat:410|pintar:400|rajin:380|malas:370|cantik:350|tampan:330|sombong:300|ramah:290|pelit:260|dermawan:140|jujur:240|pemberani:150|penakut:160|lucu:200|sabar:210|pemarah:180|kreatif:100|bijaksana:70|sopan:90|cerewet:80|pendiam:75|periang:60|ceroboh:35|tekun:40|gigih:30|humoris:34|licik:25|santun:12|bersahaja:4"),
];

/* ---------------------------------------------------------------- data tambahan + alias */

// lib/krillion-data/: part*.ts + fix-*.ts = jawaban tambahan ("jawaban:jumlah|...") dan alias
// ("varian>baku|...") untuk prompt yang sudah ada; new-*.ts = prompt baru lengkap. Jumlah memakai skala
// yang sama dengan daftar inti. Beberapa berkas boleh mengisi prompt yang sama (digabung).

type Extra = { extra: string; aliases: string };

/** Alias yang tidak sah (target tidak ada / bentrok dengan jawaban). Harus kosong; dicek tests/test-krillion.ts. */
export const ALIAS_ERRORS: string[] = [];

const sources: Record<string, Extra>[] = [EXTRA_1, EXTRA_2, EXTRA_3, FIX_1, FIX_2, FIX_3, FIX_4];
const pending: Record<string, Extra[]> = {};
const queue = (id: string, x: Extra) => (pending[id] ??= []).push(x);

for (const src of sources) for (const [id, x] of Object.entries(src)) queue(id, x);
for (const n of [...NEW_1, ...NEW_2, ...NEW_3, ...NEW_4, ...NEW_5, ...NEW_6, ...NEW_7, ...NEW_8]) {
  if (PROMPTS.some((p) => p.id === n.id)) {
    ALIAS_ERRORS.push(`prompt ganda: ${n.id}`);
    continue;
  }
  PROMPTS.push(P(n.id, n.text, n.seeds));
  queue(n.id, { extra: "", aliases: n.aliases });
}

export const PROMPT_BY_ID: Record<string, Prompt> = Object.fromEntries(PROMPTS.map((p) => [p.id, p]));

const ALIASES: Record<string, Record<string, string>> = {};

for (const [id, list] of Object.entries(pending)) {
  const p = PROMPT_BY_ID[id];
  if (!p) {
    ALIAS_ERRORS.push(`prompt tidak dikenal: ${id}`);
    continue;
  }
  for (const x of list) {
    if (!x.extra.trim()) continue;
    for (const [k, n] of Object.entries(parse(x.extra))) {
      if (k in p.seeds) SEED_DUPES.push(`${id}:${k}`);
      else p.seeds[k] = n;
    }
  }
  const map: Record<string, string> = {};
  for (const x of list) {
    for (const part of x.aliases.split("|")) {
      if (!part.trim()) continue;
      const [from, to] = part.split(">").map((s) => normalize(s ?? ""));
      if (!from || !to || !(to in p.seeds) || from in p.seeds) ALIAS_ERRORS.push(`${id}:${part}`);
      else map[from] = to;
    }
  }
  ALIASES[id] = map;
}

/* ---------------------------------------------------------------- pencocokan longgar */

/** Kata pengantar yang sering diketik di depan jawaban: "buah apel", "si kancil", "nama hewan kucing". */
const FILLER = new Set(["buah", "hewan", "si", "sang", "nama", "jenis", "kota", "negara", "sayur", "bunga", "namanya", "yaitu", "itu"]);

/** Jarak edit Damerau (transposisi bertetangga dihitung 1), cukup untuk selisih 1 huruf. */
function within1(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (i === a.length && i === b.length) return true;
  const ra = a.slice(i + 1);
  const rb = b.slice(i + 1);
  if (a.length === b.length) return ra === rb || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}

const squashed = new Map<string, Map<string, string>>();
const squash = (id: string): Map<string, string> => {
  let m = squashed.get(id);
  if (!m) {
    m = new Map();
    for (const k of Object.keys(PROMPT_BY_ID[id].seeds)) if (k.includes(" ")) m.set(k.replace(/ /g, ""), k);
    squashed.set(id, m);
  }
  return m;
};

/** Cari bentuk baku untuk ketikan yang tidak persis ada: spasi/tanda, kata pengantar, salah ketik 1 huruf. */
function loose(id: string, key: string): string | undefined {
  const seeds = PROMPT_BY_ID[id].seeds;
  const words = key.split(" ");
  // "buah apel" / "si kancil" -> kata pengantar dibuang.
  while (words.length > 1 && FILLER.has(words[0])) {
    words.shift();
    const rest = words.join(" ");
    if (rest in seeds) return rest;
    const a = ALIASES[id]?.[rest];
    if (a) return a;
  }
  const flat = key.replace(/ /g, "");
  // "bulutangkis" -> "bulu tangkis"; "kupu kupu" ditulis "kupukupu".
  const joined = squash(id).get(flat);
  if (joined) return joined;
  // "gado  gado" sudah dinormalkan; "gadogado" ditangani di atas. Terakhir: salah ketik satu huruf (kata >= 5 huruf).
  if (flat.length < 5) return undefined;
  let hit: string | undefined;
  for (const k of Object.keys(seeds)) {
    if (k.length < 5 || !within1(key, k)) continue;
    if (hit) return undefined; // ambigu: lebih baik dibiarkan baru daripada salah petakan
    hit = k;
  }
  return hit;
}

/** Bentuk baku jawaban untuk prompt ini: varian/singkatan/salah ketik dipetakan ke jawaban yang tercatat. */
export const canonical = (promptId: string, key: string): string => {
  const a = ALIASES[promptId]?.[key];
  if (a) return a;
  if (!PROMPT_BY_ID[promptId] || key in PROMPT_BY_ID[promptId].seeds) return key;
  return loose(promptId, key) ?? key;
};

/* ---------------------------------------------------------------- soal harian */

const mulberry32 = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** Nomor hari (hari ke-0 = 1 Jan 2025) menurut waktu Jakarta (WIB, UTC+7): ganti soal tiap tengah malam WIB. */
export const dayIndex = (now = Date.now()): number => Math.floor((now + 7 * 3600_000) / 86_400_000) - 20089;

/**
 * Ronde harian: sama untuk semua pemain pada hari yang sama, beda tiap hari. Soal diambil berurutan dari
 * kocokan seluruh prompt (kocokan baru tiap daftar habis), jadi tidak ada prompt yang berulang sebelum
 * semua prompt lain keluar. Dihitung dari hari ke-0 supaya hasilnya deterministik.
 */
export function dailyRound(day: number = dayIndex(), n = ROUND_PROMPTS): Prompt[] {
  const ids = PROMPTS.map((p) => p.id);
  const k = Math.min(n, ids.length);
  let epoch = 0;
  let pool: string[] = [];
  const refill = (avoid: Set<string>) => {
    const rand = mulberry32(0x5eed + epoch++);
    const a = ids.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    // Yang sudah keluar hari ini ditaruh paling belakang supaya tidak dobel dalam satu ronde.
    pool = [...a.filter((x) => !avoid.has(x)), ...a.filter((x) => avoid.has(x))];
  };
  refill(new Set());
  let today: string[] = [];
  for (let d = 0; d <= Math.max(0, day); d++) {
    today = [];
    while (today.length < k) {
      if (!pool.length) refill(new Set(today));
      const x = pool.shift()!;
      if (!today.includes(x)) today.push(x);
    }
  }
  return today.map((id) => PROMPT_BY_ID[id]);
}
