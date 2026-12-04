# Sticker WA Ber-Audio

Editor Astro + React untuk mengirim satu stiker bersuara ke chat WhatsApp melalui perangkat tertaut. Media sumber diunggah ke server website.

## Menjalankan website

Gunakan Node.js 22.23.4 atau lebih baru serta FFmpeg dan FFprobe di PATH. Encoder FFmpeg yang diperlukan adalah libwebp_anim dan libopus. Proyek diuji dengan Node 26 dan FFmpeg 8.1.2.

```sh
npm ci
npm run dev -- --background
```

Buka http://localhost:4321. Untuk memeriksa atau menghentikan server, gunakan `npm run astro -- dev status` atau `npm run astro -- dev stop`.

```sh
npm test
npm run build
npm start
```

Saat build untuk domain publik, tetapkan variabel lingkungan `STUDIO_ORIGIN` ke origin HTTPS website (misalnya `https://stiker.example.com`). Proxy harus meneruskan host publik dan protokol HTTPS. Untuk hosting gunakan satu proses Node yang berjalan terus, reverse proxy HTTPS dengan origin publik yang sama, dan batas unggahan minimal 32 MiB pada proxy. Server perlu akses keluar ke GitHub untuk versi protokol serta ke WhatsApp untuk WebSocket dan unggah media. Menyalin folder HTML ke hosting statis saja tidak menyediakan endpoint tersebut.

## Penggunaan

1. Pilih video MP4/WebM dengan suara, atau pilih gambar PNG/JPG, GIF atau WebP animasi dan tambahkan audio MP3/WAV/OGG.
   Untuk mengganti suara video, pilih audio pengganti dan atur waktu mulainya.
2. Pilih rentang waktu, volume, mode crop atau pad, dan FPS. Pada mode gambar, rentang potong berlaku pada audio dan visual animasi berulang mulai dari frame pertama.
3. Buat stiker dan putar preview. WebP dan Opus dapat diunduh untuk menyimpan komponennya.
4. Klik **Hubungkan WhatsApp**. Pindai QR melalui **Perangkat tertaut** pada ponsel, isi nomor tujuan dan klik **Kirim stiker bersuara**. ID pesan muncul setelah operasi relay selesai. Konfirmasi penerimaan dan pemutaran di perangkat penerima.
5. Gunakan **Putuskan koneksi** untuk logout. Sesi browser memakai cookie HttpOnly SameSite Strict, dengan Secure saat HTTPS. Refresh memulihkan sesi dari cookie browser yang sama. Server menyimpan kunci perangkat dalam SQLite di direktori privat `.wa-sessions/`. Pertahankan direktori ini pada volume persisten saat deployment dan batasi aksesnya ke akun proses server. Melepas perangkat di ponsel atau logout mengakhiri tautan. Menghapus cookie memerlukan penautan baru.

## Format dan kompatibilitas

Server mempertahankan rasio visual, membuat WebP animasi 512 × 512 dan Ogg Opus mono 48 kHz, serta menautkan hash SHA-256 audio melalui metadata EXIF WebP. Visual diam dibungkus sebagai animasi satu frame. Batas aplikasi adalah 10 detik, 950.000 byte per komponen dan total permintaan 32 MiB. Kualitas visual diturunkan bertahap pada resolusi yang sama. Media sementara dihapus setelah konversi.

Baileys mengunggah kedua media secara terpisah. Codec wa-sound-sticker membentuk satu pesan audioStickerMessage (field 134) dengan audioMessage bersarang di stickerMessage (field 26). Integrasi ini memakai protokol komunitas. Perubahan WhatsApp bisa memutus koneksi atau pengiriman, penggunaan klien tidak resmi berisiko pembatasan akun, dan dukungan pemutaran serta Favorites bergantung pada aplikasi penerima.

Implementasi raditted dipelajari sebagai referensi protokol. Website menggunakan pustaka MIT alkhrzmy pada commit terkunci tanpa menyalin kode bot raditted atau menambal node_modules.

- [WhatsApp — API paket stiker](https://github.com/WhatsApp/stickers)
- [WhatsApp — permintaan dokumentasi audio sticker](https://github.com/WhatsApp/stickers/issues/1163)
- [Protokol dan pengiriman pada bot raditted](https://github.com/raditted/whatsapp-sound-sticker)
- [Codec wire dan metadata dari alkhrzmy](https://github.com/alkhrzmy/wa-sound-sticker)
- [OpenWA Sound Sticker Studio](https://openwa.dev/docs/tools/sound-sticker-studio) dan [panduan media](https://openwa.dev/docs/guides/media)
