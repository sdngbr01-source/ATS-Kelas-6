// ============================================================
// setting-soal.js - REBUILD 2025 (ANTI DUPLIKAT & TERTIMPA)
// ============================================================

let examCache = null;
let lastExamFetch = 0;
const EXAM_CACHE_DURATION = 30000;

// ==================== TOAST ====================
function showToast(message, type = 'success') {
    const container = document.getElementById('toastContainer');
    if (!container) {
        if (type === 'error') alert(message);
        return;
    }
    const toast = document.createElement('div');
    toast.style.cssText = `
        background: white; padding: 12px 20px; border-radius: 8px;
        margin-bottom: 10px; box-shadow: 0 4px 12px rgba(0,0,0,0.15);
        display: flex; align-items: center; gap: 12px; min-width: 300px;
        border-left: 4px solid ${type === 'success' ? '#28a745' : '#dc3545'};
    `;
    toast.innerHTML = `<span>${type === 'success' ? '✅' : '❌'}</span><span>${message}</span>`;
    container.appendChild(toast);
    setTimeout(() => toast.remove(), 3000);
}

// ==================== CHECKBOX KELAS (SETTING REGULER) ====================
async function renderSettingKelasCheckbox() {
    const container = document.getElementById('settingKelasCheckboxList');
    if (!container) return;

    let listKelas = [];
    if (typeof window.kelasCache !== 'undefined' && Array.isArray(window.kelasCache) && window.kelasCache.length > 0) {
        listKelas = window.kelasCache;
    } else {
        try {
            const snap = await kelasRef.where('status', '==', 'aktif')
                .orderBy('tingkatan', 'asc').orderBy('namaKelas', 'asc').get();
            snap.forEach(doc => listKelas.push(doc.data()));
            window.kelasCache = listKelas;
        } catch (err) {
            console.error('Gagal load kelas untuk checkbox setting:', err);
        }
    }

    if (listKelas.length === 0) {
        container.innerHTML = '<em>Tidak ada kelas aktif</em>';
        return;
    }

    container.innerHTML = listKelas.map(k => `
        <label style="display:flex;align-items:center;gap:8px;padding:6px 4px;cursor:pointer;border-bottom:1px solid #f1f5f9;">
            <input type="checkbox" class="setting-kelas-checkbox" value="${escapeHtml(k.namaKelas)}"
                   style="width:18px;height:18px;cursor:pointer;">
            <span>${escapeHtml(k.namaKelas)} — Kelas ${k.tingkatan} SD</span>
        </label>
    `).join('');
}

// ==================== LOAD EXAM LIST (REGULER) ====================
async function loadExamList(forceRefresh = false) {
    const tbody = document.getElementById('examListBody');
    if (!tbody) return;

    if (typeof examsRef === 'undefined') {
        tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;color:red;">Error: examsRef tidak terdefinisi</td></tr>';
        return;
    }

    const now = Date.now();
    if (!forceRefresh && examCache && (now - lastExamFetch) < EXAM_CACHE_DURATION) {
        renderExamTable(examCache, tbody);
        return;
    }

    tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;">Loading...</td></tr>';

    try {
        const snapshot = await examsRef.where('aktif', '==', true).get();
        const exams = [];
        snapshot.forEach(doc => exams.push({ id: doc.id, ...doc.data() }));
        exams.sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));

        examCache = exams;
        lastExamFetch = now;
        renderExamTable(exams, tbody);
    } catch (error) {
        console.error('Error loading exam list:', error);
        tbody.innerHTML = `<tr><td colspan="8" style="text-align:center;color:red;">Error: ${error.message}</td></tr>`;
    }
}

function renderExamTable(exams, tbody) {
    if (!exams || exams.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;">Tidak ada ujian aktif</td></tr>';
        return;
    }

    tbody.innerHTML = '';
    let no = 1;

    exams.forEach(exam => {
        const jml = exam.jumlahSoal || {};
        const totalSoal = (jml.pg || 0) + (jml.pgk || 0) + (jml.bs || 0);
        const totalNilai = exam.totalNilaiMaksimal?.keseluruhan || 0;

        const row = tbody.insertRow();
        row.insertCell(0).textContent = no++;
        row.insertCell(1).textContent = exam.kelas || '-';
        row.insertCell(2).textContent = exam.mataPelajaran || '-';
        row.insertCell(3).textContent = `${totalSoal} soal (PG:${jml.pg||0}, PGK:${jml.pgk||0}, BS:${jml.bs||0})`;
        row.insertCell(4).textContent = totalNilai;
        row.insertCell(5).textContent = `${exam.durasi || 60} menit`;
        row.insertCell(6).innerHTML = '<span style="background:#28a745;color:white;padding:2px 8px;border-radius:12px;">✅ Aktif</span>';
        row.insertCell(7).innerHTML = `
            <button onclick="deactivateExam('${exam.id}')"
                    style="background:#dc3545;color:white;border:none;padding:4px 8px;border-radius:4px;cursor:pointer;">
                🔴 Nonaktifkan
            </button>`;
    });
}

