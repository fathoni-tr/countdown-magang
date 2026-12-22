// Logika GeoGuesser Timeline: 5 ronde menebak tanggal, bulan, dan tahun sebuah foto bersejarah.
//
// Foto dari Wikimedia Commons. Tiap tanggal dicocokkan dengan metadata berkasnya di Commons (hari persis),
// dan tiap foto sudah diperiksa dengan mata: memang peristiwa itu, tanpa tanggal tertulis di gambarnya.
// Catatan tanggal peluncuran roket: tanggal setempat di lokasi peluncuran.
//
// Ronde tersegel (GEOTIMELINE), sama seperti GeoGuesser: foto dipilih dari seed rahasia; gambarnya dikirim
// lewat /api/run/photo/timeline (nama berkas Commons bisa membocorkan tanggal), tebakan dinilai server dan
// tanggal asli baru dibuka setelah menebak.
import { commonsPage } from "./geoguesser";
import { rng, type Seed } from "./rng";
import type { Verifier } from "./runs/types";

export const ROUNDS = 5;
export const MIN_YEAR = 1900;
export const MAX_YEAR = 2025;
/** Bagian poin: tahun paling besar, bulan dan tanggal tetap dihitung. */
export const YEAR_POINTS = 3500;
export const MONTH_POINTS = 900;
export const DAY_POINTS = 600;
export const MAX_ROUND_POINTS = YEAR_POINTS + MONTH_POINTS + DAY_POINTS;
export const MAX_TOTAL = ROUNDS * MAX_ROUND_POINTS;
/** Tercepat yang masuk akal per ronde (jam server). */
export const MIN_MS_PER_ROUND = 2000;

export const MONTHS = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
] as const;

/** [tahun, bulan 1-12, tanggal]. */
export type Ymd = [number, number, number];

/** Jumlah hari bulan `m` (1-12) pada tahun `y`. */
export const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** Tanggal yang benar-benar ada, dalam rentang slider. */
export const isYmd = (v: unknown): v is Ymd => {
  if (!Array.isArray(v) || v.length !== 3 || !v.every((n) => Number.isInteger(n))) return false;
  const [y, m, d] = v as Ymd;
  return y >= MIN_YEAR && y <= MAX_YEAR && m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m);
};

export const fmtDate = ([y, m, d]: Ymd) => `${d} ${MONTHS[m - 1]} ${y}`;

export type Shot = {
  id: string;
  date: Ymd;
  /** Judul peristiwa. */
  name: string;
  /** Keterangan singkat, dibuka setelah menebak. */
  desc: string;
  photo: string;
};

const W = "https://upload.wikimedia.org/wikipedia/commons";

