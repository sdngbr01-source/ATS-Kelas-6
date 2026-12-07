// ==================== DOWNLOAD LAPORAN EXCEL ====================

async function downloadLaporanKelas() {
    const kelas = document.getElementById('laporanKelas').value;
    const mapel = document.getElementById('laporanMapel').value;

    if (!kelas || !mapel) {
        alert('Pilih kelas dan mata pelajaran!');
        return;
    }

    try {
        // 1. Ambil nilai reguler
        const snapshot = await answersRef
            .where('kelas', '==', kelas)
            .where('mataPelajaran', '==', mapel)
            .get();

        if (snapshot.empty) {
            alert('Tidak ada data untuk kelas dan mapel ini');
            return;
        }

        // 2. Ambil nilai remedial dari answers_remedial (nilai tertinggi)
        const remSnapshot = await remedialAnswersRef.get();
        const remMap = {};

        remSnapshot.forEach(doc => {
            const r = doc.data();
            if (!r.siswaId || !r.mataPelajaran) return;

            const nilaiMentah = getNilaiMentah(r);
            if (nilaiMentah === null) return;

            const key = `${r.siswaId}_${r.mataPelajaran}`;
            const waktu = r.waktu?.toMillis?.() || 0;
            const existing = remMap[key];

            // Ambil nilai tertinggi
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

        // 3. Gabungkan data reguler (ambil yang terbaru)
        const nilaiMap = new Map();
        snapshot.forEach(doc => {
            const nilai = doc.data();
            const key = nilai.siswaId;
            const waktu = nilai.waktu?.toMillis?.() || 0;

            if (!nilaiMap.has(key) || waktu > nilaiMap.get(key).waktu) {
                nilaiMap.set(key, {
                    siswaId: nilai.siswaId,
                    siswaNama: nilai.siswaNama,
                    nis: nilai.nis,
                    kelas: nilai.kelas,
                    mapel: nilai.mataPelajaran,
                    nilaiReguler: nilai.nilaiAkhir || 0,
                    nilaiPG: nilai.nilaiPG || 0,
                    nilaiPGK: nilai.nilaiPGK || 0,
                    nilaiBS: nilai.nilaiBS || 0,
                    waktu: waktu
                });
            }
        });

        const sortedNilai = Array.from(nilaiMap.values()).sort((a, b) =>
            (a.siswaNama || '').localeCompare(b.siswaNama || '', 'id')
        );

        // 4. Build Excel data
        const excelData = [[
            'No', 'NIS', 'Nama Siswa', 'Kelas', 'Mata Pelajaran',
            'Nilai PG', 'Nilai PGK', 'Nilai BS', 'Nilai Reguler', 'Nilai Final', 'Status'
        ]];
        let no = 1;

        for (const nilai of sortedNilai) {
            const keySiswa = `${nilai.siswaId}_${nilai.mapel}`;
            const dataRem = remMap[keySiswa];

            let nilaiFinal = nilai.nilaiReguler;
            let statusText = nilaiFinal >= BATAS_TUNTAS ? 'Tuntas' : 'Belum Tuntas';

            // Hitung nilai final sesuai aturan
            if (dataRem) {
                const jalurSiswa = tentukanJalur(nilai.nilaiReguler);
                
                // Validasi ketat
                const jalurValid = (
                    (jalurSiswa === 'remedial' && dataRem.jalur === 'remedial') ||
                    (jalurSiswa === 'pengayaan' && dataRem.jalur === 'pengayaan')
                );

                if (jalurValid) {
                    const hasil = dataRem.jalur === 'remedial'
                        ? hitungNilaiFinal(nilai.nilaiReguler, dataRem.nilai, null)
                        : hitungNilaiFinal(nilai.nilaiReguler, null, dataRem.nilai);

                    nilaiFinal = hasil.nilaiAkhir;
                    statusText = hasil.status === 'tuntas'
                        ? (dataRem.jalur === 'remedial' ? 'Tuntas (Remedial)' : 'Tuntas (Pengayaan)')
                        : 'Masih Remedial';
                } else {
                    // Jika jalur tidak valid (data hantu), abaikan dan gunakan reguler
                    statusText = nilaiFinal >= BATAS_TUNTAS ? 'Tuntas' : 'Belum Tuntas';
                }
            }

            excelData.push([
                no++,
                nilai.nis || '-',
                nilai.siswaNama || '-',
                nilai.kelas || '-',
                nilai.mapel || '-',
                nilai.nilaiPG,
                nilai.nilaiPGK,
                nilai.nilaiBS,
                nilai.nilaiReguler,
                nilaiFinal,
                statusText
            ]);
        }

        // 5. Write Excel
        const wb = XLSX.utils.book_new();
        const ws = XLSX.utils.aoa_to_sheet(excelData);

        ws['!cols'] = [
            { wch: 5 }, { wch: 12 }, { wch: 25 }, { wch: 10 }, { wch: 20 },
            { wch: 12 }, { wch: 12 }, { wch: 12 }, { wch: 14 }, { wch: 14 }, { wch: 20 }
        ];

        XLSX.utils.book_append_sheet(wb, ws, 'Laporan Nilai');
        XLSX.writeFile(wb, `Laporan_Nilai_${kelas}_${mapel}_${new Date().toISOString().slice(0,10)}.xlsx`);

        alert('Laporan berhasil didownload!\nTotal data: ' + (no-1) + ' siswa');

    } catch (error) {
        console.error('Error downloading laporan:', error);
        alert('Gagal mendownload laporan: ' + error.message);
    }
}