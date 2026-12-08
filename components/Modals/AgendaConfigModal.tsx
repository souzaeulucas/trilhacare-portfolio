import React, { useState, useEffect } from 'react';
import { X, Clock, Calendar, Users, Award, Save, CheckCircle2 } from 'lucide-react';
import { Medico } from '../../types';
import SearchableSelect from '../ui/SearchableSelect';

export interface DoctorAgendaConfig {
    doctor_id: string;
    active_days: number[]; // 1=Seg, 2=Ter, 3=Qua, 4=Qui, 5=Sex, 6=Sáb
    start_time: string; // "08:00"
    end_time: string;   // "18:00"
    slot_interval: number; // minutos (ex: 30, 45, 60, 90)
    max_patients_per_slot: number; // ex: 5 ou 1
    evaluation_slots_reserved: number; // ex: 1
}

interface AgendaConfigModalProps {
    isOpen: boolean;
    onClose: () => void;
    doctors: Medico[];
    onSaveConfig: (config: DoctorAgendaConfig) => void;
    currentConfigs: Record<string, DoctorAgendaConfig>;
}

const WEEKDAYS = [
    { id: 1, label: 'Segunda', short: 'Seg' },
    { id: 2, label: 'Terça', short: 'Ter' },
    { id: 3, label: 'Quarta', short: 'Qua' },
    { id: 4, label: 'Quinta', short: 'Qui' },
    { id: 5, label: 'Sexta', short: 'Sex' },
    { id: 6, label: 'Sábado', short: 'Sáb' },
];

export const DEFAULT_CONFIG: DoctorAgendaConfig = {
    doctor_id: '',
    active_days: [1, 2, 3, 4, 5],
    start_time: '08:00',
    end_time: '18:00',
    slot_interval: 60,
    max_patients_per_slot: 5,
    evaluation_slots_reserved: 1,
};

