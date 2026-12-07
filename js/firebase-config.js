// ============================================================
// firebase-config.js - VERSI BERSIH (TIDAK ADA DUPLIKASI)
// ============================================================

const firebaseConfig = {
    apiKey: "AIzaSyC2p0rMRZO8-oeElmDupoSMesAqox4d4_o",
    authDomain: "ats-kelas-6.firebaseapp.com",
    projectId: "ats-kelas-6",
    storageBucket: "ats-kelas-6.firebasestorage.app",
    messagingSenderId: "480741142678",
    appId: "1:480741142678:web:1cee92b3f95459faacd2b7"
};

firebase.initializeApp(firebaseConfig);
const db = firebase.firestore();
const auth = firebase.auth();

// ========== COLLECTION REFERENCES ==========
const usersRef     = db.collection('users');
const classesRef   = db.collection('classes');
const subjectsRef  = db.collection('subjects');
const questionsRef = db.collection('questions');
const examsRef     = db.collection('exams');
const answersRef   = db.collection('answers');
const gradesRef    = db.collection('grades');
const kelasRef     = db.collection('kelas');

// ========== REMEDIAL & PENGAYAAN ==========
const remedialRef          = db.collection('remedial_pengayaan');
const remedialQuestionsRef = db.collection('questions_remedial');
const remedialExamsRef     = db.collection('exams_remedial');
const remedialAnswersRef   = db.collection('answers_remedial');

// ========== GLOBAL CACHE ==========
window.kelasCache = window.kelasCache || [];

// ========== DATA STATIS ==========
const availableClasses = ['4A', '4B', '5A', '5B', '6A', '6B'];

const availableSubjects = [
    'Matematika',
    'Bahasa Indonesia',
    'IPA',
    'IPS',
    'PPKn',
    'PJOK',
    'SBdP'
];

// ========== ATURAN PERHITUNGAN NILAI (GLOBAL) ==========
// HANYA DIDEKLARASIKAN SEKALI DI SINI
const BATAS_TUNTAS = 70;

function tentukanJalur(nilaiReguler) {
    return nilaiReguler < BATAS_TUNTAS ? 'remedial' : 'pengayaan';
}

function hitungNilaiFinal(nilaiReguler, nilaiRemedial = null, nilaiPengayaan = null) {
    let nilaiAkhir = nilaiReguler;
    let status = nilaiReguler >= BATAS_TUNTAS ? 'tuntas' : 'remedial';
    let keterangan = '';

    // ===== ATURAN REMEDIAL =====
    if (nilaiRemedial !== null) {
        if (nilaiRemedial > nilaiReguler) {
            if (nilaiRemedial >= BATAS_TUNTAS) {
                nilaiAkhir = BATAS_TUNTAS;
                status = 'tuntas';
                keterangan = `Remedial (${nilaiRemedial}) mencapai KKM, nilai final dibatasi 70.`;
            } else {
                nilaiAkhir = nilaiRemedial;
                status = 'remedial';
                keterangan = `Remedial (${nilaiRemedial}) lebih tinggi dari reguler (${nilaiReguler}), tapi belum tuntas.`;
            }
        } else {
            nilaiAkhir = nilaiReguler;
            keterangan = `Remedial (${nilaiRemedial}) lebih rendah dari reguler (${nilaiReguler}), nilai reguler dipertahankan.`;
        }
    }

    // ===== ATURAN PENGAYAAN =====
    if (nilaiPengayaan !== null) {
        if (nilaiPengayaan > nilaiReguler) {
            nilaiAkhir = Math.round((nilaiReguler + nilaiPengayaan) / 2);
            status = nilaiAkhir >= BATAS_TUNTAS ? 'tuntas' : 'remedial';
            keterangan = `Pengayaan (${nilaiPengayaan}) lebih tinggi, nilai diambil rata-rata: (${nilaiReguler} + ${nilaiPengayaan}) / 2 = ${nilaiAkhir}.`;
        } else {
            nilaiAkhir = nilaiReguler;
            keterangan = `Pengayaan (${nilaiPengayaan}) lebih rendah dari reguler (${nilaiReguler}), nilai reguler dipertahankan.`;
        }
    }

    return { nilaiAkhir, status, keterangan };
}

/**
 * Helper: Ambil nilai mentah dari dokumen remedial/pengayaan
 * Prioritas: nilaiMentah → nilaiAkhir (untuk kompatibilitas data lama)
 */
function getNilaiMentah(dataRem) {
    if (!dataRem) return null;
    return dataRem.nilaiMentah ?? dataRem.nilaiAkhir ?? null;
}