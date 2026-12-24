import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { Appointment } from '../types';
import { format, parseISO, isSameMonth } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { arePdfAssetsReady, ensurePdfAssets, drawTrilhaCarePdfHeader, drawTrilhaCarePdfFooters, openTrilhaCarePdf, preOpenPdfTab, TRILHACARE_PDF_COLORS } from './pdfBranding';

export const generateMonthlyReport = async (appointments: Appointment[], currentDate: Date) => {
    const monthlyAppointments = appointments.filter(apt => {
        const aptDate = parseISO(apt.date);
        return isSameMonth(aptDate, currentDate);
    }).sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

    if (monthlyAppointments.length === 0) {
        alert('Não há agendamentos para gerar o relatório neste mês.');
        return;
    }

    const assetsReady = arePdfAssetsReady();
    const pdfTab = assetsReady ? null : preOpenPdfTab();
    try {
        if (!assetsReady) await ensurePdfAssets();
    const doc = new jsPDF();
    const reportTitle = format(currentDate, 'MMMM yyyy', { locale: ptBR }).toUpperCase();

    const headerBottomY = drawTrilhaCarePdfHeader(doc, {
        title: 'Relatório Mensal de Sessões',
        subtitle: `REFERÊNCIA: ${reportTitle}`
    });

    const totalSessions = monthlyAppointments.length;
    const attended = monthlyAppointments.filter(a => a.attendance_status === 'attended').length;
    const missed = monthlyAppointments.filter(a => a.attendance_status === 'missed').length;
    const justified = monthlyAppointments.filter(a => a.attendance_status === 'justified').length;
    const pending = totalSessions - attended - missed - justified;

    doc.setFontSize(9.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...TRILHACARE_PDF_COLORS.inkDark);
    doc.text(
        `Total: ${totalSessions}   |   Realizadas: ${attended}   |   Faltas: ${missed}   |   Justificadas: ${justified}   |   Pendentes: ${pending}`,
        14,
        headerBottomY + 4
    );

    const tableColumn = ["Data", "Horário", "Paciente", "Pagamento", "Status", "Plano/Esp."];
    const tableRows: any[] = [];

    monthlyAppointments.forEach(apt => {
        const date = format(parseISO(apt.date), 'dd/MM/yyyy');
        const time = format(parseISO(apt.date), 'HH:mm');
        const patient = apt.patients?.name || 'N/A';
        const payment = apt.is_paid ? 'Sim' : 'Não';

        let status = 'Agendado';
        if (apt.attendance_status === 'attended') status = 'Realizada';
        else if (apt.attendance_status === 'missed') status = 'Falta';
        else if (apt.attendance_status === 'justified') status = 'Justificada';

        if (apt.type === 'Avaliação') {
            status = `Avaliação (${status})`;
        }

        const specialty = apt.specialty?.name || '-';
        tableRows.push([date, time, patient, payment, status, specialty]);
    });

    autoTable(doc, {
        head: [tableColumn],
        body: tableRows,
        startY: headerBottomY + 8,
        theme: 'grid',
        headStyles: {
            fillColor: TRILHACARE_PDF_COLORS.tableHeadFill,
            textColor: [255, 255, 255],
            fontSize: 9,
            fontStyle: 'bold',
            halign: 'center'
        },
        alternateRowStyles: { fillColor: TRILHACARE_PDF_COLORS.alternateRow },
        styles: {
            fontSize: 8,
            cellPadding: 3.5,
            valign: 'middle',
            lineColor: TRILHACARE_PDF_COLORS.border
        },
        columnStyles: {
            0: { halign: 'center', cellWidth: 22 },
            1: { halign: 'center', cellWidth: 15 },
            2: { cellWidth: 55 },
            3: { halign: 'center', cellWidth: 20 },
            4: { halign: 'center', cellWidth: 22 },
            5: { cellWidth: 48 }
        },
        margin: { bottom: 18 }
    });

    drawTrilhaCarePdfFooters(doc);

        openTrilhaCarePdf(doc, `TrilhaCare_Sessoes_${format(currentDate, 'yyyy-MM')}.pdf`, pdfTab);
    } catch (err) {
        if (pdfTab && !pdfTab.closed) pdfTab.close();
        throw err;
    }
};