export const SHOTS: Shot[] = [
  { id: "wright", date: [1903, 12, 17], name: "Penerbangan pertama Wright bersaudara", desc: "Orville Wright menerbangkan Wright Flyer di Kill Devil Hills, penerbangan bermesin terkendali pertama.", photo: `${W}/thumb/8/86/First_flight2.jpg/960px-First_flight2.jpg` },
  { id: "titanic", date: [1912, 4, 10], name: "Titanic meninggalkan Southampton", desc: "RMS Titanic berangkat dari Southampton untuk pelayaran perdana sekaligus terakhirnya.", photo: `${W}/thumb/f/fd/RMS_Titanic_3.jpg/960px-RMS_Titanic_3.jpg` },
  { id: "sarajevo", date: [1914, 6, 28], name: "Franz Ferdinand di Sarajevo", desc: "Franz Ferdinand dan Sophie meninggalkan balai kota Sarajevo, beberapa menit sebelum penembakan yang memicu Perang Dunia I.", photo: `${W}/thumb/e/ef/Franz_Ferdinand_%26_Sophie_Leave_Sarajevo_Guildhall.jpg/960px-Franz_Ferdinand_%26_Sophie_Leave_Sarajevo_Guildhall.jpg` },
  { id: "armistice", date: [1918, 11, 11], name: "Gencatan senjata Perang Dunia I", desc: "Kerumunan di depan Istana Buckingham, London, merayakan berakhirnya pertempuran.", photo: `${W}/thumb/7/74/Armistice_Day_in_London%2C_11_November_1918_Q47852.jpg/960px-Armistice_Day_in_London%2C_11_November_1918_Q47852.jpg` },
  { id: "eclipse1919", date: [1919, 5, 29], name: "Gerhana Matahari Eddington", desc: "Foto gerhana total dari ekspedisi Arthur Eddington yang menguji teori relativitas umum Einstein.", photo: `${W}/3/37/1919_eclipse_positive.jpg` },
  { id: "sydney1932", date: [1932, 3, 19], name: "Peresmian Sydney Harbour Bridge", desc: "Foto udara Sydney pada hari peresmian jembatan pelabuhannya.", photo: `${W}/thumb/f/f2/Aerial_view_of_Sydney_and_Circular_Quay_on_the_day_of_the_official_opening_of_the_Sydney_Harbour_Bridge%2C_19_March%2C_1932_%286174053762%29.jpg/960px-Aerial_view_of_Sydney_and_Circular_Quay_on_the_day_of_the_official_opening_of_the_Sydney_Harbour_Bridge%2C_19_March%2C_1932_%286174053762%29.jpg` },
  { id: "hindenburg", date: [1937, 5, 6], name: "Kebakaran kapal udara Hindenburg", desc: "Zeppelin LZ 129 Hindenburg terbakar saat hendak bersandar di Lakehurst, New Jersey.", photo: `${W}/thumb/1/1c/Hindenburg_disaster.jpg/960px-Hindenburg_disaster.jpg` },
  { id: "yalta", date: [1945, 2, 9], name: "Konferensi Yalta", desc: "Churchill, Roosevelt, dan Stalin membahas tatanan dunia sesudah perang.", photo: `${W}/thumb/1/19/Yalta_Conference_1945_Churchill%2C_Stalin%2C_Roosevelt.jpg/960px-Yalta_Conference_1945_Churchill%2C_Stalin%2C_Roosevelt.jpg` },
  { id: "iwojima", date: [1945, 2, 23], name: "Pengibaran bendera di Iwo Jima", desc: "Marinir AS mengibarkan bendera di Gunung Suribachi, dipotret Joe Rosenthal.", photo: `${W}/thumb/9/92/Raising_the_Flag_on_Iwo_Jima_by_Joe_Rosenthal.jpg/960px-Raising_the_Flag_on_Iwo_Jima_by_Joe_Rosenthal.jpg` },
  { id: "veday", date: [1945, 5, 8], name: "Hari Kemenangan di Eropa", desc: "Winston Churchill melambai ke lautan massa di Whitehall, London.", photo: `${W}/thumb/5/51/Winston_Churchill_waves_to_crowds_in_Whitehall_in_London_as_they_celebrate_VE_Day%2C_8_May_1945._H41849.jpg/960px-Winston_Churchill_waves_to_crowds_in_Whitehall_in_London_as_they_celebrate_VE_Day%2C_8_May_1945._H41849.jpg` },
  { id: "proklamasi", date: [1945, 8, 17], name: "Proklamasi Kemerdekaan Indonesia", desc: "Soekarno, didampingi Hatta, membacakan proklamasi di Pegangsaan Timur 56, Jakarta.", photo: `${W}/thumb/f/f1/Indonesia_declaration_of_independence_17_August_1945.jpg/960px-Indonesia_declaration_of_independence_17_August_1945.jpg` },
  { id: "missouri", date: [1945, 9, 2], name: "Jepang menandatangani penyerahan", desc: "Menteri Luar Negeri Mamoru Shigemitsu meneken dokumen penyerahan di atas USS Missouri, Teluk Tokyo.", photo: `${W}/thumb/9/94/Mamoru_Shigemitsu_signs_the_Instrument_of_Surrender%2C_officially_ending_the_Second_World_War.jpg/960px-Mamoru_Shigemitsu_signs_the_Instrument_of_Surrender%2C_officially_ending_the_Second_World_War.jpg` },
  { id: "kedaulatan", date: [1949, 12, 27], name: "Pengakuan kedaulatan Indonesia", desc: "Ratu Juliana menandatangani akta penyerahan kedaulatan di Amsterdam, disaksikan delegasi Indonesia pimpinan Hatta.", photo: `${W}/thumb/c/c7/Soevereiniteitsoverdracht_Indonesi%C3%AB._Koningin_Juliana_tekent_de_akte%2C_Bestanddeelnr_934-5295.jpg/960px-Soevereiniteitsoverdracht_Indonesi%C3%AB._Koningin_Juliana_tekent_de_akte%2C_Bestanddeelnr_934-5295.jpg` },
  { id: "coronation1953", date: [1953, 6, 2], name: "Penobatan Ratu Elizabeth II", desc: "Elizabeth II melambai dari balkon Istana Buckingham seusai dinobatkan.", photo: `${W}/thumb/9/94/Elizabeth_II_waves_from_the_palace_balcony_after_the_Coronation%2C_1953.jpg/960px-Elizabeth_II_waves_from_the_palace_balcony_after_the_Coronation%2C_1953.jpg` },
  { id: "kitchen", date: [1959, 7, 24], name: "Debat Dapur", desc: "Richard Nixon dan Nikita Khrushchev beradu argumen di Pameran Nasional Amerika di Moskwa.", photo: `${W}/thumb/2/2d/Richard_Nixon_and_Nikita_Khrushchev_debating_at_the_American_National_Exhibition_in_Moscow.jpg/960px-Richard_Nixon_and_Nikita_Khrushchev_debating_at_the_American_National_Exhibition_in_Moscow.jpg` },
  { id: "jfk1961", date: [1961, 1, 20], name: "Pelantikan Presiden John F. Kennedy", desc: "Kennedy menyampaikan pidato pelantikannya di Washington, D.C.", photo: `${W}/thumb/b/ba/President_Kennedy_inaugural_address_%28color%29.jpg/960px-President_Kennedy_inaugural_address_%28color%29.jpg` },
  { id: "rice", date: [1962, 9, 12], name: "Pidato Kennedy di Rice University", desc: "Pidato terkenal \"Kita memilih pergi ke Bulan\" di Houston.", photo: `${W}/thumb/5/56/John_F._Kennedy_speaks_at_Rice_University.jpg/960px-John_F._Kennedy_speaks_at_Rice_University.jpg` },
  { id: "berliner", date: [1963, 6, 26], name: "Pidato \"Ich bin ein Berliner\"", desc: "Kennedy berpidato di hadapan ratusan ribu warga Berlin Barat.", photo: `${W}/thumb/d/db/JFK_speech_Ich_bin_ein_berliner_1.jpg/960px-JFK_speech_Ich_bin_ein_berliner_1.jpg` },
  { id: "march1963", date: [1963, 8, 28], name: "Pawai di Washington", desc: "Massa memenuhi National Mall menuntut pekerjaan dan kebebasan; Martin Luther King Jr. berpidato \"I Have a Dream\".", photo: `${W}/thumb/6/67/Civil_rights_march_on_Washington%2C_D.C._from_Lincoln_%28cropped%29.jpg/960px-Civil_rights_march_on_Washington%2C_D.C._from_Lincoln_%28cropped%29.jpg` },
  { id: "edwhite", date: [1965, 6, 3], name: "Spacewalk pertama orang Amerika", desc: "Astronaut Ed White melayang di luar wahana Gemini 4.", photo: `${W}/thumb/0/08/Ed_White_First_American_Spacewalker_-_GPN-2000-001180.jpg/960px-Ed_White_First_American_Spacewalker_-_GPN-2000-001180.jpg` },
  { id: "earthrise", date: [1968, 12, 24], name: "Earthrise", desc: "Bill Anders memotret Bumi terbit di cakrawala Bulan dari Apollo 8.", photo: `${W}/thumb/a/a8/NASA-Apollo8-Dec24-Earthrise.jpg/960px-NASA-Apollo8-Dec24-Earthrise.jpg` },
  { id: "concorde", date: [1969, 3, 2], name: "Penerbangan perdana Concorde", desc: "Pesawat penumpang supersonik Concorde pertama kali mengudara di Toulouse.", photo: `${W}/thumb/8/8a/02.03.69_1er_vol_de_Concorde_%281969%29_-_53Fi1931_-_cropped.jpg/960px-02.03.69_1er_vol_de_Concorde_%281969%29_-_53Fi1931_-_cropped.jpg` },
  { id: "apollo11", date: [1969, 7, 16], name: "Peluncuran Apollo 11", desc: "Roket Saturn V membawa Armstrong, Aldrin, dan Collins menuju Bulan.", photo: `${W}/thumb/1/16/Apollo_11_Launch_-_GPN-2000-000630.jpg/960px-Apollo_11_Launch_-_GPN-2000-000630.jpg` },
  { id: "parade1969", date: [1969, 8, 13], name: "Parade astronaut Apollo 11", desc: "New York menyambut Armstrong, Aldrin, dan Collins dengan hujan kertas.", photo: `${W}/thumb/8/8e/New_York_City_Welcomes_the_Apollo_11_Astronauts_-_GPN-2002-000034.jpg/960px-New_York_City_Welcomes_the_Apollo_11_Astronauts_-_GPN-2002-000034.jpg` },
  { id: "bluemarble", date: [1972, 12, 7], name: "The Blue Marble", desc: "Awak Apollo 17 memotret Bumi utuh dalam perjalanan ke Bulan.", photo: `${W}/thumb/9/97/The_Earth_seen_from_Apollo_17.jpg/960px-The_Earth_seen_from_Apollo_17.jpg` },
  { id: "apollosoyuz", date: [1975, 7, 17], name: "Jabat tangan Apollo-Soyuz", desc: "Astronaut Tom Stafford dan kosmonaut Alexei Leonov berjabat tangan di orbit.", photo: `${W}/thumb/9/90/ASTP_handshake_-_cropped.jpg/960px-ASTP_handshake_-_cropped.jpg` },
  { id: "voyager2", date: [1977, 8, 20], name: "Peluncuran Voyager 2", desc: "Wahana penjelajah planet-planet luar berangkat dari Cape Canaveral.", photo: `${W}/thumb/a/a4/Titan_3E_Centaur_launches_Voyager_2.jpg/960px-Titan_3E_Centaur_launches_Voyager_2.jpg` },
  { id: "sts1", date: [1981, 4, 12], name: "Peluncuran perdana Space Shuttle", desc: "Columbia (STS-1) lepas landas membawa John Young dan Robert Crippen.", photo: `${W}/thumb/4/41/Space_Shuttle_Columbia_launching.jpg/960px-Space_Shuttle_Columbia_launching.jpg` },
  { id: "hubble", date: [1990, 4, 25], name: "Teleskop Hubble dilepas ke orbit", desc: "Teleskop Antariksa Hubble dilepaskan dari pesawat ulang-alik Discovery.", photo: `${W}/thumb/0/01/1990_s31_IMAX_view_of_HST_release.jpg/960px-1990_s31_IMAX_view_of_HST_release.jpg` },
  { id: "oslo", date: [1993, 9, 13], name: "Jabat tangan Rabin dan Arafat", desc: "Kesepakatan Oslo diteken di Gedung Putih, disaksikan Bill Clinton.", photo: `${W}/thumb/f/f2/Bill_Clinton%2C_Yitzhak_Rabin%2C_Yasser_Arafat_at_the_White_House_1993-09-13.jpg/960px-Bill_Clinton%2C_Yitzhak_Rabin%2C_Yasser_Arafat_at_the_White_House_1993-09-13.jpg` },
  { id: "suharto", date: [1998, 5, 21], name: "Presiden Soeharto mundur", desc: "Soeharto membacakan pernyataan berhenti sebagai presiden di Istana Merdeka.", photo: `${W}/1/14/Suharto_resigns.jpg` },
  { id: "ss1", date: [2004, 6, 21], name: "Penerbangan antariksa swasta pertama", desc: "SpaceShipOne kembali ke Mojave setelah mencapai luar angkasa.", photo: `${W}/thumb/9/93/SpaceShipOne_Flight_15P_photo_Don_Ramey_Logan.jpg/960px-SpaceShipOne_Flight_15P_photo_Don_Ramey_Logan.jpg` },
  { id: "obama", date: [2009, 1, 20], name: "Pelantikan Presiden Barack Obama", desc: "Obama mengucapkan sumpah sebagai presiden ke-44 Amerika Serikat.", photo: `${W}/thumb/d/d7/US_President_Barack_Obama_taking_his_Oath_of_Office_-_2009Jan20.jpg/960px-US_President_Barack_Obama_taking_his_Oath_of_Office_-_2009Jan20.jpg` },
  { id: "expo", date: [2010, 4, 30], name: "Pembukaan Expo Shanghai", desc: "Kembang api malam pembukaan World Expo di Shanghai.", photo: `${W}/thumb/0/0a/Shanghai_Expo_opening-night_fireworks.jpg/960px-Shanghai_Expo_opening-night_fireworks.jpg` },
  { id: "sts135", date: [2011, 7, 8], name: "Peluncuran terakhir Space Shuttle", desc: "Atlantis (STS-135) lepas landas, penerbangan penutup program pesawat ulang-alik.", photo: `${W}/thumb/c/c6/STS-135_begins_takeoff.jpg/960px-STS-135_begins_takeoff.jpg` },
  { id: "falcon", date: [2018, 2, 6], name: "Peluncuran perdana Falcon Heavy", desc: "Roket berat SpaceX terbang pertama kali membawa sebuah mobil Tesla.", photo: `${W}/thumb/5/59/Falcon_Heavy_Demo_Mission_%2840126461851%29.jpg/960px-Falcon_Heavy_Demo_Mission_%2840126461851%29.jpg` },
  { id: "notredame", date: [2019, 4, 15], name: "Kebakaran Katedral Notre-Dame", desc: "Api melahap puncak menara katedral Notre-Dame di Paris.", photo: `${W}/thumb/1/12/Fl%C3%A8che_en_feu_-_Spire_on_Fire.jpeg/960px-Fl%C3%A8che_en_feu_-_Spire_on_Fire.jpeg` },
  { id: "dragon", date: [2020, 5, 30], name: "SpaceX Demo-2", desc: "Penerbangan berawak pertama Crew Dragon menuju Stasiun Antariksa Internasional.", photo: `${W}/thumb/d/dd/SpaceX_Demo-2_Launch_%28NHQ202005300044%29.jpg/960px-SpaceX_Demo-2_Launch_%28NHQ202005300044%29.jpg` },
  { id: "jwst", date: [2021, 12, 25], name: "Peluncuran Teleskop James Webb", desc: "Roket Ariane 5 membawa teleskop James Webb dari Kourou, Guyana Prancis.", photo: `${W}/thumb/7/76/Webb_liftoff_on_Ariane_5_%28webb_liftoff_on_ariane_5_g%29.tiff/lossy-page1-960px-Webb_liftoff_on_Ariane_5_%28webb_liftoff_on_ariane_5_g%29.tiff.jpg` },
  { id: "artemis", date: [2022, 11, 16], name: "Peluncuran Artemis I", desc: "Roket SLS dan wahana Orion memulai misi tanpa awak mengelilingi Bulan.", photo: `${W}/thumb/b/b9/Artemis_I_Launch_%28NHQ202211160017%29.jpg/960px-Artemis_I_Launch_%28NHQ202211160017%29.jpg` },
  { id: "coronation2023", date: [2023, 5, 6], name: "Penobatan Raja Charles III", desc: "Arak-arakan Charles III dan Camilla melintasi London pada hari penobatan.", photo: `${W}/thumb/8/81/Coronation_of_Charles_III_and_Camilla_-_King%27s_Procession_%2802%29.jpg/960px-Coronation_of_Charles_III_and_Camilla_-_King%27s_Procession_%2802%29.jpg` },
];