async function deactivateExam(examId) {
    if (!confirm('Nonaktifkan ujian ini?')) return;
    try {
        await examsRef.doc(examId).update({
            aktif: false,
            deactivatedAt: firebase.firestore.FieldValue.serverTimestamp()
        });
        showToast('✅ Ujian dinonaktifkan', 'success');
        loadExamList(true);
    } catch (error) {
        console.error('Error deactivating exam:', error);
        showToast('❌ Gagal menonaktifkan ujian', 'error');
    }
}

// ==================== FORM SUBMIT SETTING REGULER ====================
const examSettingForm = document.getElementById('examSettingForm');
if (examSettingForm) {
    examSettingForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (typeof examsRef === 'undefined') {
            showToast('Error: examsRef tidak terdefinisi', 'error');
            return;
        }

        const checkedBoxes = document.querySelectorAll('.setting-kelas-checkbox:checked');
        const selectedKelas = Array.from(checkedBoxes).map(cb => cb.value);
        const mapel = document.getElementById('settingMapel').value;

        const jmlPG = parseInt(document.getElementById('jmlPG').value) || 0;
        const jmlPGK = parseInt(document.getElementById('jmlPGK').value) || 0;
        const jmlBS = parseInt(document.getElementById('jmlBS').value) || 0;
        const nilaiPG = parseInt(document.getElementById('nilaiPG').value) || 5;
        const nilaiPGK = parseInt(document.getElementById('nilaiPGK').value) || 5;
        const nilaiBS = parseInt(document.getElementById('nilaiBS').value) || 5;
        const durasi = parseInt(document.getElementById('durasi').value) || 60;

        if (selectedKelas.length === 0 || !mapel) {
            showToast('Pilih minimal satu kelas dan mata pelajaran!', 'error');
            return;
        }
        if (jmlPG === 0 && jmlPGK === 0 && jmlBS === 0) {
            showToast('Minimal harus ada 1 soal!', 'error');
            return;
        }

        try {
            const totalNilaiPG = jmlPG * nilaiPG;
            const totalNilaiPGK = jmlPGK * nilaiPGK;
            const totalNilaiBS = jmlBS * nilaiBS;

            const baseData = {
                mataPelajaran: mapel,
                jumlahSoal: { pg: jmlPG, pgk: jmlPGK, bs: jmlBS },
                nilaiPerSoal: { pg: nilaiPG, pgk: nilaiPGK, bs: nilaiBS },
                totalNilaiMaksimal: {
                    pg: totalNilaiPG, pgk: totalNilaiPGK, bs: totalNilaiBS,
                    keseluruhan: totalNilaiPG + totalNilaiPGK + totalNilaiBS
                },
                durasi, aktif: true,
                updatedAt: firebase.firestore.FieldValue.serverTimestamp()
            };

            for (const kelas of selectedKelas) {
                const examQuery = await examsRef
                    .where('kelas', '==', kelas)
                    .where('mataPelajaran', '==', mapel)
                    .get();

                if (!examQuery.empty) {
                    await examsRef.doc(examQuery.docs[0].id).update({ ...baseData, kelas });
                } else {
                    await examsRef.add({
                        ...baseData, kelas,
                        createdAt: firebase.firestore.FieldValue.serverTimestamp()
                    });
                }
            }

            showToast(`Setting ujian disimpan untuk ${selectedKelas.length} kelas`, 'success');
            examSettingForm.reset();
            document.querySelectorAll('.setting-kelas-checkbox').forEach(cb => cb.checked = false);
            loadExamList(true);
        } catch (error) {
            console.error('Error saving exam setting:', error);
            showToast('❌ Gagal menyimpan: ' + error.message, 'error');
        }
    });
}

