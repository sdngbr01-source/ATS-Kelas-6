// ============================================================
// management-nilai.js
// Manajemen nilai + remedial/pengayaan final
// ============================================================

async function loadNilai() {
    const kelas  = document.getElementById('filterKelasNilai')?.value || '';
    const mapel  = document.getElementById('filterMapelNilai')?.value || '';
    const search = (document.getElementById('searchSiswa')?.value || '').toLowerCase();
    const tbody  = document.getElementById('nilaiTableBody');
    if (!tbody) return;

    tbody.innerHTML = '<tr><td colspan="9" style="text-align: center;">Loading...</td></tr>';

    try {
        if (typeof answersRef === 'undefined') {
            tbody.innerHTML = '<tr><td colspan="9" style="text-align: center; color: red;">Error: answersRef tidak terdefinisi</td></tr>';
            return;
        }

        let query = answersRef;
        if (kelas) query = query.where('kelas', '==', kelas);
        if (mapel) query = query.where('mataPelajaran', '==', mapel);

        const snapshot = await query.orderBy('waktu', 'desc').get();
        if (snapshot.empty) {
            tbody.innerHTML = '<tr><td colspan="9" style="text-align: center">Tidak ada data</td></tr>';
            return;
        }

        const nilaiMap = new Map();
        snapshot.forEach(doc => {
            const data = doc.data();
            const key = `${data.siswaId}_${data.mataPelajaran}`;
            const wBaru = data.waktu?.toDate?.() || new Date(0);
            const wLama = nilaiMap.get(key)?.waktu?.toDate?.() || new Date(0);
            if (!nilaiMap.has(key) || wBaru > wLama) {
                nilaiMap.set(key, { id: doc.id, ...data });
            }
        });

        let filteredData = Array.from(nilaiMap.values());
        if (search) filteredData = filteredData.filter(n =>
            (n.siswaNama || '').toLowerCase().includes(search));

        filteredData.sort((a, b) => {
            const nc = (a.siswaNama || '').localeCompare(b.siswaNama || '', 'id', { numeric: true, sensitivity: 'base' });
            if (nc !== 0) return nc;
            return (a.mataPelajaran || '').localeCompare(b.mataPelajaran || '', 'id', { sensitivity: 'base' });
        });

        if (filteredData.length === 0) {
            tbody.innerHTML = '<tr><td colspan="9" style="text-align: center">Tidak ada data sesuai filter</td></tr>';
            return;
        }

        const answerIds = filteredData.map(n => n.id);
        const remMap = {};
        if (typeof remedialRef !== 'undefined' && answerIds.length > 0) {
            try {
                for (let i = 0; i < answerIds.length; i += 10) {
                    const chunk = answerIds.slice(i, i + 10);
                    const rSnap = await remedialRef.where('answerId', 'in', chunk).get();
                    rSnap.forEach(d => { const r = d.data(); if (r.answerId) remMap[r.answerId] = r; });
                }
            } catch (err) { console.warn('Gagal ambil remedial:', err); }
        }

        tbody.innerHTML = '';
        let no = 1;

        for (const nilai of filteredData) {
            const nilaiPG  = nilai.nilaiPG  || 0;
            const nilaiPGK = nilai.nilaiPGK || 0;
            const nilaiBS  = nilai.nilaiBS  || 0;
            const totalPG  = nilai.totalPG  || 0;
            const totalPGK = nilai.totalPGK || 0;
            const totalBS  = nilai.totalBS  || 0;

            const nilaiReguler = nilai.nilaiAkhir ?? 0;
            const rem = remMap[nilai.id] || null;
            const adaRemedial = nilai.statusRemedial === 'selesai' || !!rem;

            let nilaiFinal = nilai.nilaiAkhirFinal ?? nilaiReguler;
            let keterangan = '';
            if (rem && typeof hitungNilaiFinal === 'function') {
                const h = rem.tipe === 'remedial'
                    ? hitungNilaiFinal(nilaiReguler, rem.nilaiBaru, null)
                    : hitungNilaiFinal(nilaiReguler, null, rem.nilaiBaru);
                nilaiFinal = h.nilaiAkhir;
                keterangan = h.keterangan;
            }

            let statusText, statusClass;
            if (adaRemedial) {
                if (nilaiFinal >= 70) {
                    statusText = `✅ Tuntas (${rem?.tipe === 'pengayaan' ? 'Pengayaan' : 'Remedial'})`;
                    statusClass = 'status-selesai';
                } else {
                    statusText = '⚠️ Masih Remedial';
                    statusClass = 'status-pending';
                }
            } else if (nilai.statusKoreksi === 'pending') {
                statusText = '⏳ Menunggu'; statusClass = 'status-pending';
            } else {
                statusText = nilaiFinal >= 70 ? '✅ Tuntas' : '⏳ Belum Remedial';
                statusClass = nilaiFinal >= 70 ? 'status-selesai' : 'status-pending';
            }

            const row = tbody.insertRow();
            row.insertCell(0).textContent = no++;
            row.insertCell(1).textContent = nilai.siswaNama || '-';
            row.insertCell(2).textContent = nilai.kelas || '-';
            row.insertCell(3).textContent = nilai.mataPelajaran || '-';
            row.insertCell(4).textContent = totalPG  > 0 ? `${nilaiPG} / ${totalPG}`   : '-';
            row.insertCell(5).textContent = totalPGK > 0 ? `${nilaiPGK} / ${totalPGK}` : '-';
            row.insertCell(6).textContent = totalBS  > 0 ? `${nilaiBS} / ${totalBS}`   : '-';

            const warna = nilaiFinal >= 70 ? '#059669' : '#dc2626';
            let html = `<strong style="color:${warna};font-size:1.15em;">${nilaiFinal}</strong>`;
            if (nilaiFinal !== nilaiReguler) {
                html += `<br><small style="color:#94a3b8;font-size:11px;">reguler: ${nilaiReguler}</small>`;
            }
            row.insertCell(7).innerHTML = html;

            const badge = document.createElement('span');
            badge.className = `exam-status ${statusClass}`;
            badge.textContent = statusText;
            if (keterangan) badge.title = keterangan;
            row.insertCell(8).appendChild(badge);
        }
    } catch (error) {
        console.error('Error loading nilai:', error);
        tbody.innerHTML = `<tr><td colspan="9" style="text-align: center; color: red;">Error: ${error.message}</td></tr>`;
    }
}

