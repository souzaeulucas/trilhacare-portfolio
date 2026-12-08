import React, { useState, useRef, useEffect } from 'react';
import { ChevronDown, Check, Search, X } from 'lucide-react';
import { normalizeText } from '../../utils/formatters';

interface Option {
    value: string;
    label: string;
}

interface MultiSearchableSelectProps {
    selectedValues: string[];
    onChange: (values: string[]) => void;
    options: Option[];
    placeholder?: string;
    label?: string;
    allOptionValue?: string;
    allOptionLabel?: string;
}

const MultiSearchableSelect: React.FC<MultiSearchableSelectProps> = ({
    selectedValues,
    onChange,
    options,
    placeholder = "Selecione os profissionais...",
    label,
    allOptionValue = 'all',
    allOptionLabel = 'Todos os Médicos',
}) => {
    const [isOpen, setIsOpen] = useState(false);
    const [searchTerm, setSearchTerm] = useState('');
    const containerRef = useRef<HTMLDivElement>(null);

    // Close dropdown on click outside
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
                setIsOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    // Filter options based on search term
    const filteredOptions = options.filter(opt =>
        normalizeText(opt.label).includes(normalizeText(searchTerm))
    );

    const isAllSelected = selectedValues.length === 0 || selectedValues.includes(allOptionValue) || (options.length > 0 && selectedValues.length === options.length);

    const toggleOption = (val: string) => {
        if (val === allOptionValue) {
            onChange([allOptionValue]);
            return;
        }

        let newSelected = selectedValues.filter(v => v !== allOptionValue);
        if (newSelected.includes(val)) {
            newSelected = newSelected.filter(v => v !== val);
        } else {
            newSelected.push(val);
        }

        // If nothing is selected, default back to 'all'
        if (newSelected.length === 0 || newSelected.length === options.length) {
            onChange([allOptionValue]);
        } else {
            onChange(newSelected);
        }
    };

    // Calculate display text for button when closed
    const getDisplayText = () => {
        if (isAllSelected) {
            return allOptionLabel;
        }
        if (selectedValues.length === 1) {
            const match = options.find(o => o.value === selectedValues[0]);
            return match ? match.label : placeholder;
        }
        return `${selectedValues.length} profissionais selecionados`;
    };

    return (
        <div className="space-y-1.5 relative w-full" ref={containerRef}>
            {label && <label className="text-[10px] font-black text-slate-400 ml-1 uppercase tracking-[0.2em]">{label}</label>}

            {/* Trigger Bar */}
            <div
                className={`
                    w-full px-3 py-2 rounded-xl bg-white/80 border transition-all flex items-center justify-between gap-2 cursor-pointer select-none
                    ${isOpen ? 'border-indigo-400/70' : 'border-slate-200 hover:border-slate-300'}
                `}
                onClick={() => setIsOpen(!isOpen)}
            >
                <div className="flex items-center gap-2 truncate">
                    <span className="text-xs font-bold text-slate-800 truncate">
                        {getDisplayText()}
                    </span>
                    {!isAllSelected && (
                        <span className="bg-indigo-100 text-indigo-700 px-1.5 py-0.5 rounded-md text-[9px] font-black shrink-0">
                            {selectedValues.length}
                        </span>
                    )}
                </div>
                <ChevronDown size={16} className={`${isOpen ? 'text-indigo-500 rotate-180' : 'text-slate-400'} transition-transform duration-200 shrink-0`} />
            </div>

            {/* Dropdown Menu */}
            {isOpen && (
                <div className="absolute top-full left-0 right-0 mt-2 glass-dropdown rounded-2xl z-[60] overflow-hidden animate-in fade-in slide-in-from-top-2 duration-200 min-w-[240px]">
                    {/* Search Input inside Dropdown */}
                    <div className="p-2 border-b border-slate-100">
                        <div className="relative">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
                            <input
                                type="text"
                                className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-700 placeholder:text-slate-400 outline-none focus:border-indigo-500"
                                placeholder="Filtrar profissionais..."
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                                onClick={(e) => e.stopPropagation()}
                            />
                        </div>
                    </div>

                    {/* Options List with Checkboxes */}
                    <div className="max-h-60 overflow-y-auto py-1 px-1.5 custom-scrollbar">
                        {/* Option: Todos os Médicos */}
                        <div
                            onClick={(e) => {
                                e.stopPropagation();
                                toggleOption(allOptionValue);
                            }}
                            className={`
                                w-full px-3 py-2 rounded-lg text-left text-xs font-bold transition-all flex items-center gap-2.5 cursor-pointer mb-0.5
                                ${isAllSelected
                                    ? 'bg-indigo-50 text-indigo-700'
                                    : 'text-slate-700 hover:bg-slate-50'
                                }
                            `}
                        >
                            <input
                                type="checkbox"
                                checked={isAllSelected}
                                onChange={() => {}} // Handled by parent div onClick
                                className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer pointer-events-none"
                            />
                            <span className="truncate">{allOptionLabel}</span>
                        </div>

                        <div className="h-px bg-slate-100 my-1 mx-2" />

                        {filteredOptions.length > 0 ? (
                            filteredOptions.map((option) => {
                                const isChecked = !isAllSelected && selectedValues.includes(option.value);
                                return (
                                    <div
                                        key={option.value}
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            toggleOption(option.value);
                                        }}
                                        className={`
                                            w-full px-3 py-2 rounded-lg text-left text-xs font-bold transition-all flex items-center gap-2.5 cursor-pointer mb-0.5
                                            ${isChecked
                                                ? 'bg-indigo-50 text-indigo-700'
                                                : 'text-slate-700 hover:bg-slate-50'
                                            }
                                        `}
                                    >
                                        <input
                                            type="checkbox"
                                            checked={isChecked}
                                            onChange={() => {}} // Handled by parent div onClick
                                            className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer pointer-events-none"
                                        />
                                        <span className="truncate">{option.label}</span>
                                    </div>
                                );
                            })
                        ) : (
                            <div className="px-3 py-4 text-center text-slate-400 text-xs font-bold">
                                Nenhum profissional encontrado
                            </div>
                        )}
                    </div>

                    {/* Footer Close Action */}
                    <div className="p-2 border-t border-slate-100 bg-slate-50 flex items-center justify-between">
                        <span className="text-[10px] font-bold text-slate-400">
                            {isAllSelected ? 'Todos exibidos' : `${selectedValues.length} selecionado(s)`}
                        </span>
                        <button
                            type="button"
                            onClick={() => setIsOpen(false)}
                            className="px-3 py-1 bg-indigo-600 text-white rounded-lg font-black text-[10px] uppercase tracking-wider hover:bg-indigo-500 transition-all"
                        >
                            Pronto
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
};

export default MultiSearchableSelect;
