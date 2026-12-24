import fs from 'fs';
import path from 'path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'url';
import { createClient } from '@supabase/supabase-js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');

function loadEnv() {
    const envPath = path.join(projectRoot, '.env');
    if (!fs.existsSync(envPath)) return {};
    const env = {};
    const content = fs.readFileSync(envPath, 'utf8');
    content.split(/\r?\n/).forEach((line) => {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) return;
        const eqIdx = trimmed.indexOf('=');
        if (eqIdx === -1) return;
        const key = trimmed.slice(0, eqIdx).trim();
        let value = trimmed.slice(eqIdx + 1).trim();
        if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
            value = value.slice(1, -1);
        }
        env[key] = value;
    });
    return env;
}

const env = loadEnv();
const SUPABASE_URL = process.env.TEST_SUPABASE_URL || process.env.VITE_SUPABASE_URL || env.VITE_SUPABASE_URL;
const ANON_KEY = process.env.TEST_SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY;
const SERVICE_KEY = process.env.TEST_SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !ANON_KEY) {
    console.error('❌ Defina VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY no .env para executar os testes de segurança.');
    process.exit(1);
}

const anonClient = createClient(SUPABASE_URL, ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false }
});

const lowestRoleClient = createClient(SUPABASE_URL, ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false }
});

const adminClient = SERVICE_KEY
    ? createClient(SUPABASE_URL, SERVICE_KEY, { auth: { autoRefreshToken: false, persistSession: false } })
    : null;

async function signInAsLowestRole() {
    const manualEmail = process.env.TEST_LOWEST_ROLE_EMAIL || env.TEST_LOWEST_ROLE_EMAIL;
    const manualPassword = process.env.TEST_LOWEST_ROLE_PASSWORD || env.TEST_LOWEST_ROLE_PASSWORD;

    if (manualEmail && manualPassword) {
        const { data, error } = await lowestRoleClient.auth.signInWithPassword({
            email: manualEmail,
            password: manualPassword
        });
        if (error || !data.user) {
            throw new Error(`Falha ao autenticar usuário de teste manual: ${error?.message || 'desconhecido'}`);
        }
        return { userId: data.user.id, ephemeral: false };
    }

    if (!adminClient) {
        throw new Error('Defina SUPABASE_SERVICE_ROLE_KEY (para usuário temporário de teste) ou TEST_LOWEST_ROLE_EMAIL / TEST_LOWEST_ROLE_PASSWORD no .env.');
    }

    const tempEmail = `rls-lowest-role-${Date.now()}@trilhacare-test.local`;
    const tempPassword = `TmpRls#${Date.now()}Aa1`;

    const { data: created, error: createErr } = await adminClient.auth.admin.createUser({
        email: tempEmail,
        password: tempPassword,
        email_confirm: true,
        user_metadata: { full_name: 'Teste RLS Menor Privilégio' }
    });

    if (createErr || !created?.user) {
        throw new Error(`Falha ao criar usuário temporário: ${createErr?.message}`);
    }

    const userId = created.user.id;

    // Garante explicitamente o menor papel operacional (receptionist)
    await adminClient
        .from('profiles')
        .upsert({ id: userId, email: tempEmail, role: 'receptionist', full_name: 'Teste RLS' });

    // Usa magiclink/verifyOtp para funcionar mesmo quando Turnstile CAPTCHA está ativo no login com senha
    const { data: linkData, error: linkErr } = await adminClient.auth.admin.generateLink({
        type: 'magiclink',
        email: tempEmail
    });

    if (linkErr || !linkData?.properties?.hashed_token) {
        await adminClient.auth.admin.deleteUser(userId);
        throw new Error(`Falha ao gerar sessão de teste: ${linkErr?.message}`);
    }

    const { data: sessionData, error: verifyErr } = await lowestRoleClient.auth.verifyOtp({
        token_hash: linkData.properties.hashed_token,
        type: 'magiclink'
    });

    if (verifyErr || !sessionData.session) {
        await adminClient.auth.admin.deleteUser(userId);
        throw new Error(`Falha ao validar sessão do menor privilégio: ${verifyErr?.message}`);
    }

    return { userId, ephemeral: true };
}

