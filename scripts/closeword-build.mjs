// Generator data CloseWord (lib/closeword-data/vocab.ts + ranks.ts).
//
// Tidak dipakai saat runtime dan tidak butuh dependensi npm (cuma Node >= 18 bawaan).
//
// Cara pakai (dari root repo):
//   node scripts/closeword-build.mjs                 # unduh sumber (sekali, di-cache) lalu tulis data
//   node scripts/closeword-build.mjs --show nasi,kucing   # cetak 30 teratas untuk cek kualitas, tanpa menulis file
//
// Sumber (diunduh ke cache, default %TEMP%/cwembed, ganti lewat env CW_CACHE):
//   - Vektor kata: fastText Common Crawl bahasa Indonesia, cc.id.300.vec.gz
//     https://dl.fbaipublicfiles.com/fasttext/vectors-crawl/cc.id.300.vec.gz (lisensi CC BY-SA 3.0).
//     File diurutkan menurut frekuensi; yang dibaca hanya VEC_LINES baris pertama secara streaming
//     (sekitar 100-150 MB unduhan), tidak pernah seluruh file 1,2 GB.
//   - Kamus: github.com/geovedi/indonesian-wordlist (5 daftar: KBBI3, crawl 2005, indodict, myspell, ivanlanin).
//
// Langkah:
//   1. Kosakata V = token fastText ^[a-z]{3,12}$ yang ada di >= MIN_DICTS kamus (sama dengan aturan
//      WORDS di lib/words.ts), ditambah EXTRA (kata modern/umum yang belum masuk kamus).
//      Kata Inggris/sampah tersaring karena tidak ada di kamus Indonesia.
//   2. Rahasia = SECRETS (60 lama + tambahan), semuanya wajib ada di V.
//   3. Peringkat per rahasia: kemiripan kosinus terhadap seluruh V. Kata kurasi lama (HEADS, 40 pertama
//      dari data lama) yang kosinusnya cukup (peringkat kosinus <= HEAD_MAX_COS_RANK) diberi peringkat
//      efektif gabungan posisi kurasi dan kosinus. Varian imbuhan dari kata rahasia (makan -> makanan,
//      dimakan, ...) dibatasi MAX_AFFIX di posisi atas, sisanya diturunkan.
//   4. Disimpan TOP kata teratas per rahasia (peringkat 2..TOP+1). Kata lain di V = "jauh".
//
// Format keluaran:
//   vocab.ts: export const VOCAB = "kata1 kata2 ..." (urut frekuensi, index = posisi).
//   ranks.ts: export const RANKS: Record<string, string>, tiap nilai = index VOCAB dalam base36
//             lebar tetap 3 karakter, berurutan dari peringkat 2.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import https from "node:https";
import zlib from "node:zlib";
import readline from "node:readline";
import { fileURLToPath } from "node:url";

const CACHE = process.env.CW_CACHE || path.join(os.tmpdir(), "cwembed");
const VEC_URL = "https://dl.fbaipublicfiles.com/fasttext/vectors-crawl/cc.id.300.vec.gz";
const VEC_LINES = 200000; // baris pertama (kata tersering) yang dibaca dari file vektor
const DICT_URL = "https://raw.githubusercontent.com/geovedi/indonesian-wordlist/master/";
const DICTS = [
  "01-kbbi3-2001-sort-alpha.lst",
  "02-crawls-2005-sort-alpha.lst",
  "03-indodict2008-sort-alpha.lst",
  "04-myspell2006-sort-alpha.lst",
  "05-ivanlanin2011-sort-alpha.lst",
];
const MIN_DICTS = 2;
const TOP = 1000;
const HEAD_LEN = 40;
const HEAD_MAX_COS_RANK = 2500;
const MAX_AFFIX = 3;
const RARE = 100000; // peringkat frekuensi fastText; kata lebih jarang sedikit diturunkan
// Kata fungsi: dekat dengan apa saja di vektor, tapi terasa acak sebagai "kata terkait".
const STOP = new Set(`yang dan dari ini itu dengan untuk pada adalah ialah tidak tak akan juga sudah telah bisa dapat
lebih sangat sehingga karena tetapi namun atau jika kalau maka saja hanya masih belum pernah semua setiap begitu
semakin makin terlalu cukup relatif agak paling amat sekali secara oleh bagi tentang seperti sebagai antara harus
perlu mungkin selalu sering kadang hampir sedang lagi pun bahwa agar supaya ketika saat sambil serta lalu kemudian
dalam atas bawah sini sana situ apa siapa mana kapan bagaimana mengapa kenapa para sang sebuah seorang suatu
tersebut yaitu yakni bahkan apalagi meski meskipun walau walaupun sementara hingga sampai sejak tanpa demi
kami kita kamu anda dia mereka beliau aku saya engkau kalian nya pula jadi biar dong sih kok deh lah kah tadi
nanti segala sesuatu banyak sedikit beberapa berbagai lain lainnya sendiri bersama tentu memang justru hal`.split(/\s+/));
const WIDTH = 3; // base36 3 karakter = maks 46655 kata
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "lib", "closeword-data");

