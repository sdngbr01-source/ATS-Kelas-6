// ============================================================
// firebase-config.js
// Konfigurasi Firebase + semua collection references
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
// Pakai window.* supaya bisa diakses lintas file script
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