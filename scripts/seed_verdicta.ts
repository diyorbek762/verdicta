import { GoogleGenerativeAI } from "@google/generative-ai";
import { createClient } from "@supabase/supabase-js";
import * as dotenv from "dotenv";
import * as fs from "fs";
import * as path from "path";

dotenv.config({ path: path.resolve(__dirname, "../.env.local") });

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const googleKey = process.env.GOOGLE_API_KEY;

if (!supabaseUrl || !supabaseKey || !googleKey) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, or GOOGLE_API_KEY in .env.local");
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const genAI = new GoogleGenerativeAI(googleKey);
const embeddingModel = genAI.getGenerativeModel({ model: "gemini-embedding-2" });

type LawSeed = {
  id: string;
  title: string;
  content: string;
};

type CaseSeed = {
  id: string;
  category: "ijara" | "mehnat" | "kredit" | "boshqa";
  risk_tags: string[];
  title_uz: string;
  story_uz: string;
  loss_amount: string | null;
  source_name: string;
  source_url: string;
};

const CURATED_LAWS: LawSeed[] = [
  {
    id: "fk-260-262",
    title: "Fuqarolik Kodeksi",
    content:
      "260-modda, 261-modda, 262-modda. Neustoyka (jarima va penya). Neustoyka — majburiyat bajarilmagan yoki kechiktirilgan taqdirda to'lanadigan pul summasi. Neustoyka to'g'risidagi kelishuv albatta yozma shaklda tuzilishi shart, aks holda haqiqiy emas.",
  },
  {
    id: "fk-293",
    title: "Fuqarolik Kodeksi",
    content:
      "293-modda. Majburiyatni bajarishdan bir tomonlama bosh tortishga yo'l qo'yilmasligi. Majburiyatni bajarishdan bir tomonlama bosh tortishga va shartnoma shartlarini bir tomonlama o'zgartirishga yo'l qo'yilmaydi, qonun hujjatlari yoki shartnomada nazarda tutilgan hollar bundan mustasno.",
  },
  {
    id: "fk-324",
    title: "Fuqarolik Kodeksi",
    content:
      "324-modda. Zararni qoplash majburiyati. Majburiyatni buzgan shaxs ikkinchi tarafga yetkazilgan real zarar va boy berilgan foydani to'liq qoplashi shart.",
  },
  {
    id: "fk-326",
    title: "Fuqarolik Kodeksi",
    content:
      "326-modda. Neustoykani kamaytirish. Agar to'lanishi lozim bo'lgan neustoyka (penya yoki jarima, masalan kuniga 1-5% kabi haddan tashqari katta stavkalar) majburiyatni buzish oqibatlariga nomutanosib bo'lsa, sud neustoykani kamaytirishga haqli.",
  },
  {
    id: "fk-335",
    title: "Fuqarolik Kodeksi",
    content:
      "335-modda. Fors-major (yengib bo'lmaydigan kuchlar). Tabiiy ofat, urush, pandemiya yoki davlat organlari taqiqi kabi yengib bo'lmaydigan kuchlar oqibatida majburiyat bajarilmasa, shaxs javobgarlikdan ozod qilinadi. Fors-majorni butunlay istisno qiluvchi shartlar asossiz yuklama hisoblanadi.",
  },
  {
    id: "fk-354",
    title: "Fuqarolik Kodeksi",
    content:
      "354-modda. Shartnoma erkinligi. Fuqarolar va yuridik shaxslar shartnoma tuzishda erkindir. Shartnoma tuzishga majburlashga yo'l qo'yilmaydi va shartnoma shartlari qonun hujjatlariga zid bo'lmasligi shart.",
  },
  {
    id: "fk-382-385",
    title: "Fuqarolik Kodeksi",
    content:
      "382-modda, 385-modda. Shartnomani o'zgartirish va bekor qilish. Shartnoma taraflar kelishuvi, sud qarori yoki qonunda nazarda tutilgan hollardagina bekor qilinadi. Sudga murojaat qilishdan oldin ikkinchi tarafga yozma pretenziya yuborilib, 30 kun ichida javob olinishi shart.",
  },
  {
    id: "fk-535-544",
    title: "Fuqarolik Kodeksi",
    content:
      "535-modda, 537-modda, 544-modda. Mulk ijarasi shartnomasi. Ijara haqi miqdori va to'lov muddati shartnomada kelishiladi va bir tomonlama oshirilishiga yo'l qo'yilmaydi. 1 yildan ortiq ko'chmas mulk ijarasi yozma shaklda tuzilib, davlat ro'yxatidan o'tkaziladi.",
  },
  {
    id: "fk-600-603",
    title: "Fuqarolik Kodeksi",
    content:
      "600-modda, 603-modda. Uy-joy ijarasi shakli va hisobga qo'yish. Uy-joyni ijaraga berish shartnomasi yozma shaklda tuziladi va fuqarolar o'rtasidagi uy-joy ijarasi davlat soliq organlarida (E-ijara orqali) majburiy hisobga qo'yilishi lozim.",
  },
  {
    id: "fk-604",
    title: "Fuqarolik Kodeksi",
    content:
      "604-modda. Mulk huquqi boshqa shaxsga o'tganda ijara shartnomasining saqlanishi. Ijaradagi uy-joy sotilsa yoki boshqa shaxsga o'tsa, bu ijara shartnomasini bekor qilishga asos bo'lmaydi; yangi mulkdor avvalgi shartlar asosida ijaraga beruvchi bo'lib qoladi.",
  },
  {
    id: "fk-610",
    title: "Fuqarolik Kodeksi",
    content:
      "610-modda. Ijaraga berilgan uy-joyni ta'mirlash. Joriy ta'mirlash ijaraga oluvchi zimmasida, kapital ta'mirlash (tom, devor, asosiy kommunikatsiyalar) esa agar shartnomada boshqacha tartib bo'lmasa ijaraga beruvchi zimmasidadir.",
  },
  {
    id: "fk-611",
    title: "Fuqarolik Kodeksi",
    content:
      "611-modda. Uy-joy uchun to'lanadigan haq. Ijara haqi taraflar kelishuvi bilan belgilanadi va bir tomonlama o'zgartirilishiga yo'l qo'yilmaydi.",
  },
  {
    id: "fk-615-616",
    title: "Fuqarolik Kodeksi",
    content:
      "615-modda, 616-modda. Uy-joy ijarasini bekor qilish va ko'chirish. Ijaraga beruvchi shartnomani bir tomonlama ogohlantirishsiz bekor qilib, ijarachini o'zboshimchalik bilan chiqarib yubora olmaydi. Bekor qilish faqat sud tartibida (masalan, 6 oy to'lov qilinmasa, qisqa muddatda 2 martadan ko'p kechiktirilsa yoki uy buzilsa) amalga oshiriladi va ko'chirish faqat sud qarori bilan bo'ladi.",
  },
  {
    id: "mk-104",
    title: "Mehnat Kodeksi",
    content:
      "104-modda. Mehnat shartnomasining mazmuni va noqonuniy shartlar. Mehnat shartnomasida ish joyi, lavozim, ish haqi miqdori, boshlanish sanasi va ish vaqti ko'rsatilishi shart. Xodimning holatini qonun hujjatlariga nisbatan yomonlashtiruvchi shartlar yuridik kuchga ega emas.",
  },
  {
    id: "mk-181-182",
    title: "Mehnat Kodeksi",
    content:
      "181-modda, 182-modda. Ish vaqti normalari. Oddiy ish vaqti haftasiga 40 soatdan, kunlik ish vaqti esa 8 soatdan (6 kunlik haftada 7 soatdan) oshmasligi kerak. Kuniga 10-14 soat majburiy ishlashni belgilovchi bandlar qonunga zid.",
  },
  {
    id: "mk-207",
    title: "Mehnat Kodeksi",
    content:
      "207-modda. Haftalik dam olish kunlari. Xodimga haftasiga kamida 1 ta (5 kunlik ish haftasida 2 ta) uzluksiz dam olish kuni berilishi shart. Dam olish kunlarisiz ishlash talabi noqonuniy.",
  },
  {
    id: "mk-244-253",
    title: "Mehnat Kodeksi",
    content:
      "244-modda, 253-modda. Ish haqi kafolati va to'lash muddati. Ish haqi muddatida va to'liq, oyiga kamida 2 marta to'lanishi shart. Ish beruvchi zarar ko'rgan taqdirda ham xodimning maoshini to'lashga majbur; asossiz ushlab qolish va jarima solish taqiqlanadi.",
  },
  {
    id: "mk-257",
    title: "Mehnat Kodeksi",
    content:
      "257-modda. Ish vaqtidan tashqari (overtaym) ish haqi. Ish vaqtidan tashqari bajarilgan ish uchun xodimga kamida ikki hissa (2x) miqdorda haq to'lanishi kafolatlanadi; bu kafolat shartnoma bilan bekor qilinishi mumkin emas.",
  },
  {
    id: "ist-4-21",
    title: "Iste'molchilarning huquqlarini himoya qilish to'g'risida Qonun",
    content:
      "4-modda, 21-modda. Iste'molchining huquqlari va noqonuniy shartlarning haqiqiy emasligi. Shartnomaning iste'molchi huquqlarini qonun hujjatlariga nisbatan cheklab qo'yadigan, yashirin komissiya yoki asossiz majburiyat yuklaydigan shartlari haqiqiy emas deb topiladi.",
  },
  {
    id: "kredit-50-cheklov",
    title: "Banklar va mikromoliyalash to'g'risida Qonun",
    content:
      "Mikroqarz va iste'mol krediti shartnomalari bo'yicha yillik hisoblanadigan foizlar, vositachilik haqi, penya va jarimalarning jami miqdori yillik qarz summasining 50 foizidan oshib ketishi taqiqlanadi. Yashirin foizlar va noaniq to'lov grafiklari iste'molchi huquqlarini buzadi.",
  },
  {
    id: "uyjoy-25-35",
    title: "Uy-joy Kodeksi",
    content:
      "25-modda, 35-modda. Turar joydan foydalanish va ijara shartnomasi. Xususiy mulk bo'lgan uy-joydan foydalanish va uni ijaraga berish faqat yozma shartnoma hamda taraflar huquqlarini himoya qiluvchi qonun talablari asosida amalga oshiriladi.",
  },
  {
    id: "fk-631-703-prepay",
    title: "Fuqarolik Kodeksi",
    content:
      "631-modda, 703-modda, 710-modda. Pudrat va xizmat ko'rsatish shartnomalari. Buyurtmachi xizmat ko'rsatish shartnomasini haqiqatda bajarilgan ish haqini to'lagan holda bekor qilish huquqiga ega. 100% oldindan to'lov va qaytarilmaslik sharti katta moliyaviy xavf tug'diradi.",
  },
];

