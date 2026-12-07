// ============================================================
// remedial.js — Manajemen Remedial & Pengayaan (ADMIN)
// REBUILD 2025 (FINAL FIX)
// ============================================================

let remCache = [];
let remLoaded = false;

// ==================== LOAD ====================
async function loadRemedial() {
    const kelas = document.getElementById('remFilterKelas')?.value || '';
    const mapel = document.getElementById('remFilterMapel')?.value || '';
    const jalurFilter = document.getElementById('remFilterJalur')?.value || '';
    const tbody = document.getElementById('remTableBody');
    if (!tbody) return;

    tbody.innerHTML = '<tr><td colspan="10" style="text-align:center;">Loading...</td></tr>';

    try {
        // ===== 1. Baca nilai REGULER dari answers =====
        let q = answersRef;
        if (kelas) q = q.where('kelas', '==', kelas);
        if (mapel) q = q.where('mataPelajaran', '==', mapel);
        const snap = await q.orderBy('waktu', 'desc').get();

        const answerMap = new Map();
        snap.forEach(doc => {
            const d = doc.data();
            const key = `${d.siswaId}_${d.mataPelajaran}`;
            const wBaru = d.waktu?.toDate?.() || new Date(0);
            const wLama = answerMap.get(key)?.waktu?.toDate?.() || new Date(0);
            if (!answerMap.has(key) || wBaru > wLama) {
                answerMap.set(key, { id: doc.id, ...d });
            }
        });

        // ===== 2. Baca remedial_pengayaan (input manual admin) =====
        const remManualMap = {};
        if (typeof remedialRef !== 'undefined') {
            const remSnap = await remedialRef.get();
            remSnap.forEach(d => {
                const r = d.data();
                if (r.answerId) remManualMap[r.answerId] = { id: d.id, ...r };
            });
        }

        // ===== 3. Baca answers_remedial (hasil ujian siswa via app) =====
        const remAnsMap = {};
        if (typeof remedialAnswersRef !== 'undefined') {
            const remAnsSnap = await remedialAnswersRef.get();
            remAnsSnap.forEach(d => {
                const ra = d.data();
                if (!ra.siswaId || !ra.mataPelajaran) return;

                const key = `${ra.siswaId}_${ra.mataPelajaran}`;
                const nilaiMentah = getNilaiMentah(ra);
                if (nilaiMentah === null) return;

                const waktu = ra.waktu?.toMillis?.() || 0;
                const existing = remAnsMap[key];

                // PRIORITAS: nilai tertinggi. Jika sama, ambil yang terbaru.
                if (!existing ||
                    nilaiMentah > existing.nilaiMentah ||
                    (nilaiMentah === existing.nilaiMentah && waktu > existing.waktu)) {
                    remAnsMap[key] = { id: d.id, ...ra, nilaiMentah, waktu };
                }
            });
        }

        // ===== 4. Gabungkan semua data =====
        remCache = Array.from(answerMap.values()).map(a => {
            const nilaiReguler = a.nilaiAkhir ?? 0;
            const remManual = remManualMap[a.id] || null;
            const jalurSiswa = tentukanJalur(nilaiReguler);
            const keySiswa = `${a.siswaId}_${a.mataPelajaran}`;
            const ujianApp = remAnsMap[keySiswa] || null;

            let hasil;
            let sumber = 'belum';
            let nilaiRemPeng = null;

            if (ujianApp) {
                // OTOMATIS dari ujian app
                sumber = 'otomatis';
                nilaiRemPeng = ujianApp.nilaiMentah;

                // Validasi jalur
                if (
                    (jalurSiswa === 'remedial' && ujianApp.jalur === 'remedial') ||
                    (jalurSiswa === 'pengayaan' && ujianApp.jalur === 'pengayaan')
                ) {
                    hasil = ujianApp.jalur === 'remedial'
                        ? hitungNilaiFinal(nilaiReguler, nilaiRemPeng, null)
                        : hitungNilaiFinal(nilaiReguler, null, nilaiRemPeng);
                } else {
                    // Jalur tidak sesuai → abaikan
                    hasil = {
                        nilaiAkhir: nilaiReguler,
                        status: nilaiReguler >= BATAS_TUNTAS ? 'tuntas' : 'remedial',
                        keterangan: `Data ${ujianApp.jalur} diabaikan (jalur siswa: ${jalurSiswa}).`
                    };
                }
            } else if (remManual) {
                // INPUT MANUAL admin
                sumber = 'manual';
                nilaiRemPeng = remManual.nilaiBaru;
                hasil = remManual.tipe === 'remedial'
                    ? hitungNilaiFinal(nilaiReguler, nilaiRemPeng, null)
                    : hitungNilaiFinal(nilaiReguler, null, nilaiRemPeng);
            } else {
                // Belum ada
                hasil = {
                    nilaiAkhir: nilaiReguler,
                    status: nilaiReguler >= BATAS_TUNTAS ? 'tuntas' : 'remedial',
                    keterangan: 'Belum ada remedial/pengayaan'
                };
            }

            return {
                answerId: a.id,
                examId: a.examId,
                siswaId: a.siswaId,
                nama: a.siswaNama || '-',
                kelas: a.kelas || '-',
                mapel: a.mataPelajaran || '-',
                nilaiReguler,
                jalur: jalurSiswa,
                nilaiRemPeng,
                sumber,
                nilaiFinal: hasil.nilaiAkhir,
                status: (ujianApp || remManual) ? 'selesai' : 'menunggu',
                keterangan: hasil.keterangan,
                ujianAppId: ujianApp?.id || null,
                jawaban: ujianApp ? {
                    nilaiPG: ujianApp.nilaiPG || 0,
                    nilaiPGK: ujianApp.nilaiPGK || 0,
                    nilaiBS: ujianApp.nilaiBS || 0,
                    totalPG: ujianApp.totalPG || 0,
                    totalPGK: ujianApp.totalPGK || 0,
                    totalBS: ujianApp.totalBS || 0
                } : null
            };
        });

        if (jalurFilter) remCache = remCache.filter(r => r.jalur === jalurFilter);

        remCache.sort((a, b) =>
            (a.nama || '').localeCompare(b.nama || '', 'id', { numeric: true, sensitivity: 'base' })
        );

        renderRemTable(remCache, tbody);
        updateRemStats();
    } catch (e) {
        console.error('Error loadRemedial:', e);
        tbody.innerHTML = `<tr><td colspan="10" style="color:red;">Error: ${e.message}</td></tr>`;
    }
}

