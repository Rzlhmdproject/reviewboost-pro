# ReviewBoost Pro

Aplikasi web stand QR & NFC untuk membantu UMKM meningkatkan ulasan Google Maps dan menampung masukan pelanggan secara privat.

## Setup Database (Supabase) agar QR Bekerja Lintas Perangkat
1. Buat project gratis di [Supabase](https://supabase.com/).
2. Buka **SQL Editor** dan jalankan isi file `supabase_schema.sql` untuk membuat tabel `rb_units` dan `rb_events`.
3. Salin **Project URL** dan **service_role key** dari *Project Settings -> API*.

## Deploy ke Vercel
1. Upload seluruh folder ini ke GitHub atau langsung ke Vercel.
2. Di **Vercel Project Settings -> Environment Variables**, tambahkan:
   - `SUPABASE_URL`: URL project Supabase Anda
   - `SUPABASE_SERVICE_ROLE_KEY`: Service role key Supabase (rahasia, hanya di server)
   - `ADMIN_EMAIL`: Email login admin (default: `admin@reviewboost.id`)
   - `ADMIN_PASSWORD`: Kata sandi admin Anda
   - `GEMINI_API_KEY`: API key Google Gemini (opsional, untuk generator ulasan AI di `/api/gemini`)
3. Deploy. URL stand QR/NFC (`/s/RB-XXXXXXXX`) otomatis diarahkan oleh `vercel.json` dan tersinkronisasi ke semua HP pelanggan.
