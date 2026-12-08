import { supabase } from '../services/supabase';

export const DEFAULT_SESSION_PRICE = 15;

export const EXEMPTION_REASONS = [
    'Bolsa Família',
    'LOAS',
    'CadÚnico',
    'Encaminhamento SUS'
] as const;

export type ExemptionReason = typeof EXEMPTION_REASONS[number];

export const extractExemptionReason = (notes?: string | null, isSus?: boolean): string | null => {
    if (notes) {
        const match = notes.match(/\[ISENÇÃO:\s*([^\]]+)\]/i);
        if (match && match[1]) {
            return match[1].trim();
        }
    }
    if (isSus) return 'Encaminhamento SUS';
    return null;
};

export const applyExemptionReasonToNotes = (notes: string | null | undefined, reason: string | null): string => {
    const cleaned = (notes || '').replace(/\s*\[ISENÇÃO:\s*[^\]]+\]/gi, '').trim();
    if (!reason) return cleaned;
    return cleaned ? `${cleaned}\n[ISENÇÃO: ${reason}]` : `[ISENÇÃO: ${reason}]`;
};

/**
 * Rebalanceia os pagamentos (créditos) de um plano de tratamento.
 * Regra da clínica:
 * - Taxa padrão: R$ 15 por sessão (ou pricePerSession configurado no plano).
 * - Avaliações nunca consomem crédito.
 * - Faltas (com OU sem justificativa) NUNCA consomem crédito — qualquer valor pago
 *   nessa semana/mês é transferido automaticamente para a próxima sessão realizada/agendada.
 */
export const rebalancePayments = async (planId: string, pricePerSession: number) => {
    try {
        const effectivePrice = pricePerSession > 0 ? pricePerSession : DEFAULT_SESSION_PRICE;

        // 1. Buscar todos os pagamentos (créditos) registrados no plano
        const { data: payments, error: payError } = await supabase
            .from('therapy_payments')
            .select('id, amount')
            .eq('plan_id', planId)
            .order('payment_date', { ascending: true });

        if (payError) throw payError;
        const totalFunds = payments?.reduce((sum, p) => sum + Number(p.amount), 0) || 0;

        // 2. Buscar TODOS os agendamentos do plano para limpar alocações antigas (inclusive de faltas!)
        const { data: allPlanApts, error: aptsError } = await supabase
            .from('appointments')
            .select('id, date, attendance_status, status, type')
            .is('deleted_at', null)
            .eq('treatment_plan_id', planId)
            .in('type', ['Sessão', 'Avaliação', 'Primeira Consulta', 'Retorno'])
            .order('date', { ascending: true });

        if (aptsError) throw aptsError;

        const allAptIds = (allPlanApts || []).map(a => a.id);
        if (allAptIds.length > 0) {
            // Limpa alocações antigas de TODOS os agendamentos (liberando saldo de qualquer sessão que virou falta!)
            await supabase.from('payment_allocations').delete().in('appointment_id', allAptIds);
            await supabase.from('appointments').update({ is_paid: false }).in('id', allAptIds);
        }

        // 3. Filtrar sessões elegíveis:
        //    - Exclui canceladas e QUALQUER falta (missed, justified, absent, absent_justified)
        //    - Prioriza sessões já com Presença ('attended') em ordem cronológica;
        //      em seguida, aloca o saldo restante nas próximas sessões agendadas.
        const isAbsenceOrCancelled = (apt: any) =>
            ['missed', 'justified', 'cancelled'].includes(apt.attendance_status || '') ||
            ['absent', 'absent_justified', 'cancelled'].includes(apt.status || '');

        const activeApts = (allPlanApts || []).filter(apt => !isAbsenceOrCancelled(apt));
        const attendedApts = activeApts.filter(apt => apt.attendance_status === 'attended');
        const upcomingApts = activeApts.filter(apt => apt.attendance_status !== 'attended');
        const orderedEligibleApts = [...attendedApts, ...upcomingApts];

        if (totalFunds <= 0 || orderedEligibleApts.length === 0) {
            // Avaliações continuam isentas/pagas
            const evalIds = orderedEligibleApts.filter(a => a.type === 'Avaliação').map(a => a.id);
            if (evalIds.length > 0) {
                await supabase.from('appointments').update({ is_paid: true }).in('id', evalIds);
            }
            return { success: true, balance: totalFunds };
        }

        let remainingBudget = totalFunds;
        const newAllocations: Array<{ payment_id: string; appointment_id: string; amount: number }> = [];
        const appointmentsToMarkPaid: string[] = [];

        let paymentIdx = 0;
        let currentPayRemaining = Number(payments[paymentIdx]?.amount || 0);

        for (const apt of orderedEligibleApts) {
            if (apt.type === 'Avaliação') {
                appointmentsToMarkPaid.push(apt.id);
                continue;
            }

            if (remainingBudget <= 0.01) continue;

            let aptCostRemaining = effectivePrice;
            while (aptCostRemaining > 0 && paymentIdx < payments.length) {
                const allocationFromThisPayment = Math.min(currentPayRemaining, aptCostRemaining);
                if (allocationFromThisPayment > 0) {
                    newAllocations.push({
                        payment_id: payments[paymentIdx].id,
                        appointment_id: apt.id,
                        amount: allocationFromThisPayment
                    });
                    currentPayRemaining -= allocationFromThisPayment;
                    aptCostRemaining -= allocationFromThisPayment;
                    remainingBudget -= allocationFromThisPayment;
                }
                if (currentPayRemaining <= 0.001) {
                    paymentIdx++;
                    currentPayRemaining = Number(payments[paymentIdx]?.amount || 0);
                }
            }

            if (aptCostRemaining <= 0.01) {
                appointmentsToMarkPaid.push(apt.id);
            }
        }

        if (newAllocations.length > 0) {
            await supabase.from('payment_allocations').insert(newAllocations);
        }

        if (appointmentsToMarkPaid.length > 0) {
            await supabase.from('appointments').update({ is_paid: true }).in('id', appointmentsToMarkPaid);
        }

        return { success: true, balance: Math.max(0, parseFloat(remainingBudget.toFixed(2))) };
    } catch (error: any) {
        console.error('Error rebalancing payments:', error);
        throw error;
    }
};
