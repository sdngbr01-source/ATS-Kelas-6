// ============================================================
// management-soal.js - REBUILD 2025 (MULTI-KELAS + REMEDIAL)
// ============================================================

let soalCache = null;
let lastSoalFetch = 0;
const SOAL_CACHE_DURATION = 30000;

function escapeHtml(text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// ==================== CHECKBOX KELAS (UPLOAD REGULER) ====================
async function renderUploadKelasCheckbox() {
    const container = document.getElementById('uploadKelasCheckboxList');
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
        } catch (err) { console.error('Gagal load kelas:', err); }
    }

    if (listKelas.length === 0) {
        container.innerHTML = '<em>Tidak ada kelas aktif</em>';
        return;
    }

    container.innerHTML = listKelas.map(k => `
        <label style="display:flex;align-items:center;gap:8px;padding:6px 4px;cursor:pointer;border-bottom:1px solid #f1f5f9;">
            <input type="checkbox" class="upload-kelas-checkbox" value="${escapeHtml(k.namaKelas)}"
                   style="width:18px;height:18px;cursor:pointer;">
            <span>${escapeHtml(k.namaKelas)} — Kelas ${k.tingkatan} SD</span>
        </label>
    `).join('');
}

// ==================== LOAD SOAL (REGULER / REMEDIAL / PENGAYAAN) ====================
async function loadSoal(forceRefresh = false) {
    const jenis = document.getElementById('filterJenisSoal')?.value || 'reguler';
    const kelas = document.getElementById('filterKelasSoal')?.value;
    const mapel = document.getElementById('filterMapelSoal')?.value;
    const tbody = document.getElementById('soalTableBody');
    if (!tbody) return;

    const now = Date.now();
    const cacheKey = `${jenis}_${kelas || 'all'}_${mapel || 'all'}`;

    if (!forceRefresh && soalCache && soalCache.key === cacheKey &&
        (now - lastSoalFetch) < SOAL_CACHE_DURATION) {
        renderSoalTable(soalCache.data, tbody, jenis);
        return;
    }

    tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;">Loading...</td></tr>';

    try {
        const ref = jenis === 'reguler' ? questionsRef : remedialQuestionsRef;
        if (typeof ref === 'undefined') {
            tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;color:red;">Error: collection ${jenis} tidak terdefinisi</td></tr>`;
            return;
        }

        let query = ref;
        if (kelas) query = query.where('kelas', '==', kelas);
        if (mapel) query = query.where('mataPelajaran', '==', mapel);
        if (jenis !== 'reguler') query = query.where('jalur', '==', jenis);

        const snapshot = await query.get();
        const soals = [];
        snapshot.forEach(doc => soals.push({ id: doc.id, ...doc.data() }));
        soals.sort((a, b) => (a.nomor || 0) - (b.nomor || 0));

        soalCache = { key: cacheKey, data: soals };
        lastSoalFetch = now;

        renderSoalTable(soals, tbody, jenis);
    } catch (error) {
        console.error('Error loading soal:', error);
        tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;color:red;">Error: ${error.message}</td></tr>`;
    }
}

function renderSoalTable(soals, tbody, jenis = 'reguler') {
    if (!soals || soals.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;">Tidak ada data soal ${jenis}</td></tr>`;
        return;
    }

    tbody.innerHTML = '';
    let no = 1;

    soals.forEach(soal => {
        const row = tbody.insertRow();
        row.insertCell(0).textContent = no++;
        row.insertCell(1).textContent = soal.kelas || '-';
        row.insertCell(2).textContent = soal.mataPelajaran || '-';
        row.insertCell(3).innerHTML = getTipeBadge(soal.tipe);

        let soalText = soal.soal || '-';
        if (soalText.length > 50) soalText = soalText.substring(0, 50) + '...';
        row.insertCell(4).innerHTML = `<div style="max-width:300px;white-space:normal;">${escapeHtml(soalText)}</div>`;

        let gambarHtml = '-';
        if (soal.gambar && soal.gambar !== '') {
            gambarHtml = `<a href="${soal.gambar}" target="_blank" style="color:#007bff;">🔍 Lihat</a>`;
        }
        row.insertCell(5).innerHTML = gambarHtml;

        row.insertCell(6).innerHTML = `
            <button onclick="deleteSoal('${soal.id}', '${jenis}')"
                    style="background:#dc3545;color:white;border:none;padding:4px 8px;border-radius:4px;cursor:pointer;">
                🗑 Hapus
            </button>`;
    });
}

