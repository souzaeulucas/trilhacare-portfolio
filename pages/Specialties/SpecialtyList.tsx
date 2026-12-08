import React, { useEffect, useState } from 'react';
import { supabase } from '../../services/supabase';
import { Plus, Trash2, ArrowRightLeft, AlertTriangle } from 'lucide-react';
import { Link } from 'react-router-dom';
import ConfirmModal from '../../components/ConfirmModal';
import { useToast } from '../../contexts/ToastContext';

interface Specialty {
    id: string;
    name: string;
    is_sus_exclusive: boolean;
    created_at: string;
}

const SpecialtyList: React.FC = () => {
    const [specialties, setSpecialties] = useState<Specialty[]>([]);
    const [loading, setLoading] = useState(true);
    const { addToast } = useToast();

    const [confirmModal, setConfirmModal] = useState<{
        isOpen: boolean;
        id: string;
    }>({ isOpen: false, id: '' });

    const [transferModal, setTransferModal] = useState<{
        isOpen: boolean;
        specialtyId: string;
        specialtyName: string;
        aptCount: number;
        docCount: number;
        planCount: number;
        targetSpecialtyId: string;
    }>({
        isOpen: false,
        specialtyId: '',
        specialtyName: '',
        aptCount: 0,
        docCount: 0,
        planCount: 0,
        targetSpecialtyId: ''
    });

    useEffect(() => {
        fetchSpecialties();
    }, []);

    const fetchSpecialties = async () => {
        try {
            const { data, error } = await supabase
                .from('specialties')
                .select('*')
                .order('name');

            if (error) throw error;
            setSpecialties(data || []);
        } catch (error) {
            console.error('Error fetching specialties:', error);
        } finally {
            setLoading(false);
        }
    };

    const handleDeleteClick = async (specialty: Specialty) => {
        try {
            const [aptRes, docRes, planRes] = await Promise.all([
                supabase.from('appointments').select('*', { count: 'exact', head: true }).eq('specialty_id', specialty.id),
                supabase.from('doctors').select('*', { count: 'exact', head: true }).eq('specialty_id', specialty.id),
                supabase.from('treatment_plans').select('*', { count: 'exact', head: true }).eq('specialty_id', specialty.id)
            ]);

            const aptCount = aptRes.count || 0;
            const docCount = docRes.count || 0;
            const planCount = planRes.count || 0;
            const total = aptCount + docCount + planCount;

            if (total > 0) {
                const availableTargets = specialties.filter(s => s.id !== specialty.id);
                setTransferModal({
                    isOpen: true,
                    specialtyId: specialty.id,
                    specialtyName: specialty.name,
                    aptCount,
                    docCount,
                    planCount,
                    targetSpecialtyId: availableTargets.length > 0 ? availableTargets[0].id : ''
                });
            } else {
                setConfirmModal({ isOpen: true, id: specialty.id });
            }
        } catch (err) {
            console.error('Erro ao verificar dependências:', err);
            setConfirmModal({ isOpen: true, id: specialty.id });
        }
    };

    const executeDelete = async () => {
        const id = confirmModal.id;
        try {
            const { error } = await supabase
                .from('specialties')
                .delete()
                .eq('id', id);

            if (error) throw error;
            addToast('Especialidade excluída com sucesso!', 'success');
            setConfirmModal({ isOpen: false, id: '' });
            fetchSpecialties();
        } catch (error: any) {
            console.error('Error deleting specialty:', error);
            addToast('Erro ao excluir. Verifique se não há registros vinculados.', 'error');
        }
    };

    const executeTransferAndDelete = async () => {
        const { specialtyId, targetSpecialtyId } = transferModal;
        if (!targetSpecialtyId) {
            addToast('Selecione uma especialidade de destino para transferir os registros.', 'warning');
            return;
        }

        try {
            // Reassign appointments
            await supabase.from('appointments').update({ specialty_id: targetSpecialtyId }).eq('specialty_id', specialtyId);
            // Reassign doctors
            await supabase.from('doctors').update({ specialty_id: targetSpecialtyId }).eq('specialty_id', specialtyId);
            // Reassign treatment_plans
            await supabase.from('treatment_plans').update({ specialty_id: targetSpecialtyId }).eq('specialty_id', specialtyId);

            // Delete original specialty
            const { error } = await supabase.from('specialties').delete().eq('id', specialtyId);
            if (error) throw error;

            addToast('Vínculos transferidos e especialidade excluída com sucesso!', 'success');
            setTransferModal(prev => ({ ...prev, isOpen: false }));
            fetchSpecialties();
        } catch (error: any) {
            console.error('Erro na transferência/exclusão:', error);
            addToast('Erro ao transferir registros e excluir especialidade.', 'error');
        }
    };

    return (
        <div>
            <div className="flex items-center justify-between mb-8">
                <div>
                    <h1 className="text-2xl font-bold text-gray-900">Especialidades</h1>
                    <p className="text-gray-500">Gerencie as áreas de atuação da clínica</p>
                </div>
                <Link
                    to="/especialidades/nova"
                    className="bg-blue-900 text-white px-4 py-2 rounded-lg font-medium flex items-center gap-2 hover:bg-blue-800 transition-colors"
                >
                    <Plus size={20} />
                    Nova Especialidade
                </Link>
            </div>

            <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
                {loading ? (
                    <div className="p-8 text-center text-gray-500">Carregando...</div>
                ) : specialties.length === 0 ? (
                    <div className="p-12 text-center">
                        <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-blue-50 text-blue-900 mb-4">
                            <Plus size={24} />
                        </div>
                        <h3 className="text-lg font-medium text-gray-900 mb-1">Nenhuma especialidade</h3>
                        <p className="text-gray-500 mb-4">Cadastre a primeira especialidade para começar.</p>
                    </div>
                ) : (
                    <table className="w-full text-left bg-white">
                        <thead className="bg-gray-50 border-b border-gray-200">
                            <tr>
                                <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">Nome</th>
                                <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider text-right">Ações</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                            {specialties.map((specialty) => (
                                <tr key={specialty.id} className="hover:bg-gray-50 transition-colors">
                                    <td className="px-6 py-4 text-sm font-medium text-gray-900 flex items-center gap-3">
                                        <div className={`w-2 h-2 rounded-full ${specialty.is_sus_exclusive ? 'bg-blue-500' : 'bg-teal-400'}`}></div>
                                        {specialty.name}
                                        {specialty.is_sus_exclusive && (
                                            <span className="bg-blue-50 text-blue-700 px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border border-blue-100">
                                                SUS
                                            </span>
                                        )}
                                    </td>
                                    <td className="px-6 py-4 text-right">
                                        <button
                                            onClick={() => handleDeleteClick(specialty)}
                                            className="text-red-600 hover:text-red-900 p-2 rounded-lg hover:bg-red-50 transition-colors"
                                            title="Excluir"
                                        >
                                            <Trash2 size={18} />
                                        </button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </div>

            <ConfirmModal
                isOpen={confirmModal.isOpen}
                onClose={() => setConfirmModal({ isOpen: false, id: '' })}
                onConfirm={executeDelete}
                title="Excluir Especialidade"
                message="Tem certeza que deseja excluir esta especialidade? Esta ação não pode ser desfeita."
                type="danger"
            />

            {/* Modal de Transferência quando existem registros vinculados */}
            {transferModal.isOpen && (
                <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-in fade-in duration-200">
                    <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-xl border border-slate-100 space-y-5">
                        <div className="flex items-start gap-4">
                            <div className="p-3 bg-amber-100 text-amber-600 rounded-xl">
                                <AlertTriangle size={24} />
                            </div>
                            <div>
                                <h3 className="text-lg font-bold text-slate-900">Registros Vinculados</h3>
                                <p className="text-xs text-slate-500 mt-1">
                                    A especialidade <strong className="text-slate-700">{transferModal.specialtyName}</strong> possui vínculos no sistema e não pode ser excluída diretamente.
                                </p>
                            </div>
                        </div>

                        <div className="bg-slate-50 p-4 rounded-xl text-xs space-y-1.5 border border-slate-100">
                            {transferModal.docCount > 0 && <p className="text-slate-700 font-medium">• {transferModal.docCount} médico(s) vinculado(s)</p>}
                            {transferModal.aptCount > 0 && <p className="text-slate-700 font-medium">• {transferModal.aptCount} agendamento(s) vinculado(s)</p>}
                            {transferModal.planCount > 0 && <p className="text-slate-700 font-medium">• {transferModal.planCount} plano(s) de tratamento vinculado(s)</p>}
                        </div>

                        <div>
                            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                                Transferir registros para:
                            </label>
                            <select
                                value={transferModal.targetSpecialtyId}
                                onChange={(e) => setTransferModal(prev => ({ ...prev, targetSpecialtyId: e.target.value }))}
                                className="w-full text-sm border border-slate-300 rounded-xl px-3.5 py-2.5 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 font-medium"
                            >
                                {specialties
                                    .filter(s => s.id !== transferModal.specialtyId)
                                    .map(s => (
                                        <option key={s.id} value={s.id}>{s.name}</option>
                                    ))}
                            </select>
                        </div>

                        <div className="flex items-center justify-end gap-3 pt-2">
                            <button
                                onClick={() => setTransferModal(prev => ({ ...prev, isOpen: false }))}
                                className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors"
                            >
                                Cancelar
                            </button>
                            <button
                                onClick={executeTransferAndDelete}
                                className="px-4 py-2 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl shadow-sm transition-colors flex items-center gap-1.5"
                            >
                                <ArrowRightLeft size={14} />
                                Transferir e Excluir
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default SpecialtyList;
