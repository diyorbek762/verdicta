"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Camera,
  Check,
  Clock,
  Copy,
  Download,
  FileSearch,
  FileText,
  Info,
  Loader2,
  Lock,
  MessageSquare,
  RotateCcw,
  Scale,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import styles from "./verdicta.module.css";

type Category = "ijara" | "mehnat" | "kredit" | "boshqa";
type Stage = "ocr" | "extractor" | "adversary" | "judge";
type ActiveTab = "report" | "chat";
type RiskFilter = "all" | "high" | "medium" | "low";

type RealCase = {
  title_uz: string;
  story_uz: string;
  loss_amount: string | null;
  source_name: string;
  source_url: string;
};

type ConfirmedRisk = {
  section_ref: string;
  clause_text: string;
  risk_tag: string;
  severity: "high" | "medium" | "low";
  explanation_uz: string;
  negotiate_uz: string;
  law_article: string;
  real_case: RealCase | null;
};

type ExtractedData = {
  parties?: { name: string; role: string }[];
  dates?: { date: string; description: string }[];
  amounts?: { amount: string; currency: string; description: string }[];
  obligations?: string[];
  penalties?: { clause_text: string; consequence: string }[];
  termination_rules?: { section_ref: string; description: string }[];
  clauses?: { section_ref: string; clause_text: string }[];
};

type Verdict = {
  risk_score: number;
  verdict_uz: string;
  confirmed_risks: ConfirmedRisk[];
  document_text: string;
  extracted?: ExtractedData;
};

type ChatMessage = {
  role: "user" | "assistant";
  content: string;
};

const categories: { value: Category; label: string }[] = [
  { value: "ijara", label: "Ijara" },
  { value: "mehnat", label: "Mehnat" },
  { value: "kredit", label: "Kredit" },
  { value: "boshqa", label: "Xizmat / Boshqa" },
];

const demoContracts: {
  id: string;
  filePath: string;
  fileName: string;
  category: Category;
  title: string;
  code: string;
  hint: string;
}[] = [
  {
    id: "ijara",
    filePath: "/demos/ijara_tuzoq.pdf",
    fileName: "ijara_tuzoq.pdf",
    category: "ijara",
    title: "Ijara shartnomasi",
    code: "No. 08-IJ/2026",
    hint: "Depozit · 24 soatda chiqarish · 5% penya",
  },
  {
    id: "mehnat",
    filePath: "/demos/mehnat_tuzoq.pdf",
    fileName: "mehnat_tuzoq.pdf",
    category: "mehnat",
    title: "Mehnat shartnomasi",
    code: "No. 112-M/2026",
    hint: "12 soat ish · 35% jarima · 9 oy sinov",
  },
  {
    id: "kredit",
    filePath: "/demos/kredit_tuzoq.pdf",
    fileName: "kredit_tuzoq.pdf",
    category: "kredit",
    title: "Avtolizing / Kredit",
    code: "No. 2026/AL-419",
    hint: "40% avans · 1.5% penya · yashirin komissiya",
  },
  {
    id: "boshqa",
    filePath: "/demos/xizmat_tuzoq.pdf",
    fileName: "xizmat_tuzoq.pdf",
    category: "boshqa",
    title: "Xizmat / Pudrat",
    code: "No. 14-QX/2026",
    hint: "100% oldindan to'lov · +40% narx · muddatsiz",
  },
];

const stageOrder: Stage[] = ["ocr", "extractor", "adversary", "judge"];

const stageNames: Record<Stage, string> = {
  ocr: "Hujjat skaneri (OCR)",
  extractor: "Rekvizit va faktlar tahlili",
  adversary: "Huquqiy ekspertiza",
  judge: "Yakuniy yuridik xulosa",
};

const stageDefaultDetails: Record<Stage, string> = {
  ocr: "Matn, band raqamlari va rekvizitlar ajratilmoqda",
  extractor: "Tomonlar, summalar, muddatlar va jarimalar tuzilmoqda",
  adversary: "O'zbekiston kodekslari va real holatlar bilan solishtirilmoqda",
  judge: "Dalillar tasdiqlanib, tavsiyalar tayyorlanmoqda",
};

const faqByCategory: Record<Category, string[]> = {
  ijara: [
    "Depozit summasi qancha va qachon qaytarilmaydi?",
    "Ijaraga beruvchi meni ogohlantirishsiz chiqarib yubora oladimi?",
    "Qaysi bandlarni imzolashdan oldin o'zgartirishni so'ray?",
    "Ta'mirlash xarajatlari kimga yuklangan?",
  ],
  mehnat: [
    "Ish vaqti va dam olish kunlari qonunga mosmi?",
    "Maoshdan jarima ushlab qolish sharti qonuniymi?",
    "Sinov muddati qancha va u to'g'ri belgilanganmi?",
    "Ish beruvchiga bandlarni qanday tuzatishni taklif qilay?",
  ],
  kredit: [
    "Avtomobil yetkazib berish muddati aniq ko'rsatilganmi?",
    "Muddatidan oldin yopsam yoki bekor qilsam qancha yo'qotaman?",
    "Kechikish penyasi va qo'shimcha komissiyalar qanday?",
    "Kreditorga qanday o'zgartirish xatini yuboray?",
  ],
  boshqa: [
    "Oldindan to'langan avans qaysi holatda qaytariladi?",
    "Ishlarni topshirish muddati aniq belgilanganmi?",
    "Pudratchi narxni bir tomonlama oshira oladimi?",
    "Shartnomani xavfsizroq qilish uchun nimani o'zgartiray?",
  ],
};

const MAX_FILE_SIZE = 10 * 1024 * 1024;

