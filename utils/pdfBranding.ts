import { jsPDF } from 'jspdf';
import { format } from 'date-fns';

interface CachedImageAsset {
    dataUrl: string;
    width: number;
    height: number;
}

let cachedTrilhaCareIcon: CachedImageAsset | null = null;
let cachedUamLogo: CachedImageAsset | null = null;
let preloadPromise: Promise<void> | null = null;

/**
 * Gera a versão PNG em alta resolução do ícone oficial TrilhaCare (Trilha 3 Estações)
 * diretamente via Canvas para garantir nitidez absoluta e compatibilidade total com jsPDF.
 */
const buildTrilhaCareIconAsset = (): CachedImageAsset | null => {
    if (typeof document === 'undefined') return null;

    const size = 192; // 4x de 48px
    const scale = size / 48;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.scale(scale, scale);

    // Fundo prismático escuro arredondado (garante leitura nítida em papel branco)
    const bgGrad = ctx.createLinearGradient(4, 4, 44, 44);
    bgGrad.addColorStop(0, '#1E1B4B');
    bgGrad.addColorStop(1, '#0F172A');

    ctx.beginPath();
    ctx.roundRect(2, 2, 44, 44, 12);
    ctx.fillStyle = bgGrad;
    ctx.fill();

    const borderGrad = ctx.createLinearGradient(4, 4, 44, 44);
    borderGrad.addColorStop(0, 'rgba(129, 140, 248, 0.75)');
    borderGrad.addColorStop(1, 'rgba(45, 212, 191, 0.75)');
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = borderGrad;
    ctx.stroke();

    // Halo suave no destino
    const haloGrad = ctx.createRadialGradient(35, 13.5, 0.5, 35, 13.5, 8);
    haloGrad.addColorStop(0, 'rgba(45, 212, 191, 0.38)');
    haloGrad.addColorStop(1, 'rgba(45, 212, 191, 0)');
    ctx.fillStyle = haloGrad;
    ctx.beginPath();
    ctx.arc(35, 13.5, 8, 0, Math.PI * 2);
    ctx.fill();

    // Arco tracejado semestral
    ctx.save();
    ctx.setLineDash([2.3, 3.8]);
    ctx.lineCap = 'round';
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
    ctx.beginPath();
    ctx.moveTo(15.5, 37.5);
    ctx.bezierCurveTo(24.5, 37, 33, 31, 36.2, 22);
    ctx.stroke();
    ctx.restore();

    // Trilha contínua principal
    const trailGrad = ctx.createLinearGradient(11, 35, 35, 13.5);
    trailGrad.addColorStop(0, '#A855F7');
    trailGrad.addColorStop(0.5, '#6366F1');
    trailGrad.addColorStop(1, '#2DD4BF');

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 4;
    ctx.strokeStyle = trailGrad;
    ctx.beginPath();
    ctx.moveTo(12.5, 34.5);
    ctx.bezierCurveTo(12.5, 26.8, 20.5, 26.8, 24, 24);
    ctx.bezierCurveTo(27.5, 21.2, 21, 13.5, 35, 13.5);
    ctx.stroke();

    // 3 Estações
    const drawNode = (x: number, y: number, r: number, fill: string, stroke: string) => {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = stroke;
        ctx.stroke();
    };

    drawNode(12.5, 34.5, 3.8, '#A855F7', 'rgba(255,255,255,0.92)');
    drawNode(24, 24, 3.5, '#38BDF8', 'rgba(255,255,255,0.92)');
    drawNode(35, 13.5, 4.1, '#2DD4BF', '#ECFEFF');

    return {
        dataUrl: canvas.toDataURL('image/png'),
        width: size,
        height: size,
    };
};

const loadUamLogoAsset = (): Promise<CachedImageAsset | null> => {
    if (typeof window === 'undefined') return Promise.resolve(null);
    return new Promise((resolve) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
            try {
                const canvas = document.createElement('canvas');
                canvas.width = img.naturalWidth || 450;
                canvas.height = img.naturalHeight || 140;
                const ctx = canvas.getContext('2d');
                if (ctx) {
                    ctx.drawImage(img, 0, 0);
                    resolve({
                        dataUrl: canvas.toDataURL('image/png'),
                        width: canvas.width,
                        height: canvas.height,
                    });
                    return;
                }
            } catch {
                // fallback abaixo
            }
            resolve(null);
        };
        img.onerror = () => resolve(null);
        img.src = '/logo_uam.png';
    });
};

