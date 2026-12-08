# 🩺 TrilhaCare — Sistema de Gestão Clínica (Portfólio Técnico)

> Evolução completa do **Lumen Saúde** para uma plataforma moderna em **Aurora & Liquid Glass**, construída para substituir planilhas e controles manuais em uma clínica real — unindo gestão de fila de espera, escalas médicas, sessões terapêuticas, controle financeiro e auditoria no banco de dados.

[![Live Demo](https://img.shields.io/badge/Live_Demo-portfolio--trilhacare-0d9488?style=for-the-badge&logo=vercel&logoColor=white)](https://portfolio-trilhacare.vercel.app)
[![GitHub Portfólio](https://img.shields.io/badge/GitHub-trilhacare--portfolio-0f172a?style=for-the-badge&logo=github&logoColor=white)](https://github.com/souzaeulucas/trilhacare-portfolio)
[![Produção](https://img.shields.io/badge/Produção-TrilhaCare-4338ca?style=for-the-badge&logo=vercel&logoColor=white)](https://trilhacare.vercel.app)
[![Stack](https://img.shields.io/badge/Stack-React_19_|_TypeScript_|_Supabase-1e293b?style=for-the-badge)](https://portfolio-trilhacare.vercel.app)

---

## 📸 Preview do Sistema
![Dashboard TrilhaCare](https://raw.githubusercontent.com/souzaeulucas/trilhacare-portfolio/main/preview.png)

---

## 🔗 Demonstração Online (Ambiente Seguro)
**Acesse agora:** [https://portfolio-trilhacare.vercel.app](https://portfolio-trilhacare.vercel.app)

> [!IMPORTANT]
> **ACESSO PARA RECRUTADORES:** Na tela de login, clique em **"Acesso para Recrutadores (Sem Senha)"** para entrar instantaneamente no ambiente populado com dados fictícios (pacientes, agendamentos, fila SUS, escalas médicas, faltas, sessões pagantes/isentas e métricas no Dashboard). Alterações de senha ficam bloqueadas no modo demo para manter o acesso público estável.

---

## 🚀 Principais Módulos e Regras de Negócio

### 🗓️ Fila de Espera, Prioridades e Escala Médica
- **Fila Inteligente Multi-Critério:** ordenação automática por precedência clínica (**Tentar Antes → Médico Interno → Urgente → Padrão**), com desempate cronológico por data e timestamp de criação (`created_at`).
- **Escala Médica Base & Exceções:** visualização semanal sincronizada com **Médicos & Equipe**, salas de atendimento, filtros por dia/turno, marcação SUS/Livre e controle de exceções/bloqueios pontuais.
- **Fila SUS vs. Particular:** segregação automática entre fila geral, fila exclusiva SUS e agendamentos confirmados.

### 🛡️ Regras Clínicas Blindadas
- **Sistema de Strikes (Controle de Faltas):** registro de faltas justificadas e injustificadas com bloqueio automático após 2 faltas sem justificativa.
- **Alta Blindada:** validação em tempo real que impede novos agendamentos na especialidade em que o paciente já recebeu alta.
- **Prevenção de Duplicidade:** verificação instantânea por paciente/CPF antes de inserir na fila de espera.

### 💳 Sessões Terapêuticas & Rebalanceamento Financeiro
- **Controle Semanal por Paciente:** acompanhamento de planos contínuos (*Psicologia, Fisioterapia, Acupuntura*), diferenciando pacientes **pagantes** (PIX, Cartão, Dinheiro) e **isentos/SUS** (*Bolsa Família, LOAS, CadÚnico, Encaminhamento SUS*).
- **Rebalanceamento Automático de Créditos:** faltas (justificadas ou não) nunca consomem crédito pago — o saldo é realocado automaticamente para as próximas sessões válidas.

### 📄 Relatórios PDF Padronizados & Modo Claro/Escuro
- **Exportação Executiva em PDF e Excel:** relatórios da fila, escala médica, controle de sessões/financeiro e Dashboard (com renderização forçada em tema claro no PDF para impressão limpa).
- **Design System Aurora & Liquid Glass:** suporte completo a Modo Claro/Escuro, alternância de densidade (*Compacto/Confortável*), atalhos (`Ctrl + K`, `Alt + N`) e alternância entre Visual V2 e Clássico.

---

## 💻 Por Dentro do Código (Destaques de Engenharia)

### 1. Motor de Priorização da Fila & Paginação PostgREST
Para evitar truncamento pelo limite padrão de 1.000 linhas do PostgREST/Supabase sem perder itens prioritários recentes, a busca pagina os lotes via `.range()` e aplica uma função determinística de ranking + desempate cronológico:

```ts
// pages/Appointments/AppointmentList.tsx
const getPriorityRank = (
  apt: { status?: string; is_internal_referral?: boolean },
  ignoreStatusPriority = false
) => {
  if (!ignoreStatusPriority && apt.status === 'try_sooner') return 3;
  if (apt.is_internal_referral) return 2;
  if (!ignoreStatusPriority && apt.status === 'urgent') return 1;
  return 0;
};

// Ordenação determinística na lista e no cálculo de posição da fila
const rankDiff = getPriorityRank(b, activeTab === 'official') - getPriorityRank(a, activeTab === 'official');
if (rankDiff !== 0) return rankDiff;

const dateA = new Date(a.date).getTime();
const dateB = new Date(b.date).getTime();
if (dateA !== dateB) return dateA - dateB;

const createdAtA = a.created_at ? new Date(a.created_at).getTime() : 0;
const createdAtB = b.created_at ? new Date(b.created_at).getTime() : 0;
return createdAtA - createdAtB || (a.id || '').localeCompare(b.id || '');
```

### 2. Rebalanceamento Automático de Pagamentos em Sessões
Quando uma sessão é marcada como falta ou paga parcialmente, o serviço recalcula todas as alocações em `payment_allocations`, garantindo que avaliações e faltas nunca consumam créditos financeiros:

```ts
// services/paymentService.ts
const isAbsenceOrCancelled = (apt: any) =>
  ['missed', 'justified', 'cancelled'].includes(apt.attendance_status || '') ||
  ['absent', 'absent_justified', 'cancelled'].includes(apt.status || '');

const activeApts = (allPlanApts || []).filter(apt => !isAbsenceOrCancelled(apt));
const attendedApts = activeApts.filter(apt => apt.attendance_status === 'attended');
const upcomingApts = activeApts.filter(apt => apt.attendance_status !== 'attended');
const orderedEligibleApts = [...attendedApts, ...upcomingApts];

for (const apt of orderedEligibleApts) {
  if (apt.type === 'Avaliação') {
    appointmentsToMarkPaid.push(apt.id);
    continue;
  }
  if (remainingBudget <= 0.01) continue;
  // Aloca saldo proporcionalmente entre múltiplos pagamentos em payment_allocations
}
```

### 3. Segurança no Banco (RLS + Auditoria por Trigger SQL)
As políticas de acesso são validadas diretamente no PostgreSQL por papel (`admin` / `receptionist`), com trilha de auditoria automática em todas as tabelas críticas:

```sql
-- migrations/migration_doctor_schedules.sql
ALTER TABLE doctor_base_schedule ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Enable read for authenticated users" ON doctor_base_schedule
  FOR SELECT USING (auth.role() = 'authenticated');

CREATE POLICY "Enable write for admins" ON doctor_base_schedule
  FOR ALL USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin')
  );

CREATE TRIGGER audit_doctor_base_schedule_trigger
  AFTER INSERT OR UPDATE OR DELETE ON doctor_base_schedule
  FOR EACH ROW EXECUTE PROCEDURE process_audit_log();
```

### 4. Recuperação de Senha End-to-End com Supabase Auth
Fluxo completo de recuperação com redirecionamento seguro (`redirectTo`), detecção automática do token de recovery e bloqueio preventivo no modo demonstração:

```tsx
// pages/Login.tsx
const { error } = await supabase.auth.resetPasswordForEmail(targetEmail, {
  redirectTo: `${window.location.origin}/login?mode=recovery`,
});

// pages/Settings/ProfileSettings.tsx
if (isDemo) {
  addToast('Alteração de senha bloqueada no modo demonstração.', 'info');
  return;
}
```

---

## 🧠 Stack e Arquitetura
- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v3, Recharts, Lucide React
- **Exportação:** jsPDF, jspdf-autotable, html2canvas, SheetJS (`xlsx`)
- **Backend / Banco:** Supabase (PostgreSQL, Auth, Realtime, Custom SMTP, Row Level Security, SQL Triggers)
- **Infraestrutura:** Vercel (Produção + Ambiente Demo isolado com redirecionamentos 307)

---

## 👨‍💻 Autor
**Lucas Souza**  
Desenvolvedor com foco em aplicações Fullstack, Regras de Negócio e Arquitetura Web.  
[![LinkedIn](https://img.shields.io/badge/LinkedIn-souzaeulucas-0A66C2?style=for-the-badge&logo=linkedin&logoColor=white)](https://www.linkedin.com/in/souzaeulucas/)
