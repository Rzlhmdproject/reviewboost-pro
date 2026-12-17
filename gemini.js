module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method Not Allowed" });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: "GEMINI_API_KEY belum diatur di Vercel." });
  }

  try {
    const { task, businessName, category, rating, lang = "id", prompt: rawPrompt } = req.body || {};

    let prompt = "";
    if (rawPrompt) {
      prompt = String(rawPrompt).slice(0, 1000);
    } else if (task === "review_writer") {
      const targetLang = lang === "en" ? "English" : "Bahasa Indonesia sehari-hari yang santai dan natural";
      prompt = `Buatkan 1 draf ulasan pengunjung nyata (maksimal 2-3 kalimat, 25-45 kata) untuk usaha "${businessName}" (kategori: ${category}) dengan penilaian ${rating}/5 bintang dalam ${targetLang}.
Aturan wajib anti-spam Google Maps:
- Gunakan gaya bahasa manusia asli yang personal, bervariasi, dan tidak kaku seperti iklan.
- Hindari pengulangan kata kunci berlebihan, emoji berlebihan, atau tanda seru beruntun.
- Langsung tulis isi ulasannya saja tanpa tanda kutip atau pengantar.`;
    } else {
      prompt = `Berikan 4 frasa pengalaman positif singkat dan alami untuk usaha "${businessName}" kategori "${category}", pisahkan dengan koma.`;
    }

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.9, maxOutputTokens: 180 }
        })
      }
    );

    const data = await response.json();
    if (!response.ok) {
      return res.status(502).json({ error: data.error?.message || "Gemini API error" });
    }

    const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || "";
    return res.status(200).json({ text });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
