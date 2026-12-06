// ============================================================
// nilai-helper.js — Aturan Remedial & Pengayaan
// ============================================================

const BATAS_TUNTAS = 70;

function hitungNilaiFinal(nilaiUjian, nilaiRemedial = null, nilaiPengayaan = null) {
    let nilaiAkhir = nilaiUjian;
    let keterangan = 'Nilai ujian reguler';

    if (nilaiRemedial !== null && nilaiRemedial !== undefined) {
        if (nilaiRemedial > BATAS_TUNTAS) {
            nilaiAkhir = BATAS_TUNTAS;
            keterangan = `Remedial ${nilaiRemedial} → cap ${BATAS_TUNTAS}`;
        } else if (nilaiRemedial > nilaiUjian) {
            nilaiAkhir = nilaiRemedial;
            keterangan = `Remedial ${nilaiRemedial} > reguler ${nilaiUjian}`;
        } else {
            nilaiAkhir = nilaiUjian;
            keterangan = `Remedial ${nilaiRemedial} ≤ reguler, pakai reguler`;
        }
    }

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