export const generatePatientMonthlyReport = async (patientName: string, appointments: Appointment[], currentDate: Date) => {
    const assetsReady = arePdfAssetsReady();
    const pdfTab = assetsReady ? null : preOpenPdfTab();
    try {
        if (!assetsReady) await ensurePdfAssets();
    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.width || 210;

    const monthlyAppointments = appointments.filter(apt => {
        const aptDate = parseISO(apt.date);
        return isSameMonth(aptDate, currentDate);
    }).sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

    const monthTitle = format(currentDate, 'MMMM yyyy', { locale: ptBR }).toUpperCase();
    const headerBottomY = drawTrilhaCarePdfHeader(doc, {
        title: 'Controle Mensal de Sessões',
        subtitle: `REFERÊNCIA: ${monthTitle}`
    });

    const boxWidth = 182;
    const boxX = (pageWidth - boxWidth) / 2;
    const boxY = headerBottomY + 2;
    const boxHeight = 20;

    doc.setDrawColor(...TRILHACARE_PDF_COLORS.border);
    doc.setFillColor(...TRILHACARE_PDF_COLORS.alternateRow);
    doc.roundedRect(boxX, boxY, boxWidth, boxHeight, 3, 3, 'FD');

    doc.setFontSize(8);
    doc.setTextColor(...TRILHACARE_PDF_COLORS.inkMuted);
    doc.setFont('helvetica', 'normal');

    doc.text('PACIENTE', boxX + 10, boxY + 6.5);
    doc.text('CPF', boxX + 85, boxY + 6.5);
    doc.text('MÊS DE REFERÊNCIA', boxX + 125, boxY + 6.5);

    doc.setFontSize(10);
    doc.setTextColor(...TRILHACARE_PDF_COLORS.inkDark);
    doc.setFont('helvetica', 'bold');

    const patientCpf = appointments[0]?.patients?.cpf || '---.---.---.---';
    doc.text(patientName.toUpperCase(), boxX + 10, boxY + 13.5);
    doc.text(patientCpf, boxX + 85, boxY + 13.5);
    doc.text(monthTitle, boxX + 125, boxY + 13.5);

    const tableColumn = ["DATA", "HORÁRIO", "PROF./TIPO", "PAG. (X)", "PRES. (X)", "RUBRICA DO PACIENTE"];
    const tableRows = monthlyAppointments.map(apt => [
        format(parseISO(apt.date), 'dd/MM/yyyy'),
        format(parseISO(apt.date), 'HH:mm'),
        `${apt.doctors?.name || 'Geral'} (${apt.type})`,
        apt.is_paid ? ' [ X ] ' : ' [   ] ',
        apt.attendance_status === 'attended' ? ' [ X ] ' : ' [   ] ',
        '________________________'
    ]);

    autoTable(doc, {
        head: [tableColumn],
        body: tableRows,
        startY: boxY + boxHeight + 7,
        theme: 'grid',
        headStyles: {
            fillColor: TRILHACARE_PDF_COLORS.tableHeadFill,
            textColor: [255, 255, 255],
            fontSize: 8,
            halign: 'center',
            fontStyle: 'bold'
        },
        styles: {
            fontSize: 7.5,
            cellPadding: 5.5,
            valign: 'middle',
            lineColor: TRILHACARE_PDF_COLORS.border
        },
        columnStyles: {
            0: { halign: 'center', cellWidth: 20 },
            1: { halign: 'center', cellWidth: 18 },
            2: { cellWidth: 55 },
            3: { halign: 'center', cellWidth: 20 },
            4: { halign: 'center', cellWidth: 20 },
            5: { halign: 'center' }
        },
        alternateRowStyles: { fillColor: TRILHACARE_PDF_COLORS.alternateRow },
        margin: { bottom: 20 }
    });

    const finalY = (doc as any).lastAutoTable.finalY + 8;
    if (finalY + 18 < doc.internal.pageSize.getHeight() - 16) {
        doc.setFontSize(8.5);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(...TRILHACARE_PDF_COLORS.inkMuted);
        doc.text('OBSERVAÇÕES:', 14, finalY);
        doc.setDrawColor(...TRILHACARE_PDF_COLORS.border);
        doc.line(14, finalY + 5, 196, finalY + 5);
        doc.line(14, finalY + 12, 196, finalY + 12);
    }

    drawTrilhaCarePdfFooters(doc, '* Comprovante de comparecimento e controle financeiro interno — TrilhaCare');

        openTrilhaCarePdf(doc, `TrilhaCare_Sessoes_${patientName.replace(/\s+/g, '_')}.pdf`, pdfTab);
    } catch (err) {
        if (pdfTab && !pdfTab.closed) pdfTab.close();
        throw err;
    }
};