export const arePdfAssetsReady = (): boolean => Boolean(cachedTrilhaCareIcon && cachedUamLogo);

export const ensurePdfAssets = async (): Promise<void> => {
    if (!cachedTrilhaCareIcon) {
        cachedTrilhaCareIcon = buildTrilhaCareIconAsset();
    }
    if (cachedUamLogo) return;

    if (!preloadPromise) {
        preloadPromise = loadUamLogoAsset().then((asset) => {
            if (asset) cachedUamLogo = asset;
        });
    }
    await preloadPromise;
};

// Pré-carrega em background assim que o módulo for importado para abrir popups sem atraso
if (typeof window !== 'undefined') {
    void ensurePdfAssets();
}

export const TRILHACARE_PDF_COLORS = {
    tableHeadFill: [49, 46, 129] as [number, number, number], // Indigo-900 sofisticado
    tableHeadTeal: [15, 118, 110] as [number, number, number], // Teal-700
    alternateRow: [248, 250, 252] as [number, number, number],
    border: [226, 232, 240] as [number, number, number],
    inkDark: [15, 23, 42] as [number, number, number],
    inkMuted: [100, 116, 139] as [number, number, number],
};

interface HeaderOptions {
    title: string;
    subtitle?: string;
    marginX?: number;
}

/**
 * Desenha o cabeçalho padrão TrilhaCare:
 * - Esquerda: Ícone oficial + Wordmark "TrilhaCare" em destaque + subtítulo institucional
 * - Direita: Título do relatório + logo Anhembi Morumbi bem pequena e discreta junto ao título
 * Retorna o Y inicial recomendado para o conteúdo abaixo (33mm).
 */
export const drawTrilhaCarePdfHeader = (
    doc: jsPDF,
    { title, subtitle, marginX = 14 }: HeaderOptions
): number => {
    const pageWidth = doc.internal.pageSize.getWidth();
    const rightX = pageWidth - marginX;

    // 1. Marca Principal TrilhaCare (Esquerda)
    let brandTextX = marginX;
    if (cachedTrilhaCareIcon) {
        doc.addImage(cachedTrilhaCareIcon.dataUrl, 'PNG', marginX, 9.5, 11.5, 11.5);
        brandTextX = marginX + 14;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(17.5);
    doc.setTextColor(15, 23, 42); // Slate-900
    doc.text('Trilha', brandTextX, 16);
    const trilhaWidth = doc.getTextWidth('Trilha');

    doc.setTextColor(13, 148, 136); // Teal-600
    doc.text('Care', brandTextX + trilhaWidth + 0.4, 16);
    const careWidth = doc.getTextWidth('Care');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(100, 116, 139);
    doc.text('ACOMPANHAMENTO CONTÍNUO EM SAÚDE', brandTextX, 20.6);

    const leftBrandEnd = brandTextX + Math.max(trilhaWidth + careWidth + 2, 48);

    // 2. Título do Relatório + Logo Anhembi Morumbi pequena junto ao título (Direita)
    const cleanTitle = title.toUpperCase();
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    const titleWidth = doc.getTextWidth(cleanTitle);

    if (cachedUamLogo && cachedUamLogo.width > 0 && cachedUamLogo.height > 0) {
        const uamH = 4.6; // Bem pequena e delicada junto ao título
        const uamW = uamH * (cachedUamLogo.width / cachedUamLogo.height);
        const inlineUamX = rightX - titleWidth - 4 - uamW;

        if (inlineUamX > leftBrandEnd + 6) {
            // Cabe perfeitamente na mesma linha, logo à esquerda do título
            doc.addImage(cachedUamLogo.dataUrl, 'PNG', inlineUamX, 10.7, uamW, uamH);
            doc.setDrawColor(203, 213, 225);
            doc.setLineWidth(0.3);
            doc.line(rightX - titleWidth - 2.2, 10.6, rightX - titleWidth - 2.2, 15.6);

            doc.setTextColor(49, 46, 129); // Indigo-900
            doc.text(cleanTitle, rightX, 14.8, { align: 'right' });
        } else {
            // Fallback elegante acima do título em telas muito estreitas
            doc.addImage(cachedUamLogo.dataUrl, 'PNG', rightX - uamW, 7.2, uamW, uamH);
            doc.setTextColor(49, 46, 129);
            doc.text(cleanTitle, rightX, 17, { align: 'right' });
        }
    } else {
        doc.setTextColor(49, 46, 129);
        doc.text(cleanTitle, rightX, 15.5, { align: 'right' });
    }

    if (subtitle) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(100, 116, 139);
        doc.text(subtitle, rightX, 20.6, { align: 'right' });
    }

    // 3. Linha divisória dupla índigo -> turquesa
    const usableWidth = pageWidth - marginX * 2;
    const splitX = marginX + usableWidth * 0.56;
    doc.setLineWidth(0.6);
    doc.setDrawColor(99, 102, 241); // Indigo-500
    doc.line(marginX, 25.5, splitX, 25.5);
    doc.setDrawColor(20, 184, 166); // Teal-500
    doc.line(splitX, 25.5, rightX, 25.5);

    return 31;
};