const REAL_CASES: CaseSeed[] = [
  {
    id: "case_001",
    category: "ijara",
    risk_tags: ["deposit_trap", "prepayment_scam"],
    title_uz: "Ijara uchun oldindan depozit va bo'nak to'lab pul yo'qotish holati",
    story_uz:
      "Farg'ona va Toshkentda soxta uy ijarasi e'lonlari orqali uyni ko'rmasdan yoki egasining kadastr hujjatlarini tekshirmasdan karta orqali oldindan depozit va ijara haqi o'tkazgan fuqarolar millionlab so'm pullaridan ayrilgan.",
    loss_amount: "3,000,000 - 10,000,000 UZS",
    source_name: "Qalampir.uz",
    source_url: "https://qalampir.uz/uz/news/fargonada-uy-izharasi-ba%D2%B3onasida-fuk-arolardan-pul-undirgan-uchlik-ushlandi-146850",
  },
  {
    id: "case_002",
    category: "ijara",
    risk_tags: ["unilateral_eviction", "no_notice_period", "deposit_trap"],
    title_uz: "Ogohlantirishsiz uydan chiqarish va oldindan to'langan pulni bermaslik",
    story_uz:
      "Shartnomada oldindan ogohlantirish muddati va depozitni qaytarish tartibi yozilmagani sababli ijaraga beruvchi muddatidan oldin chiqishni talab qilgan holatlarda fuqarolar oldindan bergan bir necha oylik pulini qaytarib olishda qiynaladi.",
    loss_amount: "5,000,000 - 12,000,000 UZS",
    source_name: "Avobank.uz",
    source_url: "https://avobank.uz/uz/blog/post/apartment-or-trap",
  },
  {
    id: "case_003",
    category: "ijara",
    risk_tags: ["unregistered_lease", "no_written_contract"],
    title_uz: "E-ijara va soliq organida ro'yxatdan o'tmagan shartnoma oqibati",
    story_uz:
      "Yozma shartnoma tuzmasdan yoki soliq organida (E-ijara) hisobga qo'ymasdan uy ijaraga olish natijasida nizoli vaziyatda na depozitni, na yashash huquqini sudda isbotlash imkoni bo'lmay qolgan holatlar ko'p uchraydi.",
    loss_amount: "4,000,000+ UZS",
    source_name: "Advice.uz",
    source_url: "https://advice.uz/oz/document/2184",
  },
  {
    id: "case_004",
    category: "ijara",
    risk_tags: ["excessive_penalty", "late_payment_penalty"],
    title_uz: "Kechikkan ijara to'lovi uchun kuniga 3-5% penya tuzog'i",
    story_uz:
      "Ayrim xususiy ijara va tijorat binosi shartnomalarida to'lov 1 kun kechiksa ham kuniga 3-5% penya (yiliga 1000%+ foiz) yozilgani sababli ijarachilar asosiy qarzdorlikdan ham katta jarimaga tushib, sudda FK 326-modda bilan kamaytirishga majbur bo'lgan.",
    loss_amount: "8,000,000+ UZS",
    source_name: "Lex.uz / FK 326-modda",
    source_url: "https://lex.uz/uz/docs/-180552",
  },
  {
    id: "case_005",
    category: "ijara",
    risk_tags: ["illegal_repair_cost", "one_sided_liability"],
    title_uz: "Kapital ta'mirlash va barcha zararlarni ijarachiga yuklash holati",
    story_uz:
      "Ijara shartnomalarida uyning asosiy quvurlari, tom yoki elektr tizimidagi kapital nosozliklar hamda uchinchi shaxslar zararini to'liq ijarachi zimmasiga yuklovchi bandlar sababli ijarachilar katta ta'mir xarajatini to'lashga majbur bo'lgan.",
    loss_amount: "6,000,000 - 15,000,000 UZS",
    source_name: "Avobank.uz",
    source_url: "https://avobank.uz/uz/blog/post/apartment-or-trap",
  },
  {
    id: "case_006",
    category: "mehnat",
    risk_tags: ["unregistered_employment", "no_contract", "unpaid_salary"],
    title_uz: "Shartnomasiz yoki kechiktirib rasmiylashtirilgan ishda maosh ololmaslik",
    story_uz:
      "Ish beruvchi 3 kun ichida mehnat shartnomasini my.mehnat.uz da ro'yxatdan o'tkazmagani sababli xodim bir necha oy ishlaganidan keyin maoshini ololmay, Mehnat inspeksiyasi aralashuvi va jarima qo'llanishiga to'g'ri kelgan holatlar qayd etilgan.",
    loss_amount: "5,000,000 - 18,000,000 UZS",
    source_name: "Buxgalter.uz",
    source_url: "https://buxgalter.uz/oz/publish/doc/text207021_hodimlar_va_ish_beruvchilarni_noqonuniy_mehnat_munosabatlari_uchun_qanday_jazolashadi",
  },
  {
    id: "case_007",
    category: "mehnat",
    risk_tags: ["illegal_fine", "salary_deduction", "unpaid_salary"],
    title_uz: "Xodim maoshidan asossiz jarima ushlab qolish holati",
    story_uz:
      "Shartnomaga 'kechikish yoki rejani bajarmaslik uchun maoshdan 30-50% jarima ushlab qolinadi' degan noqonuniy band kiritilishi oqibatida xodimlar oyligining katta qismidan ayrilgan va Mehnat Kodeksi 104-moddasiga zid deb topilgan.",
    loss_amount: "2,000,000 - 8,000,000 UZS",
    source_name: "Dora.uz / Mehnat Kodeksi",
    source_url: "https://dora.uz/uz/blog/mehnat-shartnomasi-va-mehnat-qonunchiligi-ish-beruvchi-uchun-shartnoma-sinov-muddati-va-ishdan-boshatish-tartibi",
  },
  {
    id: "case_008",
    category: "mehnat",
    risk_tags: ["unpaid_overtime", "excessive_hours", "no_rest_day"],
    title_uz: "Kuniga 12 soat ishlash va qo'shimcha ish haqisiz overtaym tuzog'i",
    story_uz:
      "Savdo va xizmat ko'rsatish sohasidagi ayrim shartnomalarda haftasiga 40 soatdan ortiq ishlash va dam olish kunisiz mehnat qilish majburiyati qo'yilib, Mehnat Kodeksi 257-moddasi bo'yicha 2x overtaym haqi to'lanmagan.",
    loss_amount: "4,000,000+ UZS",
    source_name: "Dora.uz / Mehnat Kodeksi",
    source_url: "https://dora.uz/uz/blog/mehnat-shartnomasi-va-mehnat-qonunchiligi-ish-beruvchi-uchun-shartnoma-sinov-muddati-va-ishdan-boshatish-tartibi",
  },
  {
    id: "case_009",
    category: "mehnat",
    risk_tags: ["unilateral_termination", "forced_resignation", "illegal_probation"],
    title_uz: "Noqonuniy sinov muddati va ogohlantirishsiz ishdan bo'shatish",
    story_uz:
      "Shartnomada 6-12 oylik sinov muddati yoki ish beruvchining istagan payt ogohlantirishsiz bo'shatish huquqi yozilgani sababli xodimlar asossiz bo'shatilgan va sud orqali tiklanishga majbur bo'lgan.",
    loss_amount: "6,000,000 - 20,000,000 UZS",
    source_name: "Dora.uz / Mehnat Kodeksi",
    source_url: "https://dora.uz/uz/blog/mehnat-shartnomasi-va-mehnat-qonunchiligi-ish-beruvchi-uchun-shartnoma-sinov-muddati-va-ishdan-boshatish-tartibi",
  },
  {
    id: "case_010",
    category: "kredit",
    risk_tags: ["auto_lizing_fraud", "vague_delivery_date", "non_refundable_advance"],
    title_uz: "Umid Avto lizing va past foizli avtokredit firibgarligi ishi",
    story_uz:
      "2023-2024-yillarda lizing kompaniyalari arzon foiz (6-12%) va'dasi bilan fuqarolardan 30-50% boshlang'ich to'lov olib, shartnomada yetkazib berish muddatini cho'zgan va bekor qilinganda katta penya ushlab qolgan; yuzlab fuqarolar milliardlab zarar ko'rgan.",
    loss_amount: "50,000,000+ UZS",
    source_name: "Gazeta.uz",
    source_url: "https://www.gazeta.uz/oz/2025/06/30/firibgarlik/",
  },
  {
    id: "case_011",
    category: "kredit",
    risk_tags: ["predatory_interest", "excessive_penalty", "hidden_fees"],
    title_uz: "Mikroqarz va muddatli to'lovda qonuniy 50% chegaradan oshgan jarimalar",
    story_uz:
      "Markaziy bank tahlillariga ko'ra, ayrim muddatli to'lov va nasiya xizmatlari bank kreditidan qimmatga tushadi; kechiktirilgan to'lovlar uchun yashirin foiz va jarimalar yillik qarzning 50% limitidan oshib ketish xavfi bor.",
    loss_amount: "3,000,000 - 25,000,000 UZS",
    source_name: "Gazeta.uz",
    source_url: "https://www.gazeta.uz/oz/2025/07/03/nasiya-bnpl/",
  },
  {
    id: "case_012",
    category: "kredit",
    risk_tags: ["hidden_fees", "unilateral_rate_change", "predatory_interest"],
    title_uz: "Kredit shartnomasida komissiya va foiz stavkasini bir tomonlama o'zgartirish",
    story_uz:
      "Shartnomadagi mayda shriftli bandlarda kredit beruvchi foiz yoki xizmat haqini bir tomonlama oshirish huquqini yozib qo'ygani tufayli qarz oluvchilarning oylik to'lovi kutilmaganda oshib ketgan.",
    loss_amount: "5,000,000 - 30,000,000 UZS",
    source_name: "Lex.uz",
    source_url: "https://lex.uz/uz/docs/-4654149?ONDATE=20.03.2020%2000",
  },
  {
    id: "case_013",
    category: "kredit",
    risk_tags: ["online_loan_fraud", "identity_theft", "hidden_fees"],
    title_uz: "Nasiya va onlayn mikroqarz limitlari orqali aldov holatlari",
    story_uz:
      "Kiberfiribgarlar aksiya yoki yutuq bahonasida fuqarolarning shaxsiy ma'lumotlari va SMS-kodlarini olib, ularning nomiga onlayn nasiya va mikroqarz rasmiylashtirgani yuzasidan jinoyat ishlari qo'zg'atilgan.",
    loss_amount: "10,000,000 - 40,000,000 UZS",
    source_name: "Gazeta.uz",
    source_url: "https://www.gazeta.uz/oz/2025/07/03/nasiya-bnpl/",
  },
  {
    id: "case_014",
    category: "boshqa",
    risk_tags: ["full_prepayment_trap", "non_refundable_advance", "vague_delivery_date"],
    title_uz: "100% oldindan to'lov va noaniq muddatli xizmat/qurilish shartnomalari",
    story_uz:
      "Pudrat va ko'chmas mulk oldi-sotdisida ish boshlanmasdan 100% oldindan to'lov qilinishi va aniq topshirish sanasi ko'rsatilmasligi natijasida buyurtmachilar pulni sud orqali qaytarishda oylab ovora bo'lgan.",
    loss_amount: "20,000,000 - 150,000,000 UZS",
    source_name: "Gazeta.uz",
    source_url: "https://www.gazeta.uz/oz/2025/06/30/firibgarlik/",
  },
  {
    id: "case_015",
    category: "boshqa",
    risk_tags: ["no_force_majeure", "one_sided_liability", "excessive_penalty"],
    title_uz: "Fors-major bandi yo'qligi va bir tomonlama javobgarlik tuzog'i",
    story_uz:
      "Tadbirkorlik va yetkazib berish shartnomalarida fors-major istisnosi kiritilmagani yoki barcha xavf faqat bir tomonga yuklangani sababli tashqi cheklovlar paytida ham to'liq penya undirilgan.",
    loss_amount: "15,000,000+ UZS",
    source_name: "Lex.uz / FK 335-modda",
    source_url: "https://lex.uz/uz/docs/-180552",
  },
  {
    id: "case_016",
    category: "boshqa",
    risk_tags: ["vague_terms", "unilateral_termination", "hidden_fees"],
    title_uz: "Call-markaz va xizmat shartnomalarida noaniq shartlar bilan pul undirish",
    story_uz:
      "Noaniq shartnomalar va og'zaki va'dalar asosida fuqarolardan xizmat haqi yoki komissiya undirgan guruhlarga nisbatan firibgarlik moddasi bilan tergov va sud ishlari olib borilgan.",
    loss_amount: "5,000,000 - 25,000,000 UZS",
    source_name: "Gazeta.uz",
    source_url: "https://www.gazeta.uz/oz/2026/09/30/call-center/",
  },
];