// ==================== CHECKBOX KELAS (SETTING REMEDIAL) ====================
async function renderRemedialSettingKelasCheckbox() {
    const container = document.getElementById('remedialSettingKelasCheckboxList');
    if (!container) return;

    if (typeof kelasRef === 'undefined') {
        container.innerHTML = '<em style="color:#dc2626;">Error: kelasRef tidak didefinisikan</em>';
        return;
    }

    let listKelas = [];
    if (typeof window.kelasCache !== 'undefined' && Array.isArray(window.kelasCache) && window.kelasCache.length > 0) {
        listKelas = window.kelasCache;
    } else {
        try {
            const snap = await kelasRef.where('status', '==', 'aktif')
                .orderBy('tingkatan', 'asc').orderBy('namaKelas', 'asc').get();
            snap.forEach(doc => listKelas.push(doc.data()));
            window.kelasCache = listKelas;
        } catch (err) {
            console.error(err);
            container.innerHTML = '<em style="color:#dc2626;">Gagal memuat kelas</em>';
            return;
        }
    }

    if (listKelas.length === 0) { 
        container.innerHTML = '<em>Tidak ada kelas aktif</em>'; 
        return; 
    }

    container.innerHTML = listKelas.map(k => `
        <label style="display:flex;align-items:center;gap:8px;padding:6px 4px;cursor:pointer;border-bottom:1px solid #f1f5f9;">
            <input type="checkbox" class="remedial-setting-kelas-checkbox"
                   value="${escapeHtml(k.namaKelas)}"
                   style="width:18px;height:18px;cursor:pointer;">
            <span>${escapeHtml(k.namaKelas)} — Kelas ${k.tingkatan} SD</span>
        </label>
    `).join('');
}

// ==================== LOAD LIST (REMEDIAL) ====================
async function loadRemedialExamList() {
    const tbody = document.getElementById('remedialExamListBody');
    if (!tbody) return;

    if (typeof remedialExamsRef === 'undefined') {
        tbody.innerHTML = `<tr><td colspan="8" style="text-align:center;color:#dc2626;">Error: remedialExamsRef belum didefinisikan. Cek firebase-config.js</td></tr>`;
        return;
    }

    tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;">Loading...</td></tr>';

    try {
        const snap = await remedialExamsRef.where('aktif', '==', true).get();
        const list = [];
        snap.forEach(doc => list.push({ id: doc.id, ...doc.data() }));

        if (list.length === 0) {
            tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;">Belum ada setting remedial</td></tr>';
            return;
        }

        list.sort((a, b) =>
            (a.mataPelajaran || '').localeCompare(b.mataPelajaran || '', 'id') ||
            (a.kelas || '').localeCompare(b.kelas || '', 'id') ||
            (a.jalur || '').localeCompare(b.jalur || '', 'id')
        );

        tbody.innerHTML = list.map((exam, i) => {
            const jml = exam.jumlahSoal || {};
            const totalSoal = (jml.pg || 0) + (jml.pgk || 0) + (jml.bs || 0);
            const badge = exam.jalur === 'remedial'
                ? '<span style="background:#dc2626;color:white;padding:2px 8px;border-radius:12px;font-size:11px;">🔴 Remedial</span>'
                : '<span style="background:#059669;color:white;padding:2px 8px;border-radius:12px;font-size:11px;">🟢 Pengayaan</span>';

            return `<tr>
                <td>${i + 1}</td>
                <td>${badge}</td>
                <td>${exam.kelas || '-'}</td>
                <td>${exam.mataPelajaran || '-'}</td>
                <td>${totalSoal} soal (PG:${jml.pg||0}, PGK:${jml.pgk||0}, BS:${jml.bs||0})</td>
                <td>${exam.durasi || 30} menit</td>
                <td><span class="status-badge status-selesai">✅ Aktif</span></td>
                <td>
                    <button onclick="deactivateRemedialExam('${exam.id}')"
                            style="background:#dc3545;color:white;border:none;padding:4px 8px;border-radius:4px;cursor:pointer;font-size:12px;">
                        🔴 Nonaktifkan
                    </button>
                </td>
            </tr>`;
        }).join('');
    } catch (error) {
        console.error(error);
        tbody.innerHTML = `<tr><td colspan="8" style="color:red;">Error: ${error.message}</td></tr>`;
    }
}

async function deactivateRemedialExam(examId) {
    if (typeof remedialExamsRef === 'undefined') {
        showToast('Error: remedialExamsRef belum didefinisikan', 'error');
        return;
    }
    if (!confirm('Nonaktifkan ujian remedial/pengayaan ini?')) return;
    try {
        await remedialExamsRef.doc(examId).update({
            aktif: false,
            deactivatedAt: firebase.firestore.FieldValue.serverTimestamp()
        });
        showToast('✅ Dinonaktifkan', 'success');
        loadRemedialExamList();
    } catch (error) {
        showToast('❌ Gagal: ' + error.message, 'error');
    }
}