function getTipeBadge(tipe) {
    const badges = {
        pg: '<span style="background:#007bff;color:white;padding:2px 8px;border-radius:12px;font-size:11px;">📝 Pilihan Ganda</span>',
        pgk: '<span style="background:#6f42c1;color:white;padding:2px 8px;border-radius:12px;font-size:11px;">☑️ PG Kompleks</span>',
        bs: '<span style="background:#20c997;color:white;padding:2px 8px;border-radius:12px;font-size:11px;">✓✗ Benar/Salah</span>'
    };
    return badges[tipe] || tipe || '-';
}

async function deleteSoal(soalId, jenis = 'reguler') {
    if (!confirm('Apakah Anda yakin ingin menghapus soal ini?')) return;
    try {
        const ref = jenis === 'reguler' ? questionsRef : remedialQuestionsRef;
        await ref.doc(soalId).delete();
        showToast('✅ Soal berhasil dihapus', 'success');
        loadSoal(true);
    } catch (error) {
        console.error('Error deleting soal:', error);
        showToast('❌ Gagal menghapus soal', 'error');
    }
}

async function deleteSoalByFilter() {
    const jenis = document.getElementById('filterJenisSoal')?.value || 'reguler';
    const kelas = document.getElementById('filterKelasSoal')?.value;
    const mapel = document.getElementById('filterMapelSoal')?.value;

    if (!kelas && !mapel) {
        showToast('⚠️ Pilih minimal Kelas atau Mata Pelajaran terlebih dahulu!', 'error');
        return;
    }

    const labelKelas = kelas || 'SEMUA KELAS';
    const labelMapel = mapel || 'SEMUA MAPEL';
    const labelJenis = jenis === 'reguler' ? 'REGULER' : jenis.toUpperCase();

    if (!confirm(`⚠️ PERINGATAN!\n\nHapus SELURUH soal ${labelJenis}:\n• Kelas: ${labelKelas}\n• Mapel: ${labelMapel}\n\nLanjutkan?`)) return;
    if (!confirm(`🔴 KONFIRMASI TERAKHIR\n\nTindakan ini TIDAK BISA DIBATALKAN.\nHapus semua soal ${labelJenis} ${labelMapel} untuk ${labelKelas}?`)) return;

    try {
        const ref = jenis === 'reguler' ? questionsRef : remedialQuestionsRef;
        let query = ref;
        if (kelas) query = query.where('kelas', '==', kelas);
        if (mapel) query = query.where('mataPelajaran', '==', mapel);
        if (jenis !== 'reguler') query = query.where('jalur', '==', jenis);

        showToast('⏳ Memproses penghapusan...', 'info');
        const snapshot = await query.get();

        if (snapshot.empty) {
            showToast('ℹ️ Tidak ada soal cocok filter', 'info');
            return;
        }

        const docs = [];
        snapshot.forEach(doc => docs.push(doc.ref));

        let deleted = 0;
        const BATCH_SIZE = 450;
        for (let i = 0; i < docs.length; i += BATCH_SIZE) {
            const batch = db.batch();
            const chunk = docs.slice(i, i + BATCH_SIZE);
            chunk.forEach(ref => batch.delete(ref));
            await batch.commit();
            deleted += chunk.length;
        }

        soalCache = null;
        lastSoalFetch = 0;

        showToast(`✅ Berhasil menghapus ${deleted} soal ${labelJenis}`, 'success');
        loadSoal(true);
    } catch (error) {
        console.error('Error deleting soal by filter:', error);
        showToast('❌ Gagal menghapus: ' + error.message, 'error');
    }
}

window.deleteSoalByFilter = deleteSoalByFilter;

