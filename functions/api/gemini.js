/**
 * Cloudflare Pages Function: /api/gemini
 * Endpoint proxy aman untuk menghubungkan aplikasi (index.html)
 * dengan Google Gemini API tanpa mengekspos GEMINI_API_KEY di browser.
 *
 * CARA PAKAI DI GITHUB & CLOUDFLARE PAGES:
 * 1. Simpan file ini di dalam repository GitHub Anda pada path:
 *    functions/api/gemini.js
 * 2. Pastikan file utama aplikasi berada di root repository dengan nama:
 *    index.html
 * 3. Di Dashboard Cloudflare Pages -> Settings -> Variables and Secrets:
 *    Tambahkan variabel bernama GEMINI_API_KEY berisi API Key dari Google AI Studio.
 * 4. Lakukan Retry Deployment di Cloudflare Pages agar variabel aktif.
 */

export async function onRequestPost(context) {
  const { request, env } = context;

  const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Content-Type": "application/json; charset=utf-8"
  };

  try {
    // Mengambil GEMINI_API_KEY dari Environment Variables Cloudflare Pages
    const apiKey = (env.GEMINI_API_KEY || "").trim();
    if (!apiKey) {
      return new Response(
        JSON.stringify({
          error:
            "GEMINI_API_KEY belum diatur pada Environment Variables (Settings -> Variables and Secrets) di Cloudflare Pages."
        }),
        { status: 500, headers: corsHeaders }
      );
    }

    const body = await request.json().catch(() => null);
    const payload = body?.payload;

    // Daftar model kandidat (mendukung request dari frontend maupun fallback otomatis)
    const candidateModels =
      Array.isArray(body?.models) && body.models.length > 0
        ? body.models
        : body?.model
          ? [body.model, "gemini-2.5-flash"]
          : ["gemini-3-flash-preview", "gemini-2.5-flash"];

    if (!payload || !payload.contents) {
      return new Response(
        JSON.stringify({
          error: "Format payload permintaan ke Gemini API tidak valid."
        }),
        { status: 400, headers: corsHeaders }
      );
    }

    const isNewAuthKey = apiKey.startsWith("AQ.");
    const fetchHeaders = { "Content-Type": "application/json" };
    if (isNewAuthKey) {
      fetchHeaders["x-goog-api-key"] = apiKey;
    }

    let lastErrorMessage = "Gagal terhubung ke Google Gemini API.";
    let lastStatus = 502;

    for (const modelName of candidateModels) {
      const apiUrl = isNewAuthKey
        ? `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent`
        : `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${encodeURIComponent(apiKey)}`;

      const geminiRes = await fetch(apiUrl, {
        method: "POST",
        headers: fetchHeaders,
        body: JSON.stringify(payload)
      });

      if (!geminiRes.ok) {
        const errJson = await geminiRes.json().catch(() => ({}));
        lastErrorMessage =
          errJson?.error?.message || `HTTP Error ${geminiRes.status}`;
        lastStatus = geminiRes.status;
        continue;
      }

      const result = await geminiRes.json();
      const generatedText = result?.candidates?.[0]?.content?.parts
        ?.map((part) => part.text || "")
        .join("");

      if (generatedText && generatedText.trim()) {
        return new Response(
          JSON.stringify({
            text: generatedText,
            modelUsed: modelName,
            candidates: result.candidates
          }),
          { status: 200, headers: corsHeaders }
        );
      }
    }

    return new Response(
      JSON.stringify({ error: lastErrorMessage }),
      { status: lastStatus, headers: corsHeaders }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({
        error:
          err?.message ||
          "Terjadi kesalahan internal pada Cloudflare Function /api/gemini."
      }),
      { status: 500, headers: corsHeaders }
    );
  }
}

export async function onRequestOptions() {
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type"
    }
  });
}