// Kata umum yang belum ada di kamus lama tapi wajar ditebak.
const EXTRA = `laptop online game website hijab printer futsal pizza burger smartphone hape whatsapp chat
mall minimarket atm jogging hamster panda villa sneakers sakura mouse flashdisk headset notebook gadget android
youtube facebook instagram selfie vlog podcast email warkop bimbel krl barista luwak toraja gowes pesepeda
rebahan gebetan naksir ortu sms token futsal surfing snorkeling paving webcam speaker desktop internet`;

// Rahasia baru (kata benda/kerja/sifat umum dan konkret).
const NEW_SECRETS = `meja kursi lampu jendela kamar dapur piring gelas garam gula susu telur roti daging sayur pisang
mangga jeruk anjing kuda sapi ikan burung ular gajah harimau monyet semut nyamuk awan salju petir pelangi bintang
langit pulau gempa banjir mata tangan kaki rambut gigi darah ayah bayi teman polisi tentara petani sendok payung
topi dompet pisau kertas pensil surat foto kamera televisi radio lagu film gitar kapal motor jembatan kantor
masjid istana penjara desa bendera hadiah pesta mimpi sedih marah lapar dingin panas manis pedas sakit kaya
bersih emas kayu madu cokelat kue liburan menangis tertawa`;