export type Parts = { year: number; month: number; day: number };
export type Score = { days: number; years: number; points: number; parts: Parts };

/**
 * Poin satu tebakan. Tahun: 3500, meluruh e^-1 tiap 10 tahun. Bulan: 900, habis bila selisih 6 bulan
 * (melingkar: Desember dan Januari bersebelahan). Tanggal: 600, habis bila selisih 15 hari.
 */
export function scoreDate(actual: Ymd, guess: Ymd): Score {
  const ms = ([y, m, d]: Ymd) => Date.UTC(y, m - 1, d);
  const years = Math.abs(guess[0] - actual[0]);
  const gap = Math.abs(guess[1] - actual[1]);
  const parts: Parts = {
    year: Math.round(YEAR_POINTS * Math.exp(-years / 10)),
    month: Math.round(MONTH_POINTS * (1 - Math.min(gap, 12 - gap) / 6)),
    day: Math.round(DAY_POINTS * Math.max(0, 1 - Math.abs(guess[2] - actual[2]) / 15)),
  };
  return { days: Math.round(Math.abs(ms(guess) - ms(actual)) / 86_400_000), years, points: parts.year + parts.month + parts.day, parts };
}

/** Lima foto satu permainan dari seed tiket (klien & server). */
export function shotsFromSeed(seed: Seed): Shot[] {
  const rand = rng(seed);
  const pool = [...SHOTS];
  return Array.from({ length: ROUNDS }, () => pool.splice(Math.floor(rand() * pool.length), 1)[0]);
}