const AgendaConfigModal: React.FC<AgendaConfigModalProps> = ({
    isOpen,
    onClose,
    doctors,
    onSaveConfig,
    currentConfigs,
}) => {
    const [selectedDoctorId, setSelectedDoctorId] = useState<string>('');
    const [config, setConfig] = useState<DoctorAgendaConfig>(DEFAULT_CONFIG);
    const [savedSuccess, setSavedSuccess] = useState(false);

    // ESC key capture listener to ALWAYS close modal when ESC is pressed
    useEffect(() => {
        if (!isOpen) return;

        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape' || e.key === 'Esc') {
                e.stopPropagation();
                onClose();
            }
        };

        window.addEventListener('keydown', handleKeyDown, true);
        return () => window.removeEventListener('keydown', handleKeyDown, true);
    }, [isOpen, onClose]);

    // Initialize selected doctor when modal opens
    useEffect(() => {
        if (isOpen && doctors.length > 0 && !selectedDoctorId) {
            setSelectedDoctorId(doctors[0].id);
        }
    }, [isOpen, doctors, selectedDoctorId]);

    // Load configuration whenever selectedDoctorId changes
    useEffect(() => {
        if (!selectedDoctorId) return;

        const existing = currentConfigs[selectedDoctorId];
        if (existing) {
            setConfig(existing);
        } else {
            // Smart defaults based on specialty name
            const doc = doctors.find(d => d.id === selectedDoctorId);
            const specName = (doc?.spec?.name || '').toLowerCase();

            if (specName.includes('acupuntura')) {
                setConfig({
                    doctor_id: selectedDoctorId,
                    active_days: [4], // Quinta-feira
                    start_time: '08:00',
                    end_time: '09:30',
                    slot_interval: 30,
                    max_patients_per_slot: 1,
                    evaluation_slots_reserved: 1,
                });
            } else if (specName.includes('fisioterapia')) {
                setConfig({
                    doctor_id: selectedDoctorId,
                    active_days: [1, 2, 3, 4, 5],
                    start_time: '14:00',
                    end_time: '18:00',
                    slot_interval: 60,
                    max_patients_per_slot: 5,
                    evaluation_slots_reserved: 1,
                });
            } else if (specName.includes('psicologia')) {
                setConfig({
                    doctor_id: selectedDoctorId,
                    active_days: [1, 2, 3, 4, 5],
                    start_time: '11:00',
                    end_time: '16:00',
                    slot_interval: 60,
                    max_patients_per_slot: 5,
                    evaluation_slots_reserved: 1,
                });
            } else {
                setConfig({
                    ...DEFAULT_CONFIG,
                    doctor_id: selectedDoctorId,
                });
            }
        }
    }, [selectedDoctorId, currentConfigs, doctors]);

    if (!isOpen) return null;

    const toggleDay = (dayId: number) => {
        setConfig(prev => {
            const days = prev.active_days.includes(dayId)
                ? prev.active_days.filter(d => d !== dayId)
                : [...prev.active_days, dayId].sort();
            return { ...prev, active_days: days };
        });
    };

    const handleSave = () => {
        if (!selectedDoctorId) return;
        onSaveConfig({ ...config, doctor_id: selectedDoctorId });
        setSavedSuccess(true);
        setTimeout(() => {
            setSavedSuccess(false);
            onClose();
        }, 800);
    };

    const currentDoc = doctors.find(d => d.id === selectedDoctorId);

    const doctorOptions = doctors.map(doc => ({
        value: doc.id,
        label: `${doc.name}${doc.spec?.name ? ` (${doc.spec.name})` : ''}`
    }));

    return (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 glass-modal-backdrop lumen-backdrop-enter" onClick={onClose}>
            <div
                className="glass-modal lumen-modal-enter w-full max-w-xl rounded-3xl overflow-hidden"
                onClick={e => e.stopPropagation()}
                onKeyDown={(e) => {
                    if (e.key !== 'Enter' || e.defaultPrevented || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) return;
                    const target = e.target as HTMLElement | null;
                    if (target && ['TEXTAREA', 'BUTTON', 'A'].includes(target.tagName)) return;
                    if (e.currentTarget.querySelector('.glass-dropdown')) return;
                    e.preventDefault();
                    handleSave();
                }}
            >
                {/* Modal Header */}
                <div className="p-6 bg-gradient-to-r from-violet-600/90 via-indigo-600/90 to-teal-600/85 text-white flex items-center justify-between border-b border-white/15">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-2xl bg-white/10 flex items-center justify-center backdrop-blur-md">
                            <Clock size={22} className="text-white" />
                        </div>
                        <div>
                            <h3 className="text-lg font-black tracking-tight leading-tight">Configurar Grade de Horários</h3>
                            <p className="text-[11px] text-indigo-100 font-medium">Ajuste individual de horários e vagas por profissional</p>
                        </div>
                    </div>
                    <button onClick={onClose} className="p-2 rounded-xl text-white/70 hover:text-white hover:bg-white/10 transition-colors" title="Fechar (ESC)">
                        <X size={20} />
                    </button>
                </div>

                {/* Modal Content Body */}
                <div className="p-6 space-y-6 max-h-[75vh] overflow-y-auto">
                    {/* Modern Searchable Doctor Dropdown */}
                    <div className="space-y-2">
                        <label className="text-xs font-black text-slate-700 uppercase tracking-wide block">
                            Profissional / Médico
                        </label>
                        <SearchableSelect
                            value={selectedDoctorId}
                            onChange={setSelectedDoctorId}
                            options={doctorOptions}
                            placeholder="Selecione ou digite o nome do médico..."
                        />
                    </div>

                    {/* Active Days Toggle */}
                    <div className="space-y-2">
                        <label className="text-xs font-black text-slate-700 uppercase tracking-wide flex items-center gap-1.5">
                            <Calendar size={14} className="text-indigo-600" />
                            Dias de Atendimento na Semana
                        </label>
                        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                            {WEEKDAYS.map(d => {
                                const isActive = config.active_days.includes(d.id);
                                return (
                                    <button
                                        type="button"
                                        key={d.id}
                                        onClick={() => toggleDay(d.id)}
                                        className={`py-2.5 px-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all border cursor-pointer ${
                                            isActive
                                                ? 'bg-indigo-600 text-white border-indigo-500 shadow-[0_0_12px_rgba(99,102,241,0.28)] scale-[1.03]'
                                                : 'bg-slate-50 text-slate-400 border-slate-200 hover:bg-slate-100'
                                        }`}
                                    >
                                        {d.short}
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    {/* Time Window (Start & End Time) */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-2">
                            <label className="text-xs font-black text-slate-700 uppercase tracking-wide block">
                                Horário Inicial
                            </label>
                            <input
                                type="time"
                                value={config.start_time}
                                onChange={e => setConfig({ ...config, start_time: e.target.value })}
                                className="w-full px-4 py-2.5 bg-slate-50 border-2 border-slate-200 rounded-2xl font-bold text-sm text-slate-800 focus:border-indigo-500 outline-none"
                            />
                        </div>
                        <div className="space-y-2">
                            <label className="text-xs font-black text-slate-700 uppercase tracking-wide block">
                                Horário Final
                            </label>
                            <input
                                type="time"
                                value={config.end_time}
                                onChange={e => setConfig({ ...config, end_time: e.target.value })}
                                className="w-full px-4 py-2.5 bg-slate-50 border-2 border-slate-200 rounded-2xl font-bold text-sm text-slate-800 focus:border-indigo-500 outline-none"
                            />
                        </div>
                    </div>

                    {/* Slot Interval (Manual numeric input + Presets) */}
                    <div className="space-y-2">
                        <label className="text-xs font-black text-slate-700 uppercase tracking-wide block">
                            Duração da Vaga / Intervalo (Manual em Minutos)
                        </label>
                        <div className="flex items-center gap-3">
                            <input
                                type="number"
                                min={5}
                                max={240}
                                step={5}
                                value={config.slot_interval}
                                onChange={e => setConfig({ ...config, slot_interval: Math.max(5, parseInt(e.target.value) || 30) })}
                                className="w-32 px-4 py-2.5 bg-slate-50 border-2 border-slate-200 rounded-2xl font-bold text-sm text-slate-800 focus:border-indigo-500 outline-none"
                            />
                            <span className="text-xs font-bold text-slate-500">minutos por vaga</span>
                        </div>
                        <div className="flex gap-2 pt-1 flex-wrap">
                            {[15, 30, 45, 60, 90, 120].map(m => (
                                <button
                                    key={m}
                                    type="button"
                                    onClick={() => setConfig({ ...config, slot_interval: m })}
                                    className={`px-3 py-1 rounded-xl text-xs font-bold transition-all border ${
                                        config.slot_interval === m
                                            ? 'bg-indigo-600 text-white border-indigo-600'
                                            : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'
                                    }`}
                                >
                                    {m} min
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Capacity & Evaluation Slot Reserving */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-2">
                            <label className="text-xs font-black text-slate-700 uppercase tracking-wide flex items-center gap-1.5">
                                <Users size={14} className="text-indigo-600" />
                                Máx. Pacientes / Vaga
                            </label>
                            <input
                                type="number"
                                min={1}
                                max={20}
                                value={config.max_patients_per_slot}
                                onChange={e => setConfig({ ...config, max_patients_per_slot: Math.max(1, parseInt(e.target.value) || 1) })}
                                className="w-full px-4 py-2.5 bg-slate-50 border-2 border-slate-200 rounded-2xl font-bold text-sm text-slate-800 focus:border-indigo-500 outline-none"
                            />
                        </div>

                        <div className="space-y-2">
                            <label className="text-xs font-black text-slate-700 uppercase tracking-wide flex items-center gap-1.5">
                                <Award size={14} className="text-amber-500" />
                                Vagas de Avaliação / Triagem
                            </label>
                            <input
                                type="number"
                                min={0}
                                max={config.max_patients_per_slot}
                                value={config.evaluation_slots_reserved}
                                onChange={e => setConfig({ ...config, evaluation_slots_reserved: Math.max(0, parseInt(e.target.value) || 0) })}
                                className="w-full px-4 py-2.5 bg-slate-50 border-2 border-slate-200 rounded-2xl font-bold text-sm text-slate-800 focus:border-indigo-500 outline-none"
                            />
                        </div>
                    </div>

                    {savedSuccess && (
                        <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-2xl flex items-center gap-2 animate-in fade-in">
                            <CheckCircle2 size={16} />
                            <span className="text-xs font-black">Configuração salva com sucesso!</span>
                        </div>
                    )}
                </div>

                {/* Modal Footer */}
                <div className="p-6 glass-modal-header border-t border-slate-200 flex items-center justify-between gap-3">
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-5 py-3 rounded-2xl font-black text-xs uppercase tracking-widest text-slate-500 hover:bg-slate-200 transition-all cursor-pointer"
                    >
                        Cancelar
                    </button>
                    <button
                        type="button"
                        onClick={handleSave}
                        className="px-6 py-3 bg-indigo-600 text-white rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-indigo-500 transition-all shadow-[0_0_16px_rgba(99,102,241,0.28)] flex items-center gap-2 cursor-pointer"
                    >
                        <Save size={16} />
                        Salvar Configuração
                    </button>
                </div>
            </div>
        </div>
    );
};

export default AgendaConfigModal;