// 40 kata kurasi pertama dari data lama (part1..3). Kosinus menyaring yang salah (mis. "rice cooker").
const HEADS_TEXT = `
kucing: anjing meong kumis cakar bulu ekor hewan binatang peliharaan piaraan harimau singa macan kelinci tikus burung ikan hamster kura sapi kambing domba kuda babi ayam bebek angsa monyet gajah serigala rubah beruang jerapah zebra badak kera panda hewani mamalia karnivora
rumah: kediaman tempat tinggal hunian gubuk pondok villa vila istana kastil apartemen kontrakan kos asrama flat bungalo mansion indekos pemukiman perumahan kompleks permukiman kampung desa lingkungan tetangga warga penghuni pemilik tuan nyonya keluarga ayah ibu anak kamar ruang ruangan dapur kebun
sekolah: pendidikan belajar murid siswa pelajar guru pengajar kelas pelajaran kurikulum ujian ulangan nilai rapor ijazah lulus kelulusan smp sma smk madrasah pesantren kampus universitas perguruan akademi mahasiswa dosen kuliah taman paud pelatihan kursus les bimbel buku tulis pensil pulpen penghapus
makan: santap menyantap melahap mengunyah menelan menyuap makanan hidangan sajian masakan lauk nasi sayur sayuran buah daging ikan telur tempe tahu roti mie bakso soto sate rendang gado pecel gorengan jajan jajanan camilan kudapan cemilan sarapan siang malam minum lapar kenyang
air: cairan zat banjir hujan sungai danau laut samudra kolam sumur mata sumber embun uap salju kabut tetes tetesan titik minum haus segar dingin panas hangat mendidih beku mencair menguap mengalir arus aliran ombak gelombang riak deras tenang jernih keruh bening
api: nyala nyalakan menyala berkobar kobaran bara arang abu asap panas membara hangus gosong terbakar kebakaran membakar dibakar pembakaran bakar unggun perapian tungku kompor korek geretan lilin obor lentera pelita sumbu minyak bensin gas elpiji spiritus kayu kayubakar ranting daun kering
hutan: rimba belantara alas pepohonan pohon kayu balak tebang menebang penebangan penebang gundul gundulan reboisasi penghijauan hijau rimbun lebat belukar semak rumput lumut jamur paku liana akar cabang ranting daun dedaunan tajuk batang kulit getah damar rotan bambu jati meranti ulin
laut: samudra samudera lautan bahari maritim pantai pesisir tepi pelabuhan teluk selat tanjung pulau kepulauan karang terumbu atol dasar palung kedalaman dalam biru asin garam air ombak gelombang badai topan pasang surut arus riak buih busa angin pelaut nelayan pelayar kapten
kereta: gerbong lokomotif rel jalur stasiun peron tiket karcis masinis kondektur penumpang penumpangnya angkutan transportasi kendaraan perjalanan berpergian bepergian jadwal berangkat tiba terlambat telat ganda sinyal palang perlintasan bel peluit klakson uap diesel listrik krl commuter ekspres argo parahyangan sancaka gajayana
buku: bacaan baca membaca pembaca dibaca kitab pustaka perpustakaan toko gramedia penerbit penerbitan terbit diterbitkan cetak percetakan cetakan edisi jilid halaman lembar bab judul sampul kover punggung isi daftar indeks catatan catat mencatat tulis menulis penulis pengarang penyair novel roman cerpen
kopi: kafein kafe kedai warkop warung secangkir cangkir gelas biji bijikopi sangrai disangrai giling digiling bubuk seduh menyeduh diseduh seduhan saring tubruk arabika robusta liberika luwak gayo toraja kintamani mandailing flores bali jawa sumatra aceh kebun perkebunan petani panen pemetik barista
hujan: gerimis deras lebat badai angin petir kilat guntur halilintar mendung awan gelap berawan basah membasahi kebasahan lembap becek lumpur genangan banjir air tetes tetesan salju embun kabut pelangi payung jas mantel sandal sepatu bot kehujanan berteduh teduh kuyup dingin menggigil
malam: gelap kegelapan petang senja magrib isya larut tengah tengahmalam dini subuh fajar pagi siang sore tidur mimpi bermimpi begadang insomnia ngantuk lelap pulas nyenyak kantuk bangun terjaga istirahat rehat bulan purnama bintang langit kerlip gemintang rembulan gerhana komet meteor galaksi
uang: duit fulus modal harta kekayaan kapital dana kas tunai tabungan simpanan deposito saldo rekening bank atm kartu kredit debit cek giro transfer setoran penarikan tarik setor menabung menyimpan investasi saham obligasi reksadana emas properti bunga cicilan angsuran utang hutang pinjaman
musik: lagu nada nyanyi nyanyian bernyanyi menyanyi penyanyi vokalis vokal suara irama ritme tempo melodi harmoni akor kunci tangga birama not notasi partitur komposisi komposer aransemen lirik syair bait refrain reff alat gitar bas piano keyboard organ biola cello drum gendang
sepatu: alas kaki sandal selop sendal bot sneakers kets olahraga lari berlari jogging futsal sepak bola basket voli bulutangkis tenis senam telapak jari tumit mata betis tungkai kaus kaos tali simpul ikat mengikat membuka lepas melepas memakai dipakai pakai pasang memasang
dokter: tabib medis umum gigi anak spesialis bedah ahli perawat suster bidan mantri apoteker farmasi paramedis tenaga kesehatan sehat sakit penyakit pasien berobat pengobatan obat obatan resep tablet kapsul sirup salep vitamin antibiotik suntik suntikan jarum infus vaksin imunisasi periksa pemeriksaan
kota: perkotaan metropolitan metropolis megapolitan kabupaten provinsi ibu pusat daerah wilayah kecamatan kelurahan kampung desa pinggiran pinggir pedesaan urban urbanisasi penduduk warga populasi padat kepadatan kerumunan ramai riuh sibuk bising macet kemacetan polusi asap debu sampah banjir gedung pencakar langit menara
ayam: unggas jago jantan betina induk anak piyik kuteri kampung potong petelur negeri telur menetas tetas mengerami pengeraman sarang kandang reban peternak peternakan ternak beternak pakan jagung dedak katul pur makan bulu sayap paruh cakar jengger kepala leher ekor kaki jari
ibu: bunda emak mama mami mamah mak umi ibunda kandung induk rumah tangga tiri mertua nenek ayah bapak papa ayahanda ayahku orangtua orang tua ortu keluarga anak putra putri sulung bungsu adik kakak saudara sepupu bibi paman tante kakek cucu menantu
matahari: surya mentari siang terik cahaya sinar panas terbit terbenam senja fajar pagi sore langit cerah bulan bintang planet bumi galaksi tata cakrawala ufuk horizon gerhana kosmos angkasa antariksa orbit api bara sinaran radiasi ultraviolet cuaca musim kemarau kering gersang gerah
gunung: bukit pegunungan puncak lereng kaki tebing lembah jurang pendaki mendaki pendakian dataran tinggi vulkanik gunungapi kawah magma lava letusan erupsi abu merapi semeru bromo rinjani kerinci krakatau tambora agung sindoro sumbing merbabu slamet arjuno salak gede pangrango lawu raung ijen
pasar: toko warung kios lapak los swalayan supermarket minimarket mall pusat grosir eceran pedagang penjual pembeli pelanggan konsumen dagang berdagang perdagangan jual beli menjual membeli tawar menawar tawaran harga murah mahal diskon obral potongan uang kembalian tunai kasir kantong plastik keranjang
pesawat: pesawatnya jet jumbo helikopter balon udara terbang penerbangan bandara bandar landasan pacu terminal tiket boarding check paspor visa imigrasi bagasi koper kabin kokpit pilot kopilot pramugari pramugara awak kru penumpang maskapai garuda lion citilink batik airlines sriwijaya airbus boeing baling
sungai: kali anak bengawan batang aliran alir mengalir arus deras tenang hulu hilir muara delta tepi tepian tebing bantaran daerah air jernih keruh bening banjir meluap luapan surut pasang kering debit curah hujan mata danau laut samudra rawa paya telaga kolam
bunga: kembang kuntum mekar bermekar berkembang putik benang sari mahkota kelopak tangkai daun taman kebun pot vas buket rangkaian karangan hiasan hias tanaman tumbuhan pohon semak perdu rumput mawar melati anggrek kamboja teratai tulip lili sakura dahlia aster kenanga cempaka sedap
telepon: ponsel handphone seluler selular gawai smartphone telpon menelepon menelpon panggilan panggil nomor dering berdering deringan nada sambung angkat mengangkat jawab menjawab hubungi menghubungi kontak genggam hape pesan sms singkat whatsapp telegram chat obrolan aplikasi surel email internet jaringan sinyal operator
sepeda: bersepeda pesepeda gowes menggowes mengayuh kayuh genjot pedal rantai gir roda ban pentil pompa tambal velg jari rem sadel jok setang stang kemudi lampu bel keranjang bagasi standar spatbor reflektor helm sarung tangan sepatu balap gunung lipat bmx fixie federal
jalan: jalanan jalur lintasan rute trotoar gang lorong tol raya setapak sempit lebar aspal beraspal beton conblock paving kerikil tanah berlubang lubang rusak perbaikan pengaspalan perempatan pertigaan simpang persimpangan bundaran putaran lampu merah lalu lintas rambu marka zebra jembatan layang terowongan
hati: perasaan jiwa batin sanubari kalbu nurani rasa emosi sentimen kasih sayang cinta rindu kangen kekasih benci dendam dengki iri cemburu marah geram kesal jengkel sedih duka lara nestapa pilu pedih perih sakit luka kecewa patah retak hancur remuk sembuh obat
tidur: tertidur ketiduran tiduran berbaring rebahan rebah istirahat beristirahat lelap nyenyak pulas terlelap mengantuk ngantuk kantuk menguap uap lelah capek letih penat kelelahan bangun terbangun bangkit terjaga jaga begadang melek insomnia sulit mimpi bermimpi buruk indah igau mengigau mendengkur dengkur ngorok
cinta: kasih sayang asmara rindu cintai mencintai mencinta tercinta dicintai kekasih pacar pacaran pujaan idaman belahan jiwa gebetan naksir suka menyukai jatuh kasmaran mabuk kepayang dimabuk romantis romantika romansa percintaan hubungan pasangan jodoh suami istri kawin nikah menikah pernikahan pengantin lamaran
raja: sultan maharaja baginda paduka tuanku yang mulia ratu permaisuri putri puteri pangeran putra mahkota muda kaisar kesultanan kerajaan kekaisaran monarki monarkis istana keraton puri kastil benteng singgasana takhta tahta emas jubah tongkat cincin scepter pedang tombak panji bendera lambang pusaka
perang: pertempuran pertarungan peperangan tempur bertempur berperang menyerang serangan menyerbu serbuan invasi agresi pendudukan penjajahan penjajah jajahan kolonial kolonialisme imperialisme pertahanan bertahan membela pembelaan melawan perlawanan pemberontak revolusi kudeta gerilya gerilyawan dunia saudara dingin konflik pertikaian sengketa bentrok bentrokan kekerasan kerusuhan
mobil: kendaraan otomobil oto sedan hatchback minibus minivan suv jip pikap truk bus angkot taksi ojek mobilnya bermobil sopir supir pengemudi mengemudi menyetir setir kemudi stir kopling gas rem persneling transmisi matic manual mesin silinder piston radiator aki accu busi karburator
guru: pengajar pendidik pengasuh dosen instruktur pelatih mentor tutor ustaz ustazah kyai wali kelas kepala sekolah rektor dekan murid siswa siswi pelajar peserta didik mahasiswa mahasiswi santri anak belajar pelajaran mengajar ajar mengajarkan diajar pengajaran pembelajaran pendidikan mendidik karakter ilmu pengetahuan
pantai: pesisir tepi laut bibir pesisiran garis tepian lautan samudra ombak gelombang deburan debur buih busa riak pasang surut arus selancar berselancar papan seluncur surfing snorkeling menyelam selam berenang renang berjemur bermain pasir istana kerang cangkang siput karang terumbu ikan bintang
nasi: beras padi gabah sawah petani menanam panen menuai menumbuk giling penggilingan dedak sekam menanak tanak rice cooker magic com dandang kukusan periuk kuali panci wajan tungku kompor pulen pera lembek keras hangat panas dingin basi bubur tim lontong ketupat lemper
kerja: bekerja pekerjaan pekerja karyawan buruh pegawai karier jabatan profesi mata pencaharian usaha berusaha bisnis wirausaha pengusaha perusahaan kantor pabrik bengkel toko proyek tugas tanggung jawab kewajiban jam shift lembur gaji upah honor bonus tunjangan thr cuti libur izin absen absensi
waktu: masa saat ketika kala zaman era periode jangka tempo durasi lama sebentar sekejap sesaat sejenak seketika kini sekarang nanti dulu dahulu lampau silam mendatang depan lalu kemarin besok lusa tadi kelak jam menit detik milidetik tangan dinding pasir weker arloji
bulan: purnama sabit bintang matahari langit malam bumi planet gerhana kalender tahun minggu hari pekan musim cahaya terang gelap angkasa antariksa galaksi satelit orbit teleskop astronomi kosmos semesta surya fajar senja subuh petang pagi siang sore tengah fase baru separuh penuh
angin: topan badai puting beliung taufan siklon sepoi semilir hembus tiup embus bertiup kencang lembut dingin hangat kering lembab musim muson barat timur utara selatan arah kompas layar perahu kapal kincir baling turbin energi listrik pembangkit udara napas oksigen bernapas sesak
batu: kerikil krikil kerak karang cadas padas granit marmer pualam kapur gamping basal andesit obsidian kristal permata berlian intan akik giok mutiara zamrud rubi safir opal topas batuan mineral bijih tambang tambangan galian kuari tebing gunung bukit pegunungan lereng lembah jurang
kebun: taman ladang sawah huma tegalan pekarangan halaman perkebunan lahan tanah petani tani bertani berkebun menanam tanam tanaman tumbuhan pohon bunga buah sayur sayuran bibit benih biji pupuk kompos humus siram menyiram air selang pompa cangkul sekul sekop garu bajak arit
padi: beras gabah nasi menir sekam jerami dedak bulir malai tangkai batang daun rumpun benih bibit semai tanam menanam tandur panen menuai mengetam sabit arit bajak luku garu traktor kerbau sapi sawah petak galengan pematang irigasi saluran air hujan ladang huma
listrik: arus tegangan voltase volt watt ampere daya energi kelistrikan setrum sengatan kabel kawat kutub positif negatif baterai aki batere dinamo generator turbin pembangkit pln gardu trafo travo tiang jaringan saklar stopkontak colokan steker soket sekering sekring mcb meteran token pulsa
komputer: laptop notebook desktop netbook tablet gawai perangkat keras lunak hardware software cpu prosesor memori ram rom disk cakram hard ssd flashdisk usb monitor layar keyboard papan ketik mouse tetikus printer pencetak scanner pemindai webcam speaker mikrofon headset kabel port motherboard
obat: medis medika medicine jamu ramuan racikan resep dokter apoteker apotek apotik farmasi puskesmas klinik rumah sakit perawat bidan pasien penyakit sembuh kesembuhan penyembuhan pengobatan berobat mengobati terapi vaksin vaksinasi suntik suntikan imunisasi infus tablet pil kapsul sirup salep krim tetes
pohon: batang dahan ranting daun akar cabang tajuk kanopi kulit getah kayu balok papan tebang menebang penebangan gergaji kapak tumbang tumbuh tanam menanam bibit benih tunas pucuk semai bonsai perdu semak belukar hutan rimba belantara taman kebun hijau rindang teduh rimbun
tanah: bumi lahan tapak pijakan daratan darat lempung liat pasir kerikil lumpur debu humus gembur subur kering gersang tandus basah becek berlumpur merah hitam kuning gambut aluvial vulkanik kapur humusan pupuk kompos humuskan cangkul sekop gali menggali galian lubang parit sumur
senyum: tersenyum senyuman tertawa tawa ketawa terkekeh kekeh cekikikan terbahak gelak riang ria ceria gembira bahagia senang suka sukacita bangga girang puas lega senyap manis ramah hangat lembut santun sopan bersahabat akrab simpul simpulan seringai nyengir cengir cemberut masam murung sedih
takut: ngeri seram cemas khawatir gelisah resah gentar was waswas panik kaget terkejut gemetar menggigil gugup grogi ragu curiga trauma fobia teror horor mencekam menakutkan mengerikan menyeramkan berani nekat tabah tenang gagah pemberani keberanian pengecut penakut pecundang lari kabur mundur sembunyi
pintu: gerbang gapura gerbangnya pagar daun kusen engsel kunci gembok slot selot palang grendel handel pegangan kenop knop bel lonceng ketuk mengetuk ketukan buka membuka tutup menutup mengunci terbuka tertutup terkunci masuk keluar jalan lorong koridor lobi teras beranda serambi ruang
baju: pakaian busana kemeja kaos kaus blus gaun rok celana jaket sweter jas rompi kebaya batik sarung mukena koko gamis daster piyama seragam toga jubah mantel kostum setelan stelan blazer tuksedo kain bahan katun sutra wol linen denim satin beludru poliester
bola: sepak basket voli kasti tenis golf baseball rugbi pingpong biliar kelereng gawang lapangan gelanggang stadion tendang menendang tendangan umpan operan gol skor menang kalah seri imbang kiper penjaga bek gelandang penyerang striker pemain pelatih wasit hakim garis kartu merah kuning
malas: pemalas kemalasan rajin tekun giat ulet gigih rajinnya lamban lambat lelet santai bersantai bermalas leha rebahan rebah tiduran tidur ngantuk kantuk lesu loyo lemas letih lelah capek jenuh bosan bosen suntuk jemu enggan segan ogah ogahan menunda tunda lalai abai
gelap: kelam pekat redup remang suram muram samar buram hitam legam kelabu hitamnya malam gulita kegelapan petang senja magrib isya subuh larut dini hari tengah bulan purnama bintang tanpa cahaya terang terangi benderang cerah putih silau sinar sorot kilau lampu senter
tinggi: menjulang jangkung semampai langsing ramping panjang pendek rendah mungil kerdil cebol kecil besar luas lebar tebal tipis dalam dangkal jauh dekat atas bawah puncak pucuk ujung ubun tertinggi terendah ketinggian tinggian mendaki naik menanjak tanjakan turun menurun turunan lereng gunung
cepat: kilat laju pesat deras gesit sigap cekatan tangkas lincah lekas segera buru buruburu tergesa gegas terburu mendadak spontan seketika sekejap sebentar sesaat sekilas ringkas singkat lambat pelan lamban perlahan santai tenang kecepatan percepatan akselerasi tempo irama kilometer mil knot jam
besar: raksasa agung akbar kolosal masif jumbo gigantis gemuk tambun gendut subur bongsor bongkah gede gedhe luas lebar lapang megah mewah kuat hebat dahsyat dasyat tinggi panjang tebal berat kecil mungil mini cilik imut kerdil sempit ringan tipis pendek sedang menengah
`;

