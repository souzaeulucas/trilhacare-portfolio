/**
 * Normaliza uma string removendo acentos e convertendo para minúsculas.
 * Útil para buscas que ignoram acentos e capitalização.
 */
export const normalizeString = (str: string | null | undefined): string => {
    if (!str) return '';
    return str
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase();
};

/**
 * Verifica se a string 'target' contém a string 'search' ignorando acentos.
 */
export const includesNormalized = (target: string | null | undefined, search: string | null | undefined): boolean => {
    return normalizeString(target).includes(normalizeString(search));
};

/**
 * Gera um padrão de busca SQL substituindo vogais e c/ç pelo curinga '_' para busca insensível a acentos no Postgres.
 */
export const toSqlSearchPattern = (term: string): string => {
    if (!term) return '';
    return term
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '') // remove acentos
        .replace(/[aeiouy]/gi, '_') // substitui vogais
        .replace(/[cç]/gi, '_'); // substitui c e ç
};