function hitungNilaiPGK(jawabanSiswa, kunci, poinMaks) {
    if (!poinMaks || poinMaks <= 0) return 0;
    if (!jawabanSiswa || !kunci) return 0;

    const parseArr = (str) => {
        return String(str).toUpperCase().split(',').map(s => s.trim()).filter(s => s.length > 0).sort();
    };

    const arrJawaban = parseArr(jawabanSiswa);
    const arrKunci = parseArr(kunci);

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

function hitungNilaiBS(jawabanSiswa, kunci, poinMaks) {
    if (!poinMaks || poinMaks <= 0) return 0;
    if (!jawabanSiswa || !kunci) return 0;

    const parseArr = (str) => {
        return String(str).toUpperCase().split(',').map(s => s.trim()).filter(s => s.length > 0);
    };

    const arrJawaban = parseArr(jawabanSiswa);
    const arrKunci = parseArr(kunci);
    if (arrKunci.length === 0) return 0;

    let benar = 0;
    const total = arrKunci.length;
    for (let i = 0; i < total; i++) {
        if (arrJawaban[i] === arrKunci[i]) benar++;
    }

    return (benar / total) * poinMaks;
}

function escapeHtml(text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

if (!document.getElementById('management-nilai-style')) {
    const styleTag = document.createElement('style');
    styleTag.id = 'management-nilai-style';
    styleTag.textContent = `
        .btn-batal-koreksi { background: #ffc107; color: #333; border: none; padding: 6px 12px; border-radius: 5px; cursor: pointer; font-size: 12px; font-weight: 600; transition: all 0.3s ease; white-space: nowrap; }
        .btn-batal-koreksi:hover { background: #e0a800; transform: scale(1.02); }
        .btn-batal-koreksi:active { transform: scale(0.98); }
        .status-pending { background: #ffc107; color: #333; padding: 4px 10px; border-radius: 20px; font-size: 12px; font-weight: 500; display: inline-block; }
        .status-selesai { background: #28a745; color: white; padding: 4px 10px; border-radius: 20px; font-size: 12px; font-weight: 500; display: inline-block; }
    `;
    document.head.appendChild(styleTag);
}