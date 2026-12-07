// ============================================================
// management-nilai.js - REBUILD FINAL (TAMPILAN KETERANGAN LENGKAP)
// ============================================================

async function loadNilai() {
    const kelas  = document.getElementById('filterKelasNilai')?.value || '';
    const mapel  = document.getElementById('filterMapelNilai')?.value || '';
    const search = (document.getElementById('searchSiswa')?.value || '').toLowerCase();
    const tbody  = document.getElementById('nilaiTableBody');
    if (!tbody) return;

    tbody.innerHTML = '<tr><td colspan="9" style="text-align: center;">Loading...</td></tr>';

    try {
        // ===== 1. Ambil Nilai Reguler (answers) =====
        let query = answersRef;
        if (kelas) query = query.where('kelas', '==', kelas);
        if (mapel) query = query.where('mataPelajaran', '==', mapel);
        const snapshot = await query.get();

        // Gabungkan per siswa+mapel (ambil yang paling baru berdasarkan waktu)
        const nilaiMap = new Map();
        snapshot.forEach(doc => {
            const data = doc.data();
            const key = `${data.siswaId}_${data.mataPelajaran}`;
            const waktu = data.waktu?.toMillis?.() || 0;

            if (!nilaiMap.has(key) || waktu > nilaiMap.get(key).waktu) {
                nilaiMap.set(key, {
                    id: doc.id,
                    siswaId: data.siswaId,
                    siswaNama: data.siswaNama,
                    kelas: data.kelas,
                    mapel: data.mataPelajaran,
                    nilaiReguler: data.nilaiAkhir || 0,
                    nilaiPG: data.nilaiPG || 0,
                    nilaiPGK: data.nilaiPGK || 0,
                    nilaiBS: data.nilaiBS || 0,
                    totalPG: data.totalPG || 0,
                    totalPGK: data.totalPGK || 0,
                    totalBS: data.totalBS || 0,
                    waktu: waktu
                });
            }
        });

        // ===== 2. Ambil SEMUA nilai remedial/pengayaan =====
        const remSnapshot = await remedialAnswersRef.get();
        const remMap = {};

        remSnapshot.forEach(doc => {
            const r = doc.data();
            if (!r.siswaId || !r.mataPelajaran) return;

            const key = `${r.siswaId}_${r.mataPelajaran}`;
            const nilaiMentah = getNilaiMentah(r);
            if (nilaiMentah === null) return;

            const waktu = r.waktu?.toMillis?.() || 0;

            // PRIORITAS: nilai tertinggi. Jika sama, ambil yang terbaru.
            const existing = remMap[key];
            if (!existing ||
                nilaiMentah > existing.nilai ||
                (nilaiMentah === existing.nilai && waktu > existing.waktu)) {
                remMap[key] = {
                    nilai: nilaiMentah,
                    jalur: r.jalur,
                    waktu: waktu
                };
            }
        });

        // ===== 3. Filter data =====
        let filteredData = Array.from(nilaiMap.values());

        if (kelas) filteredData = filteredData.filter(n => n.kelas === kelas);
        if (mapel) filteredData = filteredData.filter(n => n.mapel === mapel);
        if (search) filteredData = filteredData.filter(n =>
            (n.siswaNama || '').toLowerCase().includes(search)
        );

        filteredData.sort((a, b) =>
            (a.siswaNama || '').localeCompare(b.siswaNama || '', 'id')
        );

        if (filteredData.length === 0) {
            tbody.innerHTML = '<tr><td colspan="9" style="text-align: center">Tidak ada data sesuai filter</td></tr>';
            return;
        }

        // ===== 4. Render tabel =====
        tbody.innerHTML = '';
        let no = 1;

        for (const nilai of filteredData) {
            const keySiswa = `${nilai.siswaId}_${nilai.mapel}`;
            const dataRem = remMap[keySiswa];

            let nilaiFinal = nilai.nilaiReguler;
            let keterangan = '';
            let statusClass = 'status-pending';
            let statusText = '';

            // Tentukan jalur siswa berdasarkan nilai reguler
            const jalurSiswa = tentukanJalur(nilai.nilaiReguler);

            if (dataRem) {
                // Validasi ketat: hanya proses jika jalur data sesuai dengan jalur siswa
                const jalurValid = (
                    (jalurSiswa === 'remedial' && dataRem.jalur === 'remedial') ||
                    (jalurSiswa === 'pengayaan' && dataRem.jalur === 'pengayaan')
                );

                if (jalurValid) {
                    const hasil = dataRem.jalur === 'remedial'
                        ? hitungNilaiFinal(nilai.nilaiReguler, dataRem.nilai, null)
                        : hitungNilaiFinal(nilai.nilaiReguler, null, dataRem.nilai);

                    nilaiFinal = hasil.nilaiAkhir;
                    keterangan = hasil.keterangan;

                    if (hasil.status === 'tuntas') {
                        statusText = dataRem.jalur === 'remedial'
                            ? '✅ Tuntas (Remedial)'
                            : '✅ Tuntas (Pengayaan)';
                        statusClass = 'status-selesai';
                    } else {
                        statusText = '⚠️ Masih Remedial';
                        statusClass = 'status-pending';
                    }
                } else {
                    // Jalur tidak valid (misal: reguler 81 tapi ada data remedial 70)
                    // Abaikan data remedial, gunakan nilai reguler.
                    nilaiFinal = nilai.nilaiReguler;
                    keterangan = `Data ${dataRem.jalur} (${dataRem.nilai}) diabaikan karena nilai reguler sudah ${jalurSiswa}.`;
                    statusText = nilaiFinal >= BATAS_TUNTAS ? '✅ Tuntas' : '⚠️ Masih Remedial';
                    statusClass = nilaiFinal >= BATAS_TUNTAS ? 'status-selesai' : 'status-pending';
                }
            } else {
                // Tidak ada data remedial sama sekali
                if (nilai.nilaiReguler >= BATAS_TUNTAS) {
                    statusText = '✅ Tuntas';
                    statusClass = 'status-selesai';
                } else {
                    statusText = '⏳ Belum Remedial';
                    statusClass = 'status-pending';
                }
            }

            // ===== Render row =====
            const row = tbody.insertRow();
            row.insertCell(0).textContent = no++;
            row.insertCell(1).textContent = nilai.siswaNama || '-';
            row.insertCell(2).textContent = nilai.kelas || '-';
            row.insertCell(3).textContent = nilai.mapel || '-';
            row.insertCell(4).textContent = nilai.totalPG > 0 ? `${nilai.nilaiPG} / ${nilai.totalPG}` : '-';
            row.insertCell(5).textContent = nilai.totalPGK > 0 ? `${nilai.nilaiPGK} / ${nilai.totalPGK}` : '-';
            row.insertCell(6).textContent = nilai.totalBS > 0 ? `${nilai.nilaiBS} / ${nilai.totalBS}` : '-';

            // Kolom Nilai Total
            const warna = nilaiFinal >= BATAS_TUNTAS ? '#059669' : '#dc2626';
            let html = `<strong style="color:${warna};font-size:1.15em;">${nilaiFinal}</strong>`;

            // PERBAIKAN: Selalu tampilkan keterangan jika dataRem ada (meskipun nilai sama dengan reguler)
            if (dataRem) {
                html += `<br><small style="color:#94a3b8;font-size:11px;">reguler: ${nilai.nilaiReguler}</small>`;
                html += `<br><small style="color:#94a3b8;font-size:10px;">${dataRem.jalur}: ${dataRem.nilai}</small>`;
            }
            row.insertCell(7).innerHTML = html;

            // Kolom Status
            const badge = document.createElement('span');
            badge.className = `exam-status ${statusClass}`;
            badge.textContent = statusText;
            if (keterangan) badge.title = keterangan;
            row.insertCell(8).appendChild(badge);
        }

    } catch (error) {
        console.error('Error loadNilai:', error);
        tbody.innerHTML = `<tr><td colspan="9" style="text-align: center; color: red;">Error: ${error.message}</td></tr>`;
    }
}