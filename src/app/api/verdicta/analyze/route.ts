import { NextRequest, NextResponse } from "next/server";
import { inflateSync } from "node:zlib";
import { SchemaType } from "@google/generative-ai";
import { createClient } from "@supabase/supabase-js";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import pdfParse from "pdf-parse";
import { z } from "zod";
import { genAI } from "@/lib/gemini";
import { withVerdictaModelFallback } from "@/lib/verdicta-ai";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const MAX_TEXT_LENGTH = 40000;
const MIME_TYPES = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);
const categories = new Set(["ijara", "mehnat", "kredit", "boshqa"]);
const encoder = new TextEncoder();
const redisUrl = process.env.UPSTASH_REDIS_REST_URL;
const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN;
const ratelimit = redisUrl && redisToken
  ? new Ratelimit({
      redis: new Redis({ url: redisUrl, token: redisToken }),
      limiter: Ratelimit.slidingWindow(5, "1 m"),
      analytics: true,
    })
  : null;

const extractorSchema = z.object({
  parties: z.array(z.object({ name: z.string(), role: z.string() })),
  dates: z.array(z.object({ date: z.string(), description: z.string() })),
  amounts: z.array(z.object({ amount: z.string(), currency: z.string(), description: z.string() })),
  obligations: z.array(z.string()),
  penalties: z.array(z.object({ clause_text: z.string(), consequence: z.string() })),
  termination_rules: z.array(z.object({ section_ref: z.string(), description: z.string() })),
  clauses: z.array(z.object({ section_ref: z.string(), clause_text: z.string() })),
});

const adversarySchema = z.object({
  suspected_risks: z.array(z.object({
    section_ref: z.string(),
    clause_text: z.string(),
    risk_tag: z.string(),
    severity: z.enum(["high", "medium", "low"]),
    law_article: z.string(),
    worst_case_scenario: z.string(),
  })),
});

const judgeSchema = z.object({
  risk_score: z.number().int().min(0).max(100),
  verdict_uz: z.string(),
  confirmed_risks: z.array(z.object({
    section_ref: z.string(),
    clause_text: z.string(),
    risk_tag: z.string(),
    severity: z.enum(["high", "medium", "low"]),
    law_article: z.string(),
    explanation_uz: z.string(),
    negotiate_uz: z.string(),
  })),
});

const extractorJsonSchema = {
  type: SchemaType.OBJECT,
  properties: {
    parties: { type: SchemaType.ARRAY, items: { type: SchemaType.OBJECT, properties: { name: { type: SchemaType.STRING }, role: { type: SchemaType.STRING } }, required: ["name", "role"] } },
    dates: { type: SchemaType.ARRAY, items: { type: SchemaType.OBJECT, properties: { date: { type: SchemaType.STRING }, description: { type: SchemaType.STRING } }, required: ["date", "description"] } },
    amounts: { type: SchemaType.ARRAY, items: { type: SchemaType.OBJECT, properties: { amount: { type: SchemaType.STRING }, currency: { type: SchemaType.STRING }, description: { type: SchemaType.STRING } }, required: ["amount", "currency", "description"] } },
    obligations: { type: SchemaType.ARRAY, items: { type: SchemaType.STRING } },
    penalties: { type: SchemaType.ARRAY, items: { type: SchemaType.OBJECT, properties: { clause_text: { type: SchemaType.STRING }, consequence: { type: SchemaType.STRING } }, required: ["clause_text", "consequence"] } },
    termination_rules: { type: SchemaType.ARRAY, items: { type: SchemaType.OBJECT, properties: { section_ref: { type: SchemaType.STRING }, description: { type: SchemaType.STRING } }, required: ["section_ref", "description"] } },
    clauses: { type: SchemaType.ARRAY, items: { type: SchemaType.OBJECT, properties: { section_ref: { type: SchemaType.STRING }, clause_text: { type: SchemaType.STRING } }, required: ["section_ref", "clause_text"] } },
  },
  required: ["parties", "dates", "amounts", "obligations", "penalties", "termination_rules", "clauses"],
} as const;

