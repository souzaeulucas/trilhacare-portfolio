import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
    Search, Calendar, Users, Activity, Stethoscope, 
    CalendarDays, Settings, LayoutDashboard, Plus, 
    ArrowRight, X, Phone, UserCheck, Clock, AlertCircle, GraduationCap, RotateCcw
} from 'lucide-react';
import { supabase } from '../../services/supabase';
import Portal from '../Portal';

interface CommandPaletteProps {
    isOpen: boolean;
    onClose: () => void;
    onOpenNewAppointment?: () => void;
}

export const CommandPaletteV2: React.FC<CommandPaletteProps> = ({ isOpen, onClose, onOpenNewAppointment }) => {
    const navigate = useNavigate();
    const [query, setQuery] = useState('');
    const [patientResults, setPatientResults] = useState<any[]>([]);
    const [loadingPatients, setLoadingPatients] = useState(false);
    const inputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (isOpen) {
            setQuery('');
            setPatientResults([]);
            setTimeout(() => inputRef.current?.focus(), 50);
        }
    }, [isOpen]);

    // Handle Escape key (capture phase para nunca perder foco após standby)
    useEffect(() => {
        if (!isOpen) return;
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape' || e.key === 'Esc') {
                e.preventDefault();
                e.stopPropagation();
                onClose();
            }
        };
        window.addEventListener('keydown', handleKeyDown, true);
        return () => window.removeEventListener('keydown', handleKeyDown, true);
    }, [isOpen, onClose]);

    // Debounced patient search
    useEffect(() => {
        if (!query.trim() || query.length < 2) {
            setPatientResults([]);
            return;
        }

        const timer = setTimeout(async () => {
            setLoadingPatients(true);
            try {
                const { data } = await supabase
                    .rpc('search_patients', { search_term: query.trim() })
                    .limit(5);
                setPatientResults(data || []);
            } catch (err) {
                console.error('Error in palette patient search:', err);
            } finally {
                setLoadingPatients(false);
            }
        }, 300);

        return () => clearTimeout(timer);
    }, [query]);

    if (!isOpen) return null;

    const quickActions = [
        {
            title: 'Novo Agendamento',
            subtitle: 'Criar consulta, retorno ou sessão',
            icon: Plus,
            action: () => {
                onClose();
                if (onOpenNewAppointment) {
                    onOpenNewAppointment();
                } else {
                    navigate('/agendamentos', { state: { action: 'new' } });
                }
            }
        },
        {
            title: 'Cadastrar Paciente',
            subtitle: 'Adicionar novo prontuário no sistema',
            icon: Users,
            action: () => {
                navigate('/pacientes', { state: { action: 'new' } });
                onClose();
            }
        }
    ];

    const navigationItems = [
        { title: 'Agendamentos e Fila', path: '/agendamentos', icon: Calendar },
        { title: 'Controle de Faltas', path: '/agendamentos/presenca', icon: UserCheck },
        { title: 'Sessões por Paciente', path: '/agendamentos/sessoes', icon: Activity },
        { title: 'Lista de Pacientes', path: '/pacientes', icon: Users },
        { title: 'Médicos e Especialidades', path: '/medicos', icon: Stethoscope },
        { title: 'Escala Médica', path: '/escala', icon: CalendarDays },
        { title: 'Dashboard', path: '/', icon: LayoutDashboard },
        { title: 'Configurações do Sistema', path: '/configuracoes', icon: Settings },
    ];

    const filteredNav = navigationItems.filter(item => 
        item.title.toLowerCase().includes(query.toLowerCase())
    );

    return (
        <Portal>
            <div 
                data-command-palette="true"
                className="fixed inset-0 glass-modal-backdrop lumen-backdrop-enter z-[200] flex items-start justify-center pt-16 md:pt-24 p-4"
                onClick={onClose}
            >
                <div 
                    className="glass-modal lumen-modal-enter rounded-2xl w-full max-w-xl overflow-hidden flex flex-col max-h-[80vh]"
                    onClick={(e) => e.stopPropagation()}
                >
                    {/* Header com Input de Busca */}
                    <div className="flex items-center gap-3 px-4 py-3.5 glass-modal-header">
                        <Search size={20} className="text-slate-400 shrink-0" />
                        <input
                            ref={inputRef}
                            type="text"
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            placeholder="Buscar paciente, página ou ação rápida... (Ctrl+K)"
                            className="lumen-cmd-input w-full bg-transparent text-sm text-slate-800 placeholder-slate-400 outline-none font-medium"
                        />
                        <button 
                            onClick={onClose}
                            className="p-1 rounded-lg hover:bg-slate-200 text-slate-400 transition-colors"
                        >
                            <X size={16} />
                        </button>
                    </div>

                    {/* Conteúdo com Scroll */}
                    <div className="flex-1 overflow-y-auto p-3 space-y-4 custom-scrollbar">
                        {/* Seção Pacientes Encontrados */}
                        {patientResults.length > 0 && (
                            <div>
                                <p className="px-3 text-[11px] font-bold text-teal-600 uppercase tracking-wider mb-1">
                                    Pacientes Encontrados
                                </p>
                                <div className="space-y-1">
                                    {patientResults.map((p) => (
                                        <div
                                            key={p.id}
                                            className="w-full rounded-2xl bg-white/55 hover:bg-teal-50/75 border border-slate-200/70 hover:border-teal-300/80 transition-all p-3 space-y-2.5 group"
                                        >
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    navigate(`/pacientes?search=${encodeURIComponent(p.name)}`);
                                                    onClose();
                                                }}
                                                className="w-full flex items-center justify-between text-left cursor-pointer rounded-xl p-1 -m-1 transition-colors"
                                            >
                                                <div className="flex items-center gap-3 min-w-0">
                                                    <div className="w-8 h-8 rounded-full bg-teal-100 text-teal-700 font-bold flex items-center justify-center text-xs shrink-0">
                                                        {p.name.charAt(0).toUpperCase()}
                                                    </div>
                                                    <div className="truncate">
                                                        <p className="text-sm font-semibold text-slate-800 group-hover:text-teal-700 transition-colors truncate">
                                                            {p.name}
                                                        </p>
                                                        <p className="text-xs text-slate-400 flex items-center gap-2">
                                                            {p.cpf ? `CPF: ${p.cpf}` : 'Sem CPF'}
                                                            {p.phone && <span>• <Phone size={10} className="inline mr-1" />{p.phone}</span>}
                                                        </p>
                                                    </div>
                                                </div>
                                                <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-teal-600 group-hover:translate-x-0.5 transition-transform shrink-0 ml-2">
                                                    Cadastro <ArrowRight size={13} />
                                                </span>
                                            </button>

                                            {/* Atalhos diretos em grade simétrica 3x2 */}
                                            <div className="grid grid-cols-3 gap-1.5">
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        navigate('/agendamentos', { state: { action: 'new', targetTab: 'primeira', prefilledPatient: p } });
                                                        onClose();
                                                    }}
                                                    className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/75 text-indigo-700 border border-indigo-200/70 hover:bg-indigo-100 hover:border-indigo-400 hover:text-indigo-800 hover:shadow-sm active:scale-[0.98] text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer whitespace-nowrap"
                                                >
                                                    <Plus size={11} /> 1ª Consulta
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        navigate('/agendamentos', { state: { action: 'new', targetTab: 'retorno', prefilledPatient: p } });
                                                        onClose();
                                                    }}
                                                    className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/75 text-amber-700 border border-amber-200/70 hover:bg-amber-100 hover:border-amber-400 hover:text-amber-800 hover:shadow-sm active:scale-[0.98] text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer whitespace-nowrap"
                                                >
                                                    <RotateCcw size={11} /> Retorno
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        navigate('/agendamentos', { state: { action: 'new', targetTab: 'sessao', prefilledPatient: p } });
                                                        onClose();
                                                    }}
                                                    className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/75 text-teal-700 border border-teal-200/70 hover:bg-teal-100 hover:border-teal-400 hover:text-teal-800 hover:shadow-sm active:scale-[0.98] text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer whitespace-nowrap"
                                                >
                                                    <Clock size={11} /> Sessão
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        navigate('/agendamentos', { state: { searchTerm: p.name } });
                                                        onClose();
                                                    }}
                                                    className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/75 text-slate-600 border border-slate-200/80 hover:bg-sky-100 hover:border-sky-400 hover:text-sky-800 hover:shadow-sm active:scale-[0.98] text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer whitespace-nowrap"
                                                >
                                                    <Search size={11} /> Na Fila
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        navigate('/agendamentos/presenca', { state: { action: 'manual-absence', prefilledPatient: p } });
                                                        onClose();
                                                    }}
                                                    className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/75 text-rose-600 border border-rose-200/70 hover:bg-rose-100 hover:border-rose-400 hover:text-rose-800 hover:shadow-sm active:scale-[0.98] text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer whitespace-nowrap"
                                                >
                                                    <AlertCircle size={11} /> Falta
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        navigate('/pacientes', { state: { openAltasForPatient: p } });
                                                        onClose();
                                                    }}
                                                    className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/75 text-emerald-700 border border-emerald-200/70 hover:bg-emerald-100 hover:border-emerald-400 hover:text-emerald-800 hover:shadow-sm active:scale-[0.98] text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer whitespace-nowrap"
                                                >
                                                    <GraduationCap size={11} /> Alta
                                                </button>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}

                        {loadingPatients && (
                            <div className="py-2 text-center text-xs text-slate-400 animate-pulse">
                                Buscando prontuários...
                            </div>
                        )}

                        {/* Ações Rápidas */}
                        {!query && (
                            <div>
                                <p className="px-3 text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                                    Ações Rápidas
                                </p>
                                <div className="space-y-1">
                                    {quickActions.map((action, i) => (
                                        <button
                                            key={i}
                                            onClick={action.action}
                                            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-slate-100 text-left transition-colors group"
                                        >
                                            <div className="w-8 h-8 rounded-lg bg-teal-600 text-white flex items-center justify-center shrink-0">
                                                <action.icon size={16} />
                                            </div>
                                            <div className="flex-1">
                                                <p className="text-sm font-semibold text-slate-800 group-hover:text-slate-900">
                                                    {action.title}
                                                </p>
                                                <p className="text-xs text-slate-400">
                                                    {action.subtitle}
                                                </p>
                                            </div>
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}

                        {/* Navegação de Páginas */}
                        <div>
                            <p className="px-3 text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                                Navegação
                            </p>
                            <div className="space-y-1">
                                {filteredNav.map((item, idx) => (
                                    <button
                                        key={idx}
                                        onClick={() => {
                                            navigate(item.path);
                                            onClose();
                                        }}
                                        className="w-full flex items-center justify-between px-3 py-2 rounded-xl hover:bg-slate-100 text-left transition-colors group"
                                    >
                                        <div className="flex items-center gap-3">
                                            <item.icon size={18} className="text-slate-400 group-hover:text-teal-600 transition-colors" />
                                            <span className="text-sm font-medium text-slate-700 group-hover:text-slate-900">
                                                {item.title}
                                            </span>
                                        </div>
                                        <ArrowRight size={14} className="text-slate-300 group-hover:text-slate-600 group-hover:translate-x-0.5 transition-all" />
                                    </button>
                                ))}
                            </div>
                        </div>
                    </div>

                    {/* Rodapé com atalhos */}
                    <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
                        <div className="flex items-center gap-2">
                            <kbd className="px-1.5 py-0.5 bg-white border border-slate-200 rounded text-[10px] shadow-2xs font-mono">ESC</kbd>
                            <span>para fechar</span>
                        </div>
                        <div className="flex items-center gap-1 font-medium text-teal-600">
                            <span>TrilhaCare Quick Command</span>
                        </div>
                    </div>
                </div>
            </div>
        </Portal>
    );
};
