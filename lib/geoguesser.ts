// Logika GeoGuesser: 5 ronde menebak lokasi sebuah foto panorama di peta dunia.
//
// Foto, bukan Street View: embed Street View tanpa kunci API
// (maps?layer=c&cbll=..&output=svembed) sekarang dialihkan Google ke
// maps/embed biasa dan parameter panorama-nya dibuang, jadi yang tampil cuma
// peta datar. Karena itu dipakai foto landmark dari Wikimedia Commons yang
// URL-nya sudah diverifikasi ada (lihat tests/test-geoguesser.ts).
//
// Ronde tersegel (GEOGUESSER): tempat dari seed rahasia; foto dikirim lewat /api/run/photo (URL Wikimedia
// tidak sampai ke klien), pin tiap ronde dinilai server dan lokasi asli baru dibuka setelah menebak.
import { haversineKm } from "./geo/map";
import { rng, type Seed } from "./rng";
import type { Verifier } from "./runs/types";

export const ROUNDS = 5;
/** Poin maksimum satu ronde (tepat di titik lokasi). */
export const MAX_ROUND_POINTS = 5000;
export const MAX_TOTAL = ROUNDS * MAX_ROUND_POINTS;

const W = "https://upload.wikimedia.org/wikipedia/commons";

export type Place = {
  id: string;
  /** Nama tempat dalam bahasa Indonesia. */
  name: string;
  /** Kode negara alpha-2 (untuk ditampilkan setelah ronde selesai). */
  country: string;
  lat: number;
  lng: number;
  /** Foto lanskap/landmark dari Wikimedia Commons (URL terverifikasi). */
  photo: string;
};