// ==================== TEMPLATE DOWNLOAD ====================
function buildTemplateWorkbook() {
    const templateData = [
        { Tipe: 'pg', Soal: 'Ibu kota Indonesia adalah...', Pilihan_A: 'Jakarta', Pilihan_B: 'Bandung', Pilihan_C: 'Surabaya', Pilihan_D: 'Medan', Pilihan_E: '', Kunci: 'A', Gambar: '' },
        { Tipe: 'pgk', Soal: 'Pilih bilangan prima (jawaban > 1)', Pilihan_A: '2', Pilihan_B: '3', Pilihan_C: '4', Pilihan_D: '5', Pilihan_E: '6', Kunci: 'A,B,D', Gambar: '' }
    ];
    const templateBS = [
        { Tipe: 'bs', Soal: 'Tentukan Benar/Salah', Pernyataan_1: 'Matahari terbit dari timur', Kunci_1: 'B', Pernyataan_2: 'Bumi datar', Kunci_2: 'S', Pernyataan_3: '', Kunci_3: '', Pernyataan_4: '', Kunci_4: '', Pernyataan_5: '', Kunci_5: '', Gambar: '' }
    ];
    const wb = XLSX.utils.book_new();
    const ws1 = XLSX.utils.json_to_sheet(templateData);
    ws1['!cols'] = [{wch:8},{wch:50},{wch:20},{wch:20},{wch:20},{wch:20},{wch:20},{wch:15},{wch:30}];
    XLSX.utils.book_append_sheet(wb, ws1, 'PG & PGK');
    const ws2 = XLSX.utils.json_to_sheet(templateBS);
    ws2['!cols'] = [{wch:8},{wch:50},{wch:30},{wch:8},{wch:30},{wch:8},{wch:30},{wch:8},{wch:30},{wch:8},{wch:30},{wch:8},{wch:30}];
    XLSX.utils.book_append_sheet(wb, ws2, 'Benar-Salah');
    return wb;
}

function downloadTemplateSoal() {
    const wb = buildTemplateWorkbook();
    XLSX.writeFile(wb, 'template_soal.xlsx');
    showToast('📥 Template soal berhasil diunduh', 'success');
}

function downloadTemplateRemedial() {
    const wb = buildTemplateWorkbook();
    XLSX.writeFile(wb, 'template_soal_remedial_pengayaan.xlsx');
    showToast('📥 Template remedial berhasil diunduh', 'success');
}

// ==================== HANDLE UPLOAD REGULER ====================
async function handleSoalUpload(inputElement) {
    const file = inputElement?.files?.[0];
    if (!file) { showToast('Pilih file dulu!', 'error'); return; }

    const checkedBoxes = document.querySelectorAll('.upload-kelas-checkbox:checked');
    const selectedKelas = Array.from(checkedBoxes).map(cb => cb.value);
    const mapel = document.getElementById('uploadMapel')?.value;

    if (selectedKelas.length === 0) { showToast('Pilih minimal satu kelas!', 'error'); inputElement.value = ''; return; }
    if (!mapel) { showToast('Pilih mata pelajaran!', 'error'); inputElement.value = ''; return; }

    showToast('📤 Memproses file...', 'info');

    const reader = new FileReader();
    reader.onload = async function (e) {
        try {
            const parsedSoals = parseExcelSoal(e.target.result);
            if (parsedSoals.length === 0) {
                showToast('❌ Tidak ada soal valid', 'error');
                inputElement.value = '';
                return;
            }

            const batch = db.batch();
            let totalSaved = 0;

            for (const kelas of selectedKelas) {
                const existingQuery = await questionsRef
                    .where('kelas', '==', kelas)
                    .where('mataPelajaran', '==', mapel)
                    .get();

                let lastNomor = 0;
                existingQuery.forEach(doc => {
                    const d = doc.data();
                    if (d.nomor && d.nomor > lastNomor) lastNomor = d.nomor;
                });

                for (const soal of parsedSoals) {
                    lastNomor++;
                    const newRef = questionsRef.doc();
                    batch.set(newRef, {
                        ...soal, kelas, mataPelajaran: mapel,
                        examId: `${mapel}_${kelas}`.replace(/\s+/g, '_'),
                        nomor: lastNomor,
                        createdAt: firebase.firestore.FieldValue.serverTimestamp()
                    });
                    totalSaved++;
                }
            }

            await batch.commit();
            showToast(`✅ ${totalSaved} soal tersimpan (${parsedSoals.length} × ${selectedKelas.length} kelas)`, 'success');

            document.querySelectorAll('.upload-kelas-checkbox').forEach(cb => cb.checked = false);
            inputElement.value = '';
            closeUploadSoalModal();
            loadSoal(true);
        } catch (error) {
            console.error('Error processing file:', error);
            showToast('❌ ' + error.message, 'error');
            inputElement.value = '';
        }
    };
    reader.onerror = () => { showToast('Gagal membaca file', 'error'); inputElement.value = ''; };
    reader.readAsArrayBuffer(file);
}