/** Hasil satu ronde: nilai tebakan + jawaban aslinya (dibuka setelah menebak). */
export type RoundF = Score & { date: Ymd; name: string; desc: string; page: string };

export const isRoundF = (f: unknown): f is RoundF => {
  const x = f as RoundF | null;
  return (
    typeof x === "object" &&
    x !== null &&
    [x.days, x.years, x.points, x.parts?.year, x.parts?.month, x.parts?.day].every((n) => Number.isFinite(n)) &&
    isYmd(x.date) &&
    [x.name, x.desc, x.page].every((t) => typeof t === "string")
  );
};

/** Ronde tersegel: 5 langkah [tahun, bulan, tanggal]; skor = total poin dihitung server (mode "max"). */
export const GEOTIMELINE: Verifier = {
  mode: "max",
  dailyCap: 50,
  sealed: {
    maxMoves: ROUNDS,
    minStepMs: MIN_MS_PER_ROUND,
    step(seed, _opt, moves, move) {
      if (moves.length >= ROUNDS || !isYmd(move)) return null;
      const s = shotsFromSeed(seed)[moves.length];
      const f: RoundF = { ...scoreDate(s.date, move), date: s.date, name: s.name, desc: s.desc, page: commonsPage(s.photo) };
      return { feedback: f, done: moves.length + 1 >= ROUNDS };
    },
  },
  // data = { opt, moves } dari token tersegel; poin dihitung ulang di sini.
  verify(data, ctx) {
    const moves = (data as { moves?: unknown } | null)?.moves;
    if (!Array.isArray(moves) || moves.length !== ROUNDS || !moves.every(isYmd)) return null;
    const shots = shotsFromSeed(ctx.seed);
    return { score: moves.reduce((n: number, g: Ymd, k) => n + scoreDate(shots[k].date, g).points, 0) };
  },
};
