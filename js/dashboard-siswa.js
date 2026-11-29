// ============================================================
// dashboard-siswa.js - REBUILD 2025 (BOBOT DARI SETTING SOAL)
// 3 Jenis Soal: PG, PGK (PG Kompleks), BS (Benar/Salah)
// Bobot per tipe WAJIB ada di exam.nilaiPerSoal (diatur di setting-soal.js)
// Rumus Nilai Akhir (CARA A):
//   ((nilaiPG + nilaiPGK + nilaiBS) / (totalPG + totalPGK + totalBS)) x 100
// ============================================================

const currentUser = JSON.parse(sessionStorage.getItem('currentUser'));
let currentExam = null;
let currentQuestions = [];
let currentAnswers = {};
let currentQuestionIndex = 0;
let timerInterval = null;

// Cek login
if (!currentUser || currentUser.role !== 'siswa') {
    window.location.href = 'index.html';
}

// ==================== HELPER BOBOT ====================
/**
 * Ambil poin maksimal per tipe dari exam.
 * TIDAK ada default — kalau tidak ada, return 0 dan exam ditolak.
 */
function getPoin(tipe) {
    const np = currentExam?.nilaiPerSoal || {};
    const val = np[tipe];
    return (typeof val === 'number' && val > 0) ? val : 0;
}

/**
 * Validasi: exam harus punya nilaiPerSoal lengkap untuk tipe yang dipakai.
 * Return { valid: bool, missing: [] }
 */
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
        const examsSnapshot = await examsRef
            .where('kelas', '==', currentUser.kelas)
            .where('aktif', '==', true)
            .get();

        subjectList.innerHTML = '';

        if (examsSnapshot.empty) {
            subjectList.innerHTML = '<p>Tidak ada ujian tersedia</p>';
            return;
        }

        examsSnapshot.forEach(doc => {
            const exam = doc.data();
            const jml = exam.jumlahSoal || {};
            const totalSoal = (jml.pg || 0) + (jml.pgk || 0) + (jml.bs || 0);
            const totalMaks = exam.totalNilaiMaksimal?.keseluruhan || 0;

            subjectList.innerHTML += `
                <div class="card" onclick="startExam('${doc.id}', '${exam.mataPelajaran || 'Ujian'}')">
                    <div class="card-icon">📚</div>
                    <h3>${exam.mataPelajaran || 'Mata Pelajaran'}</h3>
                    <p>${totalSoal} Soal (PG:${jml.pg||0}, PGK:${jml.pgk||0}, BS:${jml.bs||0})</p>
                    <p>Durasi: ${exam.durasi || 60} menit</p>
                    ${totalMaks > 0 ? `<p style="font-size:12px;color:#666;">Nilai maksimal: ${totalMaks}</p>` : ''}
                </div>
            `;
        });

    } catch (error) {
        console.error('Error loading subjects:', error);
        subjectList.innerHTML = '<p style="color: red;">Error loading data</p>';
    }
}

