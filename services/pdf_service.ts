import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { format, startOfMonth, endOfMonth, eachDayOfInterval, getDay } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { ensurePdfAssets, drawTrilhaCarePdfHeader, drawTrilhaCarePdfFooters, TRILHACARE_PDF_COLORS } from '../utils/pdfBranding';

interface SessionControlData {
    patientName: string;
    patientCpf?: string;
    specialty: string;
    doctorName: string;
    month: Date;
    scheduleDays: string[];
}

export const generateSessionControlPDF = async (data: SessionControlData) => {
    await ensurePdfAssets();
    const doc = new jsPDF() as any;
    const { patientName, specialty, doctorName, month, scheduleDays } = data;

    const dayNamesMap: { [key: string]: number } = {
        'Domingo': 0, 'Segunda-feira': 1, 'Terça-feira': 2, 'Quarta-feira': 3,
        'Quinta-feira': 4, 'Sexta-feira': 5, 'Sábado': 6
    };

    const pageWidth = doc.internal.pageSize.width || 210;

    const headerBottomY = drawTrilhaCarePdfHeader(doc, {
        title: 'Folha de Controle de Sessões',
        subtitle: `${specialty.toUpperCase()}  •  ${format(month, 'MMMM / yyyy', { locale: ptBR }).toUpperCase()}`
    });

    // Info Box
    const boxWidth = 182;
    const boxX = (pageWidth - boxWidth) / 2;
    const boxY = headerBottomY + 2;
    const boxHeight = 24;

    doc.setDrawColor(...TRILHACARE_PDF_COLORS.border);
    doc.setFillColor(...TRILHACARE_PDF_COLORS.alternateRow);
    doc.roundedRect(boxX, boxY, boxWidth, boxHeight, 3, 3, 'FD');

    doc.setFontSize(8);
    doc.setTextColor(...TRILHACARE_PDF_COLORS.inkMuted);
    doc.setFont('helvetica', 'normal');

    doc.text('PACIENTE', boxX + 10, boxY + 5.5);
    doc.text('CPF', boxX + 108, boxY + 5.5);
    doc.text('ESPECIALIDADE', boxX + 10, boxY + 14.5);
    doc.text('REFERÊNCIA', boxX + 108, boxY + 14.5);

    doc.setFontSize(10);
    doc.setTextColor(...TRILHACARE_PDF_COLORS.inkDark);
    doc.setFont('helvetica', 'bold');

    doc.text(patientName.toUpperCase(), boxX + 10, boxY + 9.5);
    doc.text(data.patientCpf || '---.---.---.--', boxX + 108, boxY + 9.5);
    doc.text(specialty.toUpperCase(), boxX + 10, boxY + 18.5);
    doc.text(format(month, 'MMMM / yyyy', { locale: ptBR }).toUpperCase(), boxX + 108, boxY + 18.5);

    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    doc.setFont('helvetica', 'bold');
    doc.text(`PROFISSIONAL RESPONSÁVEL: ${doctorName.toUpperCase()}`, pageWidth / 2, boxY + 30.5, { align: 'center' });

    const currentY = boxY + 34;

    const monthStart = startOfMonth(month);
    const monthEnd = endOfMonth(month);
    const allDays = eachDayOfInterval({ start: monthStart, end: monthEnd });

    const relevantDays = allDays.filter(day => {
        const dayOfWeek = getDay(day);
        return scheduleDays.some(d => dayNamesMap[d] === dayOfWeek);
    });

    const tableData = relevantDays.map((day, index) => [
        index + 1,
        format(day, 'dd/MM/yyyy (EEEE)', { locale: ptBR }),
        '[  ]',
        '[  ]',
        '_______________________'
    ]);

    const tableWidth = 182;
    autoTable(doc, {
        startY: currentY + 1,
        margin: { left: (pageWidth - tableWidth) / 2, bottom: 18 },
        tableWidth: tableWidth,
        head: [['#', 'Data da Sessão', 'Pagamento', 'Presença', 'Assinatura do Paciente']],
        body: tableData,
        theme: 'grid',
        headStyles: {
            fillColor: TRILHACARE_PDF_COLORS.tableHeadFill,
            textColor: [255, 255, 255],
            fontSize: 8.5,
            fontStyle: 'bold',
            halign: 'center'
        },
        alternateRowStyles: { fillColor: TRILHACARE_PDF_COLORS.alternateRow },
        styles: {
            fontSize: 8,
            cellPadding: 5,
            valign: 'middle',
            lineColor: TRILHACARE_PDF_COLORS.border
        },
        columnStyles: {
            0: { cellWidth: 8, halign: 'center' },
            1: { cellWidth: 42, halign: 'center' },
            2: { cellWidth: 20, halign: 'center' },
            3: { cellWidth: 20, halign: 'center' },
            4: { cellWidth: 92, halign: 'center' }
        },
        willDrawCell: (cellData) => {
            if (cellData.row.index > 22) {
                doc.setFontSize(7);
            }
        }
    });

    drawTrilhaCarePdfFooters(doc);

    const blob = doc.output('blob');
    const url = URL.createObjectURL(blob);
    window.open(url, '_blank');
};