async function runTests() {
    let passed = 0;
    let failed = 0;
    let testCtx = null;

    const test = async (name, fn) => {
        try {
            await fn();
            console.log(`✅ PASSOU: ${name}`);
            passed++;
        } catch (err) {
            console.error(`❌ FALHOU: ${name}\n   -> ${err.message}`);
            failed++;
        }
    };

    console.log('🔐 Iniciando suite automatizada de testes RLS & Defesa em Profundidade...\n');

    try {
        testCtx = await signInAsLowestRole();
        const { userId } = testCtx;

        // 1. Tenta escalação direta de privilégio em profiles.role
        await test('Bloqueia usuário "receptionist" tentando promover o próprio role para "admin" via UPDATE direto', async () => {
            const { error } = await lowestRoleClient
                .from('profiles')
                .update({ role: 'admin' })
                .eq('id', userId);

            assert.ok(error, 'UPDATE de role deveria ser rejeitado pelo Postgres/RLS/Trigger');

            const { data: checkProf } = await lowestRoleClient
                .from('profiles')
                .select('role')
                .eq('id', userId)
                .single();
            assert.equal(checkProf?.role, 'receptionist', 'Cargo do usuário deve permanecer receptionist');
        });

        // 2. Tenta escalação chamando a RPC administrativa
        await test('Bloqueia usuário "receptionist" tentando chamar RPC admin_update_user_profile', async () => {
            const { error } = await lowestRoleClient.rpc('admin_update_user_profile', {
                target_user_id: userId,
                new_full_name: 'Invasor',
                new_role: 'admin'
            });

            assert.ok(error, 'RPC administrativa deve rejeitar usuários não-admin');
        });

        // 3. Edição legítima do próprio nome continua permitida
        await test('Permite que "receptionist" atualize o próprio full_name sem mexer no role', async () => {
            const { error } = await lowestRoleClient
                .from('profiles')
                .update({ full_name: 'Recepção Validada' })
                .eq('id', userId);

            assert.equal(error, null, `Atualização legítima de full_name falhou: ${error?.message}`);
        });

        // 4. Leitura de audit_logs restrita apenas a admin
        await test('Bloqueia leitura de audit_logs por usuário "receptionist"', async () => {
            const { data, error } = await lowestRoleClient
                .from('audit_logs')
                .select('id')
                .limit(5);

            assert.ok(
                error || (Array.isArray(data) && data.length === 0),
                `Usuário não-admin não pode ler audit_logs (recebeu ${data?.length ?? 0} linha(s))`
            );
        });

        // 5. Exclusão em patient_discharges restrita apenas a admin
        await test('Bloqueia DELETE em patient_discharges por usuário "receptionist"', async () => {
            const { error, count } = await lowestRoleClient
                .from('patient_discharges')
                .delete({ count: 'exact' })
                .neq('id', '00000000-0000-0000-0000-000000000000');

            assert.ok(error || !count || count === 0, 'Usuário não-admin não pode excluir altas');
        });

        // 6. Acesso anônimo bloqueado em tabelas clínicas
        await test('Bloqueia leitura anônima (sem login) em patients e appointments', async () => {
            const [pRes, aRes] = await Promise.all([
                anonClient.from('patients').select('id').limit(1),
                anonClient.from('appointments').select('id').limit(1)
            ]);

            assert.ok(pRes.error || (Array.isArray(pRes.data) && pRes.data.length === 0), 'Anon não pode ler patients');
            assert.ok(aRes.error || (Array.isArray(aRes.data) && aRes.data.length === 0), 'Anon não pode ler appointments');
        });
    } finally {
        if (testCtx?.ephemeral && adminClient) {
            await adminClient.from('profiles').delete().eq('id', testCtx.userId);
            await adminClient.auth.admin.deleteUser(testCtx.userId);
            console.log('\n🧹 Usuário temporário de teste removido com segurança.');
        }
    }

    console.log(`\n📊 Resultado: ${passed} passou | ${failed} falhou`);
    if (failed > 0) process.exit(1);
}

runTests().catch((err) => {
    console.error('❌ Erro fatal na execução dos testes de segurança:', err.message);
    process.exit(1);
});
