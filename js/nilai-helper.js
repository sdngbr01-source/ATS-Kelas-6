// ============================================================
// nilai-helper.js — Aturan Remedial & Pengayaan (Direct Update)
// ============================================================

const BATAS_TUNTAS = 70;

function hitungNilaiFinal(nilaiUjian, nilaiRemedial = null, nilaiPengayaan = null) {
    let nilaiAkhir = nilaiUjian;
    let keterangan = 'Nilai ujian reguler';

    // ===== REMEDIAL =====
    if (nilaiRemedial !== null && nilaiRemedial !== undefined) {
        // Apapun nilai remedialnya, langsung jadikan nilai akhir
        nilaiAkhir = nilaiRemedial;
        keterangan = `Nilai Remedial (${nilaiRemedial}) menggantikan nilai reguler (${nilaiUjian})`;
        
        // Catatan: Jika nilaiRemedial > 70, Anda bisa menambahkan aturan cap (maksimal 70)
        // if (nilaiAkhir > BATAS_TUNTAS) nilaiAkhir = BATAS_TUNTAS;
    }

    // ===== PENGAYAAN =====
    if (nilaiPengayaan !== null && nilaiPengayaan !== undefined) {
        if (nilaiPengayaan < nilaiUjian) {
            if (nilaiRemedial == null) {
                nilaiAkhir = nilaiUjian;
                keterangan = `Pengayaan ${nilaiPengayaan} < reguler, pakai reguler`;
            }
        } else {
            const rata = Math.round((nilaiUjian + nilaiPengayaan) / 2);
            if (nilaiRemedial == null || rata > nilaiAkhir) {
                nilaiAkhir = rata;
                keterangan = `Rata-rata (${nilaiUjian}+${nilaiPengayaan})/2 = ${rata}`;
            }
        }
    }

    return {
        nilaiAkhir: Math.round(nilaiAkhir),
        status: nilaiAkhir >= BATAS_TUNTAS ? 'tuntas' : 'remedial',
        keterangan
    };
}

function tentukanJalur(nilaiReguler) {
    return nilaiReguler < BATAS_TUNTAS ? 'remedial' : 'pengayaan';
}

window.hitungNilaiFinal = hitungNilaiFinal;
window.tentukanJalur = tentukanJalur;
window.BATAS_TUNTAS = BATAS_TUNTAS;