export const PLACES: Place[] = [
  { id: "eiffel", name: "Menara Eiffel", country: "FR", lat: 48.8584, lng: 2.2945, photo: `${W}/thumb/8/85/Tour_Eiffel_Wikimedia_Commons_%28cropped%29.jpg/960px-Tour_Eiffel_Wikimedia_Commons_%28cropped%29.jpg` },
  { id: "colosseum", name: "Colosseum", country: "IT", lat: 41.8902, lng: 12.4922, photo: `${W}/thumb/d/de/Colosseo_2020.jpg/960px-Colosseo_2020.jpg` },
  { id: "tajmahal", name: "Taj Mahal", country: "IN", lat: 27.1751, lng: 78.0421, photo: `${W}/thumb/1/1d/Taj_Mahal_%28Edited%29.jpeg/960px-Taj_Mahal_%28Edited%29.jpeg` },
  { id: "greatwall", name: "Tembok Besar Tiongkok", country: "CN", lat: 40.6769, lng: 117.2444, photo: `${W}/thumb/2/23/The_Great_Wall_of_China_at_Jinshanling-edit.jpg/960px-The_Great_Wall_of_China_at_Jinshanling-edit.jpg` },
  { id: "machupicchu", name: "Machu Picchu", country: "PE", lat: -13.1631, lng: -72.545, photo: `${W}/thumb/b/bb/Machu_Picchu%2C_2023_%28012%29.jpg/960px-Machu_Picchu%2C_2023_%28012%29.jpg` },
  { id: "christ", name: "Patung Kristus Penebus", country: "BR", lat: -22.9519, lng: -43.2105, photo: `${W}/thumb/4/4f/Christ_the_Redeemer_-_Cristo_Redentor.jpg/960px-Christ_the_Redeemer_-_Cristo_Redentor.jpg` },
  { id: "sydneyopera", name: "Opera House Sydney", country: "AU", lat: -33.8568, lng: 151.2153, photo: `${W}/thumb/3/38/Sydney_opera_house_side_view.jpg/960px-Sydney_opera_house_side_view.jpg` },
  { id: "liberty", name: "Patung Liberty", country: "US", lat: 40.6892, lng: -74.0445, photo: `${W}/thumb/8/89/Front_view_of_Statue_of_Liberty_%28cropped%29.jpg/960px-Front_view_of_Statue_of_Liberty_%28cropped%29.jpg` },
  { id: "bigben", name: "Big Ben", country: "GB", lat: 51.5007, lng: -0.1246, photo: `${W}/thumb/0/05/Elizabeth_Tower_and_the_north_front_of_the_Palace_of_Westminster%2C_London.jpg/960px-Elizabeth_Tower_and_the_north_front_of_the_Palace_of_Westminster%2C_London.jpg` },
  { id: "towerbridge", name: "Tower Bridge", country: "GB", lat: 51.5055, lng: -0.0754, photo: `${W}/thumb/5/59/Tower_Bridge_at_Dawn.jpg/960px-Tower_Bridge_at_Dawn.jpg` },
  { id: "sagrada", name: "Sagrada Família", country: "ES", lat: 41.4036, lng: 2.1744, photo: `${W}/thumb/2/23/Fachada_de_la_Sagrada_Familia_-_2026_-_a.jpg/960px-Fachada_de_la_Sagrada_Familia_-_2026_-_a.jpg` },
  { id: "acropolis", name: "Akropolis Athena", country: "GR", lat: 37.9715, lng: 23.7267, photo: `${W}/thumb/2/2c/1029_Acropolis_of_Athens_in_Greece_at_night_Photo_by_Giles_Laurent.jpg/960px-1029_Acropolis_of_Athens_in_Greece_at_night_Photo_by_Giles_Laurent.jpg` },
  { id: "hagia", name: "Hagia Sophia", country: "TR", lat: 41.0086, lng: 28.9802, photo: `${W}/thumb/4/4a/Hagia_Sophia_%28228968325%29.jpeg/960px-Hagia_Sophia_%28228968325%29.jpeg` },
  { id: "burj", name: "Burj Khalifa", country: "AE", lat: 25.1972, lng: 55.2744, photo: `${W}/thumb/a/a6/Burj_Khalifa_%2816260269606%29.jpg/960px-Burj_Khalifa_%2816260269606%29.jpg` },
  { id: "petra", name: "Petra", country: "JO", lat: 30.338, lng: 35.4312, photo: `${W}/thumb/e/e8/Al_Deir_Petra.JPG/960px-Al_Deir_Petra.JPG` },
  { id: "borobudur", name: "Candi Borobudur", country: "ID", lat: -7.6079, lng: 110.2038, photo: `${W}/thumb/2/25/Pradaksina.jpg/960px-Pradaksina.jpg` },
  { id: "prambanan", name: "Candi Prambanan", country: "ID", lat: -7.752, lng: 110.4915, photo: `${W}/thumb/6/66/Yogyakarta_Indonesia_Prambanan-temple-complex-02.jpg/960px-Yogyakarta_Indonesia_Prambanan-temple-complex-02.jpg` },
  { id: "tanahlot", name: "Pura Tanah Lot", country: "ID", lat: -8.6212, lng: 115.0868, photo: `${W}/thumb/8/8d/TanahLot_2014.JPG/960px-TanahLot_2014.JPG` },
  { id: "bromo", name: "Gunung Bromo", country: "ID", lat: -7.9425, lng: 112.953, photo: `${W}/thumb/8/8e/Bromo-Semeru-Batok-Widodaren.jpg/960px-Bromo-Semeru-Batok-Widodaren.jpg` },
  { id: "kuta", name: "Pantai Kuta", country: "ID", lat: -8.718, lng: 115.1686, photo: `${W}/thumb/f/fe/Kuta_Beach_%286924448550%29.jpg/960px-Kuta_Beach_%286924448550%29.jpg` },
  { id: "toba", name: "Danau Toba", country: "ID", lat: 2.6845, lng: 98.8756, photo: `${W}/thumb/c/c4/Lake_Toba_and_the_surrounding_hills.jpg/960px-Lake_Toba_and_the_surrounding_hills.jpg` },
  { id: "angkor", name: "Angkor Wat", country: "KH", lat: 13.4125, lng: 103.867, photo: `${W}/thumb/4/41/Angkor_Wat.jpg/960px-Angkor_Wat.jpg` },
  { id: "goldengate", name: "Jembatan Golden Gate", country: "US", lat: 37.8199, lng: -122.4783, photo: `${W}/thumb/b/bf/Golden_Gate_Bridge_as_seen_from_Battery_East.jpg/960px-Golden_Gate_Bridge_as_seen_from_Battery_East.jpg` },
  { id: "grandcanyon", name: "Grand Canyon", country: "US", lat: 36.1069, lng: -112.1129, photo: `${W}/thumb/3/31/Canyon_River_Tree_%28165872763%29.jpeg/960px-Canyon_River_Tree_%28165872763%29.jpeg` },
  { id: "fuji", name: "Gunung Fuji", country: "JP", lat: 35.3606, lng: 138.7274, photo: `${W}/thumb/f/f8/View_of_Mount_Fuji_from_%C5%8Cwakudani_20211202.jpg/960px-View_of_Mount_Fuji_from_%C5%8Cwakudani_20211202.jpg` },
  { id: "kinkakuji", name: "Kinkaku-ji", country: "JP", lat: 35.0394, lng: 135.7292, photo: `${W}/thumb/0/0f/Golden_Pavilion_Kinkaku-ji_water_mirror_2024.jpg/960px-Golden_Pavilion_Kinkaku-ji_water_mirror_2024.jpg` },
  { id: "shibuya", name: "Persimpangan Shibuya", country: "JP", lat: 35.6595, lng: 139.7004, photo: `${W}/thumb/8/88/Shibuya_Crossing%2C_Aerial.jpg/960px-Shibuya_Crossing%2C_Aerial.jpg` },
  { id: "marinabay", name: "Marina Bay Sands", country: "SG", lat: 1.2834, lng: 103.8607, photo: `${W}/thumb/c/c7/Marina_Bay_Sands_%28I%29.jpg/960px-Marina_Bay_Sands_%28I%29.jpg` },
  { id: "merlion", name: "Merlion", country: "SG", lat: 1.2868, lng: 103.8545, photo: `${W}/thumb/2/2e/Singapore_Skyline_2019-10.jpg/960px-Singapore_Skyline_2019-10.jpg` },
  { id: "petronas", name: "Menara Petronas", country: "MY", lat: 3.1578, lng: 101.7117, photo: `${W}/thumb/8/85/Petronas_Panorama_II.jpg/960px-Petronas_Panorama_II.jpg` },
  { id: "grandpalace", name: "Grand Palace Bangkok", country: "TH", lat: 13.75, lng: 100.4913, photo: `${W}/thumb/c/c7/0005574_-_Wat_Phra_Kaew_006.jpg/960px-0005574_-_Wat_Phra_Kaew_006.jpg` },
  { id: "halong", name: "Teluk Ha Long", country: "VN", lat: 20.8594, lng: 107.0804, photo: `${W}/thumb/7/79/Ha_Long_Bay_in_2019.jpg/960px-Ha_Long_Bay_in_2019.jpg` },
  { id: "gatewayindia", name: "Gateway of India", country: "IN", lat: 18.922, lng: 72.8347, photo: `${W}/thumb/3/3a/Mumbai_03-2016_30_Gateway_of_India.jpg/960px-Mumbai_03-2016_30_Gateway_of_India.jpg` },
  { id: "timessquare", name: "Times Square", country: "US", lat: 40.758, lng: -73.9855, photo: `${W}/thumb/4/47/New_york_times_square-terabass.jpg/960px-New_york_times_square-terabass.jpg` },
  { id: "niagara", name: "Air Terjun Niagara", country: "CA", lat: 43.0799, lng: -79.0747, photo: `${W}/thumb/a/ab/3Falls_Niagara.jpg/960px-3Falls_Niagara.jpg` },
  { id: "chichen", name: "Chichén Itzá", country: "MX", lat: 20.6843, lng: -88.5678, photo: `${W}/thumb/5/51/Chichen_Itza_3.jpg/960px-Chichen_Itza_3.jpg` },
  { id: "moai", name: "Moai Ahu Tongariki", country: "CL", lat: -27.1258, lng: -109.2769, photo: `${W}/thumb/4/41/Ahu-Tongariki-from-south-west-2013.jpg/960px-Ahu-Tongariki-from-south-west-2013.jpg` },
  { id: "uyuni", name: "Salar de Uyuni", country: "BO", lat: -20.1338, lng: -67.4891, photo: `${W}/4/4a/Salar_Uyuni_au01.jpg` },
  { id: "perito", name: "Gletser Perito Moreno", country: "AR", lat: -50.4967, lng: -73.1377, photo: `${W}/thumb/c/c8/Perito_Moreno_Glacier_2023.jpg/960px-Perito_Moreno_Glacier_2023.jpg` },
  { id: "iguazu", name: "Air Terjun Iguazú", country: "BR", lat: -25.6953, lng: -54.4367, photo: `${W}/thumb/9/91/Aerial_Foz_de_Igua%C3%A7u_26_Nov_2005.jpg/960px-Aerial_Foz_de_Igua%C3%A7u_26_Nov_2005.jpg` },
  { id: "tablemountain", name: "Table Mountain", country: "ZA", lat: -33.9628, lng: 18.4098, photo: `${W}/thumb/5/5e/CT_-_Lion%27s_Head_and_Table_Mountain_from_Signal_Hill%2C_Cape_Town%2C_South_Africa%2C_2017.jpg/960px-CT_-_Lion%27s_Head_and_Table_Mountain_from_Signal_Hill%2C_Cape_Town%2C_South_Africa%2C_2017.jpg` },
  { id: "giza", name: "Piramida Giza", country: "EG", lat: 29.9792, lng: 31.1342, photo: `${W}/thumb/9/96/Pyramids_of_the_Giza_Necropolis.jpg/960px-Pyramids_of_the_Giza_Necropolis.jpg` },
  { id: "bluemosque", name: "Masjid Sultan Ahmed", country: "TR", lat: 41.0054, lng: 28.9768, photo: `${W}/thumb/0/03/Istanbul_%2834223582516%29_%28cropped%29.jpg/960px-Istanbul_%2834223582516%29_%28cropped%29.jpg` },
  { id: "neuschwanstein", name: "Kastel Neuschwanstein", country: "DE", lat: 47.5576, lng: 10.7498, photo: `${W}/thumb/e/ef/Schloss_Neuschwanstein_%2845_mm%29.jpg/960px-Schloss_Neuschwanstein_%2845_mm%29.jpg` },
  { id: "oia", name: "Oia, Santorini", country: "GR", lat: 36.4618, lng: 25.3753, photo: `${W}/thumb/3/37/Oia_sunset_-_panoramio_%282%29.jpg/960px-Oia_sunset_-_panoramio_%282%29.jpg` },
  { id: "trevi", name: "Air Mancur Trevi", country: "IT", lat: 41.9009, lng: 12.4833, photo: `${W}/thumb/c/c7/Trevi_Fountain_-_Roma.jpg/960px-Trevi_Fountain_-_Roma.jpg` },
  { id: "brandenburg", name: "Gerbang Brandenburg", country: "DE", lat: 52.5163, lng: 13.3777, photo: `${W}/thumb/a/a6/Brandenburger_Tor_abends.jpg/960px-Brandenburger_Tor_abends.jpg` },
  { id: "redsquare", name: "Lapangan Merah", country: "RU", lat: 55.7539, lng: 37.6208, photo: `${W}/thumb/e/ee/Kremlin_and_Red_Square.1.jpg/960px-Kremlin_and_Red_Square.1.jpg` },
  { id: "rinjani", name: "Gunung Rinjani", country: "ID", lat: -8.4139, lng: 116.4578, photo: `${W}/thumb/4/4c/KAGAGAHAN_RIJANI.jpg/960px-KAGAGAHAN_RIJANI.jpg` },
  { id: "bunaken", name: "Taman Laut Bunaken", country: "ID", lat: 1.62, lng: 124.76, photo: `${W}/thumb/6/6b/Bunaken01.JPG/960px-Bunaken01.JPG` },
  { id: "kelimutu", name: "Danau Kelimutu", country: "ID", lat: -8.7667, lng: 121.8167, photo: `${W}/thumb/2/2b/Kelimutu_Crater_Lake.jpg/960px-Kelimutu_Crater_Lake.jpg` },
  { id: "baiturrahman", name: "Masjid Raya Baiturrahman", country: "ID", lat: 5.5536, lng: 95.3172, photo: `${W}/thumb/4/47/Meuseujid_Raya_Baiturrahman_.jpg/960px-Meuseujid_Raya_Baiturrahman_.jpg` },
  { id: "jamgadang", name: "Jam Gadang", country: "ID", lat: -0.3052, lng: 100.3696, photo: `${W}/thumb/4/48/Jam_Gadang%2C_Bukittinggi%2C_2016-02-12_01.jpg/960px-Jam_Gadang%2C_Bukittinggi%2C_2016-02-12_01.jpg` },
  { id: "ampera", name: "Jembatan Ampera", country: "ID", lat: -2.9917, lng: 104.7635, photo: `${W}/thumb/7/76/Ampera_Bridge_at_Night%2C_Palembang.jpg/960px-Ampera_Bridge_at_Night%2C_Palembang.jpg` },
  { id: "tanjungtinggi", name: "Pantai Tanjung Tinggi", country: "ID", lat: -2.5515, lng: 107.7137, photo: `${W}/thumb/c/ce/Pantai_Tanjung_Tinggi_Belitung_02.jpg/960px-Pantai_Tanjung_Tinggi_Belitung_02.jpg` },
  { id: "krakatau", name: "Gunung Anak Krakatau", country: "ID", lat: -6.102, lng: 105.423, photo: `${W}/thumb/2/22/Anak_krakatau_sebelum_tsunami.jpg/960px-Anak_krakatau_sebelum_tsunami.jpg` },
  { id: "barelang", name: "Jembatan Barelang", country: "ID", lat: 0.9817, lng: 104.0417, photo: `${W}/thumb/4/46/Jembatan_Tengku_Fisabilillah_%28jembatan_I%29.jpg/960px-Jembatan_Tengku_Fisabilillah_%28jembatan_I%29.jpg` },
  { id: "muarojambi", name: "Candi Muaro Jambi", country: "ID", lat: -1.4774, lng: 103.6682, photo: `${W}/thumb/6/60/Candi_Muaro_Jambi_di_siang_hari.jpg/960px-Candi_Muaro_Jambi_di_siang_hari.jpg` },
  { id: "muaratakus", name: "Candi Muara Takus", country: "ID", lat: 0.3356, lng: 100.642, photo: `${W}/thumb/a/a8/003_Site_from_South-West_%2838244920665%29.jpg/960px-003_Site_from_South-West_%2838244920665%29.jpg` },
  { id: "marlborough", name: "Benteng Marlborough", country: "ID", lat: -3.7871, lng: 102.2518, photo: `${W}/thumb/5/59/Front_gate_of_Fort_Marlborough%2C_Bengkulu_2015-04-19_02.jpg/960px-Front_gate_of_Fort_Marlborough%2C_Bengkulu_2015-04-19_02.jpg` },
  { id: "fatahillah", name: "Museum Fatahillah", country: "ID", lat: -6.135, lng: 106.8131, photo: `${W}/thumb/7/72/Batavia_City_Hall_%28Jakarta_History_Museum%29_Fatahillah_Square_%282025%29_-_img_02.jpg/960px-Batavia_City_Hall_%28Jakarta_History_Museum%29_Fatahillah_Square_%282025%29_-_img_02.jpg` },
  { id: "gedungsate", name: "Gedung Sate", country: "ID", lat: -6.9025, lng: 107.6187, photo: `${W}/thumb/4/4c/Gedung_Sate_Oktober_2024_-_Rahmatdenas.jpg/960px-Gedung_Sate_Oktober_2024_-_Rahmatdenas.jpg` },
  { id: "kawahputih", name: "Kawah Putih", country: "ID", lat: -7.1662, lng: 107.4021, photo: `${W}/thumb/3/35/Kawah_Putih_Lake_from_the_viewing_platform%2C_Bandung_Regency%2C_2014-08-21.jpg/960px-Kawah_Putih_Lake_from_the_viewing_platform%2C_Bandung_Regency%2C_2014-08-21.jpg` },
  { id: "lawangsewu", name: "Lawang Sewu", country: "ID", lat: -6.984, lng: 110.4106, photo: `${W}/thumb/e/e8/Lawang_sewu_semarang.jpg/960px-Lawang_sewu_semarang.jpg` },
  { id: "ijen", name: "Kawah Ijen", country: "ID", lat: -8.0628, lng: 114.2619, photo: `${W}/thumb/1/16/Sulfur_mining_in_Kawah_Ijen_-_Indonesia_-_20110608.jpg/960px-Sulfur_mining_in_Kawah_Ijen_-_Indonesia_-_20110608.jpg` },
  { id: "ulundanu", name: "Pura Ulun Danu Bratan", country: "ID", lat: -8.2753, lng: 115.1664, photo: `${W}/thumb/7/77/Pura_Ulun_Danu_Bratan%2C_2022.jpg/960px-Pura_Ulun_Danu_Bratan%2C_2022.jpg` },
  { id: "padar", name: "Pulau Padar", country: "ID", lat: -8.654, lng: 119.574, photo: `${W}/thumb/a/a5/Pulau_Padar_1.jpg/960px-Pulau_Padar_1.jpg` },
  { id: "waerebo", name: "Desa Wae Rebo", country: "ID", lat: -8.77, lng: 120.2842, photo: `${W}/thumb/d/d5/Wae_Rebo_di_Pagi_Hari.jpg/960px-Wae_Rebo_di_Pagi_Hari.jpg` },
  { id: "tanjungputing", name: "Taman Nasional Tanjung Puting", country: "ID", lat: -3.05, lng: 111.95, photo: `${W}/thumb/6/6c/Tanjung-Puting90153.jpg/960px-Tanjung-Puting90153.jpg` },
  { id: "samarinda", name: "Islamic Center Samarinda", country: "ID", lat: -0.5025, lng: 117.1199, photo: `${W}/thumb/4/48/Islamic_Centre_Samarinda_by_bloesafir_-_panoramio.jpg/960px-Islamic_Centre_Samarinda_by_bloesafir_-_panoramio.jpg` },
  { id: "rotterdam", name: "Benteng Rotterdam", country: "ID", lat: -5.134, lng: 119.4054, photo: `${W}/thumb/e/e0/Fort_Rotterdam%2C_Makassar%2C_Indonesia_-_20100227-02.jpg/960px-Fort_Rotterdam%2C_Makassar%2C_Indonesia_-_20100227-02.jpg` },
  { id: "belgica", name: "Benteng Belgica", country: "ID", lat: -4.5261, lng: 129.8989, photo: `${W}/thumb/4/43/Fort_Belgica_%2848250814991%29.jpg/960px-Fort_Belgica_%2848250814991%29.jpg` },
  { id: "sentani", name: "Danau Sentani", country: "ID", lat: -2.61, lng: 140.56, photo: `${W}/thumb/1/1a/Sentani_Lake.jpg/960px-Sentani_Lake.jpg` },
  { id: "stonehenge", name: "Stonehenge", country: "GB", lat: 51.1789, lng: -1.8261, photo: `${W}/thumb/3/3c/Stonehenge2007_07_30.jpg/960px-Stonehenge2007_07_30.jpg` },
  { id: "montsaintmichel", name: "Mont Saint-Michel", country: "FR", lat: 48.636, lng: -1.511, photo: `${W}/thumb/7/78/Mont-Saint-Michel_vu_du_ciel.jpg/960px-Mont-Saint-Michel_vu_du_ciel.jpg` },
  { id: "pisa", name: "Menara Miring Pisa", country: "IT", lat: 43.7231, lng: 10.3964, photo: `${W}/thumb/4/4b/Italy_-_Pisa_-_Leaning_Tower.jpg/960px-Italy_-_Pisa_-_Leaning_Tower.jpg` },
  { id: "rialto", name: "Jembatan Rialto", country: "IT", lat: 45.438, lng: 12.336, photo: `${W}/thumb/0/0b/Rialto_2025_4.jpg/960px-Rialto_2025_4.jpg` },
  { id: "stpeter", name: "Basilika Santo Petrus", country: "VA", lat: 41.9022, lng: 12.4533, photo: `${W}/thumb/f/f5/Basilica_di_San_Pietro_in_Vaticano_September_2015-1a.jpg/960px-Basilica_di_San_Pietro_in_Vaticano_September_2015-1a.jpg` },
  { id: "matterhorn", name: "Gunung Matterhorn", country: "CH", lat: 45.9764, lng: 7.6586, photo: `${W}/thumb/6/60/Matterhorn_from_Domh%C3%BCtte_-_2.jpg/960px-Matterhorn_from_Domh%C3%BCtte_-_2.jpg` },
  { id: "atomium", name: "Atomium", country: "BE", lat: 50.8947, lng: 4.3411, photo: `${W}/thumb/6/67/The_Atomium_during_civil_twilight_%28DSCF1135%29.jpg/960px-The_Atomium_during_civil_twilight_%28DSCF1135%29.jpg` },
  { id: "budapest", name: "Gedung Parlemen Hungaria", country: "HU", lat: 47.5069, lng: 19.0456, photo: `${W}/thumb/9/99/Hungarian_Parliament_Building_from_across_the_Danube%2C_2025-01-11.jpg/960px-Hungarian_Parliament_Building_from_across_the_Danube%2C_2025-01-11.jpg` },
  { id: "alhambra", name: "Alhambra", country: "ES", lat: 37.1775, lng: -3.59, photo: `${W}/thumb/1/1e/Granada_-_View_from_Mirador_de_San_Nicol%C3%A1s_-_02.jpg/960px-Granada_-_View_from_Mirador_de_San_Nicol%C3%A1s_-_02.jpg` },
  { id: "belem", name: "Menara Belém", country: "PT", lat: 38.6917, lng: -9.2161, photo: `${W}/thumb/6/65/Torre_Bel%C3%A9m_April_2009-4a.jpg/960px-Torre_Bel%C3%A9m_April_2009-4a.jpg` },
  { id: "bran", name: "Kastel Bran", country: "RO", lat: 45.515, lng: 25.3672, photo: `${W}/thumb/1/17/Castelul_Bran2.jpg/960px-Castelul_Bran2.jpg` },
  { id: "geiranger", name: "Geirangerfjord", country: "NO", lat: 62.121, lng: 7.129, photo: `${W}/thumb/4/46/Geirangerfjord_.jpg/960px-Geirangerfjord_.jpg` },
  { id: "hallstatt", name: "Desa Hallstatt", country: "AT", lat: 47.562, lng: 13.649, photo: `${W}/thumb/b/b0/Hallstatt_-_Zentrum_.JPG/960px-Hallstatt_-_Zentrum_.JPG` },
  { id: "dubrovnik", name: "Kota Tua Dubrovnik", country: "HR", lat: 42.6403, lng: 18.1083, photo: `${W}/thumb/1/1b/Dubrovnik_s_24.jpg/960px-Dubrovnik_s_24.jpg` },
  { id: "forbidden", name: "Kota Terlarang", country: "CN", lat: 39.9158, lng: 116.3908, photo: `${W}/thumb/e/ef/The_Forbidden_City_-_View_from_Coal_Hill.jpg/960px-The_Forbidden_City_-_View_from_Coal_Hill.jpg` },
  { id: "potala", name: "Istana Potala", country: "CN", lat: 29.6578, lng: 91.1169, photo: `${W}/thumb/4/4f/Potala.jpg/960px-Potala.jpg` },
  { id: "gyeongbok", name: "Istana Gyeongbokgung", country: "KR", lat: 37.5799, lng: 126.977, photo: `${W}/thumb/6/63/%EA%B4%91%ED%99%94%EB%AC%B8_%EC%9B%94%EB%8C%80.jpg/960px-%EA%B4%91%ED%99%94%EB%AC%B8_%EC%9B%94%EB%8C%80.jpg` },
  { id: "sigiriya", name: "Sigiriya", country: "LK", lat: 7.9569, lng: 80.7597, photo: `${W}/thumb/e/e6/Sigiriya_%28141688197%29.jpeg/960px-Sigiriya_%28141688197%29.jpeg` },
  { id: "goldentemple", name: "Kuil Emas Amritsar", country: "IN", lat: 31.62, lng: 74.8764, photo: `${W}/thumb/9/94/The_Golden_Temple_of_Amrithsar_7.jpg/960px-The_Golden_Temple_of_Amrithsar_7.jpg` },
  { id: "registan", name: "Alun-alun Registan", country: "UZ", lat: 39.6547, lng: 66.9756, photo: `${W}/thumb/8/8c/RegistanSquare_Samarkand.jpg/960px-RegistanSquare_Samarkand.jpg` },
  { id: "persepolis", name: "Persepolis", country: "IR", lat: 29.935, lng: 52.89, photo: `${W}/thumb/5/5c/2018-09-21_Iran%2C_Persepolis%2C_Tachara_%28from_the_southeast%29.jpg/960px-2018-09-21_Iran%2C_Persepolis%2C_Tachara_%28from_the_southeast%29.jpg` },
  { id: "cappadocia", name: "Göreme, Kapadokia", country: "TR", lat: 38.6431, lng: 34.8289, photo: `${W}/thumb/5/5d/G%C3%B6reme_town_and_valley_2015.JPG/960px-G%C3%B6reme_town_and_valley_2015.JPG` },
  { id: "kilimanjaro", name: "Gunung Kilimanjaro", country: "TZ", lat: -3.0674, lng: 37.3556, photo: `${W}/thumb/6/6c/Kilimanjaro_from_Amboseli.jpg/960px-Kilimanjaro_from_Amboseli.jpg` },
  { id: "djenne", name: "Masjid Agung Djenné", country: "ML", lat: 13.9053, lng: -4.5556, photo: `${W}/thumb/7/75/Djenne_great_mud_mosque.jpg/960px-Djenne_great_mud_mosque.jpg` },
  { id: "uluru", name: "Uluru", country: "AU", lat: -25.345, lng: 131.0361, photo: `${W}/thumb/a/a8/ULURU.jpg/960px-ULURU.jpg` },
  { id: "rushmore", name: "Gunung Rushmore", country: "US", lat: 43.8789, lng: -103.4592, photo: `${W}/thumb/8/87/Mount_Rushmore_detail_view_%28100MP%29.jpg/960px-Mount_Rushmore_detail_view_%28100MP%29.jpg` },
  { id: "teotihuacan", name: "Teotihuacan", country: "MX", lat: 19.6925, lng: -98.8439, photo: `${W}/thumb/a/a7/ZA77_Teotihuac%C3%A1n_edo_de_mex_Herberto_de_la_rosa.jpg/960px-ZA77_Teotihuac%C3%A1n_edo_de_mex_Herberto_de_la_rosa.jpg` },
  { id: "cartagena", name: "Benteng San Felipe, Cartagena", country: "CO", lat: 10.4225, lng: -75.5392, photo: `${W}/thumb/b/bc/62_-_Carthag%C3%A8ne_-_D%C3%A9cembre_2008.jpg/960px-62_-_Carthag%C3%A8ne_-_D%C3%A9cembre_2008.jpg` },
];

