// ============================================================
// dashboard-siswa.js - REBUILD 2025 (HIDE UJIAN SUDAH DITEMPUH)
// ============================================================

const currentUser = JSON.parse(sessionStorage.getItem('currentUser'));
let currentExam = null;
let currentQuestions = [];
let currentAnswers = {};
let currentQuestionIndex = 0;
let timerInterval = null;

if (!currentUser || currentUser.role !== 'siswa') {
    window.location.href = 'index.html';
}

// ==================== HELPER BOBOT ====================
function getPoin(tipe) {
    const np = currentExam?.nilaiPerSoal || {};
    const val = np[tipe];
    return (typeof val === 'number' && val > 0) ? val : 0;
}

function validateNilaiPerSoal(exam, jumlahSoal) {
    const np = exam?.nilaiPerSoal || {};
    const missing = [];
    if ((jumlahSoal.pg  || 0) > 0 && !(np.pg  > 0)) missing.push('PG');
    if ((jumlahSoal.pgk || 0) > 0 && !(np.pgk > 0)) missing.push('PGK');
    if ((jumlahSoal.bs  || 0) > 0 && !(np.bs  > 0)) missing.push('BS');
    return { valid: missing.length === 0, missing };
}

// ==================== INIT ====================
document.addEventListener('DOMContentLoaded', function() {
    const userNameEl = document.getElementById('userName');
    const kelasSiswaEl = document.getElementById('kelasSiswa');

    if (userNameEl) userNameEl.textContent = currentUser.nama || 'Siswa';
    if (kelasSiswaEl) kelasSiswaEl.textContent = currentUser.kelas || '-';

    loadSubjects();
});

