import React, { useEffect, useState, useRef } from 'react';
import { supabase } from '../services/supabase';
import { ListPlus, Clock } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import Portal from './Portal';

interface PatientWaitingBadgeProps {
    patientId: string;
    patientName: string;
    currentAppointmentId?: string; // Para não mostrar o agendamento atual na contagem
}

interface WaitingItem {
    id: string;
    type: string;
    status: string;
    specialty_name: string;
}

const PatientWaitingBadge: React.FC<PatientWaitingBadgeProps> = ({ patientId, patientName, currentAppointmentId }) => {
    const navigate = useNavigate();
    const [waitingItems, setWaitingItems] = useState<WaitingItem[]>([]);
    const [loading, setLoading] = useState(true);
    const [hoveredRect, setHoveredRect] = useState<{ left: number; top: number; bottom: number } | null>(null);
    const badgeRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const fetchWaitingList = async () => {
            if (!patientId) return;
            
            try {
                // Buscamos todos os agendamentos do paciente que não são oficiais nem faltas e que não são de planos de tratamento (sessões)
                const { data, error } = await supabase
                    .from('appointments')
                    .select('id, type, status, specialty:specialties(name)')
                    .eq('patient_id', patientId)
                    .is('deleted_at', null)
                    .neq('status', 'official')
                    .neq('status', 'absent')
                    .neq('status', 'absent_justified')
                    .is('treatment_plan_id', null);

                if (error) throw error;

                if (data) {
                    const formatted = data
                        .filter(apt => apt.id !== currentAppointmentId) // Ignora o agendamento atual se fornecido
                        .map((apt: any) => ({
                            id: apt.id,
                            type: apt.type,
                            status: apt.status,
                            specialty_name: apt.specialty?.name || 'Geral'
                        }));
                    
                    setWaitingItems(formatted);
                }
            } catch (error) {
                console.error('Erro ao buscar fila de espera do paciente:', error);
            } finally {
                setLoading(false);
            }
        };

        fetchWaitingList();
    }, [patientId, currentAppointmentId]);

    if (loading || waitingItems.length === 0) return null;

    const handleMouseEnter = () => {
        if (badgeRef.current) {
            const rect = badgeRef.current.getBoundingClientRect();
            setHoveredRect({
                left: Math.min(Math.max(112, rect.left + rect.width / 2), window.innerWidth - 112),
                top: rect.top,
                bottom: rect.bottom
            });
        }
    };

    const showBelow = hoveredRect ? hoveredRect.top < 140 : false;

    return (
        <div 
            ref={badgeRef}
            className="relative inline-flex items-center cursor-pointer"
            onMouseEnter={handleMouseEnter}
            onMouseLeave={() => setHoveredRect(null)}
            onClick={(e) => {
                e.stopPropagation();
                setHoveredRect(null);
                navigate('/agendamentos', { state: { searchTerm: patientName, targetTab: 'pending' } });
            }}
        >
            <span className="flex items-center gap-1 bg-violet-100 text-violet-700 px-1.5 py-0.5 rounded text-[8px] font-semibold uppercase tracking-wider border border-violet-200/40 cursor-help" title="Outras listas de espera que este paciente participa">
                <ListPlus size={9} />
                +{waitingItems.length} Esperas
            </span>
            
            {hoveredRect && (
                <Portal>
                    <div
                        className="fixed z-[99999] w-52 pointer-events-none animate-in fade-in zoom-in-95 duration-150"
                        style={{
                            left: `${hoveredRect.left}px`,
                            top: showBelow ? `${hoveredRect.bottom + 8}px` : `${hoveredRect.top - 8}px`,
                            transform: showBelow ? 'translateX(-50%)' : 'translate(-50%, -100%)'
                        }}
                    >
                        <div className="glass-modal p-3 rounded-xl relative border border-white/20">
                            <div className="text-[9.5px] font-black text-slate-500 uppercase tracking-widest mb-2 flex items-center gap-1.5">
                                <Clock size={11} className="text-violet-500" />
                                Outras Filas ({waitingItems.length})
                            </div>
                            
                            <ul className="space-y-1.5">
                                {waitingItems.map(item => (
                                    <li key={item.id} className="text-xs leading-tight">
                                        <div className="font-bold text-slate-900">{item.specialty_name}</div>
                                        <div className="text-[9.5px] text-slate-500 font-medium">
                                            {item.type}{item.status === 'urgent' ? ' • Urgente' : item.status === 'waiting_sus' ? ' • SUS' : ''}
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    </div>
                </Portal>
            )}
        </div>
    );
};

export default PatientWaitingBadge;