const adversaryJsonSchema = {
  type: SchemaType.OBJECT,
  properties: {
    suspected_risks: {
      type: SchemaType.ARRAY,
      items: {
        type: SchemaType.OBJECT,
        properties: {
          section_ref: { type: SchemaType.STRING }, clause_text: { type: SchemaType.STRING }, risk_tag: { type: SchemaType.STRING },
          severity: { type: SchemaType.STRING, enum: ["high", "medium", "low"] }, law_article: { type: SchemaType.STRING }, worst_case_scenario: { type: SchemaType.STRING },
        },
        required: ["section_ref", "clause_text", "risk_tag", "severity", "law_article", "worst_case_scenario"],
      },
    },
  },
  required: ["suspected_risks"],
} as const;

const judgeJsonSchema = {
  type: SchemaType.OBJECT,
  properties: {
    risk_score: {
      type: SchemaType.INTEGER,
      description: "0 dan 100 gacha xavf bali (0 = xavfsiz, 100 = o'ta xavfli; 1-10 shkalasida EMAS)",
    },
    verdict_uz: { type: SchemaType.STRING },
    confirmed_risks: {
      type: SchemaType.ARRAY,
      items: {
        type: SchemaType.OBJECT,
        properties: {
          section_ref: { type: SchemaType.STRING }, clause_text: { type: SchemaType.STRING }, risk_tag: { type: SchemaType.STRING },
          severity: { type: SchemaType.STRING, enum: ["high", "medium", "low"] }, law_article: { type: SchemaType.STRING },
          explanation_uz: { type: SchemaType.STRING }, negotiate_uz: { type: SchemaType.STRING },
        },
        required: ["section_ref", "clause_text", "risk_tag", "severity", "law_article", "explanation_uz", "negotiate_uz"],
      },
    },
  },
  required: ["risk_score", "verdict_uz", "confirmed_risks"],
} as const;

type StageName = "ocr" | "extractor" | "adversary" | "judge";
type MatchedCase = {
  title_uz: string;
  story_uz: string;
  loss_amount: string | null;
  source_name: string;
  source_url: string;
};

function sendEvent(controller: ReadableStreamDefaultController<Uint8Array>, name: string, data: unknown) {
  controller.enqueue(encoder.encode(`event: ${name}\ndata: ${JSON.stringify(data)}\n\n`));
}

function serviceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

async function generateStructured<T>(
  instruction: string,
  prompt: string,
  schema: object,
  validate: z.ZodType<T>,
): Promise<T> {
  return withVerdictaModelFallback(async (modelName, timeoutMs) => {
    const model = genAI.getGenerativeModel(
      {
        model: modelName,
        systemInstruction: instruction,
        generationConfig: { responseMimeType: "application/json", responseSchema: schema as never },
      },
      { timeout: timeoutMs },
    );
    const result = await model.generateContent(prompt);
    return validate.parse(JSON.parse(result.response.text()));
  });
}

function extractPageCountFromPdfText(text: string): number {
  const countMatches = [...text.matchAll(/\/Type\s*\/Pages\b(?:(?!>>)[\s\S]){0,350}?\/Count\s+(\d+)/g)]
    .map((m) => Number(m[1]))
    .filter((n) => Number.isFinite(n) && n > 0);
  if (countMatches.length > 0) return Math.max(...countMatches);
  return (text.match(/\/Type\s*\/Page\b(?!s)/g) || []).length;
}

function inflatePdfStreams(latin: string): string {
  const chunks: string[] = [];
  const re = /stream(?:\r\n|\n|\r)([\s\S]*?)(?:\r\n|\n|\r)?endstream/g;
  let match: RegExpExecArray | null;
  let totalBytes = 0;
  while ((match = re.exec(latin)) !== null && totalBytes < 4 * 1024 * 1024) {
    const raw = Buffer.from(match[1], "latin1");
    if (raw.length === 0 || raw.length > 2 * 1024 * 1024) continue;
    try {
      const inflated = inflateSync(raw);
      totalBytes += inflated.length;
      chunks.push(inflated.toString("latin1"));
    } catch {
      // Skip non-Flate streams (e.g., images or compressed fonts without clean zlib framing).
    }
  }
  return chunks.join("\n");
}