/**
 * Desenha o rodapé padrão em todas as páginas geradas do documento jsPDF.
 */
export const drawTrilhaCarePdfFooters = (
    doc: jsPDF,
    extraLeftText = 'TrilhaCare • Acompanhamento Contínuo em Saúde',
    marginX = 14
) => {
    const totalPages = (doc as any).internal.getNumberOfPages();
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const generatedAt = format(new Date(), 'dd/MM/yyyy HH:mm');

    for (let i = 1; i <= totalPages; i++) {
        doc.setPage(i);
        doc.setDrawColor(226, 232, 240);
        doc.setLineWidth(0.3);
        doc.line(marginX, pageHeight - 13, pageWidth - marginX, pageHeight - 13);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(148, 163, 184);
        doc.text(extraLeftText, marginX, pageHeight - 8);
        doc.text(
            `Gerado em ${generatedAt}  |  Página ${i} de ${totalPages}`,
            pageWidth - marginX,
            pageHeight - 8,
            { align: 'right' }
        );
    }
};

/**
 * Pré-abre uma nova aba de forma síncrona (no clique do usuário) para evitar
 * bloqueadores de popup após operações assíncronas (ex.: canvas / assets).
 */
export const preOpenPdfTab = (): Window | null => {
    if (typeof window === 'undefined') return null;
    const popup = window.open('', '_blank');
    if (popup) {
        try {
            popup.document.title = 'Gerando PDF - TrilhaCare...';
        } catch {
            // Ignora caso o navegador restrinja acesso ao documento inicial
        }
    }
    return popup;
};

/**
 * Abre o PDF em nova aba (blob) usando a aba pré-aberta, window.open ou link <a> com target="_blank"
 * (sem atributo download para abrir direto no visualizador do navegador em vez de baixar).
 */
export const openTrilhaCarePdf = (
    doc: jsPDF,
    fallbackFilename = 'trilhacare-relatorio.pdf',
    preOpenedTab?: Window | null
): 'tab' => {
    const blob = doc.output('blob');
    const url = URL.createObjectURL(blob);

    if (preOpenedTab && !preOpenedTab.closed) {
        try {
            const pDoc = preOpenedTab.document;
            pDoc.title = fallbackFilename.replace(/\.pdf$/i, '') + ' — TrilhaCare';
            pDoc.body.style.margin = '0';
            pDoc.body.style.backgroundColor = '#0f172a';
            const iframe = pDoc.createElement('iframe');
            iframe.src = url;
            iframe.style.border = '0';
            iframe.style.width = '100vw';
            iframe.style.height = '100vh';
            iframe.style.display = 'block';
            pDoc.body.replaceChildren(iframe);
            setTimeout(() => URL.revokeObjectURL(url), 120_000);
            return 'tab';
        } catch {
            try {
                preOpenedTab.location.replace(url);
                setTimeout(() => URL.revokeObjectURL(url), 120_000);
                return 'tab';
            } catch {
                // cai para abertura via âncora abaixo
            }
        }
    }

    const popup = window.open(url, '_blank');
    if (popup && !popup.closed) {
        setTimeout(() => URL.revokeObjectURL(url), 120_000);
        return 'tab';
    }

    // Fallback via âncora sem atributo "download" para abrir o blob em nova aba no Edge/Chrome
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 120_000);
    return 'tab';
};