// ==================== LOAD SUBJECTS ====================
async function loadSubjects() {
    const subjectList = document.getElementById('subjectList');
    if (!subjectList) return;

    subjectList.innerHTML = '<p>Loading...</p>';

    try {
        // 1. Ujian reguler
        const examsSnapshot = await examsRef
            .where('kelas', '==', currentUser.kelas)
            .where('aktif', '==', true)
            .get();

        // 2. Ambil examId yang SUDAH dikerjakan siswa (reguler)
        const answersSnap = await answersRef.where('siswaId', '==', currentUser.id).get();
        const doneExamIds = new Set();
        const nilaiPerMapel = {};

        answersSnap.forEach(doc => {
            const a = doc.data();
            if (a.examId) doneExamIds.add(a.examId);

            const key = a.mataPelajaran;
            const w = a.waktu?.toMillis?.() || 0;
            if (!nilaiPerMapel[key] || w > nilaiPerMapel[key].waktu) {
                nilaiPerMapel[key] = {
                    nilaiReguler: a.nilaiAkhir ?? 0,
                    nilaiFinal: a.nilaiAkhirFinal ?? a.nilaiAkhir ?? 0,
                    statusRemedial: a.statusRemedial || null,
                    waktu: w
                };
            }
        });

        // 3. Ujian remedial/pengayaan tersedia
        const remExamsAvailable = [];
        if (typeof remedialExamsRef !== 'undefined') {
            const remExamsSnap = await remedialExamsRef
                .where('kelas', '==', currentUser.kelas)
                .where('aktif', '==', true)
                .get();

            remExamsSnap.forEach(doc => {
                const e = { id: doc.id, ...doc.data() };
                const nilaiMapel = nilaiPerMapel[e.mataPelajaran];
                if (!nilaiMapel) return;

                const jalurSiswa = tentukanJalur(nilaiMapel.nilaiReguler);

                if (e.jalur === jalurSiswa && nilaiMapel.statusRemedial !== 'selesai') {
                    remExamsAvailable.push({ ...e, nilaiReguler: nilaiMapel.nilaiReguler });
                } else if (e.jalur === 'pengayaan' && jalurSiswa === 'pengayaan') {
                    remExamsAvailable.push({ ...e, nilaiReguler: nilaiMapel.nilaiReguler });
                }
            });
        }

        // 4. Cek sudah ikut remedial via app
        const sudahIkut = new Set();
        if (typeof remedialAnswersRef !== 'undefined') {
            const remAnsSnap = await remedialAnswersRef.where('siswaId', '==', currentUser.id).get();
            remAnsSnap.forEach(doc => {
                const d = doc.data();
                if (d.remedialExamId) sudahIkut.add(d.remedialExamId);
            });
        }

        subjectList.innerHTML = '';
        let totalCard = 0;

        // ===== RENDER UJIAN REGULER (HANYA YANG BELUM DIKERJAKAN) =====
        examsSnapshot.forEach(doc => {
            if (doneExamIds.has(doc.id)) return; // SKIP yang sudah dikerjakan

            const exam = doc.data();
            const jml = exam.jumlahSoal || {};
            const totalSoal = (jml.pg || 0) + (jml.pgk || 0) + (jml.bs || 0);
            totalCard++;

            subjectList.innerHTML += `
                <div class="card" onclick="startExam('${doc.id}', '${exam.mataPelajaran || 'Ujian'}')">
                    <div class="card-icon">📚</div>
                    <h3>${exam.mataPelajaran || 'Mata Pelajaran'}</h3>
                    <p>${totalSoal} Soal (PG:${jml.pg||0}, PGK:${jml.pgk||0}, BS:${jml.bs||0})</p>
                    <p>Durasi: ${exam.durasi || 60} menit</p>
                </div>
            `;
        });

        // ===== RENDER UJIAN REMEDIAL/PENGAYAAN (HANYA YANG BELUM) =====
        const remBelumDikerjakan = remExamsAvailable.filter(e => !sudahIkut.has(e.id));

        if (remBelumDikerjakan.length > 0) {
            const header = document.createElement('div');
            header.style.cssText = 'grid-column:1/-1;margin-top:20px;';
            header.innerHTML = `
                <h2 style="color:#0f172a;font-size:1.1rem;margin-bottom:10px;">
                    🔄 Remedial & Pengayaan Tersedia
                </h2>
            `;
            subjectList.appendChild(header);

            remBelumDikerjakan.forEach(e => {
                const isRemedial = e.jalur === 'remedial';
                const jml = e.jumlahSoal || {};
                const totalSoal = (jml.pg || 0) + (jml.pgk || 0) + (jml.bs || 0);
                totalCard++;

                const card = document.createElement('div');
                card.className = 'card';
                card.style.border = `2px solid ${isRemedial ? '#dc2626' : '#059669'}`;
                card.style.cursor = 'pointer';
                card.innerHTML = `
                    <div class="card-icon" style="background:${isRemedial ? '#fee2e2' : '#d1fae5'};">
                        ${isRemedial ? '🔴' : '🟢'}
                    </div>
                    <h3>${e.mataPelajaran}</h3>
                    <p style="color:${isRemedial ? '#dc2626' : '#059669'};font-weight:700;">
                        ${isRemedial ? 'REMEDIAL' : 'PENGAYAAN'}
                    </p>
                    <p>${totalSoal} Soal | ${e.durasi || 30} menit</p>
                    <p style="font-size:12px;color:#666;">Nilai reguler: ${e.nilaiReguler}</p>
                    <p style="color:#f59e0b;font-weight:700;margin-top:10px;">⏳ Belum dikerjakan</p>
                `;
                card.onclick = () => startRemedialExam(e.id, e.mataPelajaran, e.jalur);
                subjectList.appendChild(card);
            });
        }

        // ===== EMPTY STATE =====
        if (totalCard === 0) {
            subjectList.innerHTML = `
                <div style="grid-column:1/-1;text-align:center;padding:60px 20px;background:white;border-radius:24px;box-shadow:0 10px 25px -5px rgba(0,0,0,0.05);">
                    <div style="font-size:64px;margin-bottom:15px;">🎉</div>
                    <h3 style="color:#1e293b;margin-bottom:8px;">Semua Ujian Sudah Dikerjakan!</h3>
                    <p style="color:#64748b;">Tidak ada ujian yang tersedia saat ini.</p>
                </div>
            `;
        }

    } catch (error) {
        console.error('Error loading subjects:', error);
        subjectList.innerHTML = '<p style="color: red;">Error loading data</p>';
    }
}

