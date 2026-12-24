import React, { useState, useEffect, useCallback } from 'react';
import { X, Calendar, Activity, RefreshCw, ArrowLeft, ArrowUpRight } from 'lucide-react';
import FormPrimeiraConsulta from '../../components/FormPrimeiraConsulta';
import FormRetorno from '../../components/FormRetorno';
import TherapySessionForm from '../../components/AppointmentForms/TherapySessionForm';
import Portal from '../Portal';

interface AppointmentModalProps {
    isOpen: boolean;
    onClose: () => void;
    mode?: 'create' | 'edit';
    appointmentId?: string;
    initialType?: 'Primeira Consulta' | 'Retorno' | 'Sessão';
    initialData?: any;
    onSuccess?: (highlightId?: string, highlightDate?: string, returnedStatus?: string) => void;
    onBackdropClick?: () => void;
}

type NormalizedAppointmentType = 'primeira consulta' | 'retorno' | 'sessão';

const normalizeAppointmentType = (type?: string): NormalizedAppointmentType => {
    const lower = (type || '').toLowerCase();
    if (lower === 'retorno') return 'retorno';
    if (lower === 'sessão' || lower === 'sessao' || lower === 'avaliação' || lower === 'avaliacao') return 'sessão';
    return 'primeira consulta';
};

