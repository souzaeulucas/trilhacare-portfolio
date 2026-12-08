import React, { useState } from 'react';
import { X, UserRound, GraduationCap } from 'lucide-react';
import PatientForm from '../PatientForm';
import PatientDischarges from '../PatientDischarges';
import Portal from '../Portal';

interface PatientModalProps {
    isOpen: boolean;
    onClose: (data?: any) => void;
    patientId?: string;
    initialData?: any;
    initialTab?: 'cadastro' | 'altas';
}

const PatientModal: React.FC<PatientModalProps> = ({ isOpen, onClose, patientId, initialData, initialTab = 'cadastro' }) => {
    const [activeTab, setActiveTab] = useState<'cadastro' | 'altas'>(initialTab);

    React.useEffect(() => {
        if (!isOpen) return;
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape' || e.key === 'Esc') {
                if (document.querySelector('[id^="datepicker-dropdown-"]')) return;
                e.preventDefault();
                e.stopPropagation();
                onClose();
                return;
            }

            if (e.key === 'Enter' && !e.defaultPrevented && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) {
                if (document.querySelector('.glass-dropdown') || document.querySelector('[id^="datepicker-dropdown-"]')) return;
                const activeEl = document.activeElement as HTMLElement | null;
                if (activeEl && (
                    ['TEXTAREA', 'A', 'SUMMARY'].includes(activeEl.tagName) ||
                    activeEl.closest('.glass-modal-header') ||
                    activeEl.closest('[data-no-enter-submit]')
                )) {
                    return;
                }
                const modalEl = document.querySelector('[data-patient-modal="true"]');
                const form = modalEl?.querySelector('form');
                if (form) {
                    e.preventDefault();
                    e.stopPropagation();
                    form.requestSubmit();
                }
            }
        };
        window.addEventListener('keydown', handleKeyDown, true);
        return () => window.removeEventListener('keydown', handleKeyDown, true);
    }, [isOpen, onClose]);

    // Reset/sync tab when modal opens for a patient
    React.useEffect(() => {
        if (isOpen) setActiveTab(patientId ? initialTab : 'cadastro');
    }, [isOpen, patientId, initialTab]);

    if (!isOpen) return null;

    return (
        <Portal>
            <div data-patient-modal="true" className="fixed inset-0 z-[10000] flex items-center justify-center p-4 glass-modal-backdrop lumen-backdrop-enter" onClick={(e) => e.target === e.currentTarget && onClose()}>
            <div
                className="glass-modal lumen-modal-enter w-full max-w-2xl rounded-3xl overflow-hidden max-h-[90vh] flex flex-col relative"
            >
                <div className="px-6 py-4 flex items-center justify-between glass-modal-header z-10 flex-shrink-0">
                    <div>
                        <h3 className="text-lg font-extrabold text-slate-900 tracking-tight">
                            {patientId ? 'Editar Paciente' : 'Novo Paciente'}
                        </h3>
                        <p className="text-slate-400 text-[10px] font-bold uppercase tracking-widest mt-0.5">
                            {patientId ? 'Atualize os dados abaixo' : 'Preencha os dados para cadastro'}
                        </p>
                    </div>
                    <button
                        onClick={onClose}
                        className="p-2 bg-white/80 hover:bg-rose-50 border border-slate-200/70 hover:border-rose-200 rounded-xl text-slate-400 hover:text-rose-500 transition-all flex-shrink-0 cursor-pointer"
                    >
                        <X size={18} />
                    </button>
                </div>

                {patientId && (
                    <div className="flex border-b border-slate-200/70 px-6 bg-white/50 flex-shrink-0 overflow-x-auto no-scrollbar">
                        <button
                            onClick={() => setActiveTab('cadastro')}
                            className={`flex items-center gap-2 py-2.5 px-4 text-xs font-bold uppercase tracking-wider border-b-2 transition-all whitespace-nowrap cursor-pointer ${activeTab === 'cadastro' ? 'border-teal-600 text-teal-700' : 'border-transparent text-slate-400 hover:text-slate-600'}`}
                        >
                            <UserRound size={14} /> Dados Cadastrais
                        </button>
                        <button
                            onClick={() => setActiveTab('altas')}
                            className={`flex items-center gap-2 py-2.5 px-4 text-xs font-bold uppercase tracking-wider border-b-2 transition-all whitespace-nowrap cursor-pointer ${activeTab === 'altas' ? 'border-emerald-500 text-emerald-600' : 'border-transparent text-slate-400 hover:text-slate-600'}`}
                        >
                            <GraduationCap size={15} /> Histórico de Altas
                        </button>
                    </div>
                )}

                <div className="flex-1 overflow-y-auto custom-scrollbar glass-modal-body">
                    <div className="p-6">
                        {activeTab === 'cadastro' || !patientId ? (
                            <PatientForm
                                patientId={patientId}
                                initialData={initialData}
                                onSuccess={onClose}
                            />
                        ) : (
                            <PatientDischarges patientId={patientId} />
                        )}
                    </div>
                </div>
            </div>
        </div>
        </Portal>
    );
};

export default PatientModal;
