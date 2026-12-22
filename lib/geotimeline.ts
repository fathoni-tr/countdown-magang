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
  { id: "versailles", date: [1919, 6, 28], name: "Penandatanganan Perjanjian Versailles", desc: "Para delegasi berkumpul di Balai Cermin Istana Versailles untuk mengakhiri perang dengan Jerman.", photo: `${W}/thumb/0/01/Treaty_of_Versailles_Signing%2C_Hall_of_Mirrors.jpg/960px-Treaty_of_Versailles_Signing%2C_Hall_of_Mirrors.jpg` },
  { id: "lindbergh", date: [1927, 5, 29], name: "Lindbergh mendarat di Croydon", desc: "Kerumunan mengepung Spirit of St. Louis di London, sepekan lebih sesudah penerbangan solo nonstop pertama New York-Paris.", photo: `${W}/a/a5/Charles_Lindbergh_arrived_at_Croydon_Field%2C_Surrey%2C_England%2C_May_29%2C_1927.jpg` },
  { id: "sydney1932", date: [1932, 3, 19], name: "Peresmian Sydney Harbour Bridge", desc: "Foto udara Sydney pada hari peresmian jembatan pelabuhannya.", photo: `${W}/thumb/f/f2/Aerial_view_of_Sydney_and_Circular_Quay_on_the_day_of_the_official_opening_of_the_Sydney_Harbour_Bridge%2C_19_March%2C_1932_%286174053762%29.jpg/960px-Aerial_view_of_Sydney_and_Circular_Quay_on_the_day_of_the_official_opening_of_the_Sydney_Harbour_Bridge%2C_19_March%2C_1932_%286174053762%29.jpg` },
  { id: "earhart", date: [1932, 5, 21], name: "Amelia Earhart menyeberangi Atlantik sendirian", desc: "Earhart di samping pesawatnya sesudah mendarat di sebuah ladang dekat Derry, Irlandia Utara.", photo: `${W}/8/84/Amelia_Earhart_at_Derry.jpg` },
  { id: "hindenburg", date: [1937, 5, 6], name: "Kebakaran kapal udara Hindenburg", desc: "Zeppelin LZ 129 Hindenburg terbakar saat hendak bersandar di Lakehurst, New Jersey.", photo: `${W}/thumb/1/1c/Hindenburg_disaster.jpg/960px-Hindenburg_disaster.jpg` },
  { id: "pearl", date: [1941, 12, 7], name: "Serangan Pearl Harbor", desc: "Kapal tempur USS Arizona terbakar setelah diserang Jepang di Hawaii.", photo: `${W}/thumb/0/09/The_USS_Arizona_%28BB-39%29_burning_after_the_Japanese_attack_on_Pearl_Harbor_-_NARA_195617_-_Edit.jpg/960px-The_USS_Arizona_%28BB-39%29_burning_after_the_Japanese_attack_on_Pearl_Harbor_-_NARA_195617_-_Edit.jpg` },
  { id: "dday", date: [1944, 6, 6], name: "Pendaratan D-Day di Normandia", desc: "Pasukan AS turun dari kapal pendarat menuju Pantai Omaha.", photo: `${W}/thumb/a/a5/Into_the_Jaws_of_Death_23-0455M_edit.jpg/960px-Into_the_Jaws_of_Death_23-0455M_edit.jpg` },
  { id: "yalta", date: [1945, 2, 9], name: "Konferensi Yalta", desc: "Churchill, Roosevelt, dan Stalin membahas tatanan dunia sesudah perang.", photo: `${W}/thumb/1/19/Yalta_Conference_1945_Churchill%2C_Stalin%2C_Roosevelt.jpg/960px-Yalta_Conference_1945_Churchill%2C_Stalin%2C_Roosevelt.jpg` },
  { id: "iwojima", date: [1945, 2, 23], name: "Pengibaran bendera di Iwo Jima", desc: "Marinir AS mengibarkan bendera di Gunung Suribachi, dipotret Joe Rosenthal.", photo: `${W}/thumb/9/92/Raising_the_Flag_on_Iwo_Jima_by_Joe_Rosenthal.jpg/960px-Raising_the_Flag_on_Iwo_Jima_by_Joe_Rosenthal.jpg` },
  { id: "veday", date: [1945, 5, 8], name: "Hari Kemenangan di Eropa", desc: "Winston Churchill melambai ke lautan massa di Whitehall, London.", photo: `${W}/thumb/5/51/Winston_Churchill_waves_to_crowds_in_Whitehall_in_London_as_they_celebrate_VE_Day%2C_8_May_1945._H41849.jpg/960px-Winston_Churchill_waves_to_crowds_in_Whitehall_in_London_as_they_celebrate_VE_Day%2C_8_May_1945._H41849.jpg` },
  { id: "trinity", date: [1945, 7, 16], name: "Uji coba Trinity", desc: "Ledakan bom atom pertama di dunia, di gurun New Mexico.", photo: `${W}/thumb/8/8d/Trinity_shot_color.jpg/960px-Trinity_shot_color.jpg` },
  { id: "hiroshima", date: [1945, 8, 6], name: "Bom atom Hiroshima", desc: "Awan ledakan membubung di atas kota Hiroshima.", photo: `${W}/thumb/2/2f/Atomic_cloud_over_Hiroshima_-_NARA_542192_-_Edit.jpg/960px-Atomic_cloud_over_Hiroshima_-_NARA_542192_-_Edit.jpg` },
  { id: "proklamasi", date: [1945, 8, 17], name: "Proklamasi Kemerdekaan Indonesia", desc: "Soekarno, didampingi Hatta, membacakan proklamasi di Pegangsaan Timur 56, Jakarta.", photo: `${W}/thumb/f/f1/Indonesia_declaration_of_independence_17_August_1945.jpg/960px-Indonesia_declaration_of_independence_17_August_1945.jpg` },
  { id: "missouri", date: [1945, 9, 2], name: "Jepang menandatangani penyerahan", desc: "Menteri Luar Negeri Mamoru Shigemitsu meneken dokumen penyerahan di atas USS Missouri, Teluk Tokyo.", photo: `${W}/thumb/9/94/Mamoru_Shigemitsu_signs_the_Instrument_of_Surrender%2C_officially_ending_the_Second_World_War.jpg/960px-Mamoru_Shigemitsu_signs_the_Instrument_of_Surrender%2C_officially_ending_the_Second_World_War.jpg` },
  { id: "linggajati", date: [1946, 10, 14], name: "Kesepakatan gencatan senjata Indonesia-Belanda", desc: "Schermerhorn dan Sjahrir berjabat tangan di Jakarta, disaksikan Lord Killearn, sebagai jalan menuju Perjanjian Linggarjati.", photo: `${W}/thumb/7/75/Besprekingen_en_ondertekening_wapenstilstandsovereenkomst_Linggadjati_conferent%2C_Bestanddeelnr_901-9430.jpg/960px-Besprekingen_en_ondertekening_wapenstilstandsovereenkomst_Linggadjati_conferent%2C_Bestanddeelnr_901-9430.jpg` },
  { id: "sudirman", date: [1946, 11, 1], name: "Jenderal Soedirman tiba di Jakarta", desc: "Panglima Besar disambut massa di Stasiun Gambir untuk berunding soal gencatan senjata.", photo: `${W}/thumb/6/62/De_Indonesische_generaal_Soedirman_komt_aan_in_Batavia_bij_het_Gambir_station%2C_Bestanddeelnr_80-6-1.jpg/960px-De_Indonesische_generaal_Soedirman_komt_aan_in_Batavia_bij_het_Gambir_station%2C_Bestanddeelnr_80-6-1.jpg` },
  { id: "israel", date: [1948, 5, 14], name: "Proklamasi Negara Israel", desc: "David Ben-Gurion membacakan deklarasi kemerdekaan di Tel Aviv.", photo: `${W}/thumb/3/36/Declaration_of_State_of_Israel_1948.jpg/960px-Declaration_of_State_of_Israel_1948.jpg` },
  { id: "agresi", date: [1948, 12, 19], name: "Para pemimpin Indonesia ditawan di Yogyakarta", desc: "Hatta bersama pemimpin Republik lain ditahan Belanda pada hari Agresi Militer II.", photo: `${W}/thumb/a/ad/De_internering_van_drs_Moh_Hatta_%28in_het_midden_in_het_wit%29_en_enkele_andere_R%2C_Bestanddeelnr_5163.jpg/960px-De_internering_van_drs_Moh_Hatta_%28in_het_midden_in_het_wit%29_en_enkele_andere_R%2C_Bestanddeelnr_5163.jpg` },
  { id: "jogja", date: [1949, 7, 6], name: "Soekarno kembali ke Yogyakarta", desc: "Rakyat menyambut kepulangan pemimpin Republik Indonesia dari pengasingan di Bangka.", photo: `${W}/thumb/3/31/Sukarno%27s_return_to_Yogyakarta%2C_Kota_Jogjakarta_200_Tahun%2C_plate_before_page_73.jpg/960px-Sukarno%27s_return_to_Yogyakarta%2C_Kota_Jogjakarta_200_Tahun%2C_plate_before_page_73.jpg` },
  { id: "hattakmb", date: [1949, 8, 11], name: "Hatta tiba di Belanda untuk KMB", desc: "Mohammad Hatta, pemimpin delegasi Indonesia, disambut Menteri Van Maarseveen menjelang Konferensi Meja Bundar.", photo: `${W}/thumb/8/83/Aankomst_Mohammed_Hatta_met_Minister_Maarseveen%2C_Bestanddeelnr_903-5387.jpg/960px-Aankomst_Mohammed_Hatta_met_Minister_Maarseveen%2C_Bestanddeelnr_903-5387.jpg` },
  { id: "kmbtutup", date: [1949, 11, 2], name: "Penutupan Konferensi Meja Bundar", desc: "Hatta menandatangani hasil konferensi di Ridderzaal, Den Haag.", photo: `${W}/thumb/8/89/Ronde_Tafel_Conferentie_%2C_slotzitting_in_Ridderzaal%2C_Hatta_tekent%2C_Bestanddeelnr_903-6874.jpg/960px-Ronde_Tafel_Conferentie_%2C_slotzitting_in_Ridderzaal%2C_Hatta_tekent%2C_Bestanddeelnr_903-6874.jpg` },
  { id: "kedaulatan", date: [1949, 12, 27], name: "Pengakuan kedaulatan Indonesia", desc: "Ratu Juliana menandatangani akta penyerahan kedaulatan di Amsterdam, disaksikan delegasi Indonesia pimpinan Hatta.", photo: `${W}/thumb/c/c7/Soevereiniteitsoverdracht_Indonesi%C3%AB._Koningin_Juliana_tekent_de_akte%2C_Bestanddeelnr_934-5295.jpg/960px-Soevereiniteitsoverdracht_Indonesi%C3%AB._Koningin_Juliana_tekent_de_akte%2C_Bestanddeelnr_934-5295.jpg` },
  { id: "pbb", date: [1950, 9, 28], name: "Indonesia menjadi anggota PBB", desc: "Bendera Merah Putih dikibarkan di Markas PBB sebagai anggota ke-60.", photo: `${W}/c/cb/Pengibaran_Bendera_Indonesia_sebagai_anggota_ke-60_PBB.png` },
  { id: "coronation1953", date: [1953, 6, 2], name: "Penobatan Ratu Elizabeth II", desc: "Elizabeth II melambai dari balkon Istana Buckingham seusai dinobatkan.", photo: `${W}/thumb/9/94/Elizabeth_II_waves_from_the_palace_balcony_after_the_Coronation%2C_1953.jpg/960px-Elizabeth_II_waves_from_the_palace_balcony_after_the_Coronation%2C_1953.jpg` },
  { id: "kaa", date: [1955, 4, 20], name: "Konferensi Asia-Afrika di Bandung", desc: "Delegasi mengikuti sidang komite ekonomi di Gedung Merdeka.", photo: `${W}/thumb/e/ec/Delegations_held_a_Plenary_Meeting_of_the_Economic_Section_during_the_A-A_Conference_in_Merdeka_Building%2C_Bandung%2C_on_April_20th_1955.jpg/960px-Delegations_held_a_Plenary_Meeting_of_the_Economic_Section_during_the_A-A_Conference_in_Merdeka_Building%2C_Bandung%2C_on_April_20th_1955.jpg` },
  { id: "dekrit", date: [1959, 7, 5], name: "Dekrit Presiden Soekarno", desc: "Pembacaan dekrit di Istana Merdeka yang memberlakukan kembali UUD 1945.", photo: `${W}/a/af/1959_Sukarno%27s_Presidential_Decree.jpg` },
  { id: "kitchen", date: [1959, 7, 24], name: "Debat Dapur", desc: "Richard Nixon dan Nikita Khrushchev beradu argumen di Pameran Nasional Amerika di Moskwa.", photo: `${W}/thumb/2/2d/Richard_Nixon_and_Nikita_Khrushchev_debating_at_the_American_National_Exhibition_in_Moscow.jpg/960px-Richard_Nixon_and_Nikita_Khrushchev_debating_at_the_American_National_Exhibition_in_Moscow.jpg` },
  { id: "jfk1961", date: [1961, 1, 20], name: "Pelantikan Presiden John F. Kennedy", desc: "Kennedy menyampaikan pidato pelantikannya di Washington, D.C.", photo: `${W}/thumb/b/ba/President_Kennedy_inaugural_address_%28color%29.jpg/960px-President_Kennedy_inaugural_address_%28color%29.jpg` },
  { id: "rice", date: [1962, 9, 12], name: "Pidato Kennedy di Rice University", desc: "Pidato terkenal \"Kita memilih pergi ke Bulan\" di Houston.", photo: `${W}/thumb/5/56/John_F._Kennedy_speaks_at_Rice_University.jpg/960px-John_F._Kennedy_speaks_at_Rice_University.jpg` },
  { id: "berliner", date: [1963, 6, 26], name: "Pidato \"Ich bin ein Berliner\"", desc: "Kennedy berpidato di hadapan ratusan ribu warga Berlin Barat.", photo: `${W}/thumb/d/db/JFK_speech_Ich_bin_ein_berliner_1.jpg/960px-JFK_speech_Ich_bin_ein_berliner_1.jpg` },
  { id: "march1963", date: [1963, 8, 28], name: "Pawai di Washington", desc: "Massa memenuhi National Mall menuntut pekerjaan dan kebebasan; Martin Luther King Jr. berpidato \"I Have a Dream\".", photo: `${W}/thumb/6/67/Civil_rights_march_on_Washington%2C_D.C._from_Lincoln_%28cropped%29.jpg/960px-Civil_rights_march_on_Washington%2C_D.C._from_Lincoln_%28cropped%29.jpg` },
  { id: "lbj", date: [1963, 11, 22], name: "Lyndon B. Johnson dilantik di Air Force One", desc: "Johnson mengucapkan sumpah presiden di pesawat, didampingi Jacqueline Kennedy, beberapa jam setelah penembakan di Dallas.", photo: `${W}/thumb/c/cc/Lyndon_B._Johnson_taking_the_oath_of_office%2C_November_1963.jpg/960px-Lyndon_B._Johnson_taking_the_oath_of_office%2C_November_1963.jpg` },
  { id: "civilrights", date: [1964, 7, 2], name: "Pengesahan Undang-Undang Hak Sipil AS", desc: "Presiden Johnson menandatanganinya di Gedung Putih, disaksikan Martin Luther King Jr.", photo: `${W}/thumb/a/a9/Lyndon_Johnson_signing_Civil_Rights_Act%2C_July_2%2C_1964.jpg/960px-Lyndon_Johnson_signing_Civil_Rights_Act%2C_July_2%2C_1964.jpg` },
  { id: "edwhite", date: [1965, 6, 3], name: "Spacewalk pertama orang Amerika", desc: "Astronaut Ed White melayang di luar wahana Gemini 4.", photo: `${W}/thumb/0/08/Ed_White_First_American_Spacewalker_-_GPN-2000-001180.jpg/960px-Ed_White_First_American_Spacewalker_-_GPN-2000-001180.jpg` },
  { id: "earthrise", date: [1968, 12, 24], name: "Earthrise", desc: "Bill Anders memotret Bumi terbit di cakrawala Bulan dari Apollo 8.", photo: `${W}/thumb/a/a8/NASA-Apollo8-Dec24-Earthrise.jpg/960px-NASA-Apollo8-Dec24-Earthrise.jpg` },
  { id: "concorde", date: [1969, 3, 2], name: "Penerbangan perdana Concorde", desc: "Pesawat penumpang supersonik Concorde pertama kali mengudara di Toulouse.", photo: `${W}/thumb/8/8a/02.03.69_1er_vol_de_Concorde_%281969%29_-_53Fi1931_-_cropped.jpg/960px-02.03.69_1er_vol_de_Concorde_%281969%29_-_53Fi1931_-_cropped.jpg` },
  { id: "apollo11", date: [1969, 7, 16], name: "Peluncuran Apollo 11", desc: "Roket Saturn V membawa Armstrong, Aldrin, dan Collins menuju Bulan.", photo: `${W}/thumb/1/16/Apollo_11_Launch_-_GPN-2000-000630.jpg/960px-Apollo_11_Launch_-_GPN-2000-000630.jpg` },
  { id: "parade1969", date: [1969, 8, 13], name: "Parade astronaut Apollo 11", desc: "New York menyambut Armstrong, Aldrin, dan Collins dengan hujan kertas.", photo: `${W}/thumb/8/8e/New_York_City_Welcomes_the_Apollo_11_Astronauts_-_GPN-2002-000034.jpg/960px-New_York_City_Welcomes_the_Apollo_11_Astronauts_-_GPN-2002-000034.jpg` },
  { id: "nixonsuharto", date: [1970, 5, 26], name: "Soeharto menemui Nixon di Gedung Putih", desc: "Presiden Soeharto disambut Presiden Richard Nixon saat lawatan ke Washington.", photo: `${W}/thumb/8/87/President_Nixon_and_Prime_Minister_Suharto_of_Indonesia_-_NARA_-_194678.tif/lossy-page1-960px-President_Nixon_and_Prime_Minister_Suharto_of_Indonesia_-_NARA_-_194678.tif.jpg` },
  { id: "nixonchina", date: [1972, 2, 24], name: "Nixon di Tembok Besar Tiongkok", desc: "Lawatan bersejarah presiden Amerika Serikat ke Tiongkok, di Badaling.", photo: `${W}/thumb/5/52/President_and_Mrs._Nixon_at_the_Great_Wall_of_China_-_NARA_-_194420.tif/lossy-page1-960px-President_and_Mrs._Nixon_at_the_Great_Wall_of_China_-_NARA_-_194420.tif.jpg` },
  { id: "bluemarble", date: [1972, 12, 7], name: "The Blue Marble", desc: "Awak Apollo 17 memotret Bumi utuh dalam perjalanan ke Bulan.", photo: `${W}/thumb/9/97/The_Earth_seen_from_Apollo_17.jpg/960px-The_Earth_seen_from_Apollo_17.jpg` },
  { id: "nixonpergi", date: [1974, 8, 9], name: "Nixon meninggalkan Gedung Putih", desc: "Richard Nixon melambai dari helikopter seusai mengundurkan diri akibat skandal Watergate.", photo: `${W}/thumb/a/ae/Richard_Nixon_boards_Army_One_in_1974.png/960px-Richard_Nixon_boards_Army_One_in_1974.png` },
  { id: "apollosoyuz", date: [1975, 7, 17], name: "Jabat tangan Apollo-Soyuz", desc: "Astronaut Tom Stafford dan kosmonaut Alexei Leonov berjabat tangan di orbit.", photo: `${W}/thumb/9/90/ASTP_handshake_-_cropped.jpg/960px-ASTP_handshake_-_cropped.jpg` },
  { id: "voyager2", date: [1977, 8, 20], name: "Peluncuran Voyager 2", desc: "Wahana penjelajah planet-planet luar berangkat dari Cape Canaveral.", photo: `${W}/thumb/a/a4/Titan_3E_Centaur_launches_Voyager_2.jpg/960px-Titan_3E_Centaur_launches_Voyager_2.jpg` },
  { id: "sthelens", date: [1980, 5, 18], name: "Letusan Gunung St. Helens", desc: "Kolom abu raksasa membubung dari gunung api di negara bagian Washington.", photo: `${W}/thumb/d/d1/MSH80_eruption_mount_st_helens_05-18-80-dramatic-edit.jpg/960px-MSH80_eruption_mount_st_helens_05-18-80-dramatic-edit.jpg` },
  { id: "sts1", date: [1981, 4, 12], name: "Peluncuran perdana Space Shuttle", desc: "Columbia (STS-1) lepas landas membawa John Young dan Robert Crippen.", photo: `${W}/thumb/4/41/Space_Shuttle_Columbia_launching.jpg/960px-Space_Shuttle_Columbia_launching.jpg` },
  { id: "challenger", date: [1986, 1, 28], name: "Ledakan pesawat ulang-alik Challenger", desc: "Challenger hancur 73 detik setelah lepas landas, menewaskan tujuh awaknya.", photo: `${W}/thumb/9/9f/Challenger_explosion.jpg/960px-Challenger_explosion.jpg` },
  { id: "reaganbali", date: [1986, 4, 29], name: "Reagan disambut Soeharto di Bali", desc: "Tarian Bali menyambut Presiden Ronald Reagan di Bandara Ngurah Rai.", photo: `${W}/thumb/6/68/President_Ronald_Reagan_Nancy_Reagan_President_Soeharto_and_Mrs_Soeharto_at_An_Arrival_Ceremony_with_Dancers_at_The_Ngurah_Rai_Airport_in_Bali_Indonesia_-_DPLA_-_46020e2135031fcbb93fd7b34b4fd9bf.jpg/960px-thumbnail.jpg` },
  { id: "tembokreagan", date: [1987, 6, 12], name: "Pidato Reagan di Gerbang Brandenburg", desc: "Reagan menyerukan, \"Tuan Gorbachev, runtuhkan tembok ini!\"", photo: `${W}/thumb/e/e5/President_Ronald_Reagan_Making_His_Berlin_Wall_Speech_at_Brandenburg_Gate_West_Berlin_-_DPLA_-_e5f32e4ef48546eeda83f863a08fef32.jpg/960px-President_Ronald_Reagan_Making_His_Berlin_Wall_Speech_at_Brandenburg_Gate_West_Berlin_-_DPLA_-_e5f32e4ef48546eeda83f863a08fef32.jpg` },
  { id: "inf", date: [1987, 12, 8], name: "Penandatanganan Traktat INF", desc: "Gorbachev dan Reagan meneken penghapusan rudal nuklir jarak menengah di Gedung Putih.", photo: `${W}/thumb/8/8d/Reagan_and_Gorbachev_signing.jpg/960px-Reagan_and_Gorbachev_signing.jpg` },
  { id: "berlinwall", date: [1989, 11, 9], name: "Runtuhnya Tembok Berlin", desc: "Warga memanjat tembok di depan Gerbang Brandenburg.", photo: `${W}/thumb/2/25/BerlinWall-BrandenburgGate.jpg/960px-BerlinWall-BrandenburgGate.jpg` },
  { id: "hubble", date: [1990, 4, 25], name: "Teleskop Hubble dilepas ke orbit", desc: "Teleskop Antariksa Hubble dilepaskan dari pesawat ulang-alik Discovery.", photo: `${W}/thumb/0/01/1990_s31_IMAX_view_of_HST_release.jpg/960px-1990_s31_IMAX_view_of_HST_release.jpg` },
  { id: "oslo", date: [1993, 9, 13], name: "Jabat tangan Rabin dan Arafat", desc: "Kesepakatan Oslo diteken di Gedung Putih, disaksikan Bill Clinton.", photo: `${W}/thumb/f/f2/Bill_Clinton%2C_Yitzhak_Rabin%2C_Yasser_Arafat_at_the_White_House_1993-09-13.jpg/960px-Bill_Clinton%2C_Yitzhak_Rabin%2C_Yasser_Arafat_at_the_White_House_1993-09-13.jpg` },
  { id: "suharto", date: [1998, 5, 21], name: "Presiden Soeharto mundur", desc: "Soeharto membacakan pernyataan berhenti sebagai presiden di Istana Merdeka.", photo: `${W}/1/14/Suharto_resigns.jpg` },
  { id: "pemilu1999", date: [1999, 6, 7], name: "Pemilu pertama Indonesia era Reformasi", desc: "Presiden B.J. Habibie dan Ainun Habibie memberikan suara di Kuningan, Jakarta.", photo: `${W}/6/6b/B._J._Habibie_%26_Ainun_memberikan_hak_suara_pada_Pemilu_1999.jpg` },
  { id: "megawati", date: [2001, 7, 23], name: "Pelantikan Presiden Megawati", desc: "Megawati Soekarnoputri mengucapkan sumpah sebagai presiden perempuan pertama Indonesia.", photo: `${W}/thumb/8/84/Pelantikan_Megawati_Soekarnoputri.jpg/960px-Pelantikan_Megawati_Soekarnoputri.jpg` },
  { id: "wtc", date: [2001, 9, 11], name: "Serangan 11 September", desc: "Asap dari Manhattan terlihat dari Stasiun Antariksa Internasional.", photo: `${W}/thumb/9/94/Manhattan_smoke_plume_on_September_11%2C_2001_from_International_Space_Station_%28ISS003-E-5388%29.jpg/960px-Manhattan_smoke_plume_on_September_11%2C_2001_from_International_Space_Station_%28ISS003-E-5388%29.jpg` },
  { id: "ss1", date: [2004, 6, 21], name: "Penerbangan antariksa swasta pertama", desc: "SpaceShipOne kembali ke Mojave setelah mencapai luar angkasa.", photo: `${W}/thumb/9/93/SpaceShipOne_Flight_15P_photo_Don_Ramey_Logan.jpg/960px-SpaceShipOne_Flight_15P_photo_Don_Ramey_Logan.jpg` },
  { id: "beijing", date: [2008, 8, 8], name: "Pembukaan Olimpiade Beijing", desc: "Ribuan penampil memeriahkan upacara pembukaan di Stadion Sarang Burung.", photo: `${W}/thumb/5/59/Opening_ceremony_of_the_2008_Olympic_Games_in_Beijing%2C_China%2C_Aug._8%2C_2008.JPG/960px-Opening_ceremony_of_the_2008_Olympic_Games_in_Beijing%2C_China%2C_Aug._8%2C_2008.JPG` },
  { id: "obama", date: [2009, 1, 20], name: "Pelantikan Presiden Barack Obama", desc: "Obama mengucapkan sumpah sebagai presiden ke-44 Amerika Serikat.", photo: `${W}/thumb/d/d7/US_President_Barack_Obama_taking_his_Oath_of_Office_-_2009Jan20.jpg/960px-US_President_Barack_Obama_taking_his_Oath_of_Office_-_2009Jan20.jpg` },
  { id: "expo", date: [2010, 4, 30], name: "Pembukaan Expo Shanghai", desc: "Kembang api malam pembukaan World Expo di Shanghai.", photo: `${W}/thumb/0/0a/Shanghai_Expo_opening-night_fireworks.jpg/960px-Shanghai_Expo_opening-night_fireworks.jpg` },
  { id: "obamajkt", date: [2010, 11, 9], name: "Obama berkunjung ke Jakarta", desc: "Barack Obama dan Susilo Bambang Yudhoyono dalam upacara penyambutan di Istana Merdeka.", photo: `${W}/thumb/a/a0/Obama_and_Susilo_Bambang_Yudhoyono_in_arrival_ceremony.jpg/960px-Obama_and_Susilo_Bambang_Yudhoyono_in_arrival_ceremony.jpg` },
  { id: "sts135", date: [2011, 7, 8], name: "Peluncuran terakhir Space Shuttle", desc: "Atlantis (STS-135) lepas landas, penerbangan penutup program pesawat ulang-alik.", photo: `${W}/thumb/c/c6/STS-135_begins_takeoff.jpg/960px-STS-135_begins_takeoff.jpg` },
  { id: "london2012", date: [2012, 7, 27], name: "Pembukaan Olimpiade London", desc: "Adegan cincin Olimpiade dari \"besi cair\" menghujani stadion dengan kembang api.", photo: `${W}/thumb/3/3e/2012_Summer_Olympics_opening_ceremony%2C_Olympic_rings.jpg/960px-2012_Summer_Olympics_opening_ceremony%2C_Olympic_rings.jpg` },
  { id: "gerhana2016", date: [2016, 3, 9], name: "Gerhana Matahari Total di Indonesia", desc: "Korona Matahari terlihat dari Pantai Manggar, Balikpapan.", photo: `${W}/e/ec/Total_Solar_Eclipse%2C_9_March_2016%2C_from_Balikpapan%2C_East_Kalimantan%2C_Indonesia.JPG` },
  { id: "falcon", date: [2018, 2, 6], name: "Peluncuran perdana Falcon Heavy", desc: "Roket berat SpaceX terbang pertama kali membawa sebuah mobil Tesla.", photo: `${W}/thumb/5/59/Falcon_Heavy_Demo_Mission_%2840126461851%29.jpg/960px-Falcon_Heavy_Demo_Mission_%2840126461851%29.jpg` },
  { id: "asiangames", date: [2018, 8, 18], name: "Pembukaan Asian Games Jakarta-Palembang", desc: "Penari dan maskot memeriahkan upacara di Stadion Utama Gelora Bung Karno.", photo: `${W}/f/fc/Asian_Games_2018_opening_by_Tasnim_08.jpg` },
  { id: "notredame", date: [2019, 4, 15], name: "Kebakaran Katedral Notre-Dame", desc: "Api melahap puncak menara katedral Notre-Dame di Paris.", photo: `${W}/thumb/1/12/Fl%C3%A8che_en_feu_-_Spire_on_Fire.jpeg/960px-Fl%C3%A8che_en_feu_-_Spire_on_Fire.jpeg` },
  { id: "dragon", date: [2020, 5, 30], name: "SpaceX Demo-2", desc: "Penerbangan berawak pertama Crew Dragon menuju Stasiun Antariksa Internasional.", photo: `${W}/thumb/d/dd/SpaceX_Demo-2_Launch_%28NHQ202005300044%29.jpg/960px-SpaceX_Demo-2_Launch_%28NHQ202005300044%29.jpg` },
  { id: "biden", date: [2021, 1, 20], name: "Pelantikan Presiden Joe Biden", desc: "Biden mengucapkan sumpah di Capitol, Washington, D.C.", photo: `${W}/thumb/b/bf/Biden_oath_of_office.jpg/960px-Biden_oath_of_office.jpg` },
  { id: "jwst", date: [2021, 12, 25], name: "Peluncuran Teleskop James Webb", desc: "Roket Ariane 5 membawa teleskop James Webb dari Kourou, Guyana Prancis.", photo: `${W}/thumb/7/76/Webb_liftoff_on_Ariane_5_%28webb_liftoff_on_ariane_5_g%29.tiff/lossy-page1-960px-Webb_liftoff_on_Ariane_5_%28webb_liftoff_on_ariane_5_g%29.tiff.jpg` },
  { id: "mandalika", date: [2022, 3, 20], name: "MotoGP perdana di Mandalika", desc: "Para pembalap melaju di lintasan basah pada Grand Prix Indonesia di Lombok.", photo: `${W}/thumb/2/29/MotoGP_di_Sirkuit_Balapan_Pertamina_Mandalika%2C_NTB%2C_Indonesia.jpg/960px-MotoGP_di_Sirkuit_Balapan_Pertamina_Mandalika%2C_NTB%2C_Indonesia.jpg` },
  { id: "funeral", date: [2022, 9, 19], name: "Pemakaman kenegaraan Ratu Elizabeth II", desc: "Peti jenazah ditarik kereta meriam dari Westminster Abbey.", photo: `${W}/thumb/8/8d/Queen_Elizabeth_II%27s_Funeral_and_Procession_%2819.Sep.2022%29_-_15.jpg/960px-Queen_Elizabeth_II%27s_Funeral_and_Procession_%2819.Sep.2022%29_-_15.jpg` },
  { id: "artemis", date: [2022, 11, 16], name: "Peluncuran Artemis I", desc: "Roket SLS dan wahana Orion memulai misi tanpa awak mengelilingi Bulan.", photo: `${W}/thumb/b/b9/Artemis_I_Launch_%28NHQ202211160017%29.jpg/960px-Artemis_I_Launch_%28NHQ202211160017%29.jpg` },
  { id: "coronation2023", date: [2023, 5, 6], name: "Penobatan Raja Charles III", desc: "Arak-arakan Charles III dan Camilla melintasi London pada hari penobatan.", photo: `${W}/thumb/8/81/Coronation_of_Charles_III_and_Camilla_-_King%27s_Procession_%2802%29.jpg/960px-Coronation_of_Charles_III_and_Camilla_-_King%27s_Procession_%2802%29.jpg` },
  { id: "chandrayaan", date: [2023, 7, 14], name: "Peluncuran Chandrayaan-3", desc: "Roket LVM3 membawa wahana India yang kemudian mendarat di dekat kutub selatan Bulan.", photo: `${W}/thumb/c/c5/LVM3_M4%2C_Chandrayaan-3_-_Launch_vehicle_lifting_off_from_the_Second_Launch_Pad_%28SLP%29_of_SDSC-SHAR%2C_Sriharikota_%28edit%29.jpg/960px-LVM3_M4%2C_Chandrayaan-3_-_Launch_vehicle_lifting_off_from_the_Second_Launch_Pad_%28SLP%29_of_SDSC-SHAR%2C_Sriharikota_%28edit%29.jpg` },
  { id: "prabowo", date: [2024, 10, 20], name: "Pelantikan Presiden Prabowo Subianto", desc: "Prabowo menyampaikan pidato pertamanya sebagai presiden di Gedung MPR.", photo: `${W}/thumb/6/64/Prabowo_Subianto_delivers_first_speech_as_President_of_Indonesia_01.jpg/960px-Prabowo_Subianto_delivers_first_speech_as_President_of_Indonesia_01.jpg` },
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