async function embed(text: string, dimensions: number): Promise<number[]> {
  const res = await embeddingModel.embedContent({
    content: { role: "user", parts: [{ text }] },
    outputDimensionality: dimensions,
  } as never);
  return res.embedding.values;
}

function sqlLiteral(value: string | null): string {
  if (value === null) return "NULL";
  return `'${value.replace(/'/g, "''")}'`;
}

async function seedLaws() {
  console.log(`Cleaning prior verdicta_curated rows from legal_knowledge...`);
  const { error: delErr } = await supabase
    .from("legal_knowledge")
    .delete()
    .eq("category", "verdicta_curated");
  if (delErr) throw new Error(`Failed clearing verdicta_curated: ${delErr.message}`);

  console.log(`Seeding ${CURATED_LAWS.length} curated Uzbek law articles into legal_knowledge...`);
  const rows = [];
  for (const law of CURATED_LAWS) {
    const embedding = await embed(`${law.title}. ${law.content}`, 3072);
    rows.push({
      lex_uz_id: `verdicta-${law.id}`,
      title: law.title,
      content_chunk: law.content,
      category: "verdicta_curated",
      embedding,
    });
  }

  const { error: insErr } = await supabase.from("legal_knowledge").insert(rows);
  if (insErr) throw new Error(`Failed inserting curated laws: ${insErr.message}`);
  console.log(`Seeded ${rows.length} rows into legal_knowledge.`);
}

