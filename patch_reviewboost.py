#!/usr/bin/env python3
"""
Patch ReviewBoost.id: kolom ulasan rapi, auto-tumbuh, placeholder & chip topik per kategori usaha.

Pemakaian:
    python patch_reviewboost.py index.html
Hasil: index.fixed.html (file asli tidak diubah). Ganti index.html dengan file hasil.
"""
import sys

src = sys.argv[1] if len(sys.argv) > 1 else "index.html"
out = src.replace(".html", ".fixed.html")
html = open(src, encoding="utf-8").read()

PATCHES = []

# 1. CSS
PATCHES.append((
    "@keyframes dr{to{stroke-dashoffset:0}}",
    """@keyframes dr{to{stroke-dashoffset:0}}
.gmmain>*{flex:none}
.gmta{display:block;min-height:96px;max-height:220px;overflow-y:auto;line-height:1.5}
.gmfield{display:flex;flex-direction:column;gap:8px}
.gmcount{font-size:12px;color:#5F6368;text-align:right}
.gmtags{display:flex;flex-wrap:wrap;gap:6px}
.gmtags button{border:1px solid #C4C7C5;background:#fff;color:#3C4043;border-radius:999px;padding:6px 12px;font-size:12px;cursor:pointer;min-height:32px}
.gmtags button:hover{background:#F1F3F4}""",
))

# 2. Konfigurasi per kategori + auto-grow
PATCHES.append((
    "const LAB = ['Sangat buruk'",
    """const EXTRA = {
  'Kafe & Restoran': { ph:'Menu apa yang Anda pesan? Bagaimana rasa, porsi, dan suasananya?', phLow:'Apa yang kurang? Rasa, kecepatan penyajian, atau kebersihan?', tags:['Menu favorit','Rasa & porsi','Kecepatan saji','Suasana'] },
  'Klinik & Kesehatan': { ph:'Bagaimana pelayanan dokter dan stafnya? Apakah antreannya tertib?', phLow:'Apa yang perlu kami perbaiki? Antrean, penjelasan dokter, atau kebersihan?', tags:['Dokter & tenaga medis','Waktu tunggu','Kebersihan','Keramahan staf'] },
  'Salon & Barbershop': { ph:'Layanan apa yang Anda ambil? Apakah hasilnya sesuai harapan?', phLow:'Apa yang kurang dari hasil atau layanannya?', tags:['Hasil potongan/perawatan','Keramahan kapster','Kebersihan','Harga'] },
  'Bengkel & Otomotif': { ph:'Apa yang diperbaiki? Bagaimana kecepatan, kejujuran, dan hasil kerjanya?', phLow:'Apa yang kurang? Lama pengerjaan, harga, atau hasil perbaikan?', tags:['Jenis perbaikan','Lama pengerjaan','Transparansi harga','Hasil kerja'] },
  'Hotel & Penginapan': { ph:'Bagaimana kamar, kebersihan, dan pelayanan stafnya selama menginap?', phLow:'Apa yang kurang selama menginap? Kamar, fasilitas, atau layanan?', tags:['Kamar','Kebersihan','Fasilitas','Lokasi'] },
  'Retail & Jasa Lainnya': { ph:'Produk atau layanan apa yang Anda gunakan? Bagaimana pengalamannya?', phLow:'Apa yang bisa kami perbaiki dari produk atau layanan kami?', tags:['Kualitas produk/jasa','Keramahan layanan','Harga','Kecepatan'] }
};
Object.keys(EXTRA).forEach(k => Object.assign(CATS[k], EXTRA[k]));
const grow = t => { t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight + 2, 220) + 'px'; };
const LAB = ['Sangat buruk'""",
))

# 3. Textarea + hitung karakter + chip topik
PATCHES.append((
    """<textarea id="exp" class="gmta" rows="3" maxlength="500" placeholder="Ceritakan pengalaman Anda kepada orang lain">${esc(S.text)}</textarea>""",
    """<div class="gmfield"><textarea id="exp" class="gmta" rows="3" maxlength="500" aria-label="Ulasan" placeholder="${esc(low ? cat.phLow : cat.ph)}">${esc(S.text)}</textarea><div class="gmcount" id="cnt">${S.text.length}/500</div><div class="gmtags">${(cat.tags || []).map(t => `<button type="button" data-a="tag" data-t="${esc(t)}">${esc(t)}</button>`).join('')}</div></div>""",
))

# 4. Aksi chip topik
PATCHES.append((
    "pickMedia: () => $('#mediaIn').click(),",
    """tag: el => { const t = el.dataset.t + ': '; S.text = ((S.text && !/\\s$/.test(S.text)) ? S.text + '\\n' : S.text) + t; S.text = S.text.slice(0, 500); render(); const x = $('#exp'); x.focus(); x.setSelectionRange(x.value.length, x.value.length); },
  pickMedia: () => $('#mediaIn').click(),""",
))

# 5. Input handler
PATCHES.append((
    "if (id === 'exp') S.text = e.target.value;",
    "if (id === 'exp') { S.text = e.target.value; grow(e.target); $('#cnt').textContent = S.text.length + '/500'; }",
))

# 6. Tinggi awal setiap render
PATCHES.append((
    "render.last = r;",
    "render.last = r;\n  const ex = $('#exp'); if (ex) grow(ex);",
))

for i, (old, new) in enumerate(PATCHES, 1):
    n = html.count(old)
    if n != 1:
        sys.exit(f"Patch {i} gagal: target ditemukan {n}x (harus 1x). Pastikan file adalah versi terakhir.")
    html = html.replace(old, new)

open(out, "w", encoding="utf-8").write(html)
print(f"Selesai: {out} ({len(PATCHES)} patch diterapkan)")