const words = (s) => s.split(/\s+/).filter(Boolean);
const HEADS = Object.fromEntries(
  HEADS_TEXT.trim().split("\n").map((l) => {
    const [k, v] = l.split(":");
    return [k.trim(), words(v).slice(0, HEAD_LEN)];
  }),
);
const SECRETS = [...new Set([...Object.keys(HEADS), ...words(NEW_SECRETS)])];

// ---------- unduhan (di-cache) ----------
function download(url, file) {
  return new Promise((ok, fail) => {
    https.get(url, (res) => {
      if (res.statusCode !== 200) return fail(new Error(`${url}: HTTP ${res.statusCode}`));
      const out = fs.createWriteStream(file);
      res.pipe(out);
      out.on("finish", () => out.close(ok));
    }).on("error", fail);
  });
}

// Streaming: baca VEC_LINES baris pertama, simpan token ^[a-z]{3,12}$ sebagai Float32 + daftar kata.
function fetchVectors() {
  const bin = path.join(CACHE, "vec.f32");
  const lst = path.join(CACHE, "vec.words");
  if (fs.existsSync(bin) && fs.existsSync(lst)) return Promise.resolve();
  console.log(`streaming ${VEC_LINES} baris dari ${VEC_URL} ...`);
  return new Promise((ok, fail) => {
    const ws = [];
    const fd = fs.openSync(bin + ".tmp", "w");
    const req = https.get(VEC_URL, (res) => {
      const rl = readline.createInterface({ input: res.pipe(zlib.createGunzip()) });
      let i = 0;
      let done = false;
      rl.on("line", (line) => {
        if (done || i++ === 0) return; // baris 0 = header
        if (i > VEC_LINES + 1) {
          done = true;
          rl.close();
          req.destroy();
          return;
        }
        const sp = line.indexOf(" ");
        const w = line.slice(0, sp);
        if (!/^[a-z]{3,12}$/.test(w)) return;
        const v = line.slice(sp + 1).trim().split(" ").map(Number);
        if (v.length !== 300) return;
        ws.push(`${w}\t${i - 1}`);
        fs.writeSync(fd, Buffer.from(new Float32Array(v).buffer));
      });
      rl.on("close", () => {
        fs.closeSync(fd);
        fs.renameSync(bin + ".tmp", bin);
        fs.writeFileSync(lst, ws.join("\n"));
        ok();
      });
    });
    req.on("error", (e) => (e.code === "ECONNRESET" ? null : fail(e)));
  });
}