const AppointmentModal: React.FC<AppointmentModalProps> = ({
    isOpen,
    onClose,
    mode = 'create',
    initialType,
    initialData,
    onSuccess,
    onBackdropClick
}) => {
    const [step, setStep] = useState<'type-selection' | 'form'>('type-selection');
    const [selectedType, setSelectedType] = useState<string>('');
    const [mountedTypes, setMountedTypes] = useState<NormalizedAppointmentType[]>([]);
    const [dirtyTypes, setDirtyTypes] = useState<NormalizedAppointmentType[]>([]);
    const [activeInitialData, setActiveInitialData] = useState<any>(null);
    const [syncedDraft, setSyncedDraft] = useState<{
        nonce: number;
        patientId: string;
        patientName: string;
        cpf: string;
        phone: string;
        phone2: string;
        birthDate: string;
        is_sus: boolean;
        condition?: string;
        notes: string;
    } | null>(null);

    const primeiraRef = React.useRef<any>(null);
    const retornoRef = React.useRef<any>(null);
    const sessaoRef = React.useRef<any>(null);
    const modalCardRef = React.useRef<HTMLDivElement>(null);

    const captureCurrentFormDraft = useCallback(() => {
        if (!selectedType) return null;
        const currentNormalized = normalizeAppointmentType(selectedType);
        const activeRef = currentNormalized === 'primeira consulta'
            ? primeiraRef
            : currentNormalized === 'retorno'
                ? retornoRef
                : sessaoRef;

        if (!activeRef?.current?.getFormData) return null;
        const data = activeRef.current.getFormData();
        if (!data) return null;

        const hasAnyValue = Boolean(
            data.patientId ||
            data.patientName?.trim() ||
            data.cpf?.trim() ||
            data.phone?.trim() ||
            data.phone2?.trim() ||
            data.birthDate ||
            data.notes?.trim() ||
            data.is_sus
        );
        if (!hasAnyValue) return null;

        return {
            nonce: Date.now(),
            patientId: data.patientId || '',
            patientName: data.patientName || '',
            cpf: data.cpf || '',
            phone: data.phone || '',
            phone2: data.phone2 || '',
            birthDate: data.birthDate || '',
            is_sus: !!data.is_sus,
            condition: data.condition || 'none',
            notes: data.notes || ''
        };
    }, [selectedType]);

    const handleBack = useCallback(() => {
        if (mode === 'edit') {
            onClose();
        } else {
            // Captura os dados atuais apenas se houver algum preenchimento real
            const currentNormalized = normalizeAppointmentType(selectedType);
            const draft = captureCurrentFormDraft();
            if (draft) {
                setSyncedDraft(draft);
                setDirtyTypes(prev => (prev.includes(currentNormalized) ? prev : [...prev, currentNormalized]));
            } else {
                setDirtyTypes(prev => prev.filter(t => t !== currentNormalized));
            }
            setStep('type-selection');
        }
    }, [mode, onClose, captureCurrentFormDraft, selectedType]);

    // Inicializa ou limpa completamente quando o modal abre/fecha
    useEffect(() => {
        if (isOpen) {
            setActiveInitialData(initialData || null);
            setSyncedDraft(null);
            setDirtyTypes([]);
            if (mode === 'create' && !initialType) {
                setStep('type-selection');
                setSelectedType('');
                setMountedTypes([]);
            } else {
                const targetType = initialType || initialData?.type || 'Primeira Consulta';
                const normalized = normalizeAppointmentType(targetType);
                setStep('form');
                setSelectedType(targetType);
                setMountedTypes([normalized]);
            }
        } else {
            // Ao fechar completamente o modal, limpa todos os rascunhos
            setMountedTypes([]);
            setDirtyTypes([]);
            setStep('type-selection');
            setSelectedType('');
            setActiveInitialData(null);
            setSyncedDraft(null);
        }
    }, [isOpen, mode, initialType, initialData]);

    const handleTypeSelect = useCallback((type: string) => {
        const normalized = normalizeAppointmentType(type);
        setMountedTypes(prev => (prev.includes(normalized) ? prev : [...prev, normalized]));
        setSelectedType(type);
        setStep('form');
    }, []);

    const modalHandlersRef = React.useRef({
        step,
        mode,
        handleBack,
        onClose,
        handleTypeSelect
    });

    useEffect(() => {
        modalHandlersRef.current = { step, mode, handleBack, onClose, handleTypeSelect };
    }, [step, mode, handleBack, onClose, handleTypeSelect]);

    // Garante foco dentro do modal quando aberto (mesmo após tab standby / Alt+N)
    useEffect(() => {
        if (!isOpen) return;
        const raf = requestAnimationFrame(() => {
            modalCardRef.current?.focus({ preventScroll: true });
        });
        return () => cancelAnimationFrame(raf);
    }, [isOpen, step]);

    // Atalhos inteligentes no modal (capture phase no document para resistir a standby/foco perdido):
    // - 1 / 2 / 3 (na etapa de seleção): escolhe Primeira Consulta, Retorno ou Sessão
    // - ESC: ignora se submodal (Paciente / Confirmação / DatePicker) estiver aberto.
    //   No formulário (criação): volta para seleção mantendo rascunho; na seleção/edição: fecha completamente.
    // - ENTER: confirma/envia o formulário ativo mesmo após clicar em pills ou selecionar itens de dropdown.
    useEffect(() => {
        if (!isOpen) return;

        const handleKeyDown = (event: KeyboardEvent) => {
            if (document.querySelector('[data-patient-modal="true"], [data-confirm-modal="true"]')) return;
            const { step: curStep, mode: curMode, handleBack: backFn, onClose: closeFn, handleTypeSelect: selectFn } = modalHandlersRef.current;

            if (event.key === 'Escape' || event.key === 'Esc') {
                if (event.defaultPrevented) return;
                if (document.querySelector('[id^="datepicker-dropdown-"]')) return;

                const modalEl = modalCardRef.current;
                const activeEl = document.activeElement as HTMLElement | null;
                if (modalEl?.querySelector('.glass-dropdown') && activeEl && modalEl.contains(activeEl) && ['INPUT', 'TEXTAREA', 'SELECT'].includes(activeEl.tagName)) {
                    return;
                }

                event.preventDefault();
                event.stopPropagation();
                if (curStep === 'form' && curMode === 'create') {
                    backFn();
                } else {
                    closeFn();
                }
                return;
            }

            // Atalhos numéricos 1, 2, 3 na etapa de seleção de tipo
            if (
                curStep === 'type-selection' &&
                curMode === 'create' &&
                !event.ctrlKey &&
                !event.altKey &&
                !event.metaKey &&
                !event.shiftKey
            ) {
                const target = event.target as HTMLElement | null;
                const isTypingTarget = target && (
                    target.tagName === 'INPUT' ||
                    target.tagName === 'TEXTAREA' ||
                    target.tagName === 'SELECT' ||
                    target.isContentEditable
                );
                if (!isTypingTarget) {
                    if (event.key === '1') {
                        event.preventDefault();
                        event.stopPropagation();
                        selectFn('Primeira Consulta');
                        return;
                    }
                    if (event.key === '2') {
                        event.preventDefault();
                        event.stopPropagation();
                        selectFn('Retorno');
                        return;
                    }
                    if (event.key === '3') {
                        event.preventDefault();
                        event.stopPropagation();
                        selectFn('Sessão');
                        return;
                    }
                }
            }

            if (event.key === 'Enter' && curStep === 'form' && !event.defaultPrevented && !event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey) {
                const modalEl = modalCardRef.current;
                if (!modalEl) return;
                if (modalEl.querySelector('.glass-dropdown') || document.querySelector('[id^="datepicker-dropdown-"]')) return;

                const activeEl = document.activeElement as HTMLElement | null;
                if (activeEl && (
                    activeEl.tagName === 'TEXTAREA' ||
                    activeEl.tagName === 'A' ||
                    activeEl.tagName === 'SUMMARY' ||
                    activeEl.closest('.glass-modal-header') ||
                    activeEl.closest('[data-no-enter-submit]')
                )) {
                    return;
                }

                const activeForm = Array.from(modalEl.querySelectorAll('form')).find(
                    (f) => !f.closest('.hidden')
                );
                if (activeForm) {
                    event.preventDefault();
                    activeForm.requestSubmit();
                }
            }
        };

        document.addEventListener('keydown', handleKeyDown, true);
        return () => document.removeEventListener('keydown', handleKeyDown, true);
    }, [isOpen]);

    const handleSwitchType = (newType: string) => {
        const currentNormalized = normalizeAppointmentType(selectedType);
        const nextNormalized = normalizeAppointmentType(newType);
        const draft = captureCurrentFormDraft();

        if (draft) {
            setSyncedDraft(draft);
            setDirtyTypes(prev => (prev.includes(currentNormalized) ? prev : [...prev, currentNormalized]));
        } else {
            setDirtyTypes(prev => prev.filter(t => t !== currentNormalized));
        }

        setMountedTypes(prev => (prev.includes(nextNormalized) ? prev : [...prev, nextNormalized]));
        setSelectedType(newType);
    };

    const handleSuccess = (highlightId?: string, highlightDate?: string, returnedStatus?: string) => {
        setMountedTypes([]);
        setDirtyTypes([]);
        if (onSuccess) onSuccess(highlightId, highlightDate, returnedStatus);
        onClose();
    };

    if (!isOpen) return null;

    const activeNormalized = normalizeAppointmentType(selectedType);

    const typeOptions: Array<{
        type: 'Primeira Consulta' | 'Retorno' | 'Sessão';
        normalized: NormalizedAppointmentType;
        title: string;
        subtitle: string;
        description: string;
        icon: React.ElementType;
        cardClass: string;
        iconBg: string;
        badgeClass: string;
        hoverText: string;
        shortcut: string;
    }> = [
            {
                type: 'Primeira Consulta',
                normalized: 'primeira consulta',
                title: 'Primeira Consulta',
                subtitle: 'Fila & Cadastro Inicial',
                description: 'Inserir paciente na fila de espera por especialidade ou médico.',
                icon: Activity,
                cardClass: 'apt-type-card apt-type-indigo',
                iconBg: 'from-violet-500 to-indigo-600 shadow-indigo-500/30',
                badgeClass: 'bg-indigo-100/80 text-indigo-700 border-indigo-200',
                hoverText: 'group-hover:text-indigo-500',
                shortcut: '1'
            },
            {
                type: 'Retorno',
                normalized: 'retorno',
                title: 'Retorno',
                subtitle: 'Acompanhamento Médico',
                description: 'Agendar previsão de retorno com o profissional ou especialidade.',
                icon: RefreshCw,
                cardClass: 'apt-type-card apt-type-amber',
                iconBg: 'from-amber-500 to-orange-500 shadow-orange-500/30',
                badgeClass: 'bg-amber-100/80 text-amber-700 border-amber-200',
                hoverText: 'group-hover:text-amber-500',
                shortcut: '2'
            },
            {
                type: 'Sessão',
                normalized: 'sessão',
                title: 'Sessão',
                subtitle: 'Terapias & Tratamentos',
                description: 'Psicologia, Fisioterapia e planos semanais de sessões.',
                icon: Calendar,
                cardClass: 'apt-type-card apt-type-teal',
                iconBg: 'from-teal-500 to-emerald-600 shadow-teal-500/30',
                badgeClass: 'bg-teal-100/80 text-teal-700 border-teal-200',
                hoverText: 'group-hover:text-teal-500',
                shortcut: '3'
            }
        ];

    const renderTypeSelection = () => (
        <div className="p-5 md:p-6 relative">
            {/* Cabeçalho compacto */}
            <div className="mb-5 pr-8">
                <h3 className="text-lg md:text-xl font-extrabold text-slate-900 tracking-tight">
                    Novo Agendamento
                </h3>
                <p className="text-slate-500 text-[10px] font-bold uppercase tracking-[0.16em] mt-1">
                    Selecione o tipo de atendimento ou pressione <span className="text-slate-700">1</span>, <span className="text-slate-700">2</span> ou <span className="text-slate-700">3</span>
                </p>
            </div>

            {/* Cards compactos em Liquid Glass / Aurora com animação suave nos ícones */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                {typeOptions.map((opt) => {
                    const Icon = opt.icon;
                    const hasDraft = dirtyTypes.includes(opt.normalized);

                    return (
                        <button
                            key={opt.type}
                            type="button"
                            onClick={() => handleTypeSelect(opt.type)}
                            onMouseMove={(e) => {
                                const rect = e.currentTarget.getBoundingClientRect();
                                e.currentTarget.style.setProperty('--mx', `${e.clientX - rect.left}px`);
                                e.currentTarget.style.setProperty('--my', `${e.clientY - rect.top}px`);
                            }}
                            className={`glass-spotlight ${opt.cardClass} p-5 rounded-2xl hover:-translate-y-1 active:scale-[0.98] group text-left relative overflow-hidden cursor-pointer`}
                        >
                            {/* Ícone decorativo sutil no fundo que amplia suavemente no hover */}
                            <div className="absolute right-3 top-3 opacity-[0.08] group-hover:opacity-[0.18] group-hover:scale-125 group-hover:-rotate-6 transition-all duration-300 pointer-events-none">
                                <Icon size={54} className="text-slate-900" />
                            </div>

                            <div className="flex items-center justify-between mb-4">
                                <div className={`w-10 h-10 rounded-xl bg-gradient-to-br ${opt.iconBg} text-white flex items-center justify-center shadow-lg group-hover:scale-115 group-hover:-rotate-3 transition-all duration-300`}>
                                    <Icon size={19} />
                                </div>
                                <div className="flex items-center gap-1.5 relative z-10">
                                    {hasDraft && (
                                        <span className={`px-2 py-0.5 rounded-full text-[8.5px] font-bold uppercase tracking-wider border ${opt.badgeClass}`}>
                                            Rascunho
                                        </span>
                                    )}
                                    <kbd className="px-1.5 py-0.5 rounded-md bg-white/80 border border-slate-200/80 text-[10px] font-mono font-bold text-slate-500 shadow-2xs">
                                        {opt.shortcut}
                                    </kbd>
                                </div>
                            </div>

                            <h4 className={`text-base font-extrabold text-slate-900 ${opt.hoverText} transition-colors leading-tight`}>
                                {opt.title}
                            </h4>
                            <p className="text-[9.5px] font-bold text-slate-400 uppercase tracking-wider mt-1.5">
                                {opt.subtitle}
                            </p>
                        </button>
                    );
                })}
            </div>
        </div>
    );

    const commonProps = {
        initialData: activeInitialData,
        syncedDraft: mode === 'create' ? syncedDraft : null,
        onSuccess: handleSuccess,
        isModal: true
    };

    const editTypeBadge = activeNormalized === 'primeira consulta'
        ? { label: '1ª Consulta', dot: 'bg-indigo-500', pill: 'edit-badge-indigo' }
        : activeNormalized === 'retorno'
            ? { label: 'Retorno', dot: 'bg-amber-500', pill: 'edit-badge-amber' }
            : { label: 'Sessão', dot: 'bg-teal-500', pill: 'edit-badge-teal' };

    return (
        <Portal>
            <div
                data-appointment-modal="true"
                className="fixed inset-0 z-[9999] flex items-center justify-center p-3 md:p-5 glass-modal-backdrop lumen-backdrop-enter"
                onClick={(e) => {
                    if (e.target === e.currentTarget) {
                        if (onBackdropClick) onBackdropClick();
                        else onClose();
                    }
                }}
            >
                <div
                    ref={modalCardRef}
                    tabIndex={-1}
                    className={`glass-modal lumen-modal-enter w-full overflow-hidden flex flex-col relative transition-all duration-300 max-h-[93vh] outline-none ${step === 'type-selection'
                        ? 'max-w-[660px] rounded-3xl'
                        : 'max-w-4xl rounded-3xl'
                        }`}
                >
                    {/* Reflexo superior Liquid Glass adaptativo */}
                    <div className="absolute inset-x-0 top-0 h-20 glass-modal-sheen pointer-events-none" />

                    {/* Header para etapa de formulário */}
                    {step === 'form' && (
                        <div className="px-5 md:px-6 py-3 flex flex-wrap items-center justify-between gap-3 glass-modal-header sticky top-0 z-50 shrink-0">
                            <div className="flex items-center gap-3 min-w-0">
                                {mode === 'create' && (
                                    <button
                                        type="button"
                                        onClick={handleBack}
                                        className="p-1.5 bg-white/80 hover:bg-white border border-slate-200/80 rounded-xl text-slate-500 hover:text-indigo-600 shadow-2xs transition-all cursor-pointer"
                                        title="Voltar para seleção de tipo (Esc)"
                                    >
                                        <ArrowLeft size={16} />
                                    </button>
                                )}

                                <h3 className="text-sm md:text-base font-extrabold text-slate-800 tracking-tight whitespace-nowrap">
                                    {mode === 'edit' ? 'Editar Agendamento' : 'Novo Agendamento'}
                                </h3>

                                {/* Separador visual claro para não ficar grudado */}
                                <span className="hidden sm:block w-px h-5 bg-slate-200/90 mx-1" />

                                {mode === 'create' ? (
                                    <div className="flex items-center gap-1 glass-pill p-1 rounded-xl">
                                        <button
                                            type="button"
                                            onClick={() => handleSwitchType('Primeira Consulta')}
                                            className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1.5 ${activeNormalized === 'primeira consulta'
                                                ? 'bg-white text-indigo-700 shadow-sm ring-1 ring-indigo-200/70'
                                                : 'text-slate-500 hover:text-slate-800 hover:bg-white/50'
                                                }`}
                                        >
                                            <span className={`w-1.5 h-1.5 rounded-full ${activeNormalized === 'primeira consulta' ? 'bg-indigo-500' : 'bg-slate-300'}`} />
                                            1ª Consulta
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => handleSwitchType('Retorno')}
                                            className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1.5 ${activeNormalized === 'retorno'
                                                ? 'bg-white text-amber-700 shadow-sm ring-1 ring-amber-200/70'
                                                : 'text-slate-500 hover:text-slate-800 hover:bg-white/50'
                                                }`}
                                        >
                                            <span className={`w-1.5 h-1.5 rounded-full ${activeNormalized === 'retorno' ? 'bg-amber-500' : 'bg-slate-300'}`} />
                                            Retorno
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => handleSwitchType('Sessão')}
                                            className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1.5 ${activeNormalized === 'sessão'
                                                ? 'bg-white text-teal-700 shadow-sm ring-1 ring-teal-200/70'
                                                : 'text-slate-500 hover:text-slate-800 hover:bg-white/50'
                                                }`}
                                        >
                                            <span className={`w-1.5 h-1.5 rounded-full ${activeNormalized === 'sessão' ? 'bg-teal-500' : 'bg-slate-300'}`} />
                                            Sessão
                                        </button>
                                    </div>
                                ) : (
                                    <div className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[11px] font-bold uppercase tracking-wider ${editTypeBadge.pill}`}>
                                        <span className={`w-1.5 h-1.5 rounded-full ${editTypeBadge.dot}`} />
                                        {editTypeBadge.label}
                                    </div>
                                )}
                            </div>

                            <button
                                type="button"
                                onClick={onClose}
                                className="p-1.5 bg-white/80 hover:bg-rose-50 border border-slate-200/70 hover:border-rose-200 rounded-xl text-slate-400 hover:text-rose-500 transition-all cursor-pointer"
                                title="Fechar janela (descarta rascunho)"
                            >
                                <X size={17} />
                            </button>
                        </div>
                    )}

                    {/* Botão fechar na tela de seleção */}
                    {step === 'type-selection' && (
                        <div className="absolute top-5 right-5 z-50">
                            <button
                                type="button"
                                onClick={onClose}
                                className="p-2 bg-white/80 hover:bg-rose-50 border border-slate-200/70 hover:border-rose-200 rounded-xl text-slate-400 hover:text-rose-500 shadow-2xs transition-all cursor-pointer"
                                title="Fechar (Esc)"
                            >
                                <X size={18} />
                            </button>
                        </div>
                    )}

                    {/* Corpo do Modal: mantém formulários montados em background para preservar rascunhos ao usar ESC */}
                    <div className="overflow-y-auto custom-scrollbar flex-1 relative glass-modal-body rounded-b-3xl">
                        {step === 'type-selection' && renderTypeSelection()}

                        {mountedTypes.includes('primeira consulta') && (
                            <div className={step === 'form' && activeNormalized === 'primeira consulta' ? 'px-5 md:px-6 pt-3 pb-5' : 'hidden'}>
                                <FormPrimeiraConsulta ref={primeiraRef} {...commonProps} />
                            </div>
                        )}

                        {mountedTypes.includes('retorno') && (
                            <div className={step === 'form' && activeNormalized === 'retorno' ? 'px-5 md:px-6 pt-3 pb-5' : 'hidden'}>
                                <FormRetorno ref={retornoRef} {...commonProps} />
                            </div>
                        )}

                        {mountedTypes.includes('sessão') && (
                            <div className={step === 'form' && activeNormalized === 'sessão' ? 'px-5 md:px-6 pt-3 pb-4' : 'hidden'}>
                                <TherapySessionForm ref={sessaoRef} {...commonProps} />
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </Portal>
    );
};

export default AppointmentModal;