export const placeById = new Map(PLACES.map((p) => [p.id, p]));

/** Halaman Commons (atribusi) dari URL foto. */
export function commonsPage(photo: string): string {
  const parts = new URL(photo).pathname.split("/");
  const i = parts.indexOf("thumb");
  const file = i > 0 ? parts[i + 3] : parts[parts.length - 1];
  return `https://commons.wikimedia.org/wiki/File:${file ?? ""}`;
}

export type Guess = { lat: number; lng: number };
export type Answer = Guess & { km: number; points: number };

/** Poin satu ronde: 5000 saat tepat, meluruh ~e^(1) tiap 2000 km. */
export const roundScore = (km: number) => Math.round(MAX_ROUND_POINTS * Math.exp(-Math.max(0, km) / 2000));

/** Jarak & poin untuk satu tebakan. */
export function scoreGuess(place: Place, guess: Guess): Answer {
  const km = haversineKm(guess, place);
  return { lat: guess.lat, lng: guess.lng, km, points: roundScore(km) };
}

export const totalPoints = (answers: Answer[]) => answers.reduce((s, a) => s + a.points, 0);

/** Acak Fisher-Yates (salinan). */
export function shuffle<T>(a: readonly T[], rand = Math.random): T[] {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
}

/** Lima tempat satu permainan dari seed tiket (klien & server). */
export const placesFromSeed = (seed: Seed): Place[] => pickPlaces(ROUNDS, [], rng(seed));