async function main() {
  const showArg = process.argv.indexOf("--show");
  const show = showArg > 0 ? process.argv[showArg + 1].split(",") : null;
  fs.mkdirSync(CACHE, { recursive: true });
  for (const f of DICTS) {
    const p = path.join(CACHE, f);
    if (!fs.existsSync(p)) await download(DICT_URL + f, p);
  }
  await fetchVectors();

  // Kamus: hitung di berapa daftar sebuah kata muncul.
  const cnt = new Map();
  for (const f of DICTS)
    for (const w of new Set(fs.readFileSync(path.join(CACHE, f), "utf8").split(/\r?\n/).map((s) => s.trim().toLowerCase())))
      if (w) cnt.set(w, (cnt.get(w) || 0) + 1);
  const extra = new Set(words(EXTRA));

  // Vektor
  const lines = fs.readFileSync(path.join(CACHE, "vec.words"), "utf8").split("\n").map((l) => l.split("\t"));
  const raw = lines.map((l) => l[0]);
  const freqOf = new Map(lines.map(([w, r]) => [w, Number(r)]));
  const buf = fs.readFileSync(path.join(CACHE, "vec.f32"));
  const all = new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
  const V = []; // urut frekuensi (urutan file vektor)
  const rows = [];
  raw.forEach((w, i) => {
    if ((cnt.get(w) || 0) >= MIN_DICTS || extra.has(w)) {
      V.push(w);
      rows.push(i);
    }
  });
  const D = 300;
  const M = new Float32Array(V.length * D);
  rows.forEach((r, j) => {
    let n = 0;
    for (let k = 0; k < D; k++) n += all[r * D + k] ** 2;
    n = Math.sqrt(n) || 1;
    for (let k = 0; k < D; k++) M[j * D + k] = all[r * D + k] / n;
  });
  const idx = new Map(V.map((w, i) => [w, i]));
  console.log(`V = ${V.length} kata, rahasia = ${SECRETS.length}`);
  const missing = SECRETS.filter((s) => !idx.has(s));
  if (missing.length) throw new Error(`rahasia tidak ada di V: ${missing.join(" ")}`);

  const ranks = {};
  for (const s of show ?? SECRETS) {
    const list = rank(s, V, M, idx, freqOf);
    if (show) console.log(`\n${s}: ${list.slice(0, 30).join(" ")}`);
    ranks[s] = list.slice(0, TOP);
  }
  if (show) return;

  const vocabTs =
    "// Dibuat oleh scripts/closeword-build.mjs, jangan diedit manual.\n" +
    "// Kosakata tebakan CloseWord (urut frekuensi fastText cc.id.300); index dipakai ranks.ts.\n" +
    `export const VOCAB = "${V.join(" ")}";\n`;
  const ranksTs =
    "// Dibuat oleh scripts/closeword-build.mjs, jangan diedit manual.\n" +
    `// Per rahasia: ${TOP} kata terdekat (peringkat 2..${TOP + 1}), tiap kata = index VOCAB base36 ${WIDTH} karakter.\n` +
    "export const RANKS: Record<string, string> = {\n" +
    SECRETS.map((s) => `  ${s}: "${ranks[s].map((w) => idx.get(w).toString(36).padStart(WIDTH, "0")).join("")}",`).join("\n") +
    "\n};\n";
  fs.writeFileSync(path.join(OUT, "vocab.ts"), vocabTs);
  fs.writeFileSync(path.join(OUT, "ranks.ts"), ranksTs);
  console.log(`vocab.ts ${vocabTs.length} B, ranks.ts ${ranksTs.length} B`);
}