// ==================== START EXAM ====================
async function startExam(examId, subjectName) {
    try {
        const existingAnswer = await answersRef
            .where('examId', '==', examId)
            .where('siswaId', '==', currentUser.id)
            .limit(1)
            .get();

        if (!existingAnswer.empty) {
            alert('Anda sudah mengerjakan ujian ini!');
            return;
        }

        const examDoc = await examsRef.doc(examId).get();
        if (!examDoc.exists) {
            alert('Ujian tidak ditemukan');
            return;
        }

        currentExam = { id: examId, ...examDoc.data() };

        // ========== VALIDASI BOBOT DARI SETTING SOAL ==========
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

        const pgCount = examJumlahSoal.pg || pgQuestions.length;
        const pgkCount = examJumlahSoal.pgk || pgkQuestions.length;
        const bsCount = examJumlahSoal.bs || bsQuestions.length;

        currentQuestions = [
            ...pgQuestions.slice(0, pgCount),
            ...pgkQuestions.slice(0, pgkCount),
            ...bsQuestions.slice(0, bsCount)
        ];

        if (currentQuestions.length === 0) {
            alert('Tidak ada soal yang sesuai konfigurasi ujian');
            return;
        }

        // Set poin per soal sesuai tipe — MURNI dari exam.nilaiPerSoal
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

    if (question.tipe === 'pg') {
        html += renderPG(question);
    } else if (question.tipe === 'pgk') {
        html += renderPGK(question);
    } else if (question.tipe === 'bs') {
        html += renderBS(question);
    }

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

// ==================== RENDER PILIHAN GANDA ====================
function renderPG(question) {
    let html = '<div class="options">';
    const optionLetters = ['A', 'B', 'C', 'D'];
    const pilihan = question.pilihan || [];
    const gambarPilihan = question.gambarPilihan || {};

    for (let i = 0; i < pilihan.length; i++) {
        const pilihanText = pilihan[i];
        if (!pilihanText) continue;

        const optionLetter = optionLetters[i];
        const isSelected = currentAnswers[question.id] === optionLetter;
        const gambarUrl = gambarPilihan[optionLetter] || '';

        html += `<div class="option ${isSelected ? 'selected' : ''}" onclick="selectOption('${question.id}', '${optionLetter}')">`;
        html += `<div class="option-marker">${optionLetter}</div>`;
        html += `<div class="option-text">`;
        if (gambarUrl) {
            html += `<img src="${gambarUrl}" 
                    onclick="showOptionImage('${gambarUrl}', event)" 
                    onerror="this.style.display='none'">`;
        }
        html += `<span>${pilihanText}</span>`;
        html += `</div></div>`;
    }
    html += '</div>';
    return html;
}

// ==================== RENDER PG KOMPLEKS ====================
function renderPGK(question) {
    let html = '<div class="info-multiple">ℹ️ Pilih lebih dari satu jawaban yang benar</div>';
    html += '<div class="options">';

    const optionLetters = ['A', 'B', 'C', 'D', 'E'];
    const pilihan = question.pilihan || [];
    const gambarPilihan = question.gambarPilihan || {};
    const selectedAnswers = currentAnswers[question.id] || [];

    for (let i = 0; i < pilihan.length; i++) {
        const pilihanText = pilihan[i];
        if (!pilihanText) continue;

        const optionLetter = optionLetters[i];
        const isSelected = Array.isArray(selectedAnswers) && selectedAnswers.includes(optionLetter);
        const gambarUrl = gambarPilihan[optionLetter] || '';

        html += `<div class="option ${isSelected ? 'selected' : ''}" onclick="toggleMultiOption('${question.id}', '${optionLetter}')">`;
        html += `<div class="option-marker">${isSelected ? '✓' : ''} ${optionLetter}</div>`;
        html += `<div class="option-text">`;
        if (gambarUrl) {
            html += `<img src="${gambarUrl}" 
                    onclick="showOptionImage('${gambarUrl}', event)" 
                    onerror="this.style.display='none'">`;
        }
        html += `<span>${pilihanText}</span>`;
        html += `</div></div>`;
    }
    html += '</div>';
    return html;
}

// ==================== RENDER BENAR/SALAH ====================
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
    if (!currentAnswers[questionId]) {
        currentAnswers[questionId] = [];
    }
    const answers = currentAnswers[questionId];
    const index = answers.indexOf(optionLetter);
    if (index === -1) {
        answers.push(optionLetter);
    } else {
        answers.splice(index, 1);
    }
    showQuestion();
    updateQuestionGrid();
}

function selectTrueFalse(questionId, pernyataanIndex, jawaban) {
    if (!currentAnswers[questionId]) {
        currentAnswers[questionId] = {};
    }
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

function nextQuestion() {
    goToQuestion(currentQuestionIndex + 1);
}

function prevQuestion() {
    goToQuestion(currentQuestionIndex - 1);
}

function jumpToQuestion(index) {
    goToQuestion(index);
}

// ==================== UPDATE GRID ====================
function updateQuestionGrid() {
    const grid = document.getElementById('questionGrid');
    if (!grid) return;

    let html = '';

    currentQuestions.forEach((question, index) => {
        const jawaban = currentAnswers[question.id];
        let isAnswered = false;

        if (jawaban !== undefined && jawaban !== '') {
            if (Array.isArray(jawaban)) {
                isAnswered = jawaban.length > 0;
            } else if (typeof jawaban === 'object' && jawaban !== null) {
                isAnswered = Object.keys(jawaban).length > 0;
            } else {
                isAnswered = true;
            }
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

// ==================== SUBMIT EXAM (CARA A — BOBOT DINAMIS) ====================
async function submitExam() {
    if (!confirm('Apakah Anda yakin ingin mengumpulkan jawaban?')) return;

    if (timerInterval) clearInterval(timerInterval);

    try {
        // ========== SIAPKAN PENAMPUNG ==========
        const jawabanPG = {};
        const jawabanPGK = {};
        const jawabanBS = {};

        let nilaiPG = 0, nilaiPGK = 0, nilaiBS = 0;
        let jmlPG = 0, jmlPGK = 0, jmlBS = 0;
        const detailKoreksi = { pg: {}, pgk: {}, bs: {} };

        // ========== LOOP SEMUA SOAL ==========
        for (const question of currentQuestions) {
            const jawabanSiswa = currentAnswers[question.id];
            const tipe = question.tipe;
            const poinMaks = getPoin(tipe);

            // ---------- KOREKSI PG ----------
            if (tipe === 'pg') {
                jmlPG++;
                const jawabanStr = String(jawabanSiswa || '').trim().toUpperCase();
                const kunciStr = String(question.kunci || '').trim().toUpperCase();
                const benar = (jawabanStr !== '' && jawabanStr === kunciStr);
                const nilai = benar ? poinMaks : 0;
                nilaiPG += nilai;

                jawabanPG[question.id] = {
                    jawaban: jawabanStr,
                    kunci: kunciStr,
                    benar: benar,
                    nilai: nilai,
                    nomor: question.nomor,
                    soal: question.soal,
                    pilihan: question.pilihan || []
                };

                detailKoreksi.pg[question.id] = {
                    jawaban: jawabanStr,
                    kunci: kunciStr,
                    benar: benar,
                    nilai: nilai,
                    nilaiMaksimal: poinMaks
                };
            }

            // ---------- KOREKSI PGK ----------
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
                    jawaban: jawabanArr,
                    kunci: kunciArr,
                    nilai: nilai,
                    nomor: question.nomor,
                    soal: question.soal,
                    pilihan: question.pilihan || []
                };

                detailKoreksi.pgk[question.id] = {
                    jawaban: jawabanArr,
                    kunci: kunciArr,
                    nilai: nilai,
                    nilaiMaksimal: poinMaks
                };
            }

            // ---------- KOREKSI BS ----------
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
                        jawaban: jawabanItem,
                        kunci: kunciItem,
                        benar: isBenar
                    });
                });

                const nilai = hitungNilaiBS(jawabanObj, pernyataanList, poinMaks);
                nilaiBS += nilai;

                jawabanBS[question.id] = {
                    jawaban: jawabanObj,
                    pernyataan: pernyataanList,
                    benar: benar,
                    total: pernyataanList.length,
                    nilai: nilai,
                    nomor: question.nomor,
                    soal: question.soal
                };

                detailKoreksi.bs[question.id] = {
                    jawaban: jawabanObj,
                    pernyataan: detailBS,
                    benar: benar,
                    totalPernyataan: pernyataanList.length,
                    nilai: nilai,
                    nilaiMaksimal: poinMaks
                };
            }
        }

        // ========== HITUNG TOTAL (CARA A — BOBOT DINAMIS) ==========
        const totalPG  = jmlPG  * getPoin('pg');
        const totalPGK = jmlPGK * getPoin('pgk');
        const totalBS  = jmlBS  * getPoin('bs');

        const jumlahNilaiDiperoleh = nilaiPG + nilaiPGK + nilaiBS;
        const jumlahNilaiMaksimal  = totalPG + totalPGK + totalBS;

        let nilaiAkhir = 0;
        if (jumlahNilaiMaksimal > 0) {
            nilaiAkhir = Math.round((jumlahNilaiDiperoleh / jumlahNilaiMaksimal) * 100);
        }

        // ========== SIMPAN KE FIRESTORE ==========
        await answersRef.add({
            examId: currentExam.id,
            siswaId: currentUser.id,
            siswaNama: currentUser.nama,
            nis: currentUser.nis || '',
            kelas: currentUser.kelas,
            mataPelajaran: currentExam.mataPelajaran,

            jawabanPG: jawabanPG,
            jawabanPGK: jawabanPGK,
            jawabanBS: jawabanBS,

            nilaiPG: nilaiPG,
            nilaiPGK: nilaiPGK,
            nilaiBS: nilaiBS,
            totalPG: totalPG,
            totalPGK: totalPGK,
            totalBS: totalBS,

            detailKoreksi: detailKoreksi,
            jumlahSoal: { pg: jmlPG, pgk: jmlPGK, bs: jmlBS },
            nilaiAkhir: nilaiAkhir,

            // Simpan juga bobot yang dipakai (untuk audit/jejak)
            nilaiPerSoal: {
                pg: getPoin('pg'),
                pgk: getPoin('pgk'),
                bs: getPoin('bs')
            },

            statusKoreksi: 'selesai',
            waktu: firebase.firestore.FieldValue.serverTimestamp()
        });

        showResults(nilaiPG, nilaiPGK, nilaiBS, totalPG, totalPGK, totalBS, nilaiAkhir);

    } catch (error) {
        console.error('Error submitting exam:', error);
        alert('Gagal mengumpulkan jawaban: ' + error.message);
    }
}