async function generateAndSeedRealCases() {
  console.log(`Generating 768-dim embeddings for ${REAL_CASES.length} real cases...`);
  const statements: string[] = [
    "-- Auto-generated by scripts/seed_verdicta.ts (verified 768-dim gemini-embedding-2 vectors)",
    "INSERT INTO public.real_cases (id, category, risk_tags, title_uz, story_uz, loss_amount, source_name, source_url, embedding, is_verified)",
    "VALUES",
  ];

  const payloadRows: Record<string, unknown>[] = [];
  const valueLines: string[] = [];

  for (const item of REAL_CASES) {
    const textForEmbedding = `${item.category} ${item.risk_tags.join(" ")} ${item.title_uz}. ${item.story_uz}`;
    const vector = await embed(textForEmbedding, 768);
    payloadRows.push({
      ...item,
      embedding: vector,
      is_verified: true,
    });

    const tagsSql = `ARRAY[${item.risk_tags.map((t) => sqlLiteral(t)).join(", ")}]::text[]`;
    const vecSql = `'${JSON.stringify(vector)}'::vector(768)`;
    valueLines.push(
      `  (${sqlLiteral(item.id)}, ${sqlLiteral(item.category)}, ${tagsSql}, ${sqlLiteral(item.title_uz)}, ${sqlLiteral(item.story_uz)}, ${sqlLiteral(item.loss_amount)}, ${sqlLiteral(item.source_name)}, ${sqlLiteral(item.source_url)}, ${vecSql}, true)`,
    );
  }

  statements.push(valueLines.join(",\n"));
  statements.push(
    `ON CONFLICT (id) DO UPDATE SET
  category = EXCLUDED.category,
  risk_tags = EXCLUDED.risk_tags,
  title_uz = EXCLUDED.title_uz,
  story_uz = EXCLUDED.story_uz,
  loss_amount = EXCLUDED.loss_amount,
  source_name = EXCLUDED.source_name,
  source_url = EXCLUDED.source_url,
  embedding = EXCLUDED.embedding,
  is_verified = EXCLUDED.is_verified;`,
  );

  const outPath = path.resolve(__dirname, "../supabase/21_seed_real_cases.sql");
  fs.writeFileSync(outPath, statements.join("\n") + "\n", "utf8");
  console.log(`Wrote ${outPath}`);

  const { error } = await supabase.from("real_cases").upsert(payloadRows, { onConflict: "id" });
  if (error) {
    console.warn(`Could not upsert into real_cases via REST (${error.message}). Run supabase/20_real_cases.sql and supabase/21_seed_real_cases.sql in Supabase SQL Editor.`);
  } else {
    console.log(`Upserted ${payloadRows.length} rows into public.real_cases.`);
  }
}

async function main() {
  await seedLaws();
  await generateAndSeedRealCases();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