// Varian imbuhan sederhana dari rahasia (makan -> dimakan, makanan, pemakan ...).
function affixOf(s, w) {
  if (w === s) return false;
  if (s.length >= 4 && (w.includes(s) || (w.length >= 4 && s.includes(w)))) return true;
  return new RegExp(`^(me|mem|men|meng|meny|ber|be|di|ter|pe|pem|pen|peng|per|ke|se)?${s}(an|kan|i|nya|lah|kah|ku|mu)?$`).test(w);
}

function rank(s, V, M, idx, freqOf) {
  const D = 300;
  const si = idx.get(s);
  const cos = new Float32Array(V.length);
  for (let j = 0; j < V.length; j++) {
    let d = 0;
    for (let k = 0; k < D; k++) d += M[si * D + k] * M[j * D + k];
    cos[j] = d;
  }
  const order = [...V.keys()].filter((j) => j !== si).sort((a, b) => cos[b] - cos[a]);
  const cosRank = new Map(order.map((j, r) => [j, r + 1]));
  // Peringkat efektif: kosinus, tapi varian imbuhan setelah MAX_AFFIX pertama diturunkan,
  // dan kata kurasi lama boleh naik ke sekitar posisi kurasinya.
  const eff = new Map();
  let affix = 0;
  for (const j of order) {
    const w = V[j];
    let r = cosRank.get(j);
    const clitic = /(nya|ku|mu)$/.test(w) && idx.has(w.replace(/(nya|ku|mu)$/, ""));
    if (STOP.has(w)) r = Infinity; // tidak disimpan -> "jauh"
    else if (clitic) r = r * 5 + 300;
    else if (affixOf(s, w) && ++affix > MAX_AFFIX) r = r * 4 + 50;
    else if (freqOf.get(w) > RARE) r = r * 1.6 + 10; // kata langka dgn kosinus tinggi sering varian/salah ketik
    eff.set(j, r);
  }
  const head = (HEADS[s] ?? []).filter((w) => idx.has(w) && w !== s);
  head.forEach((w, p) => {
    const j = idx.get(w);
    const r = cosRank.get(j);
    if (r > HEAD_MAX_COS_RANK) return;
    eff.set(j, Math.min(eff.get(j), Math.sqrt((p + 1) * r)));
  });
  return order.sort((a, b) => eff.get(a) - eff.get(b) || cos[b] - cos[a]).map((j) => V[j]);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
