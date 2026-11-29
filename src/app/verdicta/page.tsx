"use client";

import { FormEvent, useRef, useState } from "react";
import {
  ArrowRight,
  Check,
  Download,
  FileText,
  Loader2,
  MessageSquare,
  RotateCcw,
  Scale,
  Send,
  ShieldAlert,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import styles from "./verdicta.module.css";

type Category = "ijara" | "mehnat" | "kredit" | "boshqa";
type Stage = "ocr" | "extractor" | "adversary" | "judge";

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

type Verdict = {
  risk_score: number;
  verdict_uz: string;
  confirmed_risks: ConfirmedRisk[];
  document_text: string;
  extracted?: unknown;
};

type ChatMessage = {
  role: "user" | "assistant";
  content: string;
};

const categories: { value: Category; label: string }[] = [
  { value: "ijara", label: "Ijara" },
  { value: "mehnat", label: "Mehnat" },
  { value: "kredit", label: "Kredit" },
  { value: "boshqa", label: "Boshqa" },
];

const demoContracts: {
  id: string;
  filePath: string;
  fileName: string;
  category: Category;
  title: string;
  hint: string;
}[] = [
  {
    id: "ijara",
    filePath: "/demos/ijara_tuzoq.pdf",
    fileName: "ijara_tuzoq.pdf",
    category: "ijara",
    title: "Ijara shartnomasi",
    hint: "Depozit + 24 soatda chiqarish + 5% penya",
  },
  {
    id: "mehnat",
    filePath: "/demos/mehnat_tuzoq.pdf",
    fileName: "mehnat_tuzoq.pdf",
    category: "mehnat",
    title: "Mehnat shartnomasi",
    hint: "12 soat ish + jarima + noqonuniy sinov",
  },
  {
    id: "kredit",
    filePath: "/demos/kredit_tuzoq.pdf",
    fileName: "kredit_tuzoq.pdf",
    category: "kredit",
    title: "Avtolizing / Kredit",
    hint: "40% avans + 1.5% penya + yashirin foiz",
  },
  {
    id: "boshqa",
    filePath: "/demos/xizmat_tuzoq.pdf",
    fileName: "xizmat_tuzoq.pdf",
    category: "boshqa",
    title: "Xizmat / Pudrat",
    hint: "100% oldindan to'lov + noaniq muddat",
  },
];

const stageNames: Record<Stage, string> = {
  ocr: "1. Hujjat skaneri (OCR)",
  extractor: "2. Rekvizit va faktlar tahlili",
  adversary: "3. Huquqiy ekspertiza",
  judge: "4. Yakuniy yuridik xulosa",
};

const stageDefaultDetails: Record<Stage, string> = {
  ocr: "Matn va bandlar ajratiladi",
  extractor: "Tomonlar, summalar va majburiyatlar tuziladi",
  adversary: "O'zbekiston kodekslari bo'yicha xavflar tekshiriladi",
  judge: "Dalillar tasdiqlanib, hayotiy misollar biriktiriladi",
};

const stageOrder: Stage[] = ["ocr", "extractor", "adversary", "judge"];
const MAX_FILE_SIZE = 10 * 1024 * 1024;

const starterQuestions = [
  "Eng xavfli band qaysi?",
  "Imzolashdan oldin nimani o'zgartirishni so'ray?",
  "Qonun bo'yicha mening foydamga qaysi modda bor?",
];

export default function VerdictaPage() {
  const fileInput = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [selectedDemo, setSelectedDemo] = useState<string | null>(null);
  const [loadingDemo, setLoadingDemo] = useState<string | null>(null);
  const [category, setCategory] = useState<Category>("ijara");
  const [stage, setStage] = useState<Stage | null>(null);
  const [completedStages, setCompletedStages] = useState<Stage[]>([]);
  const [stageLogs, setStageLogs] = useState<Partial<Record<Stage, string>>>({});
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  const [chatOpen, setChatOpen] = useState(false);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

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
    setChatOpen(false);
    setChatMessages([]);
    setChatError(null);
    setCompletedStages([]);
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
      let addedBubble = false;

      while (true) {
        const { value, done } = await reader.read();
        if (value) {
          streamed += decoder.decode(value, { stream: !done });
        } else if (done) {
          streamed += decoder.decode();
        }
        if (streamed) {
          addedBubble = true;
          setChatMessages([...nextMessages, { role: "assistant", content: streamed }]);
        }
        if (done) break;
      }
      if (!addedBubble) {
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

  const reset = () => {
    setFile(null);
    setSelectedDemo(null);
    setVerdict(null);
    setError(null);
    setStage(null);
    setCompletedStages([]);
    setStageLogs({});
    setChatOpen(false);
    setChatMessages([]);
    setChatError(null);
    if (fileInput.current) fileInput.current.value = "";
  };

  const riskTone = verdict
    ? verdict.risk_score >= 70
      ? "high"
      : verdict.risk_score >= 35
        ? "medium"
        : "low"
    : "low";

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <a className={styles.brand} href="/verdicta" aria-label="Verdicta bosh sahifa">
          <span className={styles.brandMark}><Scale size={19} strokeWidth={2.2} /></span>
          <span>VERDICTA</span>
        </a>
        <span className={styles.headerNote}>O&apos;zbekiston shartnomalari uchun</span>
      </header>

      <section className={styles.intro}>
        <p className={styles.eyebrow}>SHARTNOMANI TUSHUNING. QARORNI O&apos;ZINGIZ QILING.</p>
        <h1>Imzolashdan oldin,<br /><em>aniq bilib oling.</em></h1>
        <p className={styles.lead}>Xavfli bandlarni toping. Ularni qonun va hayotiy misollar bilan solishtiring.</p>
      </section>

      <section className={styles.workspace} aria-label="Shartnoma tahlili">
        {!verdict ? (
          <div className={styles.formPanel}>
            <div className={styles.panelHeading}>
              <span className={styles.step}>01</span>
              <div>
                <h2>Shartnoma fayli</h2>
                <p>Bir sahifagacha, 10 MB gacha</p>
              </div>
            </div>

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
            <button
              className={`${styles.dropzone} ${dragging ? styles.dropzoneActive : ""} ${file ? styles.dropzoneSelected : ""}`}
              type="button"
              onClick={() => fileInput.current?.click()}
              onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDrop={(event) => {
                event.preventDefault();
                setDragging(false);
                chooseFile(event.dataTransfer.files?.[0], null);
              }}
            >
              {file ? (
                <>
                  <span className={styles.uploadIcon}><FileText size={21} /></span>
                  <span className={styles.fileName}>{file.name}</span>
                  <span className={styles.fileMeta}>{(file.size / 1024).toFixed(1)} KB · almashtirish uchun bosing</span>
                </>
              ) : (
                <>
                  <span className={styles.uploadIcon}><Upload size={20} /></span>
                  <span className={styles.dropTitle}>Faylni shu yerga tashlang</span>
                  <span className={styles.fileMeta}>yoki qurilmadan tanlang · PDF, JPG, PNG, WEBP</span>
                </>
              )}
            </button>
            {file && !stage && (
              <div className={styles.clearFileRow}>
                <button className={styles.removeFile} type="button" onClick={reset}>
                  <X size={13} /> Faylni olib tashlash
                </button>
              </div>
            )}

            <div className={styles.demoSection}>
              <div className={styles.demoHeader}>
                <Sparkles size={13} />
                <span>Tekshirish uchun tayyor xavfli namunalar (1 klik)</span>
              </div>
              <div className={styles.demoGrid}>
                {demoContracts.map((demo) => {
                  const isActive = selectedDemo === demo.id;
                  const isLoading = loadingDemo === demo.id;
                  return (
                    <div
                      key={demo.id}
                      className={`${styles.demoCard} ${isActive ? styles.demoCardActive : ""}`}
                    >
                      <button
                        type="button"
                        disabled={Boolean(stage) || Boolean(loadingDemo)}
                        className={styles.demoSelectBtn}
                        onClick={() => pickDemo(demo)}
                      >
                        <div className={styles.demoCardTop}>
                          <strong>{demo.title}</strong>
                          {isLoading ? <Loader2 size={13} className={styles.spin} /> : isActive ? <Check size={13} /> : null}
                        </div>
                        <span>{demo.hint}</span>
                      </button>
                      <div className={styles.demoCardFooter}>
                        <a
                          href={demo.filePath}
                          download={demo.fileName}
                          className={styles.demoDownloadLink}
                          title={`${demo.fileName} faylini yuklab olish`}
                        >
                          <Download size={12} />
                          <span>{demo.fileName} yuklab olish</span>
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className={styles.categoryBlock}>
              <div className={styles.categoryTitle}><span className={styles.step}>02</span><h2>Shartnoma turi</h2></div>
              <div className={styles.categories} role="group" aria-label="Shartnoma turi">
                {categories.map((item) => (
                  <button
                    className={`${styles.categoryButton} ${category === item.value ? styles.categorySelected : ""}`}
                    key={item.value}
                    type="button"
                    aria-pressed={category === item.value}
                    onClick={() => setCategory(item.value)}
                  >
                    {category === item.value && <Check size={14} />}
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {error && <div className={styles.errorMessage} role="alert"><ShieldAlert size={17} />{error}</div>}

            {stage ? (
              <div className={styles.progressPanel} aria-live="polite">
                <div className={styles.progressTrack}>
                  {stageOrder.map((item) => (
                    <span
                      key={item}
                      className={
                        completedStages.includes(item) || stageOrder.indexOf(item) <= stageOrder.indexOf(stage)
                          ? styles.progressDone
                          : ""
                      }
                    />
                  ))}
                </div>
                <ul className={styles.stageTimeline}>
                  {stageOrder.map((item) => {
                    const isDone = completedStages.includes(item);
                    const isCurrent = stage === item && !isDone;
                    const detail = stageLogs[item] || stageDefaultDetails[item];
                    return (
                      <li
                        key={item}
                        className={`${styles.stageRow} ${isDone ? styles.stageRowDone : isCurrent ? styles.stageRowActive : styles.stageRowPending}`}
                      >
                        <span className={styles.stageIndicator}>
                          {isDone ? <Check size={12} /> : isCurrent ? <span className={styles.pulseDot} /> : <span className={styles.idleDot} />}
                        </span>
                        <div className={styles.stageBody}>
                          <strong>{stageNames[item]}</strong>
                          <span>{detail}</span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : (
              <button className={styles.analyzeButton} disabled={!file} onClick={analyze} type="button">
                Tahlilni boshlash <ArrowRight size={17} />
              </button>
            )}

            <p className={styles.privacy}><span /> Fayl tahlildan keyin saqlanmaydi</p>
          </div>
        ) : (
          <div className={styles.report}>
            <div className={styles.reportTop}>
              <div>
                <p className={styles.eyebrow}>TAHLIL NATIJASI</p>
                <h2>Shartnomangiz bo&apos;yicha xulosa</h2>
              </div>
              <div className={styles.reportActions}>
                <button
                  className={`${styles.chatTriggerButton} ${chatOpen ? styles.chatTriggerActive : ""}`}
                  type="button"
                  onClick={() => setChatOpen((prev) => !prev)}
                  title="Joriy hujjat bo'yicha savol berish"
                >
                  <MessageSquare size={16} />
                  <span>Hujjat bo&apos;yicha savol</span>
                </button>
                <button className={styles.resetButton} type="button" onClick={reset} title="Yangi tahlil">
                  <RotateCcw size={17} /><span>Yangi tahlil</span>
                </button>
              </div>
            </div>

            {chatOpen && (
              <section className={styles.chatPanel} aria-label="Hujjat bo'yicha AI suhbat">
                <div className={styles.chatHeader}>
                  <div className={styles.chatTitleGroup}>
                    <MessageSquare size={16} />
                    <div>
                      <strong>Hujjat bo&apos;yicha suhbat</strong>
                      <span>Faqat joriy shartnoma matni va tahlil natijasi asosida javob beradi</span>
                    </div>
                  </div>
                  <button
                    className={styles.chatCloseBtn}
                    type="button"
                    onClick={() => setChatOpen(false)}
                    aria-label="Suhbatni yopish"
                  >
                    <X size={15} />
                  </button>
                </div>

                {chatMessages.length === 0 && (
                  <div className={styles.chatStarters}>
                    {starterQuestions.map((q) => (
                      <button
                        key={q}
                        type="button"
                        className={styles.starterChip}
                        onClick={() => askDocumentChat(q)}
                        disabled={chatLoading}
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                )}

                {chatMessages.length > 0 && (
                  <div className={styles.chatMessages}>
                    {chatMessages.map((msg, idx) => (
                      <div
                        key={idx}
                        className={msg.role === "user" ? styles.chatMsgUser : styles.chatMsgAssistant}
                      >
                        {msg.content}
                      </div>
                    ))}
                    {chatLoading && chatMessages[chatMessages.length - 1]?.role !== "assistant" && (
                      <div className={styles.chatMsgAssistant}>
                        <Loader2 size={14} className={styles.spin} /> Javob tayyorlanmoqda...
                      </div>
                    )}
                  </div>
                )}

                {chatError && <p className={styles.chatError}>{chatError}</p>}

                <form className={styles.chatForm} onSubmit={handleChatSubmit}>
                  <input
                    className={styles.chatInput}
                    type="text"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Shartnoma bandlari haqida savol bering..."
                    disabled={chatLoading}
                  />
                  <button
                    className={styles.chatSendBtn}
                    type="submit"
                    disabled={chatLoading || !chatInput.trim()}
                    aria-label="Yuborish"
                  >
                    {chatLoading ? <Loader2 size={15} className={styles.spin} /> : <Send size={15} />}
                  </button>
                </form>
              </section>
            )}

            <div className={`${styles.verdictBanner} ${styles[`tone_${riskTone}`]}`}>
              <div className={styles.scoreBlock}>
                <span className={styles.score}>{verdict.risk_score}</span>
                <span className={styles.scoreLabel}>/ 100 xavf</span>
              </div>
              <p>{verdict.verdict_uz}</p>
            </div>

            <div className={styles.risksHeader}>
              <h3>Aniqlangan bandlar</h3>
              <span>{verdict.confirmed_risks.length} ta</span>
            </div>
            {verdict.confirmed_risks.length === 0 ? (
              <p className={styles.emptyRisks}>Tahlilda tasdiqlangan yuqori xavfli band aniqlanmadi.</p>
            ) : (
              <div className={styles.riskList}>
                {verdict.confirmed_risks.map((risk, index) => (
                  <article className={styles.riskItem} key={`${risk.risk_tag}-${index}`}>
                    <div className={styles.riskItemHead}>
                      <span className={`${styles.severity} ${styles[`severity_${risk.severity}`]}`} />
                      <h4>{risk.section_ref || "Band ko'rsatilmagan"}</h4>
                      {risk.law_article && risk.law_article !== "NULL" && <span className={styles.lawTag}>{risk.law_article}</span>}
                    </div>
                    <blockquote>{risk.clause_text}</blockquote>
                    <p className={styles.riskExplanation}>{risk.explanation_uz}</p>
                    <div className={styles.negotiation}><strong>Muzokara uchun</strong><p>{risk.negotiate_uz}</p></div>
                    {risk.real_case && (
                      <aside className={styles.caseAlert}>
                        <div className={styles.caseLabel}><ShieldAlert size={15} /> REAL HAYOTIY MISOL <span>{risk.real_case.source_name}</span></div>
                        <h5>{risk.real_case.title_uz}</h5>
                        <p>{risk.real_case.story_uz}</p>
                        {risk.real_case.loss_amount && <strong className={styles.loss}>{risk.real_case.loss_amount}</strong>}
                        <a href={risk.real_case.source_url} target="_blank" rel="noreferrer">
                          Manbani ko&apos;rish <ArrowRight size={14} />
                        </a>
                      </aside>
                    )}
                  </article>
                ))}
              </div>
            )}
            <p className={styles.disclaimer}>Bu tahlil ma&apos;lumot uchun. Muhim qaror oldidan yurist bilan maslahatlashing.</p>
          </div>
        )}
      </section>

      {verdict && !chatOpen && (
        <button
          className={styles.floatingChatIcon}
          type="button"
          onClick={() => {
            setChatOpen(true);
            window.scrollTo({ top: 180, behavior: "smooth" });
          }}
          aria-label="Hujjat bo'yicha savol berish"
          title="Hujjat bilan suhbat"
        >
          <MessageSquare size={20} />
        </button>
      )}

      <footer className={styles.footer}>
        <span>VERDICTA <span className={styles.footerDot}>·</span> HUQUQIY ANIQLIK</span>
        <span>Maxfiylik birinchi o&apos;rinda</span>
      </footer>
    </main>
  );
}
