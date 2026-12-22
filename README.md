# Bank soal

Branch ini hanya berisi soal dan kunci jawaban ronde berperingkat. Kode situsnya ada di branch `main`.

**Cara menambah soal:** buka berkasnya di GitHub, klik ikon pensil, tambah soal, lalu commit ke branch `soal`. Soal baru muncul dalam 5 sampai 10 menit tanpa deploy.

Setelah mengedit, jalankan `npm run soal` di komputer (branch `main`). Perintah itu memberi tahu soal mana yang salah tulis. Kalau satu berkas salah, situs tetap memakai isi terakhir yang benar.

| Berkas | Bentuk satu soal |
|---|---|
| `connect.json` | `{ "kuning": ["Judul", "EMPAT KATA HURUF BESAR"], "hijau": [...], "biru": [...], "ungu": [...] }`, dari termudah ke tersulit |
| `phrazle.json` | `"Kategori": ["FRASA TIGA SAMPAI ENAM KATA", ...]` |
| `mothshot.json` | `{"q":"Pertanyaan?","a":132,"unit":"meter","cat":"BANGUNAN","note":"Penjelasan."}` |
| `geoguesser.json` | `{"id":"eiffel","name":"Menara Eiffel","country":"FR","lat":48.8584,"lng":2.2945,"photo":"https://upload.wikimedia.org/wikipedia/commons/..."}` |
| `geotimeline.json` | `{"id":"apollo","date":[1969,7,16],"name":"Judul","desc":"Keterangan.","photo":"https://upload.wikimedia.org/wikipedia/commons/..."}` |

Aturan:

- `connect.json`: tambah **di akhir** saja. Jangan mengurutkan ulang atau menghapus, karena nomor soal dipakai supaya satu soal hanya dihitung sekali per pemain.
- Antarsoal dipisah koma, dan soal terakhir tanpa koma.
- Foto harus dari `upload.wikimedia.org` (jpg/png) dan ukurannya di bawah 3 MB.
