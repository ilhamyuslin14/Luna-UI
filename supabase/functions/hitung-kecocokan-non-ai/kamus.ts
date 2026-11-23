// Kamus untuk penilaian tanpa AI: bidang, skill dan tools, skill umum, sertifikasi, dan bahasa.
// Mudah ditambah: isi tiap baris hanya kata kunci. Kata ditulis huruf kecil, tanda hubung dan garis miring dianggap spasi.
// Format skill: "nama baku|variasi 1|variasi 2". Kecocokan selalu per kata utuh (bukan potongan kata).

export function normal(s: unknown) {
  return String(s ?? '')
    .toLowerCase()
    .replace(/[-/_]/g, ' ')
    .replace(/[^a-z0-9+#.\s]/g, ' ')
    .split(/\s+/)
    .map((t) => t.replace(/^\.+|\.+$/g, ''))
    .filter(Boolean)
    .join(' ')
}

// Frasa (sudah dinormalisasi) muncul utuh sebagai kata di teks (sudah dinormalisasi).
export function adaFrasa(teksNormal: string, frasaNormal: string) {
  return frasaNormal.length >= 2 && (` ${teksNormal} `).includes(` ${frasaNormal} `)
}

// ── Bidang ────────────────────────────────────────────────────────────────

const BIDANG_MENTAH: Record<string, string> = {
  software: 'software|developer|programmer|pemrograman|web developer|frontend|front end|backend|back end|fullstack|full stack|mobile developer|android|ios|devops|software engineer|qa engineer|tester|react|laravel|php|javascript|typescript|node.js|nodejs|flutter|informatika|teknik informatika|sistem informasi|ilmu komputer|computer science|rekayasa perangkat lunak|pengembang perangkat lunak|pengembang web|pengembang aplikasi|information technology|teknologi informasi|it support|it staff|it officer|network engineer|jaringan komputer|system analyst|analis sistem|database administrator|dba|cyber security|keamanan siber|cloud engineer|sysadmin|system administrator|webmethods|integration developer|information system|information systems|aws|amazon web services',
  data: 'data analyst|data scientist|data engineer|data science|analis data|machine learning|business intelligence|big data|analytics|statistik|statistika|power bi|tableau|sql|python|business analyst|analis bisnis|etl|data analis|data mining|data warehouse|bi developer|reporting analyst',
  desain: 'designer|desainer|desain|ui ux|ux|ui|graphic|grafis|desain grafis|desain komunikasi visual|dkv|multimedia|video editor|editor video|motion graphic|animator|ilustrator|illustrator|photoshop|figma|kreatif|creative|fotografer|videografer|arsitektur interior|desain interior',
  akuntansi: 'akuntansi|accounting|accountant|akuntan|finance|keuangan|pajak|perpajakan|tax|audit|pembukuan|bookkeeping|bookkeeper|treasury|kasir|accounts payable|accounts receivable|hutang piutang|laporan keuangan|brevet|budgeting|costing|manajemen keuangan',
  admin: 'admin|administrasi|administrative|administrasi perkantoran|sekretaris|secretary|data entry|general affair|ga staff|staf umum|resepsionis|receptionist|front office|pengarsipan|office assistant|admin gudang|operator komputer|office boy',
  hr: 'hrd|human resource|human resources|hr generalist|rekrutmen|recruitment|recruiter|talent acquisition|payroll|personalia|people operations|training development|employee relations|psikologi',
  marketing: 'marketing|pemasaran|digital marketing|seo|sem|social media|media sosial|content creator|content writer|content marketing|copywriter|copywriting|brand|branding|campaign|advertising|periklanan|public relations|humas|google ads|meta ads',
  sales: 'sales|penjualan|business development|account executive|sales executive|telesales|salesman|sales representative|canvasser|account manager|key account|b2b|prospecting|lead generation',
  ecommerce: 'e commerce|ecommerce|shopee|tokopedia|lazada|tiktok shop|marketplace|toko online|online shop|operasional toko online|live streaming|host live',
  cs: 'customer service|customer support|customer care|layanan pelanggan|call center|helpdesk|help desk|contact center|customer experience|chat support',
  logistik: 'logistik|logistics|supply chain|rantai pasok|warehouse|gudang|inventory|distribusi|distribution|procurement|purchasing|pengadaan|shipping|ekspedisi|kurir|driver|supir|forklift|ekspor impor|export import|stock opname',
  produksi: 'produksi|production|manufaktur|manufacturing|operator produksi|operator mesin|maintenance|teknisi|technician|quality control|quality assurance|qc|k3|hse|plant|pabrik|mekanik|teknik mesin|teknik industri|teknik elektro|elektro|mekanikal|elektrikal',
  hospitality: 'hotel|perhotelan|restoran|restaurant|chef|koki|cook|barista|waiter|waitress|pramusaji|food beverage|f&b|fnb|kitchen|dapur|housekeeping|tourism|pariwisata|tour guide|bartender|hospitality',
  kesehatan: 'perawat|nurse|dokter|apoteker|farmasi|bidan|kesehatan|rumah sakit|medis|medical|klinik|laboratorium|analis kesehatan|gizi|ahli gizi|fisioterapi',
  pendidikan: 'guru|teacher|dosen|tutor|pengajar|instruktur|mengajar|pendidikan|kurikulum|trainer|teaching|instructional designer|instructional|instruksional|e learning|learning designer|pembelajaran',
  hukum: 'legal|hukum|paralegal|lawyer|advokat|notaris|compliance|corporate secretary|kontrak hukum',
  konstruksi: 'sipil|civil|arsitek|architect|konstruksi|construction|site engineer|site manager|quantity surveyor|drafter|drafter autocad|autocad|project engineer|mep|pengawas lapangan|teknik sipil',
  penulisan: 'penulis|writer|novel|novelis|penulisan|editor naskah|editor buku|editor konten|naskah|jurnalis|wartawan|reporter|redaktur|proofreader|penerjemah|translator|content writer|copywriter|sastra|fiksi|cerpen|kepenulisan|blogger',
}

export const BIDANG: Record<string, string[]> = Object.fromEntries(
  Object.entries(BIDANG_MENTAH).map(([k, v]) => [k, v.split('|').map((x) => normal(x)).filter(Boolean)]),
)

// ── Skill dan tools (diambil dari teks lowongan sebagai syarat keahlian) ──

const SKILL_MENTAH = [
  'excel|ms excel|microsoft excel|spreadsheet|google sheets|google sheet|vlookup|pivot',
  'sql|mysql|postgresql|postgres|sql server|mssql|oracle database|mariadb',
  'python|pandas|numpy|jupyter',
  'java|spring boot|spring',
  'javascript|js|node.js|nodejs|node|typescript|express',
  'react|reactjs|react.js|next.js|nextjs|react native',
  'vue|vue.js|vuejs|nuxt',
  'angular',
  'php|laravel|codeigniter|livewire|symfony',
  'html|css|html5|css3|tailwind|bootstrap|sass',
  'git|github|gitlab|bitbucket',
  'docker|kubernetes|k8s|ci cd|jenkins',
  'aws|amazon web services|azure|gcp|google cloud|cloud computing',
  'linux|ubuntu|bash|shell scripting',
  'rest api|restful|graphql|api integration|api development',
  'flutter|kotlin|swift|android studio|xcode',
  'machine learning|deep learning|nlp|natural language processing|computer vision|tensorflow|pytorch',
  'statistik|statistics|statistical|spss|regresi|regression',
  'power bi|powerbi|tableau|looker|looker studio|data studio|metabase|qlik',
  'data analysis|analisis data|data analytics|data visualization|visualisasi data|data processing|data cleaning',
  'business analysis|business analyst|requirement analysis|analisis kebutuhan|user story|brd|prd|uat|user acceptance testing',
  'figma|sketch|adobe xd|ux design|ui design|ui ux|wireframe|prototype|prototyping|user research',
  'photoshop|illustrator|adobe photoshop|adobe illustrator|coreldraw|corel draw|canva|graphic design|desain grafis|indesign',
  'premiere|premiere pro|after effects|video editing|editing video|final cut|davinci resolve|capcut|motion graphic|motion graphics|animation',
  'autocad|solidworks|sketchup|revit|3d max|3ds max|blender',
  'sap|accurate|zahir|odoo|jurnal.id|quickbooks|oracle erp|erp',
  'akuntansi|accounting|pembukuan|bookkeeping|laporan keuangan|financial report|financial statement|jurnal umum|buku besar|general ledger',
  'pajak|perpajakan|tax|ppn|pph|e faktur|efaktur|spt|brevet',
  'audit|auditing|internal audit|pengendalian internal|internal control',
  'rekonsiliasi|reconciliation|rekonsiliasi bank|bank reconciliation',
  'accounts payable|accounts receivable|hutang piutang|account payable|account receivable',
  'budgeting|penganggaran|forecasting|cash flow|arus kas|costing|cost accounting',
  'seo|sem|search engine optimization|search engine marketing',
  'google ads|facebook ads|meta ads|tiktok ads|iklan digital|digital advertising|performance marketing',
  'google analytics|ga4|analytics tools',
  'social media|media sosial|social media management|content planning|content creation|content marketing|copywriting|content writing',
  'wordpress|shopify|woocommerce|webflow|cms',
  'e commerce|ecommerce|shopee|tokopedia|lazada|tiktok shop|marketplace',
  'crm|hubspot|salesforce|zoho|customer relationship management',
  'jira|trello|asana|scrum|agile|kanban|project management|manajemen proyek',
  'inventory|stock opname|manajemen stok|stok barang|pergudangan|warehouse management|wms|inventory control',
  'procurement|purchasing|pengadaan|vendor management|supplier|negosiasi vendor',
  'supply chain|logistik|logistics|distribusi|distribution|ekspor impor|export import|freight|shipping',
  'payroll|penggajian|bpjs|hris|rekrutmen|recruitment|talent acquisition|onboarding|performance appraisal',
  'customer service|layanan pelanggan|call center|customer support|helpdesk|help desk|complaint handling|penanganan keluhan',
  'penjualan|sales|closing|prospecting|lead generation|b2b|cold calling|telesales|pipeline',
  'negosiasi|negotiation',
  'administrasi|data entry|pengarsipan|arsip|surat menyurat|korespondensi|filing|dokumentasi|notulen',
  'k3|hse|keselamatan kerja|safety|iso 9001|iso 14001|iso 45001',
  'quality control|quality assurance|qc|qa|inspeksi|inspection|sampling',
  'maintenance|perawatan mesin|troubleshooting|plc|elektrikal|mekanikal|hidrolik|pneumatik|welding|las',
  'mengajar|teaching|kurikulum|lesson plan|rpp|classroom management',
  'kontrak|contract drafting|legal drafting|compliance|perizinan|legalitas',
  'laboratorium|analisis laboratorium|titrasi|hplc|pcr',
  'presentasi|public speaking|negosiasi bisnis',
  'research|riset|penelitian|survey|survei',
  'translation|penerjemahan|penerjemah|proofreading|editing naskah|copy editing',
  'fotografi|photography|videografi|videography|photo editing|lightroom',
  'inventory|point of sale|pos|kasir|kasir toko',
]

export type Skill = { nama: string; alias: string[] }
export const SKILL: Skill[] = SKILL_MENTAH.map((baris) => {
  const bagian = baris.split('|').map((x) => normal(x)).filter(Boolean)
  return { nama: bagian[0], alias: bagian }
})

// ── Skill umum: dimiliki hampir semua pelamar, jadi tidak dihitung sebagai syarat keahlian ──

export const SKILL_UMUM = new Set([
  'komunikasi', 'communication', 'komunikatif', 'teamwork', 'kerja sama tim', 'kerjasama tim', 'kerja sama', 'kerjasama', 'team player',
  'leadership', 'kepemimpinan', 'disiplin', 'jujur', 'teliti', 'ketelitian', 'tanggung jawab', 'bertanggung jawab', 'problem solving',
  'time management', 'manajemen waktu', 'adaptif', 'inisiatif', 'proaktif', 'multitasking', 'detail oriented', 'pekerja keras', 'hard working',
  'microsoft office', 'ms office', 'ms word', 'ms powerpoint', 'powerpoint', 'word', 'bahasa inggris', 'english', 'inggris',
  'critical thinking', 'berpikir kritis', 'kreatif', 'kerja tim', 'integritas', 'motivasi', 'cepat belajar', 'quick learner', 'etos kerja',
].map((x) => normal(x)))

// ── Sertifikasi, lisensi, dan bahasa (syarat kualifikasi) ─────────────────

// Kata di teks lowongan yang menandakan syarat sertifikasi atau lisensi.
export const POLA_SERTIFIKASI = [
  'brevet a', 'brevet b', 'brevet c', 'brevet ab', 'brevet a b', 'brevet', 'cpa', 'cfa', 'cma', 'pmp', 'cissp', 'ccna', 'ccnp', 'aws certified',
  'google certified', 'toefl', 'ielts', 'toeic', 'sim a', 'sim b', 'sim b1', 'sim b2', 'sim c', 'sertifikasi k3', 'sertifikat k3', 'ahli k3',
  'sertifikasi bnsp', 'sertifikat bnsp', 'bnsp', 'str', 'sip', 'serdik', 'cisa', 'frm', 'scrum master', 'psm', 'csm', 'itil', 'lisensi',
  'sertifikasi profesi', 'sertifikat keahlian', 'sertifikat kompetensi', 'cisco', 'microsoft certified', 'oracle certified',
].map((x) => normal(x))

// Bahasa selain Inggris: bahasa Inggris dianggap skill umum.
export const BAHASA: Record<string, string[]> = {
  mandarin: ['mandarin', 'bahasa mandarin', 'chinese', 'mandarin hsk', 'hsk'],
  jepang: ['jepang', 'bahasa jepang', 'japanese', 'jlpt', 'nihongo'],
  korea: ['korea', 'bahasa korea', 'korean', 'topik'],
  arab: ['arab', 'bahasa arab', 'arabic'],
  jerman: ['jerman', 'bahasa jerman', 'german', 'deutsch'],
  prancis: ['prancis', 'bahasa prancis', 'french'],
}

// Kata penanda jurusan tak dibatasi.
export const POLA_JURUSAN_BEBAS = /semua jurusan|segala jurusan|jurusan apa pun|jurusan apapun|any major|all majors|any discipline|semua bidang|segala bidang|dari berbagai jurusan/i