function formatTimer(seconds: number): string {
  const m = String(Math.floor(seconds / 60)).padStart(2, "0");
  const s = String(seconds % 60).padStart(2, "0");
  return `${m}:${s}`;
}

function severityLabel(sev: "high" | "medium" | "low"): string {
  if (sev === "high") return "XAVFLI";
  if (sev === "medium") return "E'TIBOR";
  return "PAST";
}

export default function VerdictaPage() {
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const splitInspectorRef = useRef<HTMLDivElement>(null);

  const [file, setFile] = useState<File | null>(null);
  const [selectedDemo, setSelectedDemo] = useState<string | null>(null);
  const [loadingDemo, setLoadingDemo] = useState<string | null>(null);
  const [category, setCategory] = useState<Category>("ijara");

  const [stage, setStage] = useState<Stage | null>(null);
  const [completedStages, setCompletedStages] = useState<Stage[]>([]);
  const [stageLogs, setStageLogs] = useState<Partial<Record<Stage, string>>>({});
  const [liveExtracted, setLiveExtracted] = useState<ExtractedData | null>(null);
  const [liveStats, setLiveStats] = useState<{ suspected: number; laws: number }>({ suspected: 0, laws: 0 });
  const [elapsedSec, setElapsedSec] = useState(0);

  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>("report");
  const [riskFilter, setRiskFilter] = useState<RiskFilter>("all");
  const [selectedRiskIdx, setSelectedRiskIdx] = useState<number>(0);
  const [showFullDoc, setShowFullDoc] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  useEffect(() => {
    if (!stage) return;
    const id = window.setInterval(() => setElapsedSec((prev) => prev + 1), 1000);
    return () => window.clearInterval(id);
  }, [stage]);

  const chooseFile = (candidate?: File, demoId: string | null = null) => {
    setError(null);
    setVerdict(null);
    setSelectedDemo(demoId);
    if (!candidate) return;
    const supported = ["application/pdf", "image/jpeg", "image/png", "image/webp"];
    if (!supported.includes(candidate.type)) {
      setError("PDF yoki JPG, PNG, WEBP rasm tanlang.");
      setFile(null);
      setSelectedDemo(null);
      return;
    }
    if (candidate.size > MAX_FILE_SIZE) {
      setError("Fayl hajmi 10 MB dan oshmasligi kerak.");
      setFile(null);
      setSelectedDemo(null);
      return;
    }
    setFile(candidate);
  };

  const pickDemo = async (demo: (typeof demoContracts)[number]) => {
    setError(null);
    setLoadingDemo(demo.id);
    try {
      const res = await fetch(demo.filePath);
      if (!res.ok) throw new Error("Namuna faylni yuklab bo'lmadi.");
      const blob = await res.blob();
      const demoFile = new File([blob], demo.fileName, { type: "application/pdf" });
      setCategory(demo.category);
      chooseFile(demoFile, demo.id);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Namuna faylni yuklashda xatolik.");
    } finally {
      setLoadingDemo(null);
    }
  };

  const analyze = async () => {
    if (!file) return;
    setError(null);
    setVerdict(null);
    setActiveTab("report");
    setRiskFilter("all");
    setSelectedRiskIdx(0);
    setShowFullDoc(false);
    setChatMessages([]);
    setChatError(null);
    setCompletedStages([]);
    setLiveExtracted(null);
    setLiveStats({ suspected: 0, laws: 0 });
    setElapsedSec(0);
    setStageLogs({ ocr: "Hujjat skaneri: matn va bandlar ajratilmoqda..." });
    setStage("ocr");

    const abortController = new AbortController();
    const timeoutId = window.setTimeout(() => abortController.abort(), 90000);

    try {
      const body = new FormData();
      body.append("file", file);
      body.append("category", category);
      const response = await fetch("/api/verdicta/analyze", {
        method: "POST",
        body,
        signal: abortController.signal,
      });
      if (!response.ok || !response.body) {
        const payload = await response.json().catch(() => null);
        throw new Error(payload?.error || "Tahlilni boshlash imkoni bo'lmadi.");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let finished = false;
      let receivedResult = false;

      while (!finished) {
        const { value, done } = await reader.read();
        finished = done;
        if (value) buffer += decoder.decode(value, { stream: !done });
        else if (done) buffer += decoder.decode();
        const events = buffer.split("\n\n");
        buffer = done ? "" : events.pop() || "";

        for (const rawEvent of events) {
          if (!rawEvent.trim()) continue;
          const eventName = rawEvent.match(/^event: (.+)$/m)?.[1];
          const dataLine = rawEvent.match(/^data: (.+)$/m)?.[1];
          if (!eventName || !dataLine) continue;
          const data = JSON.parse(dataLine);
          if (eventName === "stage") {
            const incomingStage = data.stage as Stage;
            setStage(incomingStage);
            if (data.label) {
              setStageLogs((prev) => ({ ...prev, [incomingStage]: data.label as string }));
            }
            if (data.meta?.extracted) {
              setLiveExtracted(data.meta.extracted as ExtractedData);
            }
            if (typeof data.meta?.suspectedCount === "number" || typeof data.meta?.lawCount === "number") {
              setLiveStats({
                suspected: Number(data.meta?.suspectedCount || 0),
                laws: Number(data.meta?.lawCount || 0),
              });
            }
            if (data.status === "done") {
              setCompletedStages((prev) => (prev.includes(incomingStage) ? prev : [...prev, incomingStage]));
            }
          }
          if (eventName === "error") throw new Error(data.message);
          if (eventName === "result") {
            receivedResult = true;
            setVerdict(data as Verdict);
            setStage(null);
          }
        }
      }

      if (!receivedResult) {
        throw new Error("Tahlil yakunlanmasdan aloqa uzildi. Iltimos, qayta urinib ko'ring.");
      }
    } catch (caught) {
      setStage(null);
      if (caught instanceof DOMException && caught.name === "AbortError") {
        setError("Tahlil juda uzoq davom etdi (90 soniya). Qayta urinib ko'ring.");
      } else {
        setError(caught instanceof Error ? caught.message : "Kutilmagan xatolik yuz berdi.");
      }
    } finally {
      window.clearTimeout(timeoutId);
    }
  };

  const askDocumentChat = async (questionText: string) => {
    const trimmed = questionText.trim();
    if (!trimmed || !verdict || chatLoading) return;

    setChatError(null);
    const nextMessages: ChatMessage[] = [...chatMessages, { role: "user", content: trimmed }];
    setChatMessages(nextMessages);
    setChatInput("");
    setChatLoading(true);

    try {
      const res = await fetch("/api/verdicta/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: trimmed,
          category,
          document_text: verdict.document_text,
          analysis: {
            risk_score: verdict.risk_score,
            verdict_uz: verdict.verdict_uz,
            confirmed_risks: verdict.confirmed_risks.map((r) => ({
              section_ref: r.section_ref,
              clause_text: r.clause_text,
              severity: r.severity,
              law_article: r.law_article,
              explanation_uz: r.explanation_uz,
              negotiate_uz: r.negotiate_uz,
            })),
          },
          history: chatMessages.slice(-6),
        }),
      });
      if (!res.ok || !res.body) {
        const payload = await res.json().catch(() => null);
        throw new Error(payload?.error || "Javob olib bo'lmadi.");
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let streamed = "";

      while (true) {
        const { value, done } = await reader.read();
        if (value) streamed += decoder.decode(value, { stream: !done });
        else if (done) streamed += decoder.decode();
        if (streamed) {
          setChatMessages([...nextMessages, { role: "assistant", content: streamed }]);
        }
        if (done) break;
      }
      if (!streamed) {
        setChatMessages([...nextMessages, { role: "assistant", content: "Javob bo'sh qaytdi." }]);
      }
    } catch (caught) {
      setChatError(caught instanceof Error ? caught.message : "Suhbatda xatolik yuz berdi.");
    } finally {
      setChatLoading(false);
    }
  };

  const handleChatSubmit = (event: FormEvent) => {
    event.preventDefault();
    askDocumentChat(chatInput);
  };

  const copyText = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const askAboutRisk = (risk: ConfirmedRisk) => {
    setActiveTab("chat");
    window.scrollTo({ top: 0, behavior: "smooth" });
    askDocumentChat(
      `${risk.section_ref || "Ushbu"} band ("${risk.clause_text.slice(0, 90)}") bo'yicha qanday xavf bor va muzokarada nima deyishim kerak?`,
    );
  };

  const reset = () => {
    setFile(null);
    setSelectedDemo(null);
    setVerdict(null);
    setActiveTab("report");
    setError(null);
    setStage(null);
    setCompletedStages([]);
    setStageLogs({});
    setLiveExtracted(null);
    setChatMessages([]);
    setChatError(null);
    if (fileInput.current) fileInput.current.value = "";
    if (cameraInput.current) cameraInput.current.value = "";
  };

  const filteredRisks = useMemo(() => {
    if (!verdict) return [];
    if (riskFilter === "all") return verdict.confirmed_risks;
    return verdict.confirmed_risks.filter((r) => r.severity === riskFilter);
  }, [verdict, riskFilter]);

  const activeRisk = filteredRisks[selectedRiskIdx] || filteredRisks[0] || null;

  const counts = useMemo(() => {
    const list = verdict?.confirmed_risks || [];
    return {
      all: list.length,
      high: list.filter((r) => r.severity === "high").length,
      medium: list.filter((r) => r.severity === "medium").length,
      low: list.filter((r) => r.severity === "low").length,
    };
  }, [verdict]);

  const riskTone = verdict
    ? verdict.risk_score >= 70
      ? "high"
      : verdict.risk_score >= 35
        ? "medium"
        : "low"
    : "low";

  const verdictStamp =
    riskTone === "high"
      ? "HOZIRCHA IMZOLAMANG"
      : riskTone === "medium"
        ? "O'ZGARTIRIB IMZOLANG"
        : "NISBATAN XAVFSIZ";

  const verdictScaleLabel =
    riskTone === "high" ? "Yuqori" : riskTone === "medium" ? "O'rta" : "Past";

  const currentStepNum = stage ? 2 : verdict ? (activeTab === "chat" ? 4 : 3) : 1;
  const categoryLabel = categories.find((c) => c.value === category)?.label || "Shartnoma";

  return (
    <div className={styles.shell}>
      <header className={styles.navbar}>
        <button className={styles.brandBtn} type="button" onClick={reset} aria-label="Verdicta bosh sahifa">
          <img src="/verdicta-mark.png" alt="Verdicta" className={styles.brandMarkImg} />
          <img src="/verdicta-wordmark.png" alt="Verdicta" className={styles.brandWordImg} />
        </button>

        {stage || verdict ? (
          <nav className={styles.topStepper} aria-label="Jarayon bosqichlari">
            <button
              type="button"
              className={`${styles.stepPill} ${styles.stepPillDone}`}
              onClick={reset}
              title="Yangi hujjat yuklash"
            >
              1 Yuklash ✓
            </button>
            <span
              className={`${styles.stepPill} ${currentStepNum === 2 ? styles.stepPillActive : styles.stepPillDone}`}
            >
              2 Tahlil {currentStepNum > 2 ? "✓" : ""}
            </span>
            <button
              type="button"
              disabled={!verdict}
              className={`${styles.stepPill} ${currentStepNum === 3 ? styles.stepPillActive : verdict ? styles.stepPillDone : ""}`}
              onClick={() => verdict && setActiveTab("report")}
            >
              3 Xulosa {currentStepNum > 3 ? "✓" : ""}
            </button>
            <button
              type="button"
              disabled={!verdict}
              className={`${styles.stepPill} ${currentStepNum === 4 ? styles.stepPillActive : ""}`}
              onClick={() => verdict && setActiveTab("chat")}
            >
              4 Suhbat
            </button>
          </nav>
        ) : (
          <nav className={styles.topLinks}>
            <a href="#qanday-ishlaydi">Qanday ishlaydi</a>
            <a href="#namunalar">Sinov namunalari</a>
          </nav>
        )}

        <div className={styles.navRight}>
          <span className={styles.memoryBadge}>
            <span className={styles.memoryDot} /> Faqat tezkor xotirada
          </span>
          {verdict && (
            <button className={styles.navResetBtn} type="button" onClick={reset}>
              <RotateCcw size={14} /> <span>Yangi tahlil</span>
            </button>
          )}
        </div>
      </header>

      <main className={styles.container}>
        {/* VIEW 1: UPLOAD LANDING */}
        {!stage && !verdict && (
          <>
            <section className={styles.heroGrid}>
              <div className={styles.heroCopy}>
                <span className={styles.heroPill}>
                  <span className={styles.pillDot} /> O&apos;zbekiston qonunchiligi asosida
                </span>
                <h1>
                  Imzolashdan oldin <br />
                  <span>hukmni biling.</span>
                </h1>
                <p className={styles.heroSub}>
                  Shartnomangizni 4 bosqichli huquqiy tizim tahlil qiladi va xavfli bandlarni sodda o&apos;zbek tilida,
                  qonun moddasi hamda real hayotiy misollar bilan ko&apos;rsatadi.
                </p>
                <div className={styles.trustRow}>
                  <span><Lock size={14} /> Fayl saqlanmaydi</span>
                  <span><Clock size={14} /> ~20 soniya</span>
                  <span><Check size={14} /> 1 sahifa bepul</span>
                </div>
              </div>

              <div className={styles.uploadCard}>
                <input
                  ref={fileInput}
                  className={styles.hiddenInput}
                  type="file"
                  accept="application/pdf,image/jpeg,image/png,image/webp"
                  onChange={(event) => {
                    chooseFile(event.target.files?.[0], null);
                    event.target.value = "";
                  }}
                />
                <input
                  ref={cameraInput}
                  className={styles.hiddenInput}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={(event) => {
                    chooseFile(event.target.files?.[0], null);
                    event.target.value = "";
                  }}
                />

                <div
                  role="button"
                  tabIndex={0}
                  className={`${styles.dropzone} ${dragging ? styles.dropzoneActive : ""} ${file ? styles.dropzoneSelected : ""}`}
                  onClick={() => fileInput.current?.click()}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") fileInput.current?.click();
                  }}
                  onDragOver={(event) => {
                    event.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(event) => {
                    event.preventDefault();
                    setDragging(false);
                    chooseFile(event.dataTransfer.files?.[0], null);
                  }}
                >
                  {file ? (
                    <>
                      <span className={styles.dropIconSelected}><FileText size={22} /></span>
                      <strong className={styles.fileName}>{file.name}</strong>
                      <span className={styles.dropMeta}>{(file.size / 1024).toFixed(1)} KB · almashtirish uchun bosing</span>
                      <button
                        type="button"
                        className={styles.clearInlineBtn}
                        onClick={(e) => {
                          e.stopPropagation();
                          reset();
                        }}
                      >
                        <X size={13} /> Olib tashlash
                      </button>
                    </>
                  ) : (
                    <>
                      <span className={styles.dropIcon}><Upload size={20} /></span>
                      <strong className={styles.dropTitle}>Shartnomani shu yerga tashlang</strong>
                      <span className={styles.dropMeta}>PDF, JPG yoki telefonda olingan rasm · 10 MB gacha</span>
                      <div className={styles.dropButtons} onClick={(e) => e.stopPropagation()}>
                        <button type="button" className={styles.secondaryChipBtn} onClick={() => fileInput.current?.click()}>
                          <Upload size={13} /> Fayl tanlash
                        </button>
                        <button type="button" className={styles.secondaryChipBtn} onClick={() => cameraInput.current?.click()}>
                          <Camera size={13} /> Kamera
                        </button>
                      </div>
                    </>
                  )}
                </div>

                <div className={styles.catSection}>
                  <span className={styles.catLabel}>Shartnoma turi</span>
                  <div className={styles.catPills} role="group" aria-label="Shartnoma turi">
                    {categories.map((item) => (
                      <button
                        key={item.value}
                        type="button"
                        aria-pressed={category === item.value}
                        className={`${styles.catPill} ${category === item.value ? styles.catPillActive : ""}`}
                        onClick={() => setCategory(item.value)}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>

                {error && (
                  <div className={styles.errorAlert} role="alert">
                    <ShieldAlert size={16} /> <span>{error}</span>
                  </div>
                )}

                <button className={styles.primaryBtn} disabled={!file} type="button" onClick={analyze}>
                  Tahlilni boshlash <ArrowRight size={17} />
                </button>
                <p className={styles.uploadNote}>
                  Verdicta yuristning o&apos;rnini bosmaydi — u imzodan oldin to&apos;g&apos;ri savol berishga yordam beradi.
                </p>
              </div>
            </section>

            <section id="qanday-ishlaydi" className={styles.sectionBlock}>
              <p className={styles.sectionEyebrow}>QANDAY ISHLAYDI</p>
              <h2 className={styles.sectionTitle}>Bitta AI emas — to&apos;rt bosqichli tekshiruv</h2>
              <div className={styles.howGrid}>
                <article className={styles.howCard}>
                  <span className={`${styles.howIcon} ${styles.howIconSlate}`}><FileSearch size={18} /></span>
                  <h3>1. Hujjat skaneri</h3>
                  <p>Matn, band raqamlari va rekvizitlarni o&apos;qib, tahlilga tayyorlaydi.</p>
                </article>
                <article className={styles.howCard}>
                  <span className={`${styles.howIcon} ${styles.howIconTeal}`}><FileText size={18} /></span>
                  <h3>2. Rekvizit va faktlar</h3>
                  <p>Tomonlar, summalar, muddatlar va jarimalarni aniq fakt sifatida ajratadi.</p>
                </article>
                <article className={styles.howCard}>
                  <span className={`${styles.howIcon} ${styles.howIconAmber}`}><AlertTriangle size={18} /></span>
                  <h3>3. Huquqiy ekspertiza</h3>
                  <p>Har bir bandni O&apos;zbekiston kodekslari va xavf shablonlari bilan tekshiradi.</p>
                </article>
                <article className={`${styles.howCard} ${styles.howCardDark}`}>
                  <span className={styles.howIconDark}><Scale size={18} /></span>
                  <h3>4. Yakuniy xulosa</h3>
                  <p>Dalillarni tasdiqlab, qonun moddasi va real hayotiy misol bilan yakuniy hukm beradi.</p>
                </article>
              </div>
            </section>

            <section id="namunalar" className={styles.sectionBlock}>
              <div className={styles.demoSectionHead}>
                <div>
                  <p className={styles.sectionEyebrow}>SINAB KO&apos;RISH UCHUN NAMUNALAR</p>
                  <h2 className={styles.sectionTitleSm}>Tayyor shartnomalarda tekshiring va asl PDF bilan solishtiring</h2>
                </div>
                <span className={styles.demoHintBadge}><Sparkles size={13} /> 1 klik bilan yuklanadi</span>
              </div>

              <div className={styles.demoGrid}>
                {demoContracts.map((demo) => {
                  const isActive = selectedDemo === demo.id;
                  const isLoading = loadingDemo === demo.id;
                  return (
                    <div key={demo.id} className={`${styles.demoCard} ${isActive ? styles.demoCardActive : ""}`}>
                      <button
                        type="button"
                        disabled={Boolean(loadingDemo)}
                        className={styles.demoSelectArea}
                        onClick={() => pickDemo(demo)}
                      >
                        <div className={styles.demoTopRow}>
                          <strong>{demo.title}</strong>
                          {isLoading ? (
                            <Loader2 size={14} className={styles.spin} />
                          ) : isActive ? (
                            <span className={styles.demoCheck}><Check size={12} /></span>
                          ) : (
                            <span className={styles.demoCode}>{demo.code}</span>
                          )}
                        </div>
                        <p>{demo.hint}</p>
                      </button>
                      <div className={styles.demoFooter}>
                        <a href={demo.filePath} download={demo.fileName} className={styles.demoDownload}>
                          <Download size={12} /> {demo.fileName} yuklab olish
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </>
        )}

        {/* VIEW 2: LIVE ANALYSIS STREAM */}
        {stage && (
          <section className={styles.liveWrap} aria-live="polite">
            <div className={styles.liveBanner}>
              <div className={styles.liveBannerLeft}>
                <div className={styles.liveLogoTile}>
                  <img src="/verdicta-mark.png" alt="" />
                </div>
                <div>
                  <span className={styles.liveSub}>{file?.name} · {categoryLabel}</span>
                  <h2>Hujjat tahlili davom etmoqda…</h2>
                </div>
              </div>
              <div className={styles.liveStats}>
                <div>
                  <strong>{liveExtracted?.clauses?.length ?? "—"}</strong>
                  <span>bandlar</span>
                </div>
                <div>
                  <strong>{liveStats.suspected || "—"}</strong>
                  <span>shubhali</span>
                </div>
                <div>
                  <strong>{liveStats.laws || "—"}</strong>
                  <span>qonunlar</span>
                </div>
                <div className={styles.timerBox}>{formatTimer(elapsedSec)}</div>
              </div>
            </div>

            <div className={styles.liveGrid}>
              <aside className={styles.liveSidebar}>
                <div className={styles.sideCard}>
                  <p className={styles.sideLabel}>FAKT VA REKVIZITLAR</p>
                  <div className={styles.factRows}>
                    <div><span>Tomonlar</span><strong>{liveExtracted?.parties?.length ?? "Aniqlanmoqda…"}</strong></div>
                    <div><span>Bandlar</span><strong>{liveExtracted?.clauses?.length ?? "—"}</strong></div>
                    <div><span>Summalar</span><strong>{liveExtracted?.amounts?.length ? `${liveExtracted.amounts[0].amount} ${liveExtracted.amounts[0].currency}` : "—"}</strong></div>
                    <div><span>Muddatlar</span><strong>{liveExtracted?.dates?.length ? liveExtracted.dates[0].date : "—"}</strong></div>
                    <div><span>Jarima shartlari</span><strong>{liveExtracted?.penalties?.length ?? "—"}</strong></div>
                  </div>
                </div>

                <div className={styles.sideCard}>
                  <p className={styles.sideLabel}>MANBALAR</p>
                  <ul className={styles.sourceList}>
                    <li><Check size={13} /> O&apos;zbekiston kodekslari (`pgvector`)</li>
                    <li><Check size={13} /> Real hayotiy holatlar bazasi</li>
                    <li><Lock size={13} /> Fayl xotiradan darhol o&apos;chiriladi</li>
                  </ul>
                </div>
              </aside>

              <div className={styles.liveFeedCard}>
                <div className={styles.liveFeedHead}>
                  <span>JONLI JARAYON</span>
                  <span>Bosqich {stageOrder.indexOf(stage) + 1} / 4</span>
                </div>
                <ul className={styles.timeline}>
                  {stageOrder.map((item) => {
                    const isDone = completedStages.includes(item);
                    const isCurrent = stage === item && !isDone;
                    const detail = stageLogs[item] || stageDefaultDetails[item];
                    return (
                      <li
                        key={item}
                        className={`${styles.tlItem} ${isDone ? styles.tlDone : isCurrent ? styles.tlActive : styles.tlPending}`}
                      >
                        <span className={styles.tlIcon}>
                          {isDone ? <Check size={13} /> : isCurrent ? <Loader2 size={13} className={styles.spin} /> : <span className={styles.tlDot} />}
                        </span>
                        <div className={styles.tlBody}>
                          <div className={styles.tlTop}>
                            <strong>{stageNames[item]}</strong>
                            <span className={styles.tlStatus}>
                              {isDone ? "Bajarildi" : isCurrent ? "Ishlamoqda" : "Navbatda"}
                            </span>
                          </div>
                          <p>{detail}</p>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </div>

            <div className={styles.progressBarOuter}>
              <div
                className={styles.progressBarInner}
                style={{ width: `${Math.min(100, ((completedStages.length + 0.5) / 4) * 100)}%` }}
              />
            </div>
          </section>
        )}

        {/* VIEW 3: REPORT & CLAUSE INSPECTOR */}
        {verdict && activeTab === "report" && (
          <section className={styles.reportWrap}>
            <div className={styles.verdictHeroGrid}>
              <div className={styles.verdictCard}>
                <div className={styles.verdictCardTop}>
                  <div className={`${styles.stamp} ${styles[`stamp_${riskTone}`]}`}>
                    <span className={styles.stampSub}>VERDICTA XULOSASI</span>
                    <strong>{verdictStamp}</strong>
                    <span className={styles.stampScore}>{verdict.risk_score} / 100</span>
                  </div>
                  <div className={styles.verdictMain}>
                    <span className={styles.docMetaPill}>{categoryLabel.toUpperCase()} · {file?.name}</span>
                    <h2>
                      {verdict.confirmed_risks.length > 0
                        ? `${verdict.confirmed_risks.length} ta band sizga qarshi ishlaydi.`
                        : "Yuqori xavfli band aniqlanmadi."}
                    </h2>
                    <p>{verdict.verdict_uz}</p>
                  </div>
                </div>

                <div className={styles.meterWrap}>
                  <div className={styles.meterHead}>
                    <span>Xavf darajasi</span>
                    <strong className={styles[`text_${riskTone}`]}>
                      {verdict.risk_score} / 100 · {verdictScaleLabel}
                    </strong>
                  </div>
                  <div className={styles.meterTrack}>
                    <span className={styles.meterMarker} style={{ left: `${Math.min(97, Math.max(3, verdict.risk_score))}%` }} />
                  </div>
                </div>
              </div>

              <div className={styles.factsDarkCard}>
                <span className={styles.darkEyebrow}>ASOSIY REKVIZITLAR · {categoryLabel.toUpperCase()}</span>
                <div className={styles.darkMainRow}>
                  <span>Aniqlangan summalar</span>
                  <strong>
                    {verdict.extracted?.amounts?.length
                      ? `${verdict.extracted.amounts[0].amount} ${verdict.extracted.amounts[0].currency}`
                      : "Ko'rsatilmagan"}
                  </strong>
                </div>
                <div className={styles.darkDivider} />
                <div className={styles.darkFacts}>
                  <div>
                    <span>Tomonlar</span>
                    <strong>
                      {verdict.extracted?.parties?.length
                        ? verdict.extracted.parties.map((p) => p.name).slice(0, 2).join(" ↔ ")
                        : "—"}
                    </strong>
                  </div>
                  <div>
                    <span>Muddatlar</span>
                    <strong>{verdict.extracted?.dates?.length ? verdict.extracted.dates[0].date : "Ko'rsatilmagan"}</strong>
                  </div>
                  <div>
                    <span>Jarima shartlari</span>
                    <strong>{verdict.extracted?.penalties?.length ?? 0} ta</strong>
                  </div>
                </div>
              </div>
            </div>

            {verdict.confirmed_risks.length > 0 && (
              <>
                <div className={styles.stripHeader}>
                  <h3>Tasdiqlangan xavflar</h3>
                  <button
                    type="button"
                    className={styles.linkAction}
                    onClick={() => splitInspectorRef.current?.scrollIntoView({ behavior: "smooth" })}
                  >
                    Bandma-band ko&apos;rish ↓
                  </button>
                </div>

                <div className={styles.summaryCardsGrid}>
                  {verdict.confirmed_risks.map((risk, idx) => (
                    <button
                      key={`${risk.risk_tag}-${idx}`}
                      type="button"
                      className={`${styles.summaryCard} ${activeRisk === risk ? styles.summaryCardSelected : ""}`}
                      onClick={() => {
                        setRiskFilter("all");
                        setSelectedRiskIdx(idx);
                        splitInspectorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                      }}
                    >
                      <div className={styles.summaryCardTop}>
                        <span className={`${styles.sevBadge} ${styles[`sev_${risk.severity}`]}`}>
                          {severityLabel(risk.severity)}
                        </span>
                        <span className={styles.bandRef}>{risk.section_ref || "Band"}</span>
                      </div>
                      <strong>{risk.clause_text.slice(0, 68)}{risk.clause_text.length > 68 ? "…" : ""}</strong>
                      <p>{risk.explanation_uz.slice(0, 92)}{risk.explanation_uz.length > 92 ? "…" : ""}</p>
                    </button>
                  ))}
                </div>

                <div ref={splitInspectorRef} className={styles.splitSection}>
                  <div className={styles.filterBar}>
                    <div className={styles.filterPills}>
                      <button
                        type="button"
                        className={`${styles.filterPill} ${riskFilter === "all" ? styles.filterPillActive : ""}`}
                        onClick={() => { setRiskFilter("all"); setSelectedRiskIdx(0); }}
                      >
                        Hammasi ({counts.all})
                      </button>
                      {counts.high > 0 && (
                        <button
                          type="button"
                          className={`${styles.filterPill} ${riskFilter === "high" ? styles.filterPillActive : ""}`}
                          onClick={() => { setRiskFilter("high"); setSelectedRiskIdx(0); }}
                        >
                          Xavfli ({counts.high})
                        </button>
                      )}
                      {counts.medium > 0 && (
                        <button
                          type="button"
                          className={`${styles.filterPill} ${riskFilter === "medium" ? styles.filterPillActive : ""}`}
                          onClick={() => { setRiskFilter("medium"); setSelectedRiskIdx(0); }}
                        >
                          E&apos;tibor ({counts.medium})
                        </button>
                      )}
                      {counts.low > 0 && (
                        <button
                          type="button"
                          className={`${styles.filterPill} ${riskFilter === "low" ? styles.filterPillActive : ""}`}
                          onClick={() => { setRiskFilter("low"); setSelectedRiskIdx(0); }}
                        >
                          Past ({counts.low})
                        </button>
                      )}
                    </div>
                    <span className={styles.filterHint}>Bandni bosing — batafsil tahlil o&apos;ngda ochiladi</span>
                  </div>

                  <div className={styles.splitGrid}>
                    <div className={styles.clausesPane}>
                      <div className={styles.clausesPaneHead}>
                        <div>
                          <strong>{file?.name}</strong>
                          <span>Aniqlangan shartnoma bandlari</span>
                        </div>
                        <button
                          type="button"
                          className={styles.rawDocToggle}
                          onClick={() => setShowFullDoc((v) => !v)}
                        >
                          {showFullDoc ? "Bandlarga qaytish" : "To'liq matn"}
                        </button>
                      </div>

                      {showFullDoc ? (
                        <pre className={styles.rawDocText}>{verdict.document_text}</pre>
                      ) : (
                        <div className={styles.clauseList}>
                          {filteredRisks.map((risk, idx) => (
                            <button
                              key={`${risk.risk_tag}-item-${idx}`}
                              type="button"
                              className={`${styles.clauseRow} ${styles[`clauseRow_${risk.severity}`]} ${selectedRiskIdx === idx ? styles.clauseRowActive : ""}`}
                              onClick={() => setSelectedRiskIdx(idx)}
                            >
                              <div className={styles.clauseRowMeta}>
                                <span>{risk.section_ref || `Band #${idx + 1}`}</span>
                                {risk.real_case && <span className={styles.caseDotBadge}>Real misol bor</span>}
                              </div>
                              <p>{risk.clause_text}</p>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {activeRisk && (
                      <article className={styles.inspectorCard}>
                        <div className={styles.inspectorHead}>
                          <span className={styles.inspectorBand}>{activeRisk.section_ref || "Band"}</span>
                          <span className={`${styles.sevBadge} ${styles[`sev_${activeRisk.severity}`]}`}>
                            {severityLabel(activeRisk.severity)}
                          </span>
                        </div>

                        <blockquote className={styles.inspectorQuote}>{activeRisk.clause_text}</blockquote>

                        <div className={styles.inspectorBlock}>
                          <span className={styles.blockEyebrow}>ODDIY TILDA</span>
                          <p>{activeRisk.explanation_uz}</p>
                        </div>

                        {activeRisk.law_article && activeRisk.law_article !== "NULL" && (
                          <div className={styles.lawBox}>
                            <span className={styles.blockEyebrow}>QONUN ASOSI</span>
                            <p>{activeRisk.law_article}</p>
                          </div>
                        )}

                        {activeRisk.real_case && (
                          <aside className={styles.caseBox}>
                            <div className={styles.caseBoxTop}>
                              <span><ShieldAlert size={14} /> REAL HAYOTIY MISOL</span>
                              <strong>{activeRisk.real_case.source_name}</strong>
                            </div>
                            <h4>{activeRisk.real_case.title_uz}</h4>
                            <p>{activeRisk.real_case.story_uz}</p>
                            <div className={styles.caseBoxFoot}>
                              {activeRisk.real_case.loss_amount && (
                                <span className={styles.lossBadge}>Zarar: {activeRisk.real_case.loss_amount}</span>
                              )}
                              <a href={activeRisk.real_case.source_url} target="_blank" rel="noreferrer">
                                Manbani ko&apos;rish <ArrowRight size={13} />
                              </a>
                            </div>
                          </aside>
                        )}

                        <div className={styles.negotiateBox}>
                          <span className={styles.blockEyebrow}>MUZOKARA UCHUN TAKLIF</span>
                          <p>{activeRisk.negotiate_uz}</p>
                        </div>

                        <div className={styles.inspectorActions}>
                          <button
                            type="button"
                            className={styles.primarySmBtn}
                            onClick={() => copyText(activeRisk.negotiate_uz, `neg-${selectedRiskIdx}`)}
                          >
                            {copiedId === `neg-${selectedRiskIdx}` ? <Check size={14} /> : <Copy size={14} />}
                            {copiedId === `neg-${selectedRiskIdx}` ? "Nusxa olindi" : "Taklifni nusxalash"}
                          </button>
                          <button
                            type="button"
                            className={styles.secondarySmBtn}
                            onClick={() => askAboutRisk(activeRisk)}
                          >
                            <MessageSquare size={14} /> Bu band haqida so&apos;rash
                          </button>
                        </div>
                      </article>
                    )}
                  </div>
                </div>
              </>
            )}

            {verdict.confirmed_risks.length === 0 && (
              <div className={styles.safeBanner}>
                <ShieldCheck size={20} />
                <div>
                  <strong>Tasdiqlangan jiddiy xavf topilmadi</strong>
                  <p>Shartnoma matni yuzasidan qo&apos;shimcha savollaringiz bo&apos;lsa, pastdagi tugma orqali so&apos;rashingiz mumkin.</p>
                </div>
              </div>
            )}

            <div className={styles.reportBottomBar}>
              <div className={styles.reportBottomBtns}>
                <button
                  type="button"
                  className={styles.primarySmBtn}
                  onClick={() => {
                    setActiveTab("chat");
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                >
                  <MessageSquare size={15} /> Hujjat bo&apos;yicha savol berish
                </button>
                <button type="button" className={styles.secondarySmBtn} onClick={reset}>
                  <RotateCcw size={15} /> Yangi shartnoma tekshirish
                </button>
              </div>
              <p className={styles.disclaimerText}>
                <Info size={13} /> Bu yuridik maslahat emas. Muhim qarorlardan oldin yurist bilan maslahatlashing.
              </p>
            </div>
          </section>
        )}

        {/* VIEW 4: CONTEXTUAL DOCUMENT CHAT */}
        {verdict && activeTab === "chat" && (
          <section className={styles.chatWorkspace}>
            <aside className={styles.chatSidebar}>
              <div className={styles.chatDocCard}>
                <div className={styles.chatDocIcon}><FileText size={18} /></div>
                <div>
                  <strong>{file?.name}</strong>
                  <span className={styles[`text_${riskTone}`]}>
                    Xavf: {verdict.risk_score}/100 · {verdictStamp}
                  </span>
                </div>
              </div>

              <button type="button" className={styles.backToReportBtn} onClick={() => setActiveTab("report")}>
                ← Xulosa va bandlarga qaytish
              </button>

              <div className={styles.faqBox}>
                <p className={styles.sideLabel}>KO&apos;P BERILADIGAN SAVOLLAR</p>
                <div className={styles.faqList}>
                  {faqByCategory[category].map((q) => (
                    <button
                      key={q}
                      type="button"
                      className={styles.faqBtn}
                      onClick={() => askDocumentChat(q)}
                      disabled={chatLoading}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            </aside>

            <div className={styles.chatPane}>
              <div className={styles.chatPaneHead}>
                <div className={styles.chatHeadTitle}>
                  <img src="/verdicta-mark.png" alt="" />
                  <div>
                    <strong>Hujjat bo&apos;yicha suhbat</strong>
                    <span>Javoblar faqat joriy shartnoma matni va tahlil natijasi asosida beriladi</span>
                  </div>
                </div>
              </div>

              <div className={styles.chatFeed}>
                {chatMessages.length === 0 && (
                  <div className={styles.chatEmpty}>
                    <MessageSquare size={22} />
                    <strong>Shartnoma bandlari haqida istalgan savolni bering</strong>
                    <p>AI faqat joriy hujjat va tahlil kontekstidan javob qaytaradi; hujjatda yo&apos;q ma&apos;lumotni to&apos;qimaydi.</p>
                  </div>
                )}

                {chatMessages.map((msg, idx) => (
                  <div key={idx} className={msg.role === "user" ? styles.msgRowUser : styles.msgRowBot}>
                    {msg.role === "assistant" && (
                      <div className={styles.botAvatar}>
                        <img src="/verdicta-mark.png" alt="Verdicta" />
                      </div>
                    )}
                    <div className={msg.role === "user" ? styles.bubbleUser : styles.bubbleBot}>
                      <div className={styles.bubbleText}>{msg.content}</div>
                      {msg.role === "assistant" && !chatLoading && (
                        <button
                          type="button"
                          className={styles.copyBubbleBtn}
                          onClick={() => copyText(msg.content, `chat-${idx}`)}
                        >
                          {copiedId === `chat-${idx}` ? <Check size={12} /> : <Copy size={12} />}
                          {copiedId === `chat-${idx}` ? "Nusxa olindi" : "Nusxa olish"}
                        </button>
                      )}
                    </div>
                  </div>
                ))}

                {chatLoading && chatMessages[chatMessages.length - 1]?.role !== "assistant" && (
                  <div className={styles.msgRowBot}>
                    <div className={styles.botAvatar}>
                      <img src="/verdicta-mark.png" alt="Verdicta" />
                    </div>
                    <div className={styles.bubbleBot}>
                      <span className={styles.typingInline}>
                        <Loader2 size={14} className={styles.spin} /> Javob tayyorlanmoqda…
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {chatError && <p className={styles.chatErr}>{chatError}</p>}

              <form className={styles.chatInputBar} onSubmit={handleChatSubmit}>
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Shartnoma haqida istalgan savol..."
                  disabled={chatLoading}
                />
                <button type="submit" disabled={chatLoading || !chatInput.trim()} aria-label="Yuborish">
                  {chatLoading ? <Loader2 size={16} className={styles.spin} /> : <Send size={16} />}
                </button>
              </form>
            </div>
          </section>
        )}
      </main>

      {verdict && activeTab === "report" && (
        <button
          type="button"
          className={styles.floatingChatBtn}
          onClick={() => {
            setActiveTab("chat");
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
          aria-label="Hujjat bo'yicha savol berish"
          title="Hujjat bilan suhbat"
        >
          <MessageSquare size={20} />
        </button>
      )}
    </div>
  );
}