// ==================== HANDLE UPLOAD REMEDIAL ====================
async function handleRemedialSoalUpload(inputElement) {
    const file = inputElement?.files?.[0];
    if (!file) { showToast('Pilih file dulu!', 'error'); return; }

    const jalur = document.getElementById('uploadJalur')?.value;
    const mapel = document.getElementById('uploadMapelRemedial')?.value;
    const checkedBoxes = document.querySelectorAll('.upload-remedial-kelas-checkbox:checked');
    const selectedKelas = Array.from(checkedBoxes).map(cb => cb.value);

    if (!jalur) { showToast('Pilih jalur!', 'error'); inputElement.value = ''; return; }
    if (!mapel) { showToast('Pilih mapel!', 'error'); inputElement.value = ''; return; }
    if (selectedKelas.length === 0) { showToast('Pilih minimal satu kelas!', 'error'); inputElement.value = ''; return; }

    showToast('📤 Memproses file...', 'info');

    const reader = new FileReader();
    reader.onload = async function (e) {
        try {
            const parsedSoals = parseExcelSoal(e.target.result);
            if (parsedSoals.length === 0) {
                showToast('❌ Tidak ada soal valid', 'error');
                inputElement.value = '';
                return;
            }

            let totalSaved = 0;
            for (const kelas of selectedKelas) {
                const existingQuery = await remedialQuestionsRef
                    .where('kelas', '==', kelas)
                    .where('mataPelajaran', '==', mapel)
                    .where('jalur', '==', jalur)
                    .get();

                let lastNomor = 0;
                existingQuery.forEach(doc => {
                    const d = doc.data();
                    if (d.nomor && d.nomor > lastNomor) lastNomor = d.nomor;
                });

                const batch = db.batch();
                for (const soal of parsedSoals) {
                    lastNomor++;
                    const newRef = remedialQuestionsRef.doc();
                    batch.set(newRef, {
                        ...soal, kelas, mataPelajaran: mapel, jalur, nomor: lastNomor,
                        createdAt: firebase.firestore.FieldValue.serverTimestamp()
                    });
                    totalSaved++;
                }
                await batch.commit();
            }

            showToast(`✅ ${totalSaved} soal ${jalur} tersimpan`, 'success');
            inputElement.value = '';
            document.querySelectorAll('.upload-remedial-kelas-checkbox').forEach(cb => cb.checked = false);
            closeUploadRemedialModal();
            loadSoal(true);
        } catch (error) {
            console.error('Error upload remedial:', error);
            showToast('❌ ' + error.message, 'error');
            inputElement.value = '';
        }
    };
    reader.onerror = () => { showToast('Gagal membaca file', 'error'); inputElement.value = ''; };
    reader.readAsArrayBuffer(file);
}