// ==================== START EXAM REGULER ====================
async function startExam(examId, subjectName) {
    try {
        const existingAnswer = await answersRef
            .where('examId', '==', examId)
            .where('siswaId', '==', currentUser.id)
            .limit(1)
            .get();

        if (!existingAnswer.empty) {
            alert('Anda sudah mengerjakan ujian ini!');
            loadSubjects();
            return;
        }

        const examDoc = await examsRef.doc(examId).get();
        if (!examDoc.exists) {
            alert('Ujian tidak ditemukan');
            return;
        }

        currentExam = { id: examId, ...examDoc.data(), isRemedial: false, jalur: null };

        const validation = validateNilaiPerSoal(currentExam, currentExam.jumlahSoal || {});
        if (!validation.valid) {
            alert(
                'Ujian ini belum memiliki pengaturan bobot nilai untuk: ' +
                validation.missing.join(', ') +
                '.\n\nHubungi guru/admin untuk melengkapi Setting Soal.'
            );
            currentExam = null;
            return;
        }

        const questionsSnapshot = await questionsRef
            .where('kelas', '==', currentExam.kelas)
            .where('mataPelajaran', '==', currentExam.mataPelajaran)
            .get();

        let allQuestions = questionsSnapshot.docs
            .map(doc => ({ id: doc.id, ...doc.data() }))
            .sort((a, b) => (a.nomor || 0) - (b.nomor || 0));

        if (allQuestions.length === 0) {
            alert('Tidak ada soal untuk ujian ini.');
            return;
        }

        const examJumlahSoal = currentExam.jumlahSoal || {};
        const pgQuestions = allQuestions.filter(q => q.tipe === 'pg');
        const pgkQuestions = allQuestions.filter(q => q.tipe === 'pgk');
        const bsQuestions = allQuestions.filter(q => q.tipe === 'bs');

        currentQuestions = [
            ...pgQuestions.slice(0, examJumlahSoal.pg || pgQuestions.length),
            ...pgkQuestions.slice(0, examJumlahSoal.pgk || pgkQuestions.length),
            ...bsQuestions.slice(0, examJumlahSoal.bs || bsQuestions.length)
        ];

        if (currentQuestions.length === 0) {
            alert('Tidak ada soal yang sesuai konfigurasi ujian');
            return;
        }

        currentQuestions = currentQuestions.map(q => {
            q.nilai = getPoin(q.tipe);
            return q;
        });

        currentAnswers = {};
        currentQuestionIndex = 0;

        document.getElementById('mainMenu').style.display = 'none';
        document.getElementById('examPage').style.display = 'block';
        document.getElementById('examSubject').textContent = subjectName;

        startTimer((currentExam.durasi || 60) * 60);
        showQuestion();
        updateQuestionGrid();

    } catch (error) {
        console.error('Error starting exam:', error);
        alert('Gagal memulai ujian: ' + error.message);
    }
}

// ==================== START REMEDIAL EXAM ====================
async function startRemedialExam(remedialExamId, subjectName, jalur) {
    try {
        if (typeof remedialAnswersRef === 'undefined' || typeof remedialExamsRef === 'undefined') {
            alert('Sistem remedial belum siap. Hubungi admin.');
            return;
        }

        const existing = await remedialAnswersRef
            .where('remedialExamId', '==', remedialExamId)
            .where('siswaId', '==', currentUser.id)
            .limit(1).get();

        if (!existing.empty) {
            alert('Anda sudah mengerjakan remedial/pengayaan ini!');
            loadSubjects();
            return;
        }

        const examDoc = await remedialExamsRef.doc(remedialExamId).get();
        if (!examDoc.exists) {
            alert('Ujian remedial tidak ditemukan');
            return;
        }

        currentExam = {
            id: remedialExamId,
            ...examDoc.data(),
            isRemedial: true,
            jalur
        };

        const validation = validateNilaiPerSoal(currentExam, currentExam.jumlahSoal || {});
        if (!validation.valid) {
            alert('Ujian remedial belum lengkap setting bobotnya: ' + validation.missing.join(', '));
            currentExam = null;
            return;
        }

        const qSnap = await remedialQuestionsRef
            .where('kelas', '==', currentExam.kelas)
            .where('mataPelajaran', '==', currentExam.mataPelajaran)
            .where('jalur', '==', jalur)
            .get();

        let allQ = qSnap.docs.map(d => ({ id: d.id, ...d.data() }))
            .sort((a, b) => (a.nomor || 0) - (b.nomor || 0));

        if (allQ.length === 0) {
            alert('Tidak ada soal remedial tersedia');
            return;
        }

        const jml = currentExam.jumlahSoal || {};
        const pgQ  = allQ.filter(q => q.tipe === 'pg').slice(0, jml.pg || 999);
        const pgkQ = allQ.filter(q => q.tipe === 'pgk').slice(0, jml.pgk || 999);
        const bsQ  = allQ.filter(q => q.tipe === 'bs').slice(0, jml.bs || 999);

        currentQuestions = [...pgQ, ...pgkQ, ...bsQ].map(q => {
            q.nilai = getPoin(q.tipe);
            return q;
        });

        if (currentQuestions.length === 0) {
            alert('Tidak ada soal yang sesuai konfigurasi');
            return;
        }

        currentAnswers = {};
        currentQuestionIndex = 0;

        document.getElementById('mainMenu').style.display = 'none';
        document.getElementById('examPage').style.display = 'block';
        document.getElementById('examSubject').textContent = `${subjectName} — ${jalur.toUpperCase()}`;

        startTimer((currentExam.durasi || 30) * 60);
        showQuestion();
        updateQuestionGrid();

    } catch (error) {
        console.error('Error start remedial:', error);
        alert('Gagal memulai: ' + error.message);
    }
}