/** Batas pin yang bisa dibuat UI (klik & panah menjepit lintang ke ±85). */
export const PIN_LAT = 85;

/**
 * Total poin dari pin pemain (urut ronde) untuk tempat-tempat dari seed. Poin dihitung ulang di sini,
 * bukan dipercaya dari klien. null bila jumlah/rentang koordinat tidak sah.
 */
export function scorePins(seed: Seed, pins: unknown): number | null {
  if (!Array.isArray(pins) || pins.length !== ROUNDS) return null;
  const places = placesFromSeed(seed);
  let total = 0;
  for (let k = 0; k < ROUNDS; k++) {
    const p = pins[k] as unknown;
    if (!Array.isArray(p) || p.length !== 2) return null;
    const [lat, lng] = p as unknown[];
    if (typeof lat !== "number" || typeof lng !== "number" || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    if (Math.abs(lat) > PIN_LAT || Math.abs(lng) > 180) return null;
    total += scoreGuess(places[k], { lat, lng }).points;
  }
  return total;
}

/** n tempat acak untuk lima ronde; `avoid` = id yang tidak dipakai (ronde sebelumnya). */
export function pickPlaces(n = ROUNDS, avoid: readonly string[] = [], rand = Math.random): Place[] {
  const skip = new Set(avoid);
  const pool = PLACES.filter((p) => !skip.has(p.id));
  return shuffle(pool.length >= n ? pool : PLACES, rand).slice(0, n);
}

/** Tercepat yang masuk akal per ronde (jam server): lihat foto, klik peta, Tebak, Ronde berikutnya. */
export const MIN_MS_PER_ROUND = 2000;

/** Pin [lat, lng] dalam batas UI. */
export const isPin = (m: unknown): m is [number, number] =>
  Array.isArray(m) &&
  m.length === 2 &&
  typeof m[0] === "number" &&
  typeof m[1] === "number" &&
  Number.isFinite(m[0]) &&
  Number.isFinite(m[1]) &&
  Math.abs(m[0]) <= PIN_LAT &&
  Math.abs(m[1]) <= 180;

/** Hasil satu ronde: jarak & poin pin + lokasi asli tempatnya (dibuka setelah menebak). */
export type RoundF = { km: number; points: number; lat: number; lng: number; name: string; country: string; page: string };

export const isRoundF = (f: unknown): f is RoundF => {
  const x = f as RoundF | null;
  return (
    typeof x === "object" &&
    x !== null &&
    [x.km, x.points, x.lat, x.lng].every((n) => Number.isFinite(n)) &&
    [x.name, x.country, x.page].every((t) => typeof t === "string")
  );
};

/** Ronde GeoGuesser tersegel: 5 langkah pin; skor = total poin dihitung server (mode "max"). */
export const GEOGUESSER: Verifier = {
  mode: "max",
  dailyCap: 50,
  sealed: {
    maxMoves: ROUNDS,
    minStepMs: MIN_MS_PER_ROUND,
    step(seed, _opt, moves, move) {
      if (moves.length >= ROUNDS || !isPin(move)) return null;
      const p = placesFromSeed(seed)[moves.length];
      const a = scoreGuess(p, { lat: move[0], lng: move[1] });
      const f: RoundF = { km: a.km, points: a.points, lat: p.lat, lng: p.lng, name: p.name, country: p.country, page: commonsPage(p.photo) };
      return { feedback: f, done: moves.length + 1 >= ROUNDS };
    },
  },
  // data = { opt, moves } dari token tersegel.
  verify(data, ctx) {
    if (typeof data !== "object" || data === null) return null;
    const score = scorePins(ctx.seed, (data as { moves?: unknown }).moves);
    return score === null ? null : { score };
  },
};

/** Koordinat untuk ditampilkan: "6,2°S 106,8°T". */
export function fmtCoord(lat: number, lng: number): string {
  const ns = lat < 0 ? "S" : "U";
  const ew = lng < 0 ? "B" : "T";
  const f = (n: number) => Math.abs(n).toFixed(1).replace(".", ",");
  return `${f(lat)}°${ns} ${f(lng)}°${ew}`;
}