// ==================== PARSER EXCEL ====================
function parseExcelSoal(arrayBuffer) {
    const data = new Uint8Array(arrayBuffer);
    const workbook = XLSX.read(data, { type: 'array' });
    const parsedSoals = [];

    for (const sheetName of workbook.SheetNames) {
        const sheet = workbook.Sheets[sheetName];
        const jsonData = XLSX.utils.sheet_to_json(sheet);

        for (const row of jsonData) {
            if (!row.Tipe || !row.Soal) continue;
            const tipe = String(row.Tipe).toLowerCase().trim();
            let soalData = null;

            if (tipe === 'pg') {
                soalData = {
                    tipe, soal: row.Soal, gambar: row.Gambar || '',
                    pilihan: [row.Pilihan_A || '', row.Pilihan_B || '', row.Pilihan_C || '', row.Pilihan_D || ''],
                    kunci: (row.Kunci || '').toUpperCase().trim(),
                    gambarPilihan: {}
                };
                ['A','B','C','D'].forEach(ab => {
                    if (row[`Gambar_${ab}`]) soalData.gambarPilihan[ab] = row[`Gambar_${ab}`];
                });
            } else if (tipe === 'pgk') {
                soalData = {
                    tipe, soal: row.Soal, gambar: row.Gambar || '',
                    pilihan: [row.Pilihan_A || '', row.Pilihan_B || '', row.Pilihan_C || '', row.Pilihan_D || '', row.Pilihan_E || ''],
                    kunci: String(row.Kunci || '').split(',').map(k => k.toUpperCase().trim()).filter(k => k !== ''),
                    gambarPilihan: {}
                };
                ['A','B','C','D','E'].forEach(ab => {
                    if (row[`Gambar_${ab}`]) soalData.gambarPilihan[ab] = row[`Gambar_${ab}`];
                });
            } else if (tipe === 'bs') {
                const pernyataanBS = [];
                let i = 1;
                while (row[`Pernyataan_${i}`] && i <= 10) {
                    pernyataanBS.push({
                        text: row[`Pernyataan_${i}`],
                        kunci: (row[`Kunci_${i}`] || '').toUpperCase().trim()
                    });
                    i++;
                }
                if (pernyataanBS.length === 0) continue;
                soalData = { tipe, soal: row.Soal, gambar: row.Gambar || '', pilihan: [], kunci: '', pernyataanBS };
            }

            if (soalData) parsedSoals.push(soalData);
        }
    }

    return parsedSoals;
}

// ==================== CHECKBOX REMEDIAL ====================
async function renderRemedialKelasCheckbox() {
    const container = document.getElementById('uploadRemedialKelasCheckboxList');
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
        } catch (err) { console.error(err); }
    }

    if (listKelas.length === 0) { container.innerHTML = '<em>Tidak ada kelas aktif</em>'; return; }

    container.innerHTML = listKelas.map(k => `
        <label style="display:flex;align-items:center;gap:8px;padding:6px 4px;cursor:pointer;border-bottom:1px solid #f1f5f9;">
            <input type="checkbox" class="upload-remedial-kelas-checkbox"
                   value="${escapeHtml(k.namaKelas)}"
                   style="width:18px;height:18px;cursor:pointer;">
            <span>${escapeHtml(k.namaKelas)} — Kelas ${k.tingkatan} SD</span>
        </label>
    `).join('');
}

// ==================== MODAL ====================
function showUploadSoalModal() {
    const modal = document.getElementById('uploadSoalModal');
    if (modal) modal.style.display = 'block';
    renderUploadKelasCheckbox();
}

function closeUploadSoalModal() {
    const modal = document.getElementById('uploadSoalModal');
    if (modal) modal.style.display = 'none';
}

function showUploadRemedialModal() {
    const modal = document.getElementById('uploadRemedialModal');
    if (modal) modal.style.display = 'block';
    renderRemedialKelasCheckbox();
}

function closeUploadRemedialModal() {
    const modal = document.getElementById('uploadRemedialModal');
    if (modal) modal.style.display = 'none';
}

// ==================== EVENT LISTENER ====================
document.addEventListener('DOMContentLoaded', function () {
    const filterJenis = document.getElementById('filterJenisSoal');
    const filterKelas = document.getElementById('filterKelasSoal');
    const filterMapel = document.getElementById('filterMapelSoal');

    if (filterJenis) filterJenis.addEventListener('change', () => loadSoal(true));
    if (filterKelas) filterKelas.addEventListener('change', () => loadSoal(true));
    if (filterMapel) filterMapel.addEventListener('change', () => loadSoal(true));
});

// ==================== EXPOSE ====================
window.renderUploadKelasCheckbox = renderUploadKelasCheckbox;
window.renderRemedialKelasCheckbox = renderRemedialKelasCheckbox;
window.showUploadSoalModal = showUploadSoalModal;
window.closeUploadSoalModal = closeUploadSoalModal;
window.showUploadRemedialModal = showUploadRemedialModal;
window.closeUploadRemedialModal = closeUploadRemedialModal;
window.downloadTemplateSoal = downloadTemplateSoal;
window.downloadTemplateRemedial = downloadTemplateRemedial;
window.handleSoalUpload = handleSoalUpload;
window.handleRemedialSoalUpload = handleRemedialSoalUpload;