// ==================== SIMPAN SETTING REMEDIAL (ANTI DUPLIKAT & TERTIMPA) ====================
async function simpanSettingRemedial() {
    if (typeof remedialExamsRef === 'undefined') {
        showToast('Error: remedialExamsRef tidak terdefinisi', 'error');
        return;
    }

    const jalur = document.getElementById('remedialJalur').value;
    const mapel = document.getElementById('remedialSettingMapel').value;
    const checkedBoxes = document.querySelectorAll('.remedial-setting-kelas-checkbox:checked');
    const selectedKelas = Array.from(checkedBoxes).map(cb => cb.value);

    const jmlPG  = parseInt(document.getElementById('remedialJmlPG').value)  || 0;
    const jmlPGK = parseInt(document.getElementById('remedialJmlPGK').value) || 0;
    const jmlBS  = parseInt(document.getElementById('remedialJmlBS').value)  || 0;
    const nilaiPG  = parseInt(document.getElementById('remedialNilaiPG').value)  || 1;
    const nilaiPGK = parseInt(document.getElementById('remedialNilaiPGK').value) || 2;
    const nilaiBS  = parseInt(document.getElementById('remedialNilaiBS').value)  || 2;
    const durasi   = parseInt(document.getElementById('remedialDurasi').value)   || 30;

    if (!jalur || !mapel || selectedKelas.length === 0) {
        showToast('Lengkapi jalur, mapel, dan kelas!', 'error');
        return;
    }
    if (jmlPG === 0 && jmlPGK === 0 && jmlBS === 0) {
        showToast('Minimal harus ada 1 soal!', 'error');
        return;
    }

    try {
        const baseData = {
            mataPelajaran: mapel, 
            jalur,
            jumlahSoal: { pg: jmlPG, pgk: jmlPGK, bs: jmlBS },
            nilaiPerSoal: { pg: nilaiPG, pgk: nilaiPGK, bs: nilaiBS },
            totalNilaiMaksimal: {
                pg: jmlPG * nilaiPG, 
                pgk: jmlPGK * nilaiPGK, 
                bs: jmlBS * nilaiBS,
                keseluruhan: (jmlPG * nilaiPG) + (jmlPGK * nilaiPGK) + (jmlBS * nilaiBS)
            },
            durasi, 
            aktif: true,
            updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        };

        let count = 0;
        for (const kelas of selectedKelas) {
            // 1. Cari manual ke database, apakah data dengan kombinasi Kelas + Mapel + Jalur ini sudah ada?
            const existing = await remedialExamsRef
                .where('kelas', '==', kelas)
                .where('mataPelajaran', '==', mapel)
                .where('jalur', '==', jalur)
                .get();

            if (!existing.empty) {
                // Jika ketemu, UPDATE dokumen yang ada (tidak menimpa data jalur lain)
                const docId = existing.docs[0].id;
                await remedialExamsRef.doc(docId).update(baseData);
            } else {
                // Jika TIDAK ketemu, buat dokumen baru
                await remedialExamsRef.add({
                    ...baseData, 
                    kelas,
                    createdAt: firebase.firestore.FieldValue.serverTimestamp()
                });
            }
            count++;
        }

        showToast(`✅ Setting disimpan/diperbarui untuk ${count} kelas`, 'success');
        
        // Reset Form
        document.getElementById('remedialJalur').value = '';
        document.getElementById('remedialSettingMapel').value = '';
        document.querySelectorAll('.remedial-setting-kelas-checkbox').forEach(cb => cb.checked = false);
        
        // Reload tabel
        loadRemedialExamList();
    } catch (error) {
        console.error(error);
        showToast('❌ Gagal: ' + error.message, 'error');
    }
}

async function hapusSemuaExamRemedial() {
    if (!confirm('⚠️ Yakin ingin menghapus SEMUA setting ujian remedial/pengayaan?')) return;
    
    try {
        const snap = await remedialExamsRef.get();
        const batch = db.batch();
        snap.forEach(doc => batch.delete(doc.ref));
        await batch.commit();
        
        showToast('✅ Semua setting berhasil dihapus', 'success');
        loadRemedialExamList();
    } catch (error) {
        showToast('❌ Gagal menghapus: ' + error.message, 'error');
    }
}

// ==================== INIT ====================
document.addEventListener('DOMContentLoaded', () => {
    if (document.getElementById('examListBody')) {
        setTimeout(() => {
            loadExamList();
            renderSettingKelasCheckbox();
        }, 500);
    }

    if (document.getElementById('remedialExamListBody')) {
        setTimeout(() => {
            loadRemedialExamList();
            renderRemedialSettingKelasCheckbox();
        }, 600);
    }
});

// ==================== EXPOSE ====================
window.renderSettingKelasCheckbox = renderSettingKelasCheckbox;
window.loadExamList = loadExamList;
window.deactivateExam = deactivateExam;
window.renderRemedialSettingKelasCheckbox = renderRemedialSettingKelasCheckbox;
window.loadRemedialExamList = loadRemedialExamList;
window.deactivateRemedialExam = deactivateRemedialExam;
window.simpanSettingRemedial = simpanSettingRemedial;
window.hapusSemuaExamRemedial = hapusSemuaExamRemedial;