export const generateFinancialDetailedReport = async (params: {
    patientName: string;
    patientCpf: string;
    payments: any[];
    currentDate: Date;
}) => {
    const assetsReady = arePdfAssetsReady();
    const pdfTab = assetsReady ? null : preOpenPdfTab();
    try {
        if (!assetsReady) await ensurePdfAssets();
    const { patientName, patientCpf, payments, currentDate } = params;
    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.width || 210;
    const monthTitle = format(currentDate, 'MMMM yyyy', { locale: ptBR }).toUpperCase();

    const headerBottomY = drawTrilhaCarePdfHeader(doc, {
        title: 'Extrato Financeiro Detalhado',
        subtitle: `REFERÊNCIA: ${monthTitle}`
    });

    const boxY = headerBottomY + 2;
    doc.setDrawColor(...TRILHACARE_PDF_COLORS.border);
    doc.setFillColor(...TRILHACARE_PDF_COLORS.alternateRow);
    doc.roundedRect(14, boxY, pageWidth - 28, 20, 3, 3, 'FD');

    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...TRILHACARE_PDF_COLORS.inkMuted);
    doc.text('PACIENTE', 24, boxY + 6.5);
    doc.text('CPF', 102, boxY + 6.5);
    doc.text('EMISSÃO', 158, boxY + 6.5);

    doc.setFontSize(10);
    doc.setTextColor(...TRILHACARE_PDF_COLORS.inkDark);
    doc.setFont('helvetica', 'bold');
    doc.text(patientName.toUpperCase(), 24, boxY + 13.5);
    doc.text(patientCpf || '---.---.---.--', 102, boxY + 13.5);
    doc.text(format(new Date(), 'dd/MM/yyyy HH:mm'), 158, boxY + 13.5);

    const tableColumn = ["Data Pagamento", "Valor", "Método", "Detalhamento das Sessões Quitadas"];
    const tableRows = payments.map(pay => {
        const date = pay.payment_date ? format(parseISO(pay.payment_date), 'dd/MM/yyyy') : 'N/A';
        const amount = `R$ ${Number(pay.amount).toFixed(2)}`;
        const method = pay.payment_method === 'pix' ? 'Pix' :
            (pay.payment_method === 'card' || pay.payment_method === 'credito' || pay.payment_method === 'debito') ? 'Cartão' :
                (pay.payment_method === 'dinheiro' ? 'Dinheiro' : pay.payment_method || 'N/A');

        const breakdown = pay.allocations?.map((alloc: any) => {
            if (!alloc.appointment || !alloc.appointment.date) return `R$ ${Number(alloc.amount).toFixed(2)} (Sessão s/ data)`;
            try {
                const aptDate = format(parseISO(alloc.appointment.date), 'dd/MM/yyyy');
                const dayName = format(parseISO(alloc.appointment.date), 'EEEE', { locale: ptBR });
                return `R$ ${Number(alloc.amount).toFixed(2)} (${dayName}, ${aptDate})`;
            } catch {
                return `R$ ${Number(alloc.amount).toFixed(2)} (Data inválida)`;
            }
        }).join('\n') || 'Pagamento avulso / Crédito';

        return [date, amount, method, breakdown];
    });

    autoTable(doc, {
        head: [tableColumn],
        body: tableRows,
        startY: boxY + 26,
        theme: 'grid',
        headStyles: {
            fillColor: TRILHACARE_PDF_COLORS.tableHeadFill,
            textColor: [255, 255, 255],
            fontSize: 9,
            halign: 'center',
            fontStyle: 'bold'
        },
        alternateRowStyles: { fillColor: TRILHACARE_PDF_COLORS.alternateRow },
        styles: {
            fontSize: 8,
            cellPadding: 5.5,
            valign: 'middle',
            lineColor: TRILHACARE_PDF_COLORS.border
        },
        columnStyles: {
            0: { halign: 'center', cellWidth: 30 },
            1: { halign: 'center', cellWidth: 25 },
            2: { halign: 'center', cellWidth: 25 },
            3: { cellWidth: 102 }
        },
        margin: { bottom: 18 }
    });

    drawTrilhaCarePdfFooters(doc);

        openTrilhaCarePdf(doc, `TrilhaCare_Extrato_${patientName.replace(/\s+/g, '_')}.pdf`, pdfTab);
    } catch (err) {
        if (pdfTab && !pdfTab.closed) pdfTab.close();
        throw err;
    }
};
