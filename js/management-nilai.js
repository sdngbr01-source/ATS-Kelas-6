// ============================================================
// management-nilai.js (FIX: Baca dari answers_remedial)
// ============================================================

async function loadNilai() {
    const kelas  = document.getElementById('filterKelasNilai')?.value || '';
    const mapel  = document.getElementById('filterMapelNilai')?.value || '';
    const search = (document.getElementById('searchSiswa')?.value || '').toLowerCase();
    const tbody  = document.getElementById('nilaiTableBody');
    if (!tbody) return;

    tbody.innerHTML = '<tr><td colspan="9" style="text-align: center;">Loading...</td></tr>';

    try {
        // 1. Ambil Nilai Reguler (dari answers)
        let query = answersRef;
        if (kelas) query = query.where('kelas', '==', kelas);
        if (mapel) query = query.where('mataPelajaran', '==', mapel);

        const snapshot = await query.get();
        
        // 2. Ambil SEMUA Nilai Remedial (dari answers_remedial)
        const remSnapshot = await remedialAnswersRef.get();
        
        // Buat "Kamus" Nilai Remedial: { siswaId_mapel : nilaiAkhir }
        const remMap = {};
        remSnapshot.forEach(doc => {
            const r = doc.data();
            if (r.siswaId && r.mataPelajaran && r.nilaiAkhir !== undefined) {
                const key = `${r.siswaId}_${r.mataPelajaran}`;
                // Jika ada data remedial ganda, ambil yang paling baru (nilai tertinggi)
                if (!remMap[key] || r.nilaiAkhir > remMap[key]) {
                    remMap[key] = r.nilaiAkhir;
                }
            }
        });

        // 3. Gabungkan data dan ambil nilai terbaru
        const nilaiMap = new Map();
        
        snapshot.forEach(doc => {
            const data = doc.data();
            const keySiswa = `${data.siswaId}_${data.mataPelajaran}`;
            const waktu = data.waktu?.toMillis?.() || 0;
            
            if (!nilaiMap.has(keySiswa) || waktu > nilaiMap.get(keySiswa).waktu) {
                nilaiMap.set(keySiswa, {
                    id: doc.id,
                    siswaId: data.siswaId,
                    siswaNama: data.siswaNama,
                    nis: data.nis,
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

        // 4. Filter Data
        let filteredData = Array.from(nilaiMap.values());
        
        if (kelas) filteredData = filteredData.filter(n => n.kelas === kelas);
        if (mapel) filteredData = filteredData.filter(n => n.mapel === mapel);
        if (search) filteredData = filteredData.filter(n => (n.siswaNama || '').toLowerCase().includes(search));

        filteredData.sort((a, b) => (a.siswaNama || '').localeCompare(b.siswaNama || '', 'id'));

        if (filteredData.length === 0) {
            tbody.innerHTML = '<tr><td colspan="9" style="text-align: center">Tidak ada data sesuai filter</td></tr>';
            return;
        }

        // 5. Render Tabel
        tbody.innerHTML = '';
        let no = 1;

        for (const nilai of filteredData) {
            const keySiswa = `${nilai.siswaId}_${nilai.mapel}`;
            const nilaiRemedial = remMap[keySiswa]; // Dari answers_remedial
            
            let nilaiFinal = nilai.nilaiReguler;
            let keterangan = '';

            // KUNCI: Jika ada nilai remedial, pakai itu sebagai nilai akhir
            if (nilaiRemedial !== undefined) {
                nilaiFinal = nilaiRemedial;
                keterangan = `Nilai Remedial (${nilaiRemedial}) menggantikan reguler (${nilai.nilaiReguler})`;
            }

            let statusText, statusClass;
            if (nilaiRemedial !== undefined) {
                if (nilaiFinal >= 70) {
                    statusText = '✅ Tuntas (Remedial)';
                    statusClass = 'status-selesai';
                } else {
                    statusText = '⚠️ Masih Remedial';
                    statusClass = 'status-pending';
                }
            } else if (nilaiFinal >= 70) {
                statusText = '✅ Tuntas';
                statusClass = 'status-selesai';
            } else {
                statusText = '⏳ Belum Remedial';
                statusClass = 'status-pending';
            }

            const row = tbody.insertRow();
            row.insertCell(0).textContent = no++;
            row.insertCell(1).textContent = nilai.siswaNama || '-';
            row.insertCell(2).textContent = nilai.kelas || '-';
            row.insertCell(3).textContent = nilai.mapel || '-';
            row.insertCell(4).textContent = nilai.totalPG > 0 ? `${nilai.nilaiPG} / ${nilai.totalPG}` : '-';
            row.insertCell(5).textContent = nilai.totalPGK > 0 ? `${nilai.nilaiPGK} / ${nilai.totalPGK}` : '-';
            row.insertCell(6).textContent = nilai.totalBS > 0 ? `${nilai.nilaiBS} / ${nilai.totalBS}` : '-';

            const warna = nilaiFinal >= 70 ? '#059669' : '#dc2626';
            let html = `<strong style="color:${warna};font-size:1.15em;">${nilaiFinal}</strong>`;
            if (nilaiFinal !== nilai.nilaiReguler) {
                html += `<br><small style="color:#94a3b8;font-size:11px;">reguler: ${nilai.nilaiReguler}</small>`;
            }
            row.insertCell(7).innerHTML = html;

            const badge = document.createElement('span');
            badge.className = `exam-status ${statusClass}`;
            badge.textContent = statusText;
            if (keterangan) badge.title = keterangan;
            row.insertCell(8).appendChild(badge);
        }
    } catch (error) {
        console.error('Error:', error);
        tbody.innerHTML = `<tr><td colspan="9" style="text-align: center; color: red;">Error: ${error.message}</td></tr>`;
    }
}