async function getPdfInfo(bytes: Buffer): Promise<{ pageCount: number; extractedText: string }> {
  if (bytes.subarray(0, 5).toString("ascii") !== "%PDF-") {
    throw new Error("Invalid PDF header");
  }
  try {
    const pdf = await pdfParse(bytes);
    if (pdf.numpages > 0) {
      return { pageCount: pdf.numpages, extractedText: (pdf.text || "").trim() };
    }
  } catch (err) {
    console.warn(
      "[verdicta/analyze] pdf-parse failed, using stream fallback",
      err instanceof Error ? err.message : String(err),
    );
  }
  const latin = bytes.toString("latin1");
  const rawPages = extractPageCountFromPdfText(latin);
  if (rawPages > 0) return { pageCount: rawPages, extractedText: "" };

  const inflated = inflatePdfStreams(latin);
  const inflatedPages = extractPageCountFromPdfText(inflated);
  if (inflatedPages > 0) return { pageCount: inflatedPages, extractedText: "" };

  if (/\/Encrypt\b/.test(latin)) {
    throw new Error("Encrypted PDF is not supported");
  }
  throw new Error("No PDF pages found");
}

async function extractText(mimeType: string, bytes: Buffer, category: string) {
  return withVerdictaModelFallback(async (modelName, timeoutMs) => {
    const model = genAI.getGenerativeModel({ model: modelName }, { timeout: timeoutMs });
    const result = await model.generateContent([
      "Rasm yoki PDF sahifasidagi barcha o'qiladigan matnni aynan ko'chiring. Tartib va band raqamlarini saqlang. Tushunarsiz qismlarni [o'qilmadi] deb belgilang. Hech qanday izoh yoki xulosa qo'shmang.",
      { inlineData: { data: bytes.toString("base64"), mimeType } },
      `Shartnoma turi: ${category}. Faqat hujjatdagi matnni qaytaring.`,
    ]);
    return result.response.text().trim().slice(0, MAX_TEXT_LENGTH);
  });
}

type LawContext = {
  text: string;
  articleNumbers: Set<string>;
};

function cleanLawText(value: string): string {
  return value.replace(/&nbsp;/gi, " ").replace(/\s+/g, " ").trim();
}

function extractArticleNums(text: string): string[] {
  const matches = text.match(/\b(\d+)\s*-\s*(?:modda|модда)\b/gi) || [];
  return [...new Set(matches.map((m) => m.match(/\d+/)?.[0]).filter((n): n is string => Boolean(n)))];
}

function verifyLawArticle(lawArticle: string, laws: LawContext): string {
  const trimmed = lawArticle.trim();
  if (!trimmed || trimmed.toUpperCase() === "NULL") return "NULL";
  const citedNums = extractArticleNums(trimmed);
  if (citedNums.length === 0) return "NULL";
  const allVerified = citedNums.every((num) => laws.articleNumbers.has(num));
  return allVerified ? trimmed : "NULL";
}

