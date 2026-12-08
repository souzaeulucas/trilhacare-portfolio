import React, { useState, useEffect, useMemo } from 'react';
import { supabase } from '../../services/supabase';
import { useToast } from '../../contexts/ToastContext';
import { TreatmentPlan } from '../../types';
import {
    X, Calendar, DollarSign, CheckCircle2, ChevronLeft, ChevronRight,
    Search, ChevronDown, ShieldCheck, AlertCircle, Wallet, Plus
} from 'lucide-react';
import { format, startOfWeek, endOfWeek, addWeeks, subWeeks, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import Portal from '../Portal';
import {
    rebalancePayments,
    DEFAULT_SESSION_PRICE,
    extractExemptionReason
} from '../../services/paymentService';

interface FinancialControlModalProps {
    isOpen: boolean;
    onClose: () => void;
    onBackdropClick?: () => void;
}

interface EnhancedPlan extends TreatmentPlan {
    sessions?: any[];
    payments?: any[];
    total_paid?: number;
    balance?: number;
    patientName?: string;
    specialtyName?: string;
}

const getPlanFinancialSummary = (plan: EnhancedPlan) => {
    const isExempt = plan.is_paying === false;
    const exemptionReason = isExempt ? (extractExemptionReason(plan.notes, plan.is_sus) || 'Isento') : null;
    const unitPrice = isExempt ? 0 : (plan.price_per_session && plan.price_per_session > 0 ? plan.price_per_session : DEFAULT_SESSION_PRICE);

    const attendedApts = (plan.sessions || []).filter(a => a.attendance_status === 'attended');
    const billableAttendedApts = attendedApts.filter(a => a.type !== 'Avaliação');
    const totalPaid = (plan.payments || []).reduce((sum, p) => sum + Number(p.amount), 0);
    const totalCost = isExempt ? 0 : billableAttendedApts.length * unitPrice;
    const balance = isExempt ? 0 : parseFloat((totalPaid - totalCost).toFixed(2));
    const sessionsBalance = unitPrice > 0 ? Math.round(balance / unitPrice) : 0;

    const status: 'exempt' | 'pending' | 'credit' | 'ok' = isExempt
        ? 'exempt'
        : balance < -0.01
            ? 'pending'
            : balance > 0.01
                ? 'credit'
                : 'ok';

    return {
        isExempt,
        exemptionReason,
        unitPrice,
        attendedApts,
        billableAttendedCount: billableAttendedApts.length,
        totalPaid,
        totalCost,
        balance,
        sessionsBalance,
        status
    };
};

const FinancialAccordionItem = ({
    plan,
    onQuickPay,
    payingPlanId
}: {
    plan: EnhancedPlan;
    onQuickPay: (plan: EnhancedPlan, amount: number, method: string) => void;
    payingPlanId: string | null;
}) => {
    const [isOpen, setIsOpen] = useState(false);
    const [quickMethod, setQuickMethod] = useState<'pix' | 'dinheiro' | 'credito' | 'debito'>('pix');

    const summary = getPlanFinancialSummary(plan);
    const isBusy = payingPlanId === plan.id;

    return (
        <div className="glass-card rounded-2xl overflow-hidden transition-all mb-3 group">
            {/* Header */}
            <div
                onClick={() => setIsOpen(!isOpen)}
                className="p-4 md:p-5 flex items-center justify-between gap-4 cursor-pointer hover:bg-white/60 transition-colors"
            >
                <div className="flex items-center gap-3.5 min-w-0">
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                        summary.status === 'exempt'
                            ? 'bg-blue-100/90 text-blue-600'
                            : summary.status === 'pending'
                                ? 'bg-rose-100/90 text-rose-600'
                                : 'bg-emerald-100/90 text-emerald-600'
                    }`}>
                        {summary.status === 'exempt' ? <ShieldCheck size={20} /> : <DollarSign size={20} />}
                    </div>
                    <div className="min-w-0">
                        <h3 className="font-extrabold text-slate-900 text-sm md:text-base capitalize tracking-tight truncate">
                            {plan.patient?.name?.toLowerCase()}
                        </h3>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                            {summary.status === 'exempt' ? (
                                <span className="text-[9px] font-bold px-2 py-0.5 rounded-md border uppercase tracking-wider bg-blue-50 text-blue-700 border-blue-200">
                                    Isento • {summary.exemptionReason}
                                </span>
                            ) : summary.status === 'pending' ? (
                                <span className="text-[9px] font-bold px-2 py-0.5 rounded-md border uppercase tracking-wider bg-rose-50 text-rose-700 border-rose-200">
                                    Pendente: R$ {Math.abs(summary.balance).toFixed(2).replace('.', ',')} ({Math.abs(summary.sessionsBalance)} {Math.abs(summary.sessionsBalance) === 1 ? 'sessão' : 'sessões'})
                                </span>
                            ) : summary.status === 'credit' ? (
                                <span className="text-[9px] font-bold px-2 py-0.5 rounded-md border uppercase tracking-wider bg-teal-50 text-teal-700 border-teal-200">
                                    Crédito: +R$ {summary.balance.toFixed(2).replace('.', ',')} (+{summary.sessionsBalance} {summary.sessionsBalance === 1 ? 'sessão' : 'sessões'})
                                </span>
                            ) : (
                                <span className="text-[9px] font-bold px-2 py-0.5 rounded-md border uppercase tracking-wider bg-emerald-50 text-emerald-700 border-emerald-200">
                                    Em dia
                                </span>
                            )}

                            <span className="text-[9px] text-slate-500 font-semibold bg-white/80 px-2 py-0.5 rounded-md border border-slate-200/70">
                                {plan.specialty?.name || 'Terapia'}
                            </span>
                            <span className="text-[9.5px] text-slate-400 font-semibold">
                                {summary.attendedApts.length} {summary.attendedApts.length === 1 ? 'presença' : 'presenças'}
                            </span>
                        </div>
                    </div>
                </div>

                <div className="flex items-center gap-4 shrink-0">
                    {!summary.isExempt && (
                        <div className="text-right hidden sm:block">
                            <p className="text-[9px] font-bold text-slate-400 uppercase tracking-wider mb-0.5">Total Pago</p>
                            <p className={`font-extrabold text-sm ${summary.status === 'pending' ? 'text-rose-600' : 'text-emerald-600'}`}>
                                R$ {summary.totalPaid.toFixed(2).replace('.', ',')}
                            </p>
                        </div>
                    )}
                    <div className={`p-2 rounded-xl border border-slate-200/70 transition-all ${isOpen ? 'bg-teal-50 text-teal-600 border-teal-200 rotate-180' : 'bg-white/80 text-slate-400'}`}>
                        <ChevronDown size={17} />
                    </div>
                </div>
            </div>

            {/* Body */}
            {isOpen && (
                <div className="border-t border-slate-200/60 bg-slate-50/50 p-4 md:p-5 space-y-4 animate-in slide-in-from-top-2">
                    {/* Lançamento Rápido (apenas para Pagantes) */}
                    {!summary.isExempt && (
                        <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div>
                                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1.5 flex items-center gap-1.5">
                                    <Wallet size={12} className="text-teal-600" />
                                    Registrar pagamento rápido (R$ {summary.unitPrice}/sessão)
                                </p>
                                <div className="flex flex-wrap gap-1.5">
                                    {[1, 2, 3, 4].map(qty => {
                                        const val = qty * summary.unitPrice;
                                        return (
                                            <button
                                                key={qty}
                                                disabled={isBusy}
                                                onClick={() => onQuickPay(plan, val, quickMethod)}
                                                className="px-2.5 py-1.5 rounded-lg bg-teal-50 hover:bg-teal-600 text-teal-700 hover:text-white border border-teal-200/80 text-[10px] font-bold transition-all cursor-pointer disabled:opacity-50 flex items-center gap-1"
                                            >
                                                <Plus size={10} />
                                                {qty === 4 ? `4/Mês (R$ ${val})` : `${qty}x (R$ ${val})`}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                            <div className="flex bg-slate-100 p-1 rounded-lg self-start sm:self-center">
                                {(['pix', 'dinheiro', 'credito', 'debito'] as const).map(m => (
                                    <button
                                        key={m}
                                        onClick={() => setQuickMethod(m)}
                                        className={`px-2 py-1 rounded text-[9px] font-bold uppercase transition-all cursor-pointer ${quickMethod === m ? 'bg-white text-teal-700 shadow-2xs' : 'text-slate-500 hover:text-slate-800'}`}
                                    >
                                        {m === 'credito' ? 'Créd.' : m === 'debito' ? 'Déb.' : m === 'dinheiro' ? 'Din.' : 'Pix'}
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* Tabela de presenças */}
                    <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white">
                        <table className="w-full text-left">
                            <thead className="bg-slate-50 border-b border-slate-100">
                                <tr>
                                    <th className="px-4 py-2.5 text-[9px] font-bold text-slate-400 uppercase tracking-wider">Data</th>
                                    <th className="px-4 py-2.5 text-[9px] font-bold text-slate-400 uppercase tracking-wider">Status</th>
                                    <th className="px-4 py-2.5 text-[9px] font-bold text-slate-400 uppercase tracking-wider text-right">Valor</th>
                                    <th className="px-4 py-2.5 text-[9px] font-bold text-slate-400 uppercase tracking-wider text-right">Situação</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {summary.attendedApts.map((apt: any) => {
                                    const allocated = apt.allocations?.reduce((sum: number, a: any) => sum + (a.amount || 0), 0) || 0;
                                    const method = apt.allocations?.[0]?.payment?.payment_method;

                                    return (
                                        <tr key={apt.id} className="hover:bg-slate-50/50 transition-colors">
                                            <td className="px-4 py-2.5 text-xs font-semibold text-slate-700">
                                                {format(parseISO(apt.date), 'dd/MM/yyyy')}
                                            </td>
                                            <td className="px-4 py-2.5">
                                                <span className="text-[8.5px] font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-700 uppercase tracking-wider">Presença</span>
                                            </td>
                                            <td className="px-4 py-2.5 text-xs font-semibold text-slate-500 text-right">
                                                {summary.isExempt || apt.type === 'Avaliação' ? 'R$ 0,00' : `R$ ${summary.unitPrice.toFixed(2).replace('.', ',')}`}
                                            </td>
                                            <td className="px-4 py-2.5 text-right">
                                                {summary.isExempt ? (
                                                    <span className="text-[9px] font-bold text-blue-600 uppercase tracking-wider bg-blue-50 px-2 py-0.5 rounded border border-blue-100">
                                                        Isento
                                                    </span>
                                                ) : apt.type === 'Avaliação' ? (
                                                    <span className="text-[9px] font-bold text-emerald-600 uppercase tracking-wider bg-emerald-50 px-2 py-0.5 rounded border border-emerald-100">
                                                        Avaliação
                                                    </span>
                                                ) : allocated >= summary.unitPrice - 0.01 ? (
                                                    <div className="flex flex-col items-end">
                                                        <span className="text-xs font-bold text-emerald-600">Pago (R$ {allocated})</span>
                                                        {method && <span className="text-[8px] font-semibold text-slate-400 uppercase">{method}</span>}
                                                    </div>
                                                ) : (
                                                    <span className="text-[9px] font-bold text-rose-600 uppercase tracking-wider bg-rose-50 px-2 py-0.5 rounded border border-rose-100">
                                                        Pendente
                                                    </span>
                                                )}
                                            </td>
                                        </tr>
                                    );
                                })}
                                {summary.attendedApts.length === 0 && (
                                    <tr>
                                        <td colSpan={4} className="px-4 py-8 text-center">
                                            <div className="flex flex-col items-center gap-1.5 opacity-60">
                                                <Calendar size={20} className="text-slate-400" />
                                                <p className="text-xs font-medium text-slate-500">Nenhuma presença registrada ainda.</p>
                                            </div>
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}
        </div>
    );
};

const FinancialControlModal: React.FC<FinancialControlModalProps> = ({ isOpen, onClose, onBackdropClick }) => {
    const { addToast } = useToast();
    const [currentDate, setCurrentDate] = useState(new Date());
    const [plans, setPlans] = useState<EnhancedPlan[]>([]);
    const [loading, setLoading] = useState(false);
    const [payingPlanId, setPayingPlanId] = useState<string | null>(null);
    const [searchTerm, setSearchTerm] = useState('');
    const [filterStatus, setFilterStatus] = useState<'todos' | 'pending' | 'ok' | 'exempt'>('todos');
    const [filterSpecialty, setFilterSpecialty] = useState<'todas' | 'Fisioterapia' | 'Psicologia'>('todas');

    const weekStart = startOfWeek(currentDate, { locale: ptBR });
    const weekEnd = endOfWeek(currentDate, { locale: ptBR });

    const fetchWeeklyData = async () => {
        setLoading(true);
        try {
            const { data: weekApts, error: aptError } = await supabase
                .from('appointments')
                .select('treatment_plan_id').is('deleted_at', null)
                .in('type', ['Sessão', 'Primeira Consulta', 'Retorno', 'Avaliação'])
                .gte('date', weekStart.toISOString())
                .lte('date', weekEnd.toISOString());

            if (aptError) throw aptError;

            const planIds = Array.from(new Set(weekApts?.map((a: any) => a.treatment_plan_id).filter(Boolean)));

            if (planIds.length === 0) {
                setPlans([]);
                setLoading(false);
                return;
            }

            const { data: plansData, error: planError } = await supabase
                .from('treatment_plans')
                .select(`
                    *,
                    patient:patients(name),
                    specialty:specialties(name),
                    sessions:appointments(
                        id, date, status, attendance_status, type,
                        allocations:payment_allocations(amount, payment:therapy_payments(payment_method))
                    ),
                    payments:therapy_payments(amount, payment_method)
                `)
                .in('id', planIds)
                .order('created_at', { ascending: false });

            if (planError) throw planError;
            setPlans(plansData as any || []);
        } catch (error: any) {
            console.error('Error fetching data:', error);
            addToast('Erro ao carregar dados financeiros.', 'error');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (isOpen) {
            fetchWeeklyData();
        }
    }, [isOpen, currentDate]);

    const handleQuickPay = async (plan: EnhancedPlan, amount: number, method: string) => {
        setPayingPlanId(plan.id);
        try {
            const unitPrice = plan.price_per_session && plan.price_per_session > 0 ? plan.price_per_session : DEFAULT_SESSION_PRICE;
            if (!plan.price_per_session || plan.price_per_session <= 0) {
                await supabase.from('treatment_plans').update({ price_per_session: unitPrice }).eq('id', plan.id);
            }

            const { error } = await supabase.from('therapy_payments').insert([{
                plan_id: plan.id,
                amount,
                payment_method: method,
                payment_date: format(new Date(), 'yyyy-MM-dd'),
                notes: `Pagamento rápido de R$ ${amount} via ${method}`
            }]);
            if (error) throw error;

            await rebalancePayments(plan.id, unitPrice);
            addToast(`Pagamento de R$ ${amount} registrado!`, 'success');
            await fetchWeeklyData();
        } catch (err: any) {
            addToast(`Erro ao registrar pagamento: ${err.message}`, 'error');
        } finally {
            setPayingPlanId(null);
        }
    };

    // Totais gerais contabilizando todos os pacientes (pagantes, devedores e isentos)
    const totals = useMemo(() => {
        let totalReceived = 0;
        let totalPending = 0;
        let pendingCount = 0;
        let okCount = 0;
        let exemptCount = 0;

        plans.forEach(p => {
            const s = getPlanFinancialSummary(p);
            if (s.status === 'exempt') {
                exemptCount++;
            } else {
                totalReceived += s.totalPaid;
                if (s.status === 'pending') {
                    totalPending += Math.abs(s.balance);
                    pendingCount++;
                } else {
                    okCount++;
                }
            }
        });

        return { totalReceived, totalPending, pendingCount, okCount, exemptCount };
    }, [plans]);

    const filteredPlans = useMemo(() => {
        return plans.filter(p => {
            const s = getPlanFinancialSummary(p);
            const matchesSearch = (p.patient?.name || '').toLowerCase().includes(searchTerm.toLowerCase());
            const specName = p.specialty?.name || '';
            const matchesSpecialty = filterSpecialty === 'todas' || specName.includes(filterSpecialty);
            const matchesStatus =
                filterStatus === 'todos' ||
                (filterStatus === 'pending' && s.status === 'pending') ||
                (filterStatus === 'ok' && (s.status === 'ok' || s.status === 'credit')) ||
                (filterStatus === 'exempt' && s.status === 'exempt');

            return matchesSearch && matchesSpecialty && matchesStatus;
        });
    }, [plans, searchTerm, filterSpecialty, filterStatus]);

    useEffect(() => {
        const handleEsc = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        if (isOpen) window.addEventListener('keydown', handleEsc);
        return () => window.removeEventListener('keydown', handleEsc);
    }, [isOpen, onClose]);

    if (!isOpen) return null;

    return (
        <Portal>
            <div
                className="fixed inset-0 glass-modal-backdrop lumen-backdrop-enter flex items-center justify-center z-[9999] p-4"
                onClick={(e) => {
                    if (e.target === e.currentTarget) {
                        if (onBackdropClick) onBackdropClick();
                        else onClose();
                    }
                }}
            >
                <div className="glass-modal lumen-modal-enter rounded-3xl w-full max-w-4xl h-[86vh] flex flex-col overflow-hidden">
                    {/* Header */}
                    <div className="px-6 py-4 flex items-center justify-between glass-modal-header">
                        <div>
                            <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
                                <DollarSign className="text-teal-600" size={20} />
                                Controle Financeiro & Isenções
                            </h2>
                            <p className="text-slate-500 text-xs font-medium">
                                Acompanhe créditos, cobranças pendentes e pacientes isentos da semana
                            </p>
                        </div>
                        <button onClick={onClose} className="p-2 bg-white/80 hover:bg-rose-50 border border-slate-200/70 rounded-xl transition-all text-slate-400 hover:text-rose-500 cursor-pointer">
                            <X size={18} />
                        </button>
                    </div>

                    {/* Navegação de Semana + Resumo Numérico */}
                    <div className="px-6 py-3.5 bg-white/50 border-b border-slate-200/60 space-y-3">
                        <div className="flex items-center justify-between">
                            <button onClick={() => setCurrentDate(subWeeks(currentDate, 1))} className="p-1.5 bg-white hover:bg-teal-50 rounded-xl transition-colors text-slate-500 hover:text-teal-700 border border-slate-200/70 cursor-pointer">
                                <ChevronLeft size={18} />
                            </button>
                            <div className="text-center">
                                <p className="text-[9.5px] font-bold text-slate-400 uppercase tracking-widest">Semana de Referência</p>
                                <p className="text-sm font-extrabold text-slate-800">
                                    {format(weekStart, "dd 'de' MMM", { locale: ptBR })} – {format(weekEnd, "dd 'de' MMM", { locale: ptBR })}
                                </p>
                            </div>
                            <button onClick={() => setCurrentDate(addWeeks(currentDate, 1))} className="p-1.5 bg-white hover:bg-teal-50 rounded-xl transition-colors text-slate-500 hover:text-teal-700 border border-slate-200/70 cursor-pointer">
                                <ChevronRight size={18} />
                            </button>
                        </div>

                        <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
                            <div className="bg-white/80 rounded-xl p-2.5 border border-slate-200/70">
                                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Recebido (Planos)</p>
                                <p className="text-base font-extrabold text-emerald-600">R$ {totals.totalReceived.toFixed(2).replace('.', ',')}</p>
                            </div>
                            <div className="bg-rose-50/75 rounded-xl p-2.5 border border-rose-200/70">
                                <p className="text-[9px] font-bold text-rose-500 uppercase tracking-wider">A Cobrar ({totals.pendingCount})</p>
                                <p className="text-base font-extrabold text-rose-600">R$ {totals.totalPending.toFixed(2).replace('.', ',')}</p>
                            </div>
                            <div className="bg-teal-50/75 rounded-xl p-2.5 border border-teal-200/70">
                                <p className="text-[9px] font-bold text-teal-600 uppercase tracking-wider">Em Dia / Crédito</p>
                                <p className="text-base font-extrabold text-teal-700">{totals.okCount} pacientes</p>
                            </div>
                            <div className="bg-blue-50/75 rounded-xl p-2.5 border border-blue-200/70">
                                <p className="text-[9px] font-bold text-blue-600 uppercase tracking-wider">Isentos (SUS/Soc.)</p>
                                <p className="text-base font-extrabold text-blue-700">{totals.exemptCount} pacientes</p>
                            </div>
                        </div>
                    </div>

                    {/* Filtros */}
                    <div className="px-6 py-3 bg-white/70 border-b border-slate-200/60 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex-1 min-w-[200px] max-w-xs relative">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
                            <input
                                type="text"
                                placeholder="Buscar paciente..."
                                className="w-full pl-9 pr-3 py-2 bg-white rounded-xl text-xs font-semibold outline-none border border-slate-200/80 focus:border-teal-500 transition-all"
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                            />
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                            <div className="flex glass-pill p-0.5 rounded-xl">
                                {[
                                    { id: 'todos', label: `Todos (${plans.length})` },
                                    { id: 'pending', label: `Pendentes (${totals.pendingCount})` },
                                    { id: 'ok', label: `Em dia (${totals.okCount})` },
                                    { id: 'exempt', label: `Isentos (${totals.exemptCount})` }
                                ].map(tab => (
                                    <button
                                        key={tab.id}
                                        onClick={() => setFilterStatus(tab.id as any)}
                                        className={`px-2.5 py-1.5 rounded-lg text-[10px] font-bold transition-all cursor-pointer ${filterStatus === tab.id ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500 hover:text-slate-800'}`}
                                    >
                                        {tab.label}
                                    </button>
                                ))}
                            </div>

                            <div className="flex glass-pill p-0.5 rounded-xl">
                                {(['todas', 'Fisioterapia', 'Psicologia'] as const).map(s => (
                                    <button
                                        key={s}
                                        onClick={() => setFilterSpecialty(s)}
                                        className={`px-2.5 py-1.5 rounded-lg text-[10px] font-bold transition-all cursor-pointer ${filterSpecialty === s ? 'bg-white text-teal-700 shadow-2xs' : 'text-slate-500 hover:text-slate-800'}`}
                                    >
                                        {s === 'todas' ? 'Todas' : s}
                                    </button>
                                ))}
                            </div>
                        </div>
                    </div>

                    {/* Lista */}
                    <div className="flex-1 overflow-y-auto custom-scrollbar p-5 bg-gradient-to-b from-slate-50/40 to-white/60">
                        {loading ? (
                            <div className="flex flex-col items-center justify-center h-full text-slate-400">
                                <div className="w-8 h-8 border-4 border-teal-500 border-t-transparent rounded-full animate-spin mb-3" />
                                <p className="text-xs font-bold uppercase tracking-widest">Carregando controle financeiro...</p>
                            </div>
                        ) : filteredPlans.length === 0 ? (
                            <div className="flex flex-col items-center justify-center h-full text-slate-400">
                                <AlertCircle size={36} className="mb-3 opacity-30" />
                                <p className="text-xs font-semibold text-center px-4">
                                    Nenhum paciente encontrado para este filtro/semana.
                                </p>
                            </div>
                        ) : (
                            <div>
                                {filteredPlans.map((plan) => (
                                    <FinancialAccordionItem
                                        key={plan.id}
                                        plan={plan}
                                        onQuickPay={handleQuickPay}
                                        payingPlanId={payingPlanId}
                                    />
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </Portal>
    );
};

export default FinancialControlModal;