// ==================== RENDER ====================
function renderRemTable(list, tbody) {
    if (list.length === 0) {
        tbody.innerHTML = '<tr><td colspan="10" style="text-align:center;">Tidak ada data</td></tr>';
        return;
    }

    tbody.innerHTML = list.map((r, i) => {
        let badge;
        if (r.status === 'menunggu') {
            badge = '<span class="exam-status status-pending">⏳ Belum</span>';
        } else if (r.nilaiFinal >= BATAS_TUNTAS) {
            badge = '<span class="exam-status status-selesai">✅ Tuntas</span>';
        } else {
            badge = '<span class="exam-status status-blocked">⚠️ Masih Remedial</span>';
        }

        let sumberBadge;
        if (r.sumber === 'otomatis') {
            sumberBadge = '<span style="background:#dcfce7;color:#166534;padding:2px 8px;border-radius:12px;font-size:10px;">🤖 Otomatis</span>';
        } else if (r.sumber === 'manual') {
            sumberBadge = '<span style="background:#fef9c3;color:#854d0e;padding:2px 8px;border-radius:12px;font-size:10px;">✍️ Manual</span>';
        } else {
            sumberBadge = '<span style="background:#f1f5f9;color:#64748b;padding:2px 8px;border-radius:12px;font-size:10px;">—</span>';
        }

        const nilaiRemDisplay = r.nilaiRemPeng !== null
            ? `<b>${r.nilaiRemPeng}</b><br><small>${sumberBadge}</small>`
            : '<span style="color:#94a3b8;">-</span>';

        let aksiBtn;
        if (r.sumber === 'otomatis') {
            aksiBtn = `<button class="btn btn-info" style="padding:6px 12px;font-size:12px;white-space:nowrap;"
                        onclick="lihatDetailOtomatis('${r.answerId}')"
                        title="Nilai otomatis dari ujian siswa via aplikasi. Tidak bisa diedit.">
                    👁 Lihat
                </button>`;
        } else if (r.sumber === 'manual') {
            aksiBtn = `<button class="btn btn-warning" style="padding:6px 12px;font-size:12px;white-space:nowrap;"
                        onclick="openRemedialModal('${r.answerId}')">
                    ✏️ Edit Manual
                </button>`;
        } else {
            aksiBtn = `<button class="btn btn-primary" style="padding:6px 12px;font-size:12px;white-space:nowrap;"
                        onclick="openRemedialModal('${r.answerId}')">
                    ➕ Input Manual
                </button>`;
        }

        return `<tr>
            <td>${i + 1}</td>
            <td>${escapeHtmlRem(r.nama)}</td>
            <td>${escapeHtmlRem(r.kelas)}</td>
            <td>${escapeHtmlRem(r.mapel)}</td>
            <td><b>${r.nilaiReguler}</b></td>
            <td>${r.jalur === 'remedial'
                ? '<span style="color:#dc2626;font-weight:600;">🔴 Remedial</span>'
                : '<span style="color:#059669;font-weight:600;">🟢 Pengayaan</span>'}</td>
            <td>${nilaiRemDisplay}</td>
            <td><b style="color:${r.nilaiFinal >= BATAS_TUNTAS ? '#059669' : '#dc2626'}">${r.nilaiFinal}</b></td>
            <td>${badge}</td>
            <td>${aksiBtn}</td>
        </tr>`;
    }).join('');
}