async function getLawSnippets(text: string, category: string): Promise<LawContext> {
  const db = serviceClient();
  if (!db) {
    return {
      text: "Qonun bazasi mavjud emas. Qonun nomi yoki moddasini taxmin qilmang; aniq manba topilmasa NULL deb yozing.",
      articleNumbers: new Set(),
    };
  }

  const queryText = `Shartnoma turi: ${category}\n${text.slice(0, 9500)}`;
  const articleNumbers = new Set<string>();
  const snippets: string[] = [];

  try {
    const embeddingModel = genAI.getGenerativeModel({ model: "gemini-embedding-2" });
    const [emb3072, emb768] = await Promise.all([
      embeddingModel.embedContent({
        content: { role: "user", parts: [{ text: queryText }] },
        outputDimensionality: 3072,
      } as never),
      embeddingModel.embedContent({
        content: { role: "user", parts: [{ text: queryText }] },
        outputDimensionality: 768,
      } as never),
    ]);

    const [knowledgeRes, codexRes] = await Promise.all([
      db.rpc("match_legal_knowledge", {
        query_embedding: emb3072.embedding.values,
        match_threshold: 0.35,
        match_count: 5,
      }),
      db.rpc("match_legal_documents", {
        query_embedding: emb768.embedding.values,
        match_threshold: 0.35,
        match_count: 3,
      }),
    ]);

    if (!knowledgeRes.error && knowledgeRes.data?.length) {
      for (const item of knowledgeRes.data as { title: string; content_chunk: string; category: string | null }[]) {
        const title = cleanLawText(item.title);
        const nums = extractArticleNums(`${title} ${item.content_chunk}`);
        nums.forEach((n) => articleNumbers.add(n));
        const source = item.category && item.category !== "General" ? `${item.category} | ${title}` : title;
        const body = item.content_chunk.replace(/&nbsp;/gi, " ").slice(0, 750);
        snippets.push(
          `[Manba: ${source}]\n[Topilgan modda raqamlari: ${nums.length ? nums.map((n) => `${n}-modda`).join(", ") : "yo'q"}]\n${body}`,
        );
      }
    }

    if (!codexRes.error && codexRes.data?.length) {
      for (const doc of codexRes.data as { codex_name: string; article_num: string | null; content: string }[]) {
        const title = cleanLawText(doc.codex_name);
        const nums = extractArticleNums(`${doc.article_num || ""} ${doc.content}`);
        nums.forEach((n) => articleNumbers.add(n));
        const body = doc.content.slice(0, 750);
        snippets.push(
          `[Manba: ${title}${doc.article_num ? ` | ${doc.article_num}` : ""}]\n[Topilgan modda raqamlari: ${nums.length ? nums.map((n) => `${n}-modda`).join(", ") : "yo'q"}]\n${body}`,
        );
      }
    }

    if (!snippets.length) {
      return {
        text: "Mos qonun moddasi topilmadi. Qonun nomi yoki moddasini taxmin qilmang; NULL deb yozing.",
        articleNumbers,
      };
    }
    return { text: snippets.join("\n\n").slice(0, 6000), articleNumbers };
  } catch {
    return {
      text: "Qonun bazasiga ulanib bo'lmadi. Qonun nomi yoki moddasini taxmin qilmang; NULL deb yozing.",
      articleNumbers: new Set(),
    };
  }
}

async function findRealCase(riskTag: string, clauseText: string): Promise<MatchedCase | null> {
  const db = serviceClient();
  if (!db) return null;

  try {
    const embeddingModel = genAI.getGenerativeModel({ model: "gemini-embedding-2" });
    const result = await Promise.race([
      embeddingModel.embedContent({
        content: { role: "user", parts: [{ text: clauseText }] },
        outputDimensionality: 768,
      } as never),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("Embedding timeout")), 6000)),
    ]);
    const { data, error } = await db.rpc("match_real_cases", {
      query_embedding: result.embedding.values,
      query_tags: [riskTag],
      match_count: 1,
    });
    if (!error && data?.[0]) return data[0] as MatchedCase;
  } catch {
    // Continue with exact tags if vector matching is unavailable.
  }

  const { data } = await db.from("real_cases")
    .select("title_uz, story_uz, loss_amount, source_name, source_url")
    .eq("is_verified", true)
    .contains("risk_tags", [riskTag])
    .limit(1)
    .maybeSingle();
  return (data as MatchedCase | null) || null;
}

