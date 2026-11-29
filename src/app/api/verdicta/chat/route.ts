import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { genAI } from "@/lib/gemini";
import { VERDICTA_GEMINI_MODELS } from "@/lib/verdicta-ai";

export const runtime = "nodejs";
export const maxDuration = 30;

const chatRequestSchema = z.object({
  question: z.string().trim().min(1).max(1500),
  category: z.enum(["ijara", "mehnat", "kredit", "boshqa"]),
  document_text: z.string().trim().min(1).max(40000),
  analysis: z.object({
    risk_score: z.number(),
    verdict_uz: z.string(),
    confirmed_risks: z.array(
      z.object({
        section_ref: z.string(),
        clause_text: z.string(),
        severity: z.string(),
        law_article: z.string(),
        explanation_uz: z.string(),
        negotiate_uz: z.string(),
      }),
    ),
  }),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().max(3000),
      }),
    )
    .max(8)
    .optional(),
});

const encoder = new TextEncoder();

export async function POST(request: NextRequest) {
  try {
    const body = chatRequestSchema.parse(await request.json());
    console.info("[verdicta/chat] start", { category: body.category, qLen: body.question.length });

    const systemInstruction = `Siz Verdicta tizimining hujjat bo'yicha yordamchisisiz.
QAT'IY QOIDALAR:
1. Faqat JORIY SHARTNOMA MATNI va JORIY TAHLIL NATIJASI asosida javob bering.
2. Hujjatda va tahlilda bo'lmagan tashqi faktlar, sanalar, summalar yoki qonun moddalarini to'qib chiqarmang.
3. Agar savol joriy hujjatga aloqador bo'lmasa yoki so'ralgan ma'lumot hujjatda ham, tahlilda ham bo'lmasa, aynan shunday javob bering: "Bu ma'lumot joriy shartnoma matnida va tahlil natijasida ko'rsatilmagan. Savolingizni hujjatdagi bandlar yoki aniqlangan xavflar bo'yicha bering."
4. Javobni FAQAT o'zbek tilida, qisqa, aniq va amaliy qilib yozing.`;

    const risksSummary = body.analysis.confirmed_risks
      .map(
        (r, i) =>
          `${i + 1}. [${r.section_ref} | ${r.severity} | ${r.law_article}] "${r.clause_text}" -> Sabab: ${r.explanation_uz} | Taklif: ${r.negotiate_uz}`,
      )
      .join("\n");

    const historyText = (body.history || [])
      .map((m) => `${m.role === "user" ? "Foydalanuvchi" : "Yordamchi"}: ${m.content}`)
      .join("\n");

    const prompt = `Shartnoma turi: ${body.category}
Xavf bali: ${body.analysis.risk_score}/100
Umumiy xulosa: ${body.analysis.verdict_uz}

Aniqlangan xavflar:
${risksSummary || "Aniqlangan xavflar yo'q."}

Shartnoma matni:
${body.document_text.slice(0, 12000)}
${historyText ? `\nOldingi suhbat:\n${historyText}` : ""}

Foydalanuvchi savoli: ${body.question}`;

    // Start streaming from the fastest available model before returning HTTP 200.
    let activeStream: AsyncIterable<{ text: () => string }> | null = null;
    let firstChunk = "";
    let lastError: unknown;

    for (const modelName of VERDICTA_GEMINI_MODELS) {
      try {
        const model = genAI.getGenerativeModel({
          model: modelName,
          systemInstruction,
          generationConfig: { maxOutputTokens: 550 },
        });
        const streamRes = await Promise.race([
          model.generateContentStream(prompt),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error(`Timeout on ${modelName}`)), 10000),
          ),
        ]);
        const iter = streamRes.stream[Symbol.asyncIterator]();
        const first = await Promise.race([
          iter.next(),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error(`First-chunk timeout on ${modelName}`)), 10000),
          ),
        ]);
        if (!first.done) {
          firstChunk = first.value.text();
        }
        activeStream = {
          [Symbol.asyncIterator]() {
            return iter;
          },
        };
        break;
      } catch (err) {
        lastError = err;
        const msg = err instanceof Error ? err.message : String(err);
        const transient =
          msg.includes("503") ||
          msg.includes("429") ||
          msg.includes("high demand") ||
          msg.includes("404") ||
          msg.includes("Timeout");
        if (!transient) throw err;
      }
    }

    if (!activeStream) {
      throw lastError instanceof Error ? lastError : new Error("AI javob bera olmadi.");
    }

    const readable = new ReadableStream<Uint8Array>({
      async start(controller) {
        try {
          if (firstChunk) controller.enqueue(encoder.encode(firstChunk));
          for await (const chunk of activeStream) {
            const text = chunk.text();
            if (text) controller.enqueue(encoder.encode(text));
          }
          controller.close();
        } catch (err) {
          controller.error(err);
        }
      },
    });

    return new Response(readable, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Savol yoki hujjat konteksti noto'g'ri yuborildi." },
        { status: 400 },
      );
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Javob yaratishda xatolik yuz berdi." },
      { status: 500 },
    );
  }
}