function escapeHtmlRem(text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// ==================== STATISTIK ====================
function updateRemStats() {
    const statEl = document.getElementById('remStats');
    if (!statEl) return;

    const total = remCache.length;
    const remedial = remCache.filter(r => r.jalur === 'remedial').length;
    const pengayaan = remCache.filter(r => r.jalur === 'pengayaan').length;
    const otomatis = remCache.filter(r => r.sumber === 'otomatis').length;
    const manual = remCache.filter(r => r.sumber === 'manual').length;
    const belum = remCache.filter(r => r.sumber === 'belum').length;
    const tuntas = remCache.filter(r => r.nilaiFinal >= BATAS_TUNTAS).length;

    statEl.innerHTML = `
        <div class="stat-mini"><span>Total</span><b>${total}</b></div>
        <div class="stat-mini"><span>🔴 Remedial</span><b>${remedial}</b></div>
        <div class="stat-mini"><span>🟢 Pengayaan</span><b>${pengayaan}</b></div>
        <div class="stat-mini" style="border-left-color:#10b981;"><span>🤖 Otomatis (ujian app)</span><b>${otomatis}</b></div>
        <div class="stat-mini" style="border-left-color:#f59e0b;"><span>✍️ Manual (input guru)</span><b>${manual}</b></div>
        <div class="stat-mini" style="border-left-color:#94a3b8;"><span>⏳ Belum ada</span><b>${belum}</b></div>
        <div class="stat-mini" style="border-left-color:#059669;"><span>✅ Tuntas</span><b>${tuntas}</b></div>
    `;
}

// ==================== MODAL LIHAT DETAIL (OTOMATIS) ====================
function lihatDetailOtomatis(answerId) {
    const r = remCache.find(x => x.answerId === answerId);
    if (!r || !r.jawaban) { showToast('Data tidak ditemukan', 'error'); return; }

    const j = r.jawaban;
    const alertHtml = `
📊 DETAIL NILAI OTOMATIS

Siswa: ${r.nama}
Kelas: ${r.kelas}
Mapel: ${r.mapel}

━━━━━━━━━━━━━━━━━━━━
NILAI REGULER: ${r.nilaiReguler}

NILAI UJIAN ${r.jalur.toUpperCase()}: ${r.nilaiRemPeng}

Rincian:
• PG:  ${j.nilaiPG} / ${j.totalPG}
• PGK: ${j.nilaiPGK} / ${j.totalPGK}
• BS:  ${j.nilaiBS} / ${j.totalBS}

━━━━━━━━━━━━━━━━━━━━
NILAI FINAL: ${r.nilaiFinal}

Status: ${r.status === 'selesai' ? (r.nilaiFinal >= BATAS_TUNTAS ? '✅ Tuntas' : '⚠️ Masih Remedial') : '⏳ Belum'}
Keterangan: ${r.keterangan}

━━━━━━━━━━━━━━━━━━━━
ℹ️ Nilai ini dihitung OTOMATIS dari ujian siswa via aplikasi.
   Tidak bisa diedit manual.
    `;

    alert(alertHtml);
}

// ==================== MODAL INPUT MANUAL ====================
function openRemedialModal(answerId) {
    const r = remCache.find(x => x.answerId === answerId);
    if (!r) { showToast('Data tidak ditemukan', 'error'); return; }

    if (r.sumber === 'otomatis') {
        showToast('Nilai ini sudah otomatis dari ujian siswa. Tidak bisa diinput manual.', 'error');
        return;
    }

    document.getElementById('remAnswerId').value = answerId;
    document.getElementById('remTipe').value = r.jalur;
    document.getElementById('remNilaiAsli').value = r.nilaiReguler;
    document.getElementById('remNama').value = r.nama;
    document.getElementById('remNilaiAwalDisplay').value = r.nilaiReguler;
    document.getElementById('remLabelNilai').textContent =
        r.jalur === 'remedial' ? 'Nilai Remedial (0-100)' : 'Nilai Pengayaan (0-100)';
    document.getElementById('remModalTitle').textContent =
        r.jalur === 'remedial' ? '➕ Input Nilai Remedial (Manual)' : '➕ Input Nilai Pengayaan (Manual)';

    const input = document.getElementById('remNilaiBaru');
    input.value = r.nilaiRemPeng ?? '';
    input.oninput = updatePreviewRemedial;

    updatePreviewRemedial();
    document.getElementById('modalRemedial').style.display = 'flex';
}

function updatePreviewRemedial() {
    const nilaiReguler = parseFloat(document.getElementById('remNilaiAsli').value) || 0;
    const nilaiBaru = parseFloat(document.getElementById('remNilaiBaru').value);
    const tipe = document.getElementById('remTipe').value;
    const preview = document.getElementById('remPreviewFinal');

    if (isNaN(nilaiBaru)) {
        preview.value = '-';
        preview.style.color = '#64748b';
        return;
    }

    const hasil = tipe === 'remedial'
        ? hitungNilaiFinal(nilaiReguler, nilaiBaru, null)
        : hitungNilaiFinal(nilaiReguler, null, nilaiBaru);

    preview.value = `${hasil.nilaiAkhir} — ${hasil.status.toUpperCase()} (${hasil.keterangan})`;
    preview.style.color = hasil.nilaiAkhir >= BATAS_TUNTAS ? '#059669' : '#dc2626';
}

function closeRemedialModal() {
    document.getElementById('modalRemedial').style.display = 'none';
}

// ==================== SIMPAN MANUAL ====================
async function simpanRemedial() {
    const answerId = document.getElementById('remAnswerId').value;
    const nilaiReguler = parseFloat(document.getElementById('remNilaiAsli').value);
    const nilaiBaru = parseFloat(document.getElementById('remNilaiBaru').value);
    const tipe = document.getElementById('remTipe').value;

    if (isNaN(nilaiBaru) || nilaiBaru < 0 || nilaiBaru > 100) {
        showToast('Nilai harus 0-100', 'error');
        return;
    }

    const cacheItem = remCache.find(x => x.answerId === answerId);

    if (cacheItem?.sumber === 'otomatis') {
        showToast('Nilai otomatis dari ujian siswa tidak bisa diubah manual.', 'error');
        return;
    }

    const hasil = tipe === 'remedial'
        ? hitungNilaiFinal(nilaiReguler, nilaiBaru, null)
        : hitungNilaiFinal(nilaiReguler, null, nilaiBaru);

    try {
        const payload = {
            answerId,
            examId: cacheItem?.examId || '',
            siswaId: cacheItem?.siswaId || '',
            siswaNama: document.getElementById('remNama').value,
            kelas: cacheItem?.kelas || '',
            mataPelajaran: cacheItem?.mapel || '',
            tipe,
            nilaiAsli: nilaiReguler,
            nilaiBaru,
            nilaiMentah: nilaiBaru, // Simpan nilai mentah
            nilaiAkhir: hasil.nilaiAkhir,
            statusAkhir: hasil.status,
            sumber: 'manual',
            waktu: firebase.firestore.FieldValue.serverTimestamp()
        };

        const existing = await remedialRef.where('answerId', '==', answerId).limit(1).get();
        if (!existing.empty) {
            await remedialRef.doc(existing.docs[0].id).update(payload);
        } else {
            await remedialRef.add(payload);
        }

        await answersRef.doc(answerId).update({
            nilaiAkhirAsli: nilaiReguler,
            nilaiAkhirFinal: hasil.nilaiAkhir,
            statusRemedial: 'selesai',
            jalurRemedial: tipe
        });

        showToast(`✅ Tersimpan. Nilai final: ${hasil.nilaiAkhir} (${hasil.status})`, 'success');
        closeRemedialModal();
        await loadRemedial();
        if (typeof loadNilai === 'function') loadNilai();
    } catch (e) {
        console.error('Error simpanRemedial:', e);
        showToast('❌ Gagal: ' + e.message, 'error');
    }
}

// ==================== INIT ====================
function initRemedialTab() {
    if (remLoaded) return;
    remLoaded = true;
    loadRemedial();
}

window.loadRemedial = loadRemedial;
window.openRemedialModal = openRemedialModal;
window.simpanRemedial = simpanRemedial;
window.closeRemedialModal = closeRemedialModal;
window.updatePreviewRemedial = updatePreviewRemedial;
window.initRemedialTab = initRemedialTab;
window.lihatDetailOtomatis = lihatDetailOtomatis;