export async function POST(request: NextRequest) {
  console.info("[verdicta/analyze] incoming", { host: request.headers.get("host"), origin: request.headers.get("origin") });
  if (ratelimit) {
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
      || request.headers.get("x-real-ip")
      || "127.0.0.1";
    const { success } = await ratelimit.limit(ip);
    if (!success) {
      console.warn("[verdicta/analyze] rate_limited", { ip });
      return NextResponse.json({ error: "So'rovlar soni oshdi. Bir daqiqadan so'ng qayta urinib ko'ring." }, { status: 429 });
    }
  }

  const formData = await request.formData();
  const file = formData.get("file");
  const category = formData.get("category");

  if (!(file instanceof File) || !categories.has(String(category))) {
    console.warn("[verdicta/analyze] invalid_form", { hasFile: file instanceof File, category: String(category) });
    return NextResponse.json({ error: "Fayl va shartnoma turini tanlang." }, { status: 400 });
  }
  const normalizedMime =
    file.type === "application/pdf" ||
    ((!file.type || file.type === "application/octet-stream") && file.name.toLowerCase().endsWith(".pdf"))
      ? "application/pdf"
      : file.type;

  console.info("[verdicta/analyze] upload", {
    category: String(category),
    name: file.name,
    rawType: file.type,
    normalizedMime,
    size: file.size,
  });

  if (!MIME_TYPES.has(normalizedMime)) {
    console.warn("[verdicta/analyze] unsupported_mime", { name: file.name, rawType: file.type, normalizedMime });
    return NextResponse.json({ error: "Faqat PDF yoki JPG, PNG, WEBP fayl qabul qilinadi." }, { status: 415 });
  }
  if (file.size === 0 || file.size > MAX_FILE_SIZE) {
    console.warn("[verdicta/analyze] invalid_size", { name: file.name, size: file.size });
    return NextResponse.json({ error: "Fayl bo'sh yoki 10 MB dan katta." }, { status: 413 });
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  let prefetchedPdfText = "";
  if (normalizedMime === "application/pdf") {
    try {
      const info = await getPdfInfo(bytes);
      console.info("[verdicta/analyze] pdf_info", { pageCount: info.pageCount, extractedChars: info.extractedText.length });
      if (info.pageCount > 1) {
        console.warn("[verdicta/analyze] multipage_rejected", { name: file.name, pageCount: info.pageCount });
        return NextResponse.json({ error: "Bepul tahlil uchun bir sahifali PDF yuklang." }, { status: 413 });
      }
      prefetchedPdfText = info.extractedText;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error("[verdicta/analyze] pdf_read_failed", { name: file.name, size: file.size, error: msg });
      return NextResponse.json({ error: "PDF faylni o'qib bo'lmadi." }, { status: 400 });
    }
  }

  console.info("[verdicta/analyze] start", { category, type: normalizedMime, size: file.size, pdfTextChars: prefetchedPdfText.length });

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const startedAt = Date.now();
      const stage = (
        name: StageName,
        label: string,
        status: "active" | "done" = "active",
        meta?: Record<string, unknown>,
      ) => {
        console.info(`[verdicta/analyze] ${name}:${status} (${Date.now() - startedAt}ms) ${label}`);
        sendEvent(controller, "stage", { stage: name, label, status, ...(meta ? { meta } : {}) });
      };
      try {
        stage("ocr", "Hujjat skaneri: matn va bandlar ajratilmoqda...");
        const documentText =
          prefetchedPdfText.length >= 80
            ? prefetchedPdfText.slice(0, MAX_TEXT_LENGTH)
            : await extractText(normalizedMime, bytes, String(category));
        if (!documentText) throw new Error("Hujjatdan o'qiladigan matn topilmadi.");
        stage("ocr", `Matn ajratildi (${documentText.length} belgi)`, "done", {
          chars: documentText.length,
        });

        stage("extractor", "Rekvizitlar tahlili: tomonlar, summalar va majburiyatlar ajratilmoqda...");
        const extracted = await generateStructured(
          "Siz neytral hujjat tahlilchisisiz. Faqat berilgan matndan tomonlar, sanalar, summalar, majburiyatlar, jarimalar, bekor qilish qoidalari va muhim bandlarni ajrating. Hech narsani taxmin qilmang. Javob faqat JSON bo'lsin.",
          JSON.stringify({ category, document_text: documentText }),
          extractorJsonSchema,
          extractorSchema,
        );
        stage(
          "extractor",
          `${extracted.parties.length} ta tomon, ${extracted.clauses.length} ta band, ${extracted.penalties.length} ta jarima sharti ajratildi`,
          "done",
          { extracted },
        );

        stage("adversary", "Huquqiy ekspertiza: O'zbekiston kodekslari bo'yicha xavflar tekshirilmoqda...");
        const laws = await getLawSnippets(documentText, String(category));
        const suspected = await generateStructured(
          "Siz shubhali bandlarni tekshiruvchi huquqiy ekspertizasiz. Faqat hujjatda bor bandlarni ko'rib chiqing. Qonun moddasi faqat berilgan qonun parchalarida bo'lsa (masalan: 'Fuqarolik Kodeksi, 326-modda' yoki 'Mehnat Kodeksi, 104-modda') yozilsin, aks holda NULL. Risk tag qisqa snake_case bo'lsin. Javob faqat JSON bo'lsin.",
          JSON.stringify({ category, extracted, law_snippets: laws.text }),
          adversaryJsonSchema,
          adversarySchema,
        );
        const suspectedRisks = suspected.suspected_risks.map((risk) => ({
          ...risk,
          law_article: verifyLawArticle(risk.law_article, laws),
        }));
        stage(
          "adversary",
          `${suspectedRisks.length} ta shubhali band va ${laws.articleNumbers.size} ta qonun moddasi tekshirildi`,
          "done",
          {
            suspectedCount: suspectedRisks.length,
            lawCount: laws.articleNumbers.size,
            suspectedPreviews: suspectedRisks.slice(0, 4).map((r) => ({
              section_ref: r.section_ref,
              severity: r.severity,
              risk_tag: r.risk_tag,
              worst_case_scenario: r.worst_case_scenario,
            })),
          },
        );

        stage("judge", "Yakuniy xulosa: dalillar tasdiqlanib, hayotiy misollar biriktirilmoqda...");
        const judged = await generateStructured(
          "Siz xolis huquqiy arbitrsiz. Rekvizitlar tahlili va Huquqiy ekspertiza natijalarini solishtiring, asossiz xavflarni olib tashlang. Faqat dalil bilan tasdiqlangan xavflarni qoldiring. risk_score QAT'IY 0 dan 100 gacha butun son bo'lsin (1-10 shkalasi EMAS!): 0-34 past xavf, 35-69 o'rta xavf, 70-100 yuqori xavf. Agar 'high' darajadagi xavflar bo'lsa, risk_score kamida 70 bo'lsin. Sodda o'zbek tilida tushuntiring va muzokara uchun aniq amaliy taklif bering. Qonun moddasi faqat suspected_risks da tasdiqlangan bo'lsa saqlansin, aks holda NULL. Javob faqat JSON bo'lsin.",
          JSON.stringify({ extracted, suspected_risks: suspectedRisks }),
          judgeJsonSchema,
          judgeSchema,
        );

        const highCount = judged.confirmed_risks.filter((r) => r.severity === "high").length;
        const mediumCount = judged.confirmed_risks.filter((r) => r.severity === "medium").length;
        const lowCount = judged.confirmed_risks.filter((r) => r.severity === "low").length;
        const floorScore =
          highCount > 0
            ? Math.min(95, 65 + highCount * 8 + mediumCount * 4)
            : mediumCount > 0
              ? Math.min(65, 35 + mediumCount * 8 + lowCount * 3)
              : lowCount > 0
                ? Math.min(30, 10 + lowCount * 5)
                : 0;
        const normalizedScore = Math.max(judged.risk_score, floorScore);

        const risks = await Promise.all(
          judged.confirmed_risks.map(async (risk) => ({
            ...risk,
            law_article: verifyLawArticle(risk.law_article, laws),
            real_case: await findRealCase(risk.risk_tag, risk.clause_text),
          })),
        );
        const matchedCasesCount = risks.filter((r) => Boolean(r.real_case)).length;
        stage(
          "judge",
          `Xulosa tayyor: ${normalizedScore}/100 xavf, ${risks.length} ta band, ${matchedCasesCount} ta real misol`,
          "done",
        );

        sendEvent(controller, "result", {
          ...judged,
          risk_score: normalizedScore,
          confirmed_risks: risks,
          document_text: documentText,
          extracted,
        });
        controller.close();
      } catch (error) {
        console.error("[verdicta/analyze] error", error);
        sendEvent(controller, "error", { message: error instanceof Error ? error.message : "Tahlil vaqtida xatolik yuz berdi." });
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}