// ==================== TIMER ====================
function startTimer(duration) {
    const timerDisplay = document.getElementById('timer');
    if (!timerDisplay) return;

    let timeLeft = duration;
    if (timerInterval) clearInterval(timerInterval);

    timerInterval = setInterval(() => {
        const minutes = Math.floor(timeLeft / 60);
        const seconds = timeLeft % 60;
        timerDisplay.textContent = `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;

        if (timeLeft <= 0) {
            clearInterval(timerInterval);
            alert('Waktu habis!');
            submitExam();
        }
        timeLeft--;
    }, 1000);
}

// ==================== SHOW QUESTION ====================
function showQuestion() {
    const question = currentQuestions[currentQuestionIndex];
    const container = document.getElementById('questionContainer');
    if (!question || !container) return;

    let html = `
        <div class="question-number">Soal ${currentQuestionIndex + 1} dari ${currentQuestions.length}</div>
        <div class="question-point">Nilai: ${question.nilai || 0} poin</div>
    `;

    if (question.gambar && question.gambar.trim() !== '') {
        html += `
            <div class="question-image-container">
                <img src="${question.gambar}"
                     alt="Gambar soal"
                     class="question-image"
                     onclick="showImageModal('${question.gambar}')"
                     onerror="this.style.display='none'">
                <p style="font-size: 12px; color: #666; margin-top: 5px;">Klik gambar untuk memperbesar</p>
            </div>
        `;
    }

    html += `<div class="question-text">${question.soal || 'Soal tidak tersedia'}</div>`;

    if (question.tipe === 'pg') html += renderPG(question);
    else if (question.tipe === 'pgk') html += renderPGK(question);
    else if (question.tipe === 'bs') html += renderBS(question);

    html += `<div class="navigation-buttons">`;
    if (currentQuestionIndex > 0) {
        html += `<button class="nav-btn prev" onclick="prevQuestion()">← Sebelumnya</button>`;
    } else {
        html += `<div></div>`;
    }

    if (currentQuestionIndex < currentQuestions.length - 1) {
        html += `<button class="nav-btn next" onclick="nextQuestion()">Selanjutnya →</button>`;
    } else {
        html += `<button class="nav-btn submit" onclick="submitExam()">Selesai</button>`;
    }
    html += `</div>`;

    container.innerHTML = html;
}

// ==================== RENDER PG ====================
function renderPG(question) {
    let html = '<div class="options">';
    const optionLetters = ['A', 'B', 'C', 'D'];
    const pilihan = question.pilihan || [];
    const gambarPilihan = question.gambarPilihan || {};

    for (let i = 0; i < pilihan.length; i++) {
        if (!pilihan[i]) continue;
        const optionLetter = optionLetters[i];
        const isSelected = currentAnswers[question.id] === optionLetter;
        const gambarUrl = gambarPilihan[optionLetter] || '';

        html += `<div class="option ${isSelected ? 'selected' : ''}" onclick="selectOption('${question.id}', '${optionLetter}')">`;
        html += `<div class="option-marker">${optionLetter}</div>`;
        html += `<div class="option-text">`;
        if (gambarUrl) {
            html += `<img src="${gambarUrl}" onclick="showOptionImage('${gambarUrl}', event)" onerror="this.style.display='none'">`;
        }
        html += `<span>${pilihan[i]}</span></div></div>`;
    }
    html += '</div>';
    return html;
}

// ==================== RENDER PGK ====================
function renderPGK(question) {
    let html = '<div class="info-multiple">ℹ️ Pilih lebih dari satu jawaban yang benar</div>';
    html += '<div class="options">';

    const optionLetters = ['A', 'B', 'C', 'D', 'E'];
    const pilihan = question.pilihan || [];
    const gambarPilihan = question.gambarPilihan || {};
    const selectedAnswers = currentAnswers[question.id] || [];

    for (let i = 0; i < pilihan.length; i++) {
        if (!pilihan[i]) continue;
        const optionLetter = optionLetters[i];
        const isSelected = Array.isArray(selectedAnswers) && selectedAnswers.includes(optionLetter);
        const gambarUrl = gambarPilihan[optionLetter] || '';

        html += `<div class="option ${isSelected ? 'selected' : ''}" onclick="toggleMultiOption('${question.id}', '${optionLetter}')">`;
        html += `<div class="option-marker">${isSelected ? '✓' : ''} ${optionLetter}</div>`;
        html += `<div class="option-text">`;
        if (gambarUrl) {
            html += `<img src="${gambarUrl}" onclick="showOptionImage('${gambarUrl}', event)" onerror="this.style.display='none'">`;
        }
        html += `<span>${pilihan[i]}</span></div></div>`;
    }
    html += '</div>';
    return html;
}

// ==================== RENDER BS ====================
function renderBS(question) {
    const pernyataanList = question.pernyataanBS || [];
    const jawabanSiswa = currentAnswers[question.id] || {};

    let html = '<div class="info-tf">ℹ️ Tentukan Benar (B) atau Salah (S) untuk setiap pernyataan</div>';

    pernyataanList.forEach((item, idx) => {
        const jawabanItem = jawabanSiswa[idx] || '';
        const textPernyataan = item.text || item.pernyataan || '';

        html += `
            <div class="tf-item">
                <div class="tf-number">${idx + 1}.</div>
                <div class="tf-text">${textPernyataan}</div>
                <div class="tf-options">
                    <button class="tf-btn"
                            onclick="selectTrueFalse('${question.id}', ${idx}, 'B')"
                            style="border-color: ${jawabanItem === 'B' ? '#28a745' : '#ddd'};
                                   background: ${jawabanItem === 'B' ? '#28a745' : 'white'};
                                   color: ${jawabanItem === 'B' ? 'white' : '#333'};">
                        B
                    </button>
                    <button class="tf-btn"
                            onclick="selectTrueFalse('${question.id}', ${idx}, 'S')"
                            style="border-color: ${jawabanItem === 'S' ? '#dc3545' : '#ddd'};
                                   background: ${jawabanItem === 'S' ? '#dc3545' : 'white'};
                                   color: ${jawabanItem === 'S' ? 'white' : '#333'};">
                        S
                    </button>
                </div>
            </div>
        `;
    });

    return html;
}

// ==================== HELPER ====================
function escapeHtml(text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// ==================== MODAL GAMBAR ====================
function showImageModal(imageUrl) {
    const modal = document.getElementById('imageModal');
    const modalImg = document.getElementById('modalImage');
    if (modal && modalImg) {
        modal.style.display = 'flex';
        modalImg.src = imageUrl;
    }
}

function showOptionImage(imageUrl, event) {
    if (event) event.stopPropagation();
    showImageModal(imageUrl);
}

function closeImageModal() {
    const modal = document.getElementById('imageModal');
    if (modal) modal.style.display = 'none';
}

// ==================== HANDLER JAWABAN ====================
function selectOption(questionId, answer) {
    currentAnswers[questionId] = answer;
    showQuestion();
    updateQuestionGrid();
}

function toggleMultiOption(questionId, optionLetter) {
    if (!currentAnswers[questionId]) currentAnswers[questionId] = [];
    const answers = currentAnswers[questionId];
    const index = answers.indexOf(optionLetter);
    if (index === -1) answers.push(optionLetter);
    else answers.splice(index, 1);
    showQuestion();
    updateQuestionGrid();
}

function selectTrueFalse(questionId, pernyataanIndex, jawaban) {
    if (!currentAnswers[questionId]) currentAnswers[questionId] = {};
    currentAnswers[questionId][pernyataanIndex] = jawaban;
    showQuestion();
    updateQuestionGrid();
}

// ==================== NAVIGASI ====================
function goToQuestion(index) {
    if (index >= 0 && index < currentQuestions.length) {
        currentQuestionIndex = index;
        showQuestion();
        updateQuestionGrid();
    }
}

function nextQuestion() { goToQuestion(currentQuestionIndex + 1); }
function prevQuestion() { goToQuestion(currentQuestionIndex - 1); }
function jumpToQuestion(index) { goToQuestion(index); }

// ==================== UPDATE GRID ====================
function updateQuestionGrid() {
    const grid = document.getElementById('questionGrid');
    if (!grid) return;

    let html = '';
    currentQuestions.forEach((question, index) => {
        const jawaban = currentAnswers[question.id];
        let isAnswered = false;

        if (jawaban !== undefined && jawaban !== '') {
            if (Array.isArray(jawaban)) isAnswered = jawaban.length > 0;
            else if (typeof jawaban === 'object' && jawaban !== null) isAnswered = Object.keys(jawaban).length > 0;
            else isAnswered = true;
        }

        const isCurrent = index === currentQuestionIndex;
        html += `
            <div class="question-grid-item ${isAnswered ? 'answered' : ''} ${isCurrent ? 'current' : ''}"
                 onclick="jumpToQuestion(${index})">
                ${index + 1}
            </div>
        `;
    });
    grid.innerHTML = html;
}

// ==================== SUBMIT EXAM ====================
async function submitExam() {
    if (!confirm('Apakah Anda yakin ingin mengumpulkan jawaban?')) return;
    if (timerInterval) clearInterval(timerInterval);

    try {
        const jawabanPG = {};
        const jawabanPGK = {};
        const jawabanBS = {};

        let nilaiPG = 0, nilaiPGK = 0, nilaiBS = 0;
        let jmlPG = 0, jmlPGK = 0, jmlBS = 0;
        const detailKoreksi = { pg: {}, pgk: {}, bs: {} };

        for (const question of currentQuestions) {
            const jawabanSiswa = currentAnswers[question.id];
            const tipe = question.tipe;
            const poinMaks = getPoin(tipe);

            if (tipe === 'pg') {
                jmlPG++;
                const jawabanStr = String(jawabanSiswa || '').trim().toUpperCase();
                const kunciStr = String(question.kunci || '').trim().toUpperCase();
                const benar = (jawabanStr !== '' && jawabanStr === kunciStr);
                const nilai = benar ? poinMaks : 0;
                nilaiPG += nilai;

                jawabanPG[question.id] = {
                    jawaban: jawabanStr, kunci: kunciStr, benar, nilai,
                    nomor: question.nomor, soal: question.soal, pilihan: question.pilihan || []
                };
                detailKoreksi.pg[question.id] = {
                    jawaban: jawabanStr, kunci: kunciStr, benar, nilai, nilaiMaksimal: poinMaks
                };
            }

            else if (tipe === 'pgk') {
                jmlPGK++;
                const jawabanArr = Array.isArray(jawabanSiswa) ? jawabanSiswa : [];
                const kunciArr = Array.isArray(question.kunci)
                    ? question.kunci
                    : (typeof question.kunci === 'string'
                        ? question.kunci.split(',').map(k => k.trim().toUpperCase()).filter(Boolean)
                        : []);

                const nilai = hitungNilaiPGK(jawabanArr, kunciArr, poinMaks);
                nilaiPGK += nilai;

                jawabanPGK[question.id] = {
                    jawaban: jawabanArr, kunci: kunciArr, nilai,
                    nomor: question.nomor, soal: question.soal, pilihan: question.pilihan || []
                };
                detailKoreksi.pgk[question.id] = {
                    jawaban: jawabanArr, kunci: kunciArr, nilai, nilaiMaksimal: poinMaks
                };
            }

            else if (tipe === 'bs') {
                jmlBS++;
                const jawabanObj = jawabanSiswa || {};
                const pernyataanList = question.pernyataanBS || [];

                let benar = 0;
                const detailBS = [];
                pernyataanList.forEach((item, idx) => {
                    const jawabanItem = (jawabanObj[idx] || '').toUpperCase();
                    const kunciItem = (item.kunci || item.jawaban || '').toUpperCase();
                    const isBenar = (jawabanItem !== '' && jawabanItem === kunciItem);
                    if (isBenar) benar++;

                    detailBS.push({
                        pernyataan: item.text || item.pernyataan || '',
                        jawaban: jawabanItem, kunci: kunciItem, benar: isBenar
                    });
                });

                const nilai = hitungNilaiBS(jawabanObj, pernyataanList, poinMaks);
                nilaiBS += nilai;

                jawabanBS[question.id] = {
                    jawaban: jawabanObj, pernyataan: pernyataanList,
                    benar, total: pernyataanList.length, nilai,
                    nomor: question.nomor, soal: question.soal
                };
                detailKoreksi.bs[question.id] = {
                    jawaban: jawabanObj, pernyataan: detailBS,
                    benar, totalPernyataan: pernyataanList.length,
                    nilai, nilaiMaksimal: poinMaks
                };
            }
        }

        const totalPG  = jmlPG  * getPoin('pg');
        const totalPGK = jmlPGK * getPoin('pgk');
        const totalBS  = jmlBS  * getPoin('bs');

        const jumlahNilaiDiperoleh = nilaiPG + nilaiPGK + nilaiBS;
        const jumlahNilaiMaksimal  = totalPG + totalPGK + totalBS;

        let nilaiAkhir = 0;
        if (jumlahNilaiMaksimal > 0) {
            nilaiAkhir = Math.round((jumlahNilaiDiperoleh / jumlahNilaiMaksimal) * 100);
        }

        // ===== SIMPAN =====
        if (currentExam?.isRemedial) {
            // ===== UJIAN REMEDIAL/PENGAYAAN =====
            await remedialAnswersRef.add({
                remedialExamId: currentExam.id,
                siswaId: currentUser.id,
                siswaNama: currentUser.nama,
                nis: currentUser.nis || '',
                kelas: currentUser.kelas,
                mataPelajaran: currentExam.mataPelajaran,
                jalur: currentExam.jalur,
                jawabanPG, jawabanPGK, jawabanBS,
                nilaiPG, nilaiPGK, nilaiBS,
                totalPG, totalPGK, totalBS,
                detailKoreksi,
                jumlahSoal: { pg: jmlPG, pgk: jmlPGK, bs: jmlBS },
                nilaiAkhir,
                nilaiMentah: nilaiAkhir,
                nilaiPerSoal: { pg: getPoin('pg'), pgk: getPoin('pgk'), bs: getPoin('bs') },
                waktu: firebase.firestore.FieldValue.serverTimestamp()
            });

            // Update answers reguler + simpan ke remedial_pengayaan
            const ansSnap = await answersRef
                .where('siswaId', '==', currentUser.id)
                .where('mataPelajaran', '==', currentExam.mataPelajaran)
                .orderBy('waktu', 'desc')
                .limit(1).get();

            let nilaiFinal = nilaiAkhir;
            let keterangan = '';

            if (!ansSnap.empty) {
                const ansDoc = ansSnap.docs[0];
                const dataAns = ansDoc.data();
                const nilaiReguler = dataAns.nilaiAkhir ?? 0;

                const hasil = currentExam.jalur === 'remedial'
                    ? hitungNilaiFinal(nilaiReguler, nilaiAkhir, null)
                    : hitungNilaiFinal(nilaiReguler, null, nilaiAkhir);

                nilaiFinal = hasil.nilaiAkhir;
                keterangan = hasil.keterangan;

                const existingRem = await remedialRef.where('answerId', '==', ansDoc.id).limit(1).get();
                const payload = {
                    answerId: ansDoc.id,
                    examId: dataAns.examId,
                    siswaId: currentUser.id,
                    siswaNama: currentUser.nama,
                    kelas: currentUser.kelas,
                    mataPelajaran: currentExam.mataPelajaran,
                    tipe: currentExam.jalur,
                    nilaiAsli: nilaiReguler,
                    nilaiBaru: nilaiAkhir,
                    nilaiMentah: nilaiAkhir,
                    nilaiAkhir: hasil.nilaiAkhir,
                    statusAkhir: hasil.status,
                    sumber: 'ujian_app',
                    waktu: firebase.firestore.FieldValue.serverTimestamp()
                };

                if (!existingRem.empty) {
                    await remedialRef.doc(existingRem.docs[0].id).update(payload);
                } else {
                    await remedialRef.add(payload);
                }

                await answersRef.doc(ansDoc.id).update({
                    nilaiAkhirAsli: nilaiReguler,
                    nilaiAkhirFinal: hasil.nilaiAkhir,
                    statusRemedial: 'selesai',
                    jalurRemedial: currentExam.jalur
                });
            }

            showResultsRemedial(
                nilaiPG, nilaiPGK, nilaiBS,
                totalPG, totalPGK, totalBS,
                nilaiAkhir, nilaiFinal, currentExam.jalur, keterangan
            );

        } else {
            // ===== UJIAN REGULER =====
            await answersRef.add({
                examId: currentExam.id,
                siswaId: currentUser.id,
                siswaNama: currentUser.nama,
                nis: currentUser.nis || '',
                kelas: currentUser.kelas,
                mataPelajaran: currentExam.mataPelajaran,
                jawabanPG, jawabanPGK, jawabanBS,
                nilaiPG, nilaiPGK, nilaiBS,
                totalPG, totalPGK, totalBS,
                detailKoreksi,
                jumlahSoal: { pg: jmlPG, pgk: jmlPGK, bs: jmlBS },
                nilaiAkhir,
                nilaiAkhirAsli: nilaiAkhir,
                nilaiPerSoal: { pg: getPoin('pg'), pgk: getPoin('pgk'), bs: getPoin('bs') },
                statusKoreksi: 'selesai',
                waktu: firebase.firestore.FieldValue.serverTimestamp()
            });

            showResults(nilaiPG, nilaiPGK, nilaiBS, totalPG, totalPGK, totalBS, nilaiAkhir);
        }

    } catch (error) {
        console.error('Error submitting exam:', error);
        alert('Gagal mengumpulkan jawaban: ' + error.message);
    }
}

// ==================== HITUNG NILAI PGK ====================
function hitungNilaiPGK(jawabanArr, kunciArr, poinMaks) {
    if (!poinMaks || poinMaks <= 0) return 0;
    if (!jawabanArr || jawabanArr.length === 0) return 0;
    if (!kunciArr || kunciArr.length === 0) return 0;

    const parseArr = (arr) => arr.map(s => String(s).toUpperCase().trim()).filter(s => s.length > 0).sort();

    const arrJawaban = Array.isArray(jawabanArr) ? parseArr(jawabanArr) : [];
    const arrKunci = Array.isArray(kunciArr) ? parseArr(kunciArr) : [];

    if (arrKunci.length === 0 || arrJawaban.length === 0) return 0;

    let B = 0, S = 0;
    for (const j of arrJawaban) {
        if (arrKunci.includes(j)) B++;
        else S++;
    }

    const K = arrKunci.length;
    if (B === K && S === 0) return poinMaks;
    if (S >= 1 && B >= 1) return 1;
    if (B >= 1 && S === 0 && B < K) return poinMaks / 2;
    return 0;
}

// ==================== HITUNG NILAI BS ====================
function hitungNilaiBS(jawabanObj, pernyataanList, poinMaks) {
    if (!poinMaks || poinMaks <= 0) return 0;
    if (!jawabanObj || !pernyataanList || pernyataanList.length === 0) return 0;

    let benar = 0;
    const total = pernyataanList.length;

    pernyataanList.forEach((item, idx) => {
        const jawabanItem = (jawabanObj[idx] || '').toUpperCase();
        const kunciItem = (item.kunci || item.jawaban || '').toUpperCase();
        if (jawabanItem !== '' && jawabanItem === kunciItem) benar++;
    });

    return (benar / total) * poinMaks;
}

// ==================== SHOW RESULTS (REGULER) ====================
function showResults(nilaiPG, nilaiPGK, nilaiBS, totalPG, totalPGK, totalBS, nilaiAkhir) {
    const examPage = document.getElementById('examPage');
    const resultPage = document.getElementById('resultPage');

    if (examPage) examPage.style.display = 'none';
    if (resultPage) resultPage.style.display = 'block';

    const el = (id) => document.getElementById(id);

    if (el('resultPG')) el('resultPG').textContent = nilaiPG + ' / ' + totalPG;
    if (el('resultPGK')) el('resultPGK').textContent = nilaiPGK + ' / ' + totalPGK;
    if (el('resultBS')) el('resultBS').textContent = nilaiBS + ' / ' + totalBS;
    if (el('resultTotal')) el('resultTotal').textContent = nilaiAkhir;
    if (el('resultNilaiAkhir')) el('resultNilaiAkhir').textContent = nilaiAkhir;
}

// ==================== SHOW RESULTS (REMEDIAL) ====================
function showResultsRemedial(nilaiPG, nilaiPGK, nilaiBS, totalPG, totalPGK, totalBS, nilaiBaru, nilaiFinal, jalur, keterangan) {
    const examPage = document.getElementById('examPage');
    const resultPage = document.getElementById('resultPage');

    if (examPage) examPage.style.display = 'none';
    if (resultPage) resultPage.style.display = 'block';

    const el = (id) => document.getElementById(id);

    if (el('resultPG')) el('resultPG').textContent = nilaiPG + ' / ' + totalPG;
    if (el('resultPGK')) el('resultPGK').textContent = nilaiPGK + ' / ' + totalPGK;
    if (el('resultBS')) el('resultBS').textContent = nilaiBS + ' / ' + totalBS;

    if (el('resultTotal')) el('resultTotal').textContent = nilaiFinal;
    if (el('resultNilaiAkhir')) el('resultNilaiAkhir').textContent = nilaiFinal;

    const resultPageEl = document.getElementById('resultPage');
    if (resultPageEl) {
        const existing = resultPageEl.querySelector('.status-banner-remedial');
        if (existing) existing.remove();

        const banner = document.createElement('div');
        banner.className = 'status-banner-remedial';
        const isRemedial = jalur === 'remedial';
        banner.style.cssText = `
            margin-top: 20px; padding: 15px 20px; border-radius: 16px;
            background: ${isRemedial ? '#fef3c7' : '#d1fae5'};
            color: ${isRemedial ? '#92400e' : '#065f46'};
            font-weight: 600; text-align: center; line-height: 1.6;
        `;
        banner.innerHTML = `
            <div style="font-size: 0.9rem; margin-bottom: 6px;">
                ${isRemedial ? '🔴 REMEDIAL' : '🟢 PENGAYAAN'}
            </div>
            <div>Nilai ${isRemedial ? 'remedial' : 'pengayaan'} Anda: <b>${nilaiBaru}</b></div>
            <div style="margin-top: 8px; font-size: 1.1rem;">
                Nilai FINAL: <b style="color:${nilaiFinal >= 70 ? '#059669' : '#dc2626'}">${nilaiFinal}</b>
            </div>
            <div style="font-size: 0.75rem; margin-top: 6px; font-weight: 400; opacity: 0.85;">
                ${keterangan || ''}
            </div>
        `;
        resultPageEl.appendChild(banner);
    }
}

// ==================== BACK TO MENU ====================
function backToMenu() {
    const resultPage = document.getElementById('resultPage');
    const mainMenu = document.getElementById('mainMenu');

    if (resultPage) {
        resultPage.style.display = 'none';
        const banner = resultPage.querySelector('.status-banner-remedial');
        if (banner) banner.remove();
    }
    if (mainMenu) mainMenu.style.display = 'block';

    currentExam = null;
    currentQuestions = [];
    currentAnswers = {};
    currentQuestionIndex = 0;
    if (timerInterval) clearInterval(timerInterval);

    loadSubjects(); // reload → ujian yang sudah dikerjakan otomatis hilang
}

// ==================== LOGOUT ====================
function logout() {
    if (confirm('Apakah Anda yakin ingin logout?')) {
        sessionStorage.removeItem('currentUser');
        window.location.href = 'index.html';
    }
}

// ==================== EXPOSE ====================
window.startRemedialExam = startRemedialExam;