// ==================== HITUNG NILAI PGK (BOBOT DINAMIS) ====================
function hitungNilaiPGK(jawabanArr, kunciArr, poinMaks) {
    if (!poinMaks || poinMaks <= 0) return 0;
    if (!jawabanArr || jawabanArr.length === 0) return 0;
    if (!kunciArr || kunciArr.length === 0) return 0;

    const parseArr = (arr) => {
        return arr
            .map(s => String(s).toUpperCase().trim())
            .filter(s => s.length > 0)
            .sort();
    };

    const arrJawaban = Array.isArray(jawabanArr) ? parseArr(jawabanArr) : [];
    const arrKunci = Array.isArray(kunciArr) ? parseArr(kunciArr) : [];

    if (arrKunci.length === 0) return 0;
    if (arrJawaban.length === 0) return 0;

    let B = 0;
    let S = 0;

    for (const j of arrJawaban) {
        if (arrKunci.includes(j)) {
            B++;
        } else {
            S++;
        }
    }

    const K = arrKunci.length;

    // Persis sama (full benar) → poin penuh
    if (B === K && S === 0) {
        return poinMaks;
    }

    // Ada jawaban salah (campuran benar & salah) → kredit minimal 1
    // (tetap 1, tidak diskalakan — sesuai kesepakatan)
    if (S >= 1 && B >= 1) {
        return 1;
    }

    // Kurang (tidak salah, tapi tidak lengkap) → setengah poin
    if (B >= 1 && S === 0 && B < K) {
        return poinMaks / 2;
    }

    // Benar 0
    return 0;
}

// ==================== HITUNG NILAI BS (BOBOT DINAMIS) ====================
function hitungNilaiBS(jawabanObj, pernyataanList, poinMaks) {
    if (!poinMaks || poinMaks <= 0) return 0;
    if (!jawabanObj || !pernyataanList || pernyataanList.length === 0) return 0;

    let benar = 0;
    const total = pernyataanList.length;

    pernyataanList.forEach((item, idx) => {
        const jawabanItem = (jawabanObj[idx] || '').toUpperCase();
        const kunciItem = (item.kunci || item.jawaban || '').toUpperCase();
        if (jawabanItem !== '' && jawabanItem === kunciItem) {
            benar++;
        }
    });

    return (benar / total) * poinMaks;
}

// ==================== SHOW RESULTS ====================
function showResults(nilaiPG, nilaiPGK, nilaiBS, totalPG, totalPGK, totalBS, nilaiAkhir) {
    const examPage = document.getElementById('examPage');
    const resultPage = document.getElementById('resultPage');

    if (examPage) examPage.style.display = 'none';
    if (resultPage) resultPage.style.display = 'block';

    const el = (id) => document.getElementById(id);

    // Tampilkan rincian per tipe soal (format: perolehan / maksimal)
    if (el('resultPG')) el('resultPG').textContent = nilaiPG + ' / ' + totalPG;
    if (el('resultPGK')) el('resultPGK').textContent = nilaiPGK + ' / ' + totalPGK;
    if (el('resultBS')) el('resultBS').textContent = nilaiBS + ' / ' + totalBS;

    // ---------------------------------------------------------
    // UBAH DI SINI: Tampilkan Nilai Akhir (0-100) di kotak ke-4
    // ---------------------------------------------------------
    if (el('resultTotal')) {
        // Menampilkan angka nilai akhir (misal: 100)
        el('resultTotal').textContent = nilaiAkhir; 
    }
    
    // (Opsional) Jika Anda juga punya elemen dengan id="resultNilaiAkhir" di HTML
    if (el('resultNilaiAkhir')) {
        el('resultNilaiAkhir').textContent = nilaiAkhir;
    }
}

// ==================== BACK TO MENU ====================
function backToMenu() {
    const resultPage = document.getElementById('resultPage');
    const mainMenu = document.getElementById('mainMenu');

    if (resultPage) resultPage.style.display = 'none';
    if (mainMenu) mainMenu.style.display = 'block';

    currentExam = null;
    currentQuestions = [];
    currentAnswers = {};
    currentQuestionIndex = 0;
    if (timerInterval) clearInterval(timerInterval);

    loadSubjects();
}

// ==================== LOGOUT ====================
function logout() {
    if (confirm('Apakah Anda yakin ingin logout?')) {
        sessionStorage.removeItem('currentUser');
        window.location.href = 'index.html';
    }
}
