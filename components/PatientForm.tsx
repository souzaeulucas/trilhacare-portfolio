import React, { useState, useEffect } from 'react';
import { supabase } from '../services/supabase';
import { Plus, Save, X, Copy, MessageCircle, AlertCircle } from 'lucide-react';
import { useToast } from '../contexts/ToastContext';
import ModernDatePicker from './ui/ModernDatePicker';
import { copyToClipboard } from '../utils/clipboard';
import { openWhatsApp } from '../utils/whatsapp';

interface PatientFormProps {
    patientId?: string;
    onSuccess: (data?: any) => void;
    initialData?: any;
}

const PatientForm: React.FC<PatientFormProps> = ({ patientId, onSuccess, initialData }) => {
    const { addToast } = useToast();
    const [loading, setLoading] = useState(false);
    const [formData, setFormData] = useState({
        name: '',
        phone: '',
        phone2: '',
        cpf: '',
        birth_date: '',
        condition: 'none',
        is_sus: false
    });
    const [showPhone2, setShowPhone2] = useState(false);
    const [validationErrors, setValidationErrors] = useState<Record<string, boolean>>({});

    useEffect(() => {
        if (initialData) {
            const [p1, p2] = (initialData.phone || '').split(' / ');
            setFormData({
                name: initialData.name || '',
                phone: p1 || '',
                phone2: p2 || '',
                cpf: initialData.cpf || '',
                birth_date: initialData.birth_date || '',
                condition: initialData.condition || 'none',
                is_sus: !!initialData.is_sus
            });
            if (p2) setShowPhone2(true);
        } else if (patientId) {
            // Fallback fetch if no initialData provided but ID exists
            const fetchPatient = async () => {
                try {
                    const { data } = await supabase.from('patients').select('*').eq('id', patientId).single();
                    if (data) {
                        const [p1, p2] = (data.phone || '').split(' / ');
                        setFormData({
                            name: data.name || '',
                            phone: p1 || '',
                            phone2: p2 || '',
                            cpf: data.cpf || '',
                            birth_date: data.birth_date || '',
                            condition: data.condition || 'none',
                            is_sus: !!data.is_sus
                        });
                        if (p2) setShowPhone2(true);
                    }
                } catch (e) { console.error(e); }
            };
            fetchPatient();
        }
    }, [initialData, patientId]);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const { name, value } = e.target;
        if (validationErrors[name]) {
            setValidationErrors(prev => ({ ...prev, [name]: false }));
        }
        if (name === 'phone' || name === 'phone2') {
            let v = value.replace(/\D/g, '');
            if (v.length > 11) v = v.slice(0, 11);
            if (v.length > 2) v = `(${v.slice(0, 2)}) ${v.slice(2)}`;
            if (v.length > 10) v = `${v.slice(0, 10)}-${v.slice(10)}`;
            setFormData(prev => ({ ...prev, [name]: v }));
        } else if (name === 'cpf') {
            let v = value.replace(/\D/g, '');
            if (v.length > 11) v = v.slice(0, 11);
            if (v.length > 3) v = `${v.slice(0, 3)}.${v.slice(3)}`;
            if (v.length > 7) v = `${v.slice(0, 7)}.${v.slice(7)}`;
            if (v.length > 11) v = `${v.slice(0, 11)}-${v.slice(11)}`;
            setFormData(prev => ({ ...prev, [name]: v }));
        } else {
            setFormData(prev => ({ ...prev, [name]: value }));
        }
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        e.stopPropagation();
        if (loading) return;

        const finalPhone = [formData.phone, formData.phone2].filter(p => p.trim()).join(' / ');
        const cpfDigits = formData.cpf.replace(/\D/g, '');
        const phoneDigits = formData.phone.replace(/\D/g, '');

        const errors: Record<string, boolean> = {};
        const missingLabels: string[] = [];

        if (!formData.name.trim() || formData.name.trim().split(/\s+/).length < 2) {
            errors.name = true;
            missingLabels.push('Nome completo');
        }
        if (cpfDigits.length !== 11) {
            errors.cpf = true;
            missingLabels.push('CPF completo (11 dígitos)');
        }
        if (!formData.birth_date) {
            errors.birth_date = true;
            missingLabels.push('Data de nascimento');
        }
        if (phoneDigits.length < 10) {
            errors.phone = true;
            missingLabels.push('Telefone de contato');
        }

        if (missingLabels.length > 0) {
            setValidationErrors(errors);
            addToast(`Preencha os dados obrigatórios: ${missingLabels.join(', ')}.`, 'error');
            return;
        }

        setValidationErrors({});
        setLoading(true);
        try {
            const { phone2, ...dataToSave } = formData;
            const payload = { 
                ...dataToSave, 
                name: formData.name.trim(),
                cpf: formData.cpf.trim() || null,
                phone: finalPhone 
            };

            if (patientId) {
                const { data: updated, error } = await supabase.from('patients').update(payload).eq('id', patientId).select().single();
                if (error) throw error;
                addToast('Paciente atualizado com sucesso!', 'success');
                onSuccess(updated);
            } else {
                const { data: created, error } = await supabase.from('patients').insert([payload]).select().single();
                if (error) throw error;
                addToast('Paciente cadastrado com sucesso!', 'success');
                onSuccess(created);
            }
        } catch (error: any) {
            console.error('Error saving patient:', error);
            addToast(`Erro ao salvar paciente: ${error?.message || 'Erro inesperado'}`, 'error');
        } finally {
            setLoading(false);
        }
    };

    return (
        <form onSubmit={handleSubmit} noValidate className="space-y-4 animate-in fade-in duration-300">
            <div className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-amber-50/80 border border-amber-200/70 text-[11px] text-amber-800 font-medium">
                <AlertCircle size={14} className="text-amber-600 shrink-0" />
                <span>Campos marcados com <strong className="text-rose-600">*</strong> são obrigatórios para salvar o cadastro.</span>
            </div>

            <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-500 ml-1 uppercase tracking-wider flex items-center gap-1">
                    Nome Completo <span className="text-rose-500">*</span>
                </label>
                <div className="relative group">
                    <input
                        type="text"
                        name="name"
                        value={formData.name}
                        onChange={handleChange}
                        className={`w-full px-4 py-3 bg-white border rounded-xl focus:border-teal-500 outline-none transition-all font-bold text-slate-700 text-xs ${validationErrors.name ? 'border-rose-400 ring-2 ring-rose-100' : 'border-slate-200'}`}
                        placeholder="Digite nome e sobrenome (obrigatório)"
                        required
                    />
                </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1">
                    <div className="flex items-center justify-between pr-1">
                        <label className="text-[11px] font-bold text-slate-500 ml-1 uppercase tracking-wider flex items-center gap-1">
                            CPF <span className="text-rose-500">*</span>
                        </label>
                        <button
                            type="button"
                            onClick={() => copyToClipboard(formData.cpf, 'CPF', addToast)}
                            className="p-1 hover:bg-slate-100 rounded-md text-slate-400 hover:text-indigo-600 transition-colors cursor-pointer"
                            title="Copiar CPF"
                        >
                            <Copy size={12} />
                        </button>
                    </div>
                    <input
                        type="text"
                        name="cpf"
                        value={formData.cpf}
                        onChange={handleChange}
                        className={`w-full px-4 py-3 bg-white border rounded-xl focus:border-teal-500 outline-none transition-all font-bold text-slate-700 text-xs ${validationErrors.cpf ? 'border-rose-400 ring-2 ring-rose-100' : 'border-slate-200'}`}
                        placeholder="000.000.000-00 (obrigatório)"
                        maxLength={14}
                        required
                    />
                </div>

                <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-500 ml-1 uppercase tracking-wider flex items-center gap-1">
                        Data de Nascimento <span className="text-rose-500">*</span>
                    </label>
                    <div className={validationErrors.birth_date ? 'rounded-xl ring-2 ring-rose-200' : ''}>
                        <ModernDatePicker
                            value={formData.birth_date}
                            onChange={(date) => {
                                setFormData(prev => ({ ...prev, birth_date: date }));
                                if (validationErrors.birth_date) setValidationErrors(prev => ({ ...prev, birth_date: false }));
                            }}
                            required
                        />
                    </div>
                </div>

                <div className="space-y-1">
                    <div className="flex items-center justify-between">
                        <label className="text-[11px] font-bold text-slate-500 ml-1 uppercase tracking-wider flex items-center gap-1.5">
                            Telefone de Contato <span className="text-rose-500">*</span>
                            {!showPhone2 && (
                                <button
                                    type="button"
                                    onClick={() => setShowPhone2(true)}
                                    className="text-teal-600 hover:text-teal-700 px-1.5 py-0.5 hover:bg-teal-50 rounded-md transition-colors flex items-center gap-0.5 text-[9.5px] cursor-pointer"
                                    title="Adicionar segundo telefone"
                                >
                                    <Plus size={11} /> <span className="font-bold">EXTRA</span>
                                </button>
                            )}
                        </label>
                        <div className="flex items-center gap-1 pr-1">
                            <button
                                type="button"
                                onClick={() => copyToClipboard(formData.phone, 'Telefone', addToast)}
                                className="p-1 hover:bg-slate-100 rounded-md text-slate-400 hover:text-indigo-600 transition-colors cursor-pointer"
                                title="Copiar Telefone"
                            >
                                <Copy size={12} />
                            </button>
                            <button
                                type="button"
                                onClick={() => openWhatsApp(formData.phone)}
                                className="p-1 hover:bg-emerald-50 rounded-md text-emerald-500 hover:text-emerald-600 transition-colors cursor-pointer"
                                title="Abrir WhatsApp"
                            >
                                <MessageCircle size={13} />
                            </button>
                        </div>
                    </div>
                    <input
                        type="text"
                        name="phone"
                        value={formData.phone}
                        onChange={handleChange}
                        className={`w-full px-4 py-3 bg-white border rounded-xl focus:border-teal-500 outline-none transition-all font-bold text-slate-700 text-xs ${validationErrors.phone ? 'border-rose-400 ring-2 ring-rose-100' : 'border-slate-200'}`}
                        placeholder="(00) 00000-0000 (obrigatório)"
                        maxLength={15}
                        required
                    />
                </div>

                {showPhone2 && (
                    <div className="space-y-1 animate-in slide-in-from-left-2 duration-300 md:col-start-2">
                        <div className="flex items-center justify-between">
                            <label className="text-[11px] font-bold text-slate-500 ml-1 uppercase tracking-wider flex items-center gap-1.5">
                                Telefone 2
                                <button
                                    type="button"
                                    onClick={() => {
                                        setShowPhone2(false);
                                        setFormData(prev => ({ ...prev, phone2: '' }));
                                    }}
                                    className="text-rose-500 hover:text-rose-600 p-0.5 hover:bg-rose-50 rounded-md transition-colors cursor-pointer"
                                >
                                    <X size={13} />
                                </button>
                            </label>
                            <div className="flex items-center gap-1 pr-1">
                                <button
                                    type="button"
                                    onClick={() => copyToClipboard(formData.phone2, 'Telefone 2', addToast)}
                                    className="p-1 hover:bg-slate-100 rounded-md text-slate-400 hover:text-indigo-600 transition-colors cursor-pointer"
                                    title="Copiar Telefone 2"
                                >
                                    <Copy size={12} />
                                </button>
                                <button
                                    type="button"
                                    onClick={() => openWhatsApp(formData.phone2)}
                                    className="p-1 hover:bg-emerald-50 rounded-md text-emerald-500 hover:text-emerald-600 transition-colors cursor-pointer"
                                    title="Abrir WhatsApp 2"
                                >
                                    <MessageCircle size={13} />
                                </button>
                            </div>
                        </div>
                        <input
                            type="text"
                            name="phone2"
                            value={formData.phone2}
                            onChange={handleChange}
                            className="w-full px-4 py-3 bg-white border border-slate-200 rounded-xl focus:border-teal-500 outline-none transition-all font-bold text-slate-700 text-xs"
                            placeholder="(00) 00000-0000"
                            maxLength={15}
                        />
                    </div>
                )}
            </div>

            {/* Condition Selector */}
            <div className="space-y-2">
                <label className="text-[11px] font-bold text-slate-500 ml-1 uppercase tracking-wider">
                    Tipo de Atendimento / Condição
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {[
                        { id: 'none', label: 'Padrão', icon: 'User', color: 'slate' },
                        { id: 'priority', label: 'Prioridade', icon: 'Star', color: 'amber', description: 'Autismo / Mobilidade' },
                        { id: 'dpoc', label: 'DPOC', icon: 'Activity', color: 'indigo', description: 'Ambulatório DPOC' }
                    ].map((opt) => (
                        <button
                            key={opt.id}
                            type="button"
                            onClick={() => setFormData(prev => ({ ...prev, condition: opt.id }))}
                            className={`flex flex-col p-3 rounded-xl border transition-all text-left group cursor-pointer ${formData.condition === opt.id
                                ? (opt.id === 'priority' ? 'border-amber-400/70 bg-amber-50/75 shadow-[0_0_12px_rgba(245,158,11,0.14)]' :
                                    opt.id === 'dpoc' ? 'border-indigo-400/70 bg-indigo-50/75 shadow-[0_0_12px_rgba(139,92,246,0.16)]' :
                                        'border-slate-300/70 bg-slate-100/80')
                                : 'border-slate-200/70 bg-slate-50/60 hover:border-indigo-300/50'
                                }`}
                        >
                            <div className="flex items-center gap-2 mb-0.5">
                                <span className={`text-[11px] font-bold uppercase tracking-wider ${formData.condition === opt.id
                                    ? (opt.id === 'priority' ? 'text-amber-700' :
                                        opt.id === 'dpoc' ? 'text-indigo-700' :
                                            'text-slate-900')
                                    : 'text-slate-500'
                                    }`}>
                                    {opt.label}
                                </span>
                            </div>
                            {opt.description && (
                                <span className="text-[9.5px] font-semibold text-slate-400 group-hover:text-slate-500 transition-colors uppercase">
                                    {opt.description}
                                </span>
                            )}
                        </button>
                    ))}
                </div>
            </div>

            <div className="flex items-center pt-1">
                <button
                    type="button"
                    onClick={() => setFormData(prev => ({ ...prev, is_sus: !prev.is_sus }))}
                    className={`flex items-center gap-2 px-3.5 py-2 rounded-xl border transition-all cursor-pointer ${formData.is_sus ? 'bg-blue-50 border-blue-500 text-blue-700 shadow-xs' : 'bg-white border-slate-200 text-slate-500 hover:border-slate-300'}`}
                >
                    <div className={`w-3.5 h-3.5 rounded-full border-2 flex items-center justify-center transition-all ${formData.is_sus ? 'border-blue-600 bg-blue-600' : 'border-slate-300'}`}>
                        {formData.is_sus && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                    </div>
                    <span className="text-[10px] font-bold uppercase tracking-wider">Paciente atendido pelo SUS</span>
                </button>
            </div>

            <div className="pt-4 border-t border-slate-200/70">
                <button
                    type="submit"
                    disabled={loading}
                    className="w-full bg-gradient-to-r from-blue-800 to-indigo-700 hover:from-blue-700 hover:to-indigo-600 text-white px-6 py-3.5 rounded-2xl font-bold text-xs uppercase tracking-[0.16em] border border-blue-400/25 shadow-[0_0_16px_rgba(37,99,235,0.28)] active:scale-[0.99] transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                >
                    <Save size={16} />
                    {loading ? 'Salvando...' : (patientId ? 'Atualizar Dados' : 'Cadastrar Paciente')}
                </button>
            </div>
        </form>
    );
};

export